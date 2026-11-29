// =============================================================================
// CampusFest Growth Engine
// Computes every metric from the real source rows (public/data.json) plus the
// team's saved changes (state). Shared by the browser UI and the /api/chat server.
//
// Rules taken from the dataset's own field guide:
//  - A selected date means END of that day in IST; nothing later may leak in.
//  - Exact repeated source IDs are import copies (removed in build_data.py).
//  - Only person_type = external counts toward targets.
//  - Registration status = latest history version at or before the date.
//  - Actual attendance = check-in with result=admitted AND verification=verified,
//    counted once per person (several scans can belong to one visitor).
//  - Spend = net posted ledger (debits less vendor credits) on the posting date.
// =============================================================================

export const ASSUMED_SHOWUP_RATE = 0.7; // used only for pre-event projections (labelled as assumption)

const endOfDay = (date) => `${date}T23:59:59`;
const round = (n, d = 1) => (n === null || n === undefined || !isFinite(n) ? null : Number(n.toFixed(d)));
const pct = (a, b) => (b > 0 ? round((a / b) * 100, 1) : null);
const div = (a, b, d = 2) => (b > 0 ? round(a / b, d) : null);

// ---- Index raw rows once (cached per data object) ---------------------------
const cache = new WeakMap();
export function indexData(data) {
  if (cache.has(data)) return cache.get(data);
  const people = new Map();
  for (const [id, type, firstSeen, firstTouch, firstCampaign] of data.people) {
    people.set(id, { id, type, firstSeen, firstTouch, firstCampaign: firstCampaign || null });
  }
  const isExternal = (pid) => people.get(pid)?.type === 'external';
  const regs = data.registrations.map(([regId, pid, cid, t]) => ({ regId, pid, cid, t }));
  const regById = new Map(regs.map((r) => [r.regId, r]));
  const history = new Map();
  for (const [regId, t, status] of data.reg_history) {
    if (!history.has(regId)) history.set(regId, []);
    history.get(regId).push({ t, status });
  }
  for (const list of history.values()) list.sort((a, b) => a.t.localeCompare(b.t));
  const checkins = data.checkins.map(([pid, regId, cid, t, result, verification, source]) => ({
    pid, regId: regId || null, cid: cid || null, t, result, verification, source
  }));
  const interactions = data.interactions.map(([pid, cid, t, type]) => ({ pid, cid: cid || null, t, type }));
  const daily = data.daily.map(([cid, date, impressions, clicks, reach, sessions, regStarts, spend]) => ({
    cid, date, impressions, clicks, reach, sessions, regStarts, spend
  }));
  const idx = { people, isExternal, regs, regById, history, checkins, interactions, daily };
  cache.set(data, idx);
  return idx;
}

// ---- Default editable state (what gets saved in the database) ---------------
export function defaultState(data) {
  return {
    targets: data.targets.map((t) => ({ ...t })),
    campaigns: data.campaigns.map((c) => ({
      id: c.id, name: c.name, channel: c.channel, owner: c.owner, status: 'active', budget_inr: null, custom: false
    })),
    // Manual adjustments the team posts: { id, campaign_id, date, field, amount, note }
    // field ∈ spend | clicks | impressions | registrations | visitors
    adjustments: [],
    tasks: [],
    log: []
  };
}

function activeTarget(state, asOf) {
  const sorted = [...state.targets].sort((a, b) => a.effective_at.localeCompare(b.effective_at));
  let t = sorted[0];
  for (const x of sorted) if (x.effective_at <= asOf) t = x;
  return t;
}

function latestStatus(idx, regId, cutoff) {
  const list = idx.history.get(regId) || [];
  let s = null;
  for (const h of list) if (h.t <= cutoff) s = h.status;
  return s;
}

// ---- Main snapshot -----------------------------------------------------------
export function computeSnapshot(data, state, asOf) {
  const idx = indexData(data);
  const cutoff = endOfDay(asOf);
  const target = activeTarget(state, asOf);
  const campaigns = state.campaigns;
  const cids = campaigns.map((c) => c.id);

  const blank = () => ({
    impressions: 0, clicks: 0, sessions: 0, regStarts: 0, spend: 0, grossSpend: 0, credits: 0,
    identified: new Set(), engaged: new Set(), optedOut: new Set(), registered: new Set(),
    statuses: { interested: 0, confirmed: 0, cancelled: 0, waitlisted: 0 },
    visitors: new Set(), adjRegs: 0, adjVisitors: 0
  });
  const per = Object.fromEntries(cids.map((id) => [id, blank()]));
  const ensure = (id) => (per[id] ||= blank());

  // Anonymous daily activity + spend (date <= asOf)
  for (const r of idx.daily) {
    if (r.date > asOf) continue;
    const m = ensure(r.cid);
    m.impressions += r.impressions; m.clicks += r.clicks; m.sessions += r.sessions; m.regStarts += r.regStarts;
    m.spend += r.spend;
    if (r.spend >= 0) m.grossSpend += r.spend; else m.credits += r.spend;
  }
  // Manual adjustments saved by the team
  for (const a of state.adjustments || []) {
    if (a.date > asOf) continue;
    const m = ensure(a.campaign_id);
    const amt = Number(a.amount) || 0;
    if (a.field === 'spend') { m.spend += amt; if (amt >= 0) m.grossSpend += amt; else m.credits += amt; }
    else if (a.field === 'clicks') m.clicks += amt;
    else if (a.field === 'impressions') m.impressions += amt;
    else if (a.field === 'registrations') m.adjRegs += amt;
    else if (a.field === 'visitors') m.adjVisitors += amt;
  }

  // Identified external people (first source campaign, first seen <= asOf)
  const identifiedAll = new Set();
  let walkInIdentified = 0;
  for (const p of idx.people.values()) {
    if (p.type !== 'external' || p.firstSeen > cutoff) continue;
    identifiedAll.add(p.id);
    if (p.firstCampaign) ensure(p.firstCampaign).identified.add(p.id);
    else walkInIdentified++;
  }

  // Identified engagement
  const engagementCounts = {};
  for (const it of idx.interactions) {
    if (it.t > cutoff || !idx.isExternal(it.pid)) continue;
    engagementCounts[it.type] = (engagementCounts[it.type] || 0) + 1;
    if (!it.cid) continue;
    const m = ensure(it.cid);
    m.engaged.add(it.pid);
    if (it.type === 'opted_out') m.optedOut.add(it.pid);
  }

  // Registrations + latest status
  const registeredAll = new Set();
  const statusAll = { interested: 0, confirmed: 0, cancelled: 0, waitlisted: 0 };
  for (const r of idx.regs) {
    if (r.t > cutoff || !idx.isExternal(r.pid)) continue;
    registeredAll.add(r.pid);
    const m = ensure(r.cid);
    m.registered.add(r.pid);
    const s = latestStatus(idx, r.regId, cutoff) || 'interested';
    m.statuses[s] = (m.statuses[s] || 0) + 1;
    statusAll[s] = (statusAll[s] || 0) + 1;
  }

  // Verified external visitors (admitted + verified, distinct person)
  const visitorsAll = new Set();
  const walkInVisitors = new Set();
  const checkinIssues = { denied: 0, pending: 0, unverified: 0, non_external: 0 };
  for (const c of idx.checkins) {
    if (c.t > cutoff) continue;
    if (!idx.isExternal(c.pid)) { checkinIssues.non_external++; continue; }
    if (c.result !== 'admitted') { checkinIssues[c.result] = (checkinIssues[c.result] || 0) + 1; continue; }
    if (c.verification !== 'verified') { checkinIssues.unverified++; continue; }
    visitorsAll.add(c.pid);
    const reg = c.regId ? idx.regById.get(c.regId) : null;
    if (reg) ensure(reg.cid).visitors.add(c.pid);
    else walkInVisitors.add(c.pid);
  }
  // A walk-in who also registered elsewhere is not a walk-in
  for (const pid of walkInVisitors) {
    if ([...cids].some((id) => per[id]?.visitors.has(pid))) walkInVisitors.delete(pid);
  }

  // Per-campaign metrics
  const campaignMetrics = campaigns.map((c) => {
    const m = per[c.id] || blank();
    const identified = m.identified.size;
    const registered = m.registered.size + m.adjRegs;
    const visitors = m.visitors.size + m.adjVisitors;
    return {
      id: c.id, name: c.name, channel: c.channel, owner: c.owner, status: c.status,
      budget_inr: c.budget_inr, custom: !!c.custom,
      impressions: m.impressions, clicks: m.clicks, landing_sessions: m.sessions, form_starts: m.regStarts,
      ctr_pct: pct(m.clicks, m.impressions),
      spend_inr: m.spend, gross_spend_inr: m.grossSpend, credits_inr: m.credits,
      budget_used_pct: c.budget_inr ? pct(m.spend, c.budget_inr) : null,
      identified, engaged: m.engaged.size, opted_out: m.optedOut.size,
      registered, ...m.statuses, visitors,
      identified_to_reg_pct: pct(registered, identified),
      reg_to_visit_pct: pct(visitors, registered),
      identified_to_visit_pct: pct(visitors, identified),
      cost_per_identified: div(m.spend, identified),
      cost_per_reg: div(m.spend, registered),
      cost_per_visitor: div(m.spend, visitors),
      manual_adjusted: m.adjRegs !== 0 || m.adjVisitors !== 0
    };
  });

  const adjRegsTotal = campaignMetrics.reduce((s, c) => s + (per[c.id]?.adjRegs || 0), 0);
  const adjVisTotal = campaignMetrics.reduce((s, c) => s + (per[c.id]?.adjVisitors || 0), 0);
  const totalSpend = campaignMetrics.reduce((s, c) => s + c.spend_inr, 0);
  const totals = {
    impressions: campaignMetrics.reduce((s, c) => s + c.impressions, 0),
    clicks: campaignMetrics.reduce((s, c) => s + c.clicks, 0),
    landing_sessions: campaignMetrics.reduce((s, c) => s + c.landing_sessions, 0),
    form_starts: campaignMetrics.reduce((s, c) => s + c.form_starts, 0),
    identified: identifiedAll.size,
    identified_walk_in: walkInIdentified,
    registered: registeredAll.size + adjRegsTotal,
    ...statusAll,
    visitors: visitorsAll.size + adjVisTotal,
    visitors_walk_in: walkInVisitors.size,
    spend_inr: totalSpend,
    credits_inr: campaignMetrics.reduce((s, c) => s + c.credits_inr, 0)
  };
  totals.cost_per_reg = div(totalSpend, totals.registered);
  totals.cost_per_visitor = div(totalSpend, totals.visitors);
  totals.reg_to_visit_pct = pct(totals.visitors - totals.visitors_walk_in, totals.registered);
  totals.identified_to_reg_pct = pct(totals.registered, totals.identified);

  // Verdicts relative to the blended average (so they stay correct if data changes)
  const blendedCPV = totals.cost_per_visitor;
  const blendedCPR = totals.cost_per_reg;
  for (const c of campaignMetrics) {
    const unit = c.visitors > 0 ? c.cost_per_visitor : c.cost_per_reg;
    const base = c.visitors > 0 ? blendedCPV : blendedCPR;
    let verdict = 'MONITOR', reason = 'Not enough data yet.';
    if (unit !== null && base) {
      const ratio = unit / base;
      if (c.spend_inr === 0) { verdict = 'MONITOR'; reason = 'No spend posted.'; }
      else if (ratio <= 0.8) { verdict = 'SCALE'; reason = `Unit cost ₹${unit} is ${Math.round((1 - ratio) * 100)}% below blended ₹${base}.`; }
      else if (ratio >= 1.5) { verdict = 'STOP / CAP'; reason = `Unit cost ₹${unit} is ${Math.round((ratio - 1) * 100)}% above blended ₹${base}.`; }
      else if (ratio >= 1.15) { verdict = 'CHANGE'; reason = `Unit cost ₹${unit} is ${Math.round((ratio - 1) * 100)}% above blended ₹${base}.`; }
      else reason = `Unit cost ₹${unit} is within 15–20% of blended ₹${base}.`;
    }
    c.verdict = verdict; c.verdict_reason = reason;
  }

  // Time series (daily, up to asOf)
  const series = new Map();
  const day = (d) => {
    if (!series.has(d)) series.set(d, { date: d, clicks: 0, spend: 0, registrations: 0, by: {} });
    return series.get(d);
  };
  for (const r of idx.daily) {
    if (r.date > asOf) continue;
    const s = day(r.date); s.clicks += r.clicks; s.spend += r.spend; s.by[r.cid] = (s.by[r.cid] || 0) + r.clicks;
  }
  const firstReg = new Map();
  for (const r of idx.regs) {
    if (r.t > cutoff || !idx.isExternal(r.pid)) continue;
    const prev = firstReg.get(r.pid);
    if (!prev || r.t < prev) firstReg.set(r.pid, r.t);
  }
  for (const t of firstReg.values()) day(t.slice(0, 10)).registrations++;
  const timeseries = [...series.values()].sort((a, b) => a.date.localeCompare(b.date));
  let cum = 0;
  for (const s of timeseries) { cum += s.registrations; s.cum_registrations = cum; }

  // Projection
  const eventStart = data.event.start;
  const daysLeft = Math.max(0, Math.round((new Date(eventStart) - new Date(asOf)) / 86400000) - 1);
  const last7 = timeseries.slice(-7);
  const regRate = last7.length ? last7.reduce((s, x) => s + x.registrations, 0) / last7.length : 0;
  const projection = asOf >= data.event.end
    ? { basis: 'actual', registrations: totals.registered, visitors: totals.visitors }
    : asOf >= eventStart
      ? { basis: 'event in progress', registrations: totals.registered, visitors: null }
      : {
          basis: `assumption: last-7-day registration pace (${round(regRate, 1)}/day) × ${daysLeft} days left, × ${ASSUMED_SHOWUP_RATE * 100}% assumed show-up`,
          registrations: Math.round(totals.registered + regRate * daysLeft),
          visitors: Math.round((totals.registered + regRate * daysLeft) * ASSUMED_SHOWUP_RATE)
        };

  const snapshot = {
    as_of: asOf, target, totals, campaigns: campaignMetrics, timeseries, projection,
    engagement: engagementCounts,
    data_quality: {
      duplicates_removed: data.audit,
      excluded_people_types: Object.fromEntries(Object.entries(data.audit.person_types).filter(([k]) => k !== 'external')),
      checkins_not_counted: checkinIssues
    },
    budget: {
      approved_inr: target.budget_inr, spent_inr: totalSpend,
      remaining_inr: target.budget_inr - totalSpend, used_pct: pct(totalSpend, target.budget_inr)
    }
  };
  snapshot.diagnostics = diagnose(snapshot, idx, asOf);
  return snapshot;
}

// ---- Diagnostics: computed rules, never hardcoded text ----------------------
function diagnose(snap, idx, asOf) {
  const out = [];
  const { totals, target, campaigns, budget } = snap;
  // 1. Gap to goals
  const gaps = [
    ['visitors', totals.visitors, target.visitor_goal, 'verified external visitors'],
    ['registrations', totals.registered, target.registration_goal, 'registered external people'],
    ['identified', totals.identified, target.identified_goal, 'identified external people']
  ];
  for (const [key, actual, goal, label] of gaps) {
    if (goal && actual < goal && !(key === 'visitors' && asOf < '2025-04-12')) {
      out.push({
        id: `gap-${key}`, severity: 'warning', campaign_id: null,
        title: `${goal - actual} short on ${label}`,
        detail: `${actual} of ${goal} (${pct(actual, goal)}%) against "${target.version}".`,
        prompt: `We are ${goal - actual} short on ${label} as of ${asOf}. Which campaigns should we prioritise to close the gap, and why?`
      });
    }
  }
  // 2. Budget
  if (budget.used_pct !== null && budget.used_pct > 100) {
    out.push({ id: 'budget-over', severity: 'critical', campaign_id: null,
      title: `Spend is ${budget.used_pct}% of approved budget`,
      detail: `₹${budget.spent_inr} spent vs ₹${budget.approved_inr} approved.`,
      prompt: `Spend is over budget as of ${asOf}. Where should we cut?` });
  }
  // 3. Click momentum: find the biggest level shift (change point) in daily clicks
  for (const c of campaigns) {
    const shift = findClickShift(idx, c.id, asOf);
    if (!shift) continue;
    const base = { campaign_id: c.id, detail: `${shift.before}/day before ${shift.date} → ${shift.after}/day from ${shift.date} (${shift.daysAfter} days). Spend from ${shift.date}: ₹${shift.spendAfter}.` };
    if (shift.change <= -30) out.push({ ...base, id: `drop-${c.id}`, severity: 'critical',
      title: `${c.name}: daily clicks fell ${Math.round(-shift.change)}% from ${shift.date}`,
      prompt: `Diagnose the click drop in ${c.name} from ${shift.date}, using data as of ${asOf}, and recommend what to do.` });
    if (shift.change >= 30) out.push({ ...base, id: `rise-${c.id}`, severity: 'positive',
      title: `${c.name}: daily clicks rose ${Math.round(shift.change)}% from ${shift.date}`,
      prompt: `${c.name} clicks rose from ${shift.date}. Should we scale it? Use data as of ${asOf}.` });
  }
  // 4. Unit-cost outliers
  for (const c of campaigns) {
    if (c.verdict === 'STOP / CAP') out.push({ id: `cost-${c.id}`, severity: 'warning', campaign_id: c.id,
      title: `${c.name}: highest-cost channel`, detail: c.verdict_reason,
      prompt: `Evaluate ${c.name} unit economics as of ${asOf} and propose an action.` });
    if (c.verdict === 'SCALE') out.push({ id: `eff-${c.id}`, severity: 'positive', campaign_id: c.id,
      title: `${c.name}: efficient channel`, detail: c.verdict_reason,
      prompt: `Should we move budget into ${c.name}? Use data as of ${asOf}.` });
  }
  return out;
}

// Largest before/after difference in mean daily clicks (min 7 active days each side)
export function findClickShift(idx, cid, asOf) {
  const rows = idx.daily.filter((r) => r.cid === cid && r.date <= asOf).sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length < 14) return null;
  const pre = [0];
  for (const r of rows) pre.push(pre[pre.length - 1] + r.clicks);
  let best = null;
  for (let i = 7; i <= rows.length - 7; i++) {
    const before = pre[i] / i, after = (pre[rows.length] - pre[i]) / (rows.length - i);
    const change = ((after - before) / before) * 100;
    if (!best || Math.abs(change) > Math.abs(best.change)) {
      best = { date: rows[i].date, before: round(before, 1), after: round(after, 1), change, daysAfter: rows.length - i,
        spendAfter: rows.slice(i).reduce((s, x) => s + x.spend, 0) };
    }
  }
  return best && Math.abs(best.change) >= 30 ? { ...best, change: round(best.change, 1) } : null;
}

// ---- Tools used by the AI analyst (server side) ------------------------------
const pickCampaign = (snap, q) => {
  if (!q) return null;
  const s = String(q).toLowerCase();
  return snap.campaigns.find((c) => c.id.toLowerCase() === s || c.name.toLowerCase() === s)
    || snap.campaigns.find((c) => c.name.toLowerCase().includes(s) || s.includes(c.name.toLowerCase()));
};

export const DATA_LIMITS = {
  available: [
    'campaign daily activity: impressions, clicks, platform reach, landing-page sessions, form starts, net spend',
    'identified external people with their first-source campaign and first-seen time',
    'identified interactions: page_visit, brochure_download, registration_start, event_question_submitted, nurture_email_sent/opened/clicked, opted_out',
    'registrations with acquisition campaign and status history (interested, confirmed, cancelled, waitlisted)',
    'event check-ins with result (admitted/denied/pending), verification, source (scanner/manual)',
    'targets and approved budget versions (launch plan 15 Jan, revised plan 15 Mar)',
    'team tasks, campaign statuses/budgets and manual adjustments saved in this app'
  ],
  not_available: [
    'demographics (age, gender, college, city of residence)', 'ticket prices or revenue', 'sponsor data (that is the other challenge)',
    'randomised experiments / holdouts, so no causal proof of lift', 'unique reach across days (daily reach cannot be summed)',
    'cost per creative/ad, ad copy, or platform-level breakdown inside a campaign', 'reasons why people cancelled or did not attend',
    'any data after 20 Apr 2025 or about a real future festival'
  ]
};

export function runTool(name, args, data, state, defaultAsOf) {
  const asOf = args?.as_of || defaultAsOf;
  if (asOf < data.event.history_start || asOf > data.event.history_end) {
    return { error: `as_of must be between ${data.event.history_start} and ${data.event.history_end}` };
  }
  const snap = computeSnapshot(data, state, asOf);
  const slim = (c) => { const { custom, manual_adjusted, ...rest } = c; return rest; };
  switch (name) {
    case 'get_overview':
      return { as_of: asOf, active_target: snap.target, totals: snap.totals, budget: snap.budget, projection: snap.projection,
        diagnostics: snap.diagnostics.map((d) => ({ title: d.title, detail: d.detail })) };
    case 'get_campaign': {
      const c = pickCampaign(snap, args.campaign);
      if (!c) return { error: `No campaign matches "${args.campaign}". Campaigns: ${snap.campaigns.map((x) => `${x.id} ${x.name}`).join(', ')}` };
      return { as_of: asOf, campaign: slim(c), share_of_total_spend_pct: pct(c.spend_inr, snap.totals.spend_inr) };
    }
    case 'compare_campaigns': {
      const metric = args.metric || 'cost_per_visitor';
      const rows = snap.campaigns.map((c) => ({ id: c.id, name: c.name, value: c[metric] ?? null, spend_inr: c.spend_inr, registered: c.registered, visitors: c.visitors, verdict: c.verdict }));
      if (rows.every((r) => r.value === null)) return { error: `Unknown or empty metric "${metric}"` };
      rows.sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity));
      return { as_of: asOf, metric, sorted_ascending: rows, blended: snap.totals[metric] ?? null };
    }
    case 'get_trend': {
      const start = args.start_date || data.event.history_start;
      const end = args.end_date || asOf;
      const c = args.campaign ? pickCampaign(snap, args.campaign) : null;
      if (args.campaign && !c) return { error: `No campaign matches "${args.campaign}"` };
      const idx = indexData(data);
      const rows = idx.daily.filter((r) => r.date >= start && r.date <= end && (!c || r.cid === c.id));
      const byDate = {};
      for (const r of rows) {
        const d = (byDate[r.date] ||= { date: r.date, impressions: 0, clicks: 0, sessions: 0, form_starts: 0, spend: 0 });
        d.impressions += r.impressions; d.clicks += r.clicks; d.sessions += r.sessions; d.form_starts += r.regStarts; d.spend += r.spend;
      }
      const regs = idx.regs.filter((r) => idx.isExternal(r.pid) && r.t.slice(0, 10) >= start && r.t.slice(0, 10) <= end && (!c || r.cid === c.id));
      const days = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
      const sum = (k) => days.reduce((s, x) => s + x[k], 0);
      const weekly = {};
      for (const d of days) {
        const wk = d.date.slice(0, 8) + String(Math.min(4, Math.floor((+d.date.slice(8) - 1) / 7) + 1));
        const w = (weekly[wk] ||= { period: wk.replace(/-(\d)$/, ' week $1'), clicks: 0, spend: 0 });
        w.clicks += d.clicks; w.spend += d.spend;
      }
      return { campaign: c ? c.name : 'all campaigns', start_date: start, end_date: end, active_days: days.length,
        totals: { impressions: sum('impressions'), clicks: sum('clicks'), sessions: sum('sessions'), form_starts: sum('form_starts'), spend_inr: sum('spend'), registrations_created: regs.length },
        avg_clicks_per_active_day: div(sum('clicks'), days.length, 1), by_period: Object.values(weekly),
        note: 'Manual adjustments are not included in trend rows; they appear in snapshot totals.' };
    }
    case 'get_registration_status': {
      const c = args.campaign ? pickCampaign(snap, args.campaign) : null;
      const src = c || snap.totals;
      return { as_of: asOf, scope: c ? c.name : 'all campaigns', registered: src.registered,
        interested: src.interested, confirmed: src.confirmed, cancelled: src.cancelled, waitlisted: src.waitlisted,
        visitors: src.visitors, note: 'Status is the latest history version at or before the date.' };
    }
    case 'get_engagement':
      return { as_of: asOf, identified_interactions_by_type: snap.engagement,
        by_campaign: snap.campaigns.map((c) => ({ name: c.name, engaged_people: c.engaged, opted_out_people: c.opted_out })),
        caution: 'Email opens/clicks are observational and do not prove incremental attendance.' };
    case 'get_targets':
      return { as_of: asOf, active: snap.target, all_versions: state.targets };
    case 'list_tasks': {
      let t = state.tasks || [];
      if (args.status) t = t.filter((x) => x.status === args.status);
      if (args.owner) t = t.filter((x) => x.owner.toLowerCase().includes(String(args.owner).toLowerCase()));
      return { count: t.length, tasks: t };
    }
    case 'get_data_quality':
      return snap.data_quality;
    case 'data_limits':
      return DATA_LIMITS;
    case 'calculate': {
      const expr = String(args.expression || '');
      if (!/^[\d\s+\-*/().%]+$/.test(expr)) return { error: 'Only numbers and + - * / ( ) % are allowed' };
      try { return { expression: expr, result: round(Function(`"use strict";return (${expr})`)(), 4) }; }
      catch { return { error: 'Could not evaluate expression' }; }
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

// ---- Apply a confirmed action to the state (browser side) ----------------------
export function applyAction(state, action, today) {
  const s = structuredClone(state);
  const p = action.payload || {};
  const logIt = (msg) => s.log.unshift({ at: new Date().toISOString(), by: action.by || 'user', msg });
  const camp = p.campaign_id ? s.campaigns.find((c) => c.id === p.campaign_id) : null;
  switch (action.type) {
    case 'create_task': {
      const task = {
        id: `T${Date.now().toString(36)}`, title: p.title || 'Untitled task', campaign_id: p.campaign_id || null,
        owner: p.owner || 'Unassigned', priority: p.priority || 'medium', status: 'todo',
        due_date: p.due_date || today, notes: p.notes || ''
      };
      s.tasks.unshift(task); logIt(`Task created: ${task.title}`); break;
    }
    case 'update_task': {
      const t = s.tasks.find((x) => x.id === p.task_id);
      if (!t) throw new Error('Task not found');
      Object.assign(t, p.changes || {}); logIt(`Task updated: ${t.title}`); break;
    }
    case 'delete_task':
      s.tasks = s.tasks.filter((x) => x.id !== p.task_id); logIt(`Task deleted`); break;
    case 'set_campaign_status':
      if (!camp) throw new Error('Campaign not found');
      logIt(`${camp.name} status ${camp.status} → ${p.status}`); camp.status = p.status; break;
    case 'set_campaign_budget':
      if (!camp) throw new Error('Campaign not found');
      logIt(`${camp.name} budget ${camp.budget_inr ?? 'unset'} → ₹${p.budget_inr}`); camp.budget_inr = Number(p.budget_inr); break;
    case 'set_campaign_owner':
      if (!camp) throw new Error('Campaign not found');
      logIt(`${camp.name} owner ${camp.owner} → ${p.owner}`); camp.owner = p.owner; break;
    case 'add_campaign': {
      const n = s.campaigns.length + 1;
      const id = `C${String(n).padStart(2, '0')}`;
      s.campaigns.push({ id, name: p.name, channel: p.channel || 'new', owner: p.owner || 'Unassigned', status: 'active', budget_inr: p.budget_inr ? Number(p.budget_inr) : null, custom: true });
      logIt(`Campaign added: ${p.name} (${id})`); break;
    }
    case 'add_adjustment':
      if (!s.campaigns.find((c) => c.id === p.campaign_id)) throw new Error('Campaign not found');
      s.adjustments.push({ id: `A${Date.now().toString(36)}`, campaign_id: p.campaign_id, date: p.date || today, field: p.field, amount: Number(p.amount), note: p.note || '' });
      logIt(`Adjustment: ${p.campaign_id} ${p.field} ${p.amount > 0 ? '+' : ''}${p.amount} on ${p.date || today}`); break;
    case 'delete_adjustment':
      s.adjustments = s.adjustments.filter((a) => a.id !== p.id); logIt('Adjustment removed'); break;
    case 'update_target': {
      const t = s.targets.find((x) => x.version === p.version);
      if (!t) throw new Error('Target version not found');
      Object.assign(t, p.changes || {}); logIt(`Target "${t.version}" updated`); break;
    }
    default:
      throw new Error(`Unknown action ${action.type}`);
  }
  s.log = s.log.slice(0, 200);
  return s;
}
