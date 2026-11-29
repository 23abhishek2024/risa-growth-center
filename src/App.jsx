import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3, Activity, CheckSquare, Sparkles, Send, Check, X, RotateCcw, Calendar, Database, Users,
  ClipboardCheck, BadgeCheck, IndianRupee, TrendingUp, AlertTriangle, AlertCircle, CheckCircle2, ShieldCheck,
  Plus, Trash2, Clock, Circle, ArrowUpDown, Wrench, Loader2, Target, History
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, Tooltip, CartesianGrid, LineChart, Line, Legend, ReferenceLine
} from 'recharts';
import { computeSnapshot, defaultState, applyAction, findClickShift, indexData } from './engine.js';
import { loadState, saveState, storageMode } from './store.js';

const fmt = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('en-IN'));
const inr = (n) => (n === null || n === undefined ? '—' : `₹${fmt(n)}`);
const LINE_COLORS = ['#f43f5e', '#10b981', '#38bdf8', '#f59e0b', '#a78bfa', '#94a3b8', '#e879f9'];
const tooltipStyle = { backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12, color: '#f8fafc' };

function verdictStyle(v = '') {
  if (v === 'SCALE') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
  if (v.includes('STOP')) return 'bg-rose-500/15 text-rose-300 border-rose-500/35';
  if (v === 'CHANGE') return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
  return 'bg-sky-500/15 text-sky-300 border-sky-500/35';
}

// Minimal safe markdown: **bold**, bullet lines, headings. No HTML injection.
function RichText({ text }) {
  const lines = String(text || '').split('\n');
  const inline = (s, k) => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={`${k}-${i}`} className="text-white">{part.slice(2, -2)}</strong> : <React.Fragment key={`${k}-${i}`}>{part}</React.Fragment>);
  return (
    <div className="space-y-1">
      {lines.map((l, i) => {
        const t = l.trim();
        if (!t) return <div key={i} className="h-1" />;
        if (/^#{1,4}\s/.test(t)) return <div key={i} className="font-semibold text-indigo-300 mt-1">{inline(t.replace(/^#+\s/, ''), i)}</div>;
        if (/^[-*•]\s/.test(t)) return <div key={i} className="pl-3 relative"><span className="absolute left-0 text-slate-500">•</span>{inline(t.replace(/^[-*•]\s/, ''), i)}</div>;
        return <div key={i}>{inline(t, i)}</div>;
      })}
    </div>
  );
}

// ============================================================================
// KPI STRIP
// ============================================================================
function KpiStrip({ snap }) {
  const { totals, target, budget, projection, as_of } = snap;
  const pc = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
  const preEvent = as_of < '2025-04-12';
  const cards = [
    { label: 'Identified External People', value: fmt(totals.identified), goal: `Goal ${fmt(target.identified_goal)}`, progress: pc(totals.identified, target.identified_goal),
      sub: `${fmt(totals.identified - totals.identified_walk_in)} via campaigns + ${fmt(totals.identified_walk_in)} walk-ins`, icon: Users, accent: 'text-sky-400', bar: 'bg-sky-500' },
    { label: 'Registered External People', value: fmt(totals.registered), goal: `Goal ${fmt(target.registration_goal)}`, progress: pc(totals.registered, target.registration_goal),
      sub: `${fmt(totals.confirmed)} confirmed · ${fmt(totals.cancelled)} cancelled · ${fmt(totals.waitlisted)} waitlisted`, icon: ClipboardCheck, accent: 'text-indigo-400', bar: 'bg-indigo-500' },
    { label: 'Verified External Visitors', value: fmt(totals.visitors), goal: `Goal ${fmt(target.visitor_goal)}`, progress: pc(totals.visitors, target.visitor_goal),
      sub: preEvent ? 'Event is on 12–13 Apr (no visitors yet)' : `${fmt(totals.visitors - totals.visitors_walk_in)} registered + ${fmt(totals.visitors_walk_in)} walk-ins`, icon: BadgeCheck, accent: 'text-emerald-400', bar: 'bg-emerald-500' },
    { label: 'Net Marketing Spend', value: inr(budget.spent_inr), goal: `Budget ${inr(budget.approved_inr)}`, progress: pc(budget.spent_inr, budget.approved_inr),
      sub: `Credits ${inr(totals.credits_inr)} · ${inr(totals.cost_per_reg)}/registration`, icon: IndianRupee, accent: 'text-amber-400', bar: budget.used_pct > 100 ? 'bg-rose-500' : 'bg-amber-500' }
  ];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{c.label}</span>
                <Icon className={`w-4 h-4 ${c.accent}`} />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold text-white tracking-tight">{c.value}</span>
                <span className="text-[11px] text-slate-400 whitespace-nowrap">{c.goal}</span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full mt-3 overflow-hidden">
                <div className={`h-full ${c.bar} rounded-full transition-all`} style={{ width: `${c.progress}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 gap-2">
                <span className="truncate" title={c.sub}>{c.sub}</span>
                <span className="font-semibold text-slate-200 shrink-0">{c.progress}%</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bg-slate-900/70 border border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          <TrendingUp className="w-4 h-4 text-indigo-400 shrink-0" />
          <span>Active plan: <strong className="text-white">{target.version}</strong> (from {target.effective_at}) · Snapshot: <strong className="text-indigo-300">end of {as_of} IST</strong></span>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-slate-300">
          <span>Cost/visitor: <strong className="text-white">{totals.cost_per_visitor ? inr(totals.cost_per_visitor) : 'pre-event'}</strong></span>
          <span title={projection.basis}>
            {projection.basis === 'actual' ? 'Final visitors' : 'Projected visitors'}:{' '}
            <strong className="text-emerald-400">{projection.visitors === null ? 'event in progress' : fmt(projection.visitors)}</strong>
            {projection.basis !== 'actual' && projection.visitors !== null && <span className="text-slate-500"> (assumption)</span>}
          </span>
          <span className={budget.remaining_inr < 0 ? 'text-rose-300' : ''}>Budget left: <strong>{inr(budget.remaining_inr)}</strong></span>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// FUNNEL & TRENDS
// ============================================================================
function FunnelTab({ snap, data }) {
  const { totals, timeseries, data_quality, target, campaigns } = snap;
  const funnel = [
    { stage: 'Identified', count: totals.identified, color: '#38bdf8' },
    { stage: 'Registered', count: totals.registered, color: '#6366f1' },
    { stage: 'Confirmed (latest)', count: totals.confirmed, color: '#8b5cf6' },
    { stage: 'Verified visitors', count: totals.visitors, color: '#10b981' }
  ];
  const idx = indexData(data);
  // Lines: campaigns with the biggest detected click shift (computed, not hardcoded)
  const shifted = campaigns
    .map((c) => ({ c, s: findClickShift(idx, c.id, snap.as_of) }))
    .filter((x) => x.s)
    .sort((a, b) => Math.abs(b.s.change) - Math.abs(a.s.change))
    .slice(0, 3);
  const lineCampaigns = shifted.length ? shifted.map((x) => x.c) : campaigns.slice(0, 3);
  const chartRows = timeseries.map((t) => {
    const row = { date: t.date, cum: t.cum_registrations };
    for (const c of lineCampaigns) row[c.id] = t.by[c.id] || 0;
    return row;
  });
  const dq = data_quality;
  const dupTotal = Object.entries(dq.duplicates_removed).filter(([k]) => k.endsWith('_removed')).reduce((s, [, v]) => s + v, 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">External attendee funnel</h3>
            <p className="text-xs text-slate-400 mb-3">Distinct external people. Internal, staff and test records excluded.</p>
            <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-3 mb-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[['Impressions', totals.impressions], ['Clicks', totals.clicks], ['Landing sessions', totals.landing_sessions], ['Form starts', totals.form_starts]].map(([l, v]) => (
                  <div key={l}><div className="text-[10px] uppercase tracking-wider text-slate-500">{l}*</div><div className="text-sm font-bold text-slate-200">{fmt(v)}</div></div>
                ))}
              </div>
              <p className="mt-2 pt-2 border-t border-slate-800/80 text-[11px] text-amber-300/90">*Anonymous platform events, not unique people. Daily reach is never summed.</p>
            </div>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnel} layout="vertical" margin={{ top: 4, right: 30, left: 12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} />
                  <YAxis dataKey="stage" type="category" stroke="#e2e8f0" fontSize={11} width={120} />
                  <Tooltip cursor={{ fill: 'rgba(99,102,241,0.08)' }} contentStyle={tooltipStyle} formatter={(v) => [fmt(v), 'People']} />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={26}>{funnel.map((f) => <Cell key={f.stage} fill={f.color} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-[11px] mt-2">
              <div className="bg-slate-950 rounded-lg p-2"><div className="text-slate-500">Identified → registered</div><div className="font-bold text-white">{totals.identified_to_reg_pct ?? '—'}%</div></div>
              <div className="bg-slate-950 rounded-lg p-2"><div className="text-slate-500">Registered → visited</div><div className="font-bold text-white">{totals.reg_to_visit_pct ?? '—'}%</div></div>
              <div className="bg-slate-950 rounded-lg p-2"><div className="text-slate-500">Cost / visitor</div><div className="font-bold text-white">{inr(totals.cost_per_visitor)}</div></div>
            </div>
          </div>
          <div className="mt-4 flex items-start gap-2.5 text-[11px] text-slate-300 bg-emerald-950/20 border border-emerald-500/30 rounded-lg p-3">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-emerald-300">Data cleaning (computed from source):</strong> removed {dupTotal} repeated import rows
              ({Object.entries(dq.duplicates_removed).filter(([k, v]) => k.endsWith('_removed') && v > 0).map(([k, v]) => `${v} ${k.replace('_duplicates_removed', '')}`).join(', ')});
              excluded {Object.entries(dq.excluded_people_types).map(([k, v]) => `${v} ${k}`).join(', ')} people;
              check-ins not counted: {dq.checkins_not_counted.denied} denied, {dq.checkins_not_counted.pending || 0} pending, {dq.checkins_not_counted.unverified} unverified, {dq.checkins_not_counted.non_external} non-external.
            </div>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-white">Daily clicks: campaigns with the biggest level shift</h3>
          <p className="text-xs text-slate-400 mb-3">{shifted.length ? shifted.map((x) => `${x.c.name} ${x.s.change > 0 ? '+' : ''}${Math.round(x.s.change)}% from ${x.s.date.slice(5)}`).join(' · ') : 'No campaign has a shift of 30% or more yet.'}</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartRows} margin={{ top: 10, right: 16, left: -8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={10} tickFormatter={(v) => v.slice(5)} minTickGap={16} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {shifted.map((x, i) => <ReferenceLine key={x.c.id} x={x.s.date} stroke={LINE_COLORS[i]} strokeDasharray="4 4" />)}
                {lineCampaigns.map((c, i) => <Line key={c.id} type="monotone" dataKey={c.id} name={c.name} stroke={LINE_COLORS[i]} strokeWidth={2} dot={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-semibold text-white">Cumulative registrations vs goal</h3>
        <p className="text-xs text-slate-400 mb-3">Each external person counted once, on their first registration date. Goal line = active plan ({fmt(target.registration_goal)}).</p>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartRows} margin={{ top: 10, right: 16, left: -4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" stroke="#94a3b8" fontSize={10} tickFormatter={(v) => v.slice(5)} minTickGap={16} />
              <YAxis stroke="#94a3b8" fontSize={11} />
              <Tooltip contentStyle={tooltipStyle} />
              <ReferenceLine y={target.registration_goal} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'Goal', fill: '#f59e0b', fontSize: 10, position: 'insideTopLeft' }} />
              <Line type="monotone" dataKey="cum" name="Cumulative registrations" stroke="#6366f1" strokeWidth={2.2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// DIAGNOSTICS
// ============================================================================
function DiagnosticsTab({ snap, onAsk }) {
  const [sortField, setSortField] = useState('cost_per_visitor');
  const [sortDir, setSortDir] = useState('asc');
  const sorted = useMemo(() => [...snap.campaigns].sort((a, b) => {
    const av = a[sortField] ?? Infinity, bv = b[sortField] ?? Infinity;
    return sortDir === 'desc' ? bv - av : av - bv;
  }), [snap.campaigns, sortField, sortDir]);
  const toggle = (f) => { if (sortField === f) setSortDir((d) => (d === 'desc' ? 'asc' : 'desc')); else { setSortField(f); setSortDir('desc'); } };
  const cols = [
    ['spend_inr', 'Net spend'], ['identified', 'Identified'], ['registered', 'Registered'], ['identified_to_reg_pct', 'Id→Reg'],
    ['visitors', 'Visitors'], ['reg_to_visit_pct', 'Reg→Visit'], ['cost_per_reg', '₹/Reg'], ['cost_per_visitor', '₹/Visitor']
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {snap.diagnostics.length === 0 && <div className="text-xs text-slate-400">No issues detected for this date.</div>}
        {snap.diagnostics.map((d) => (
          <div key={d.id} className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${d.severity === 'critical' ? 'bg-rose-950/25 border-rose-500/35' : d.severity === 'positive' ? 'bg-emerald-950/25 border-emerald-500/35' : 'bg-amber-950/25 border-amber-500/35'}`}>
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                {d.severity === 'positive' ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertCircle className={`w-4 h-4 shrink-0 ${d.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'}`} />}
                <h4 className="text-sm font-semibold text-white">{d.title}</h4>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{d.detail}</p>
            </div>
            <button onClick={() => onAsk(d.prompt)} className="self-start inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-indigo-600/30 border border-indigo-500/40 text-xs font-medium text-indigo-300">
              <Sparkles className="w-3.5 h-3.5" /> Ask the AI analyst
            </button>
          </div>
        ))}
      </div>
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2"><TrendingUp className="w-4 h-4 text-indigo-400" /> Campaign leaderboard and verdicts</h3>
          <p className="text-xs text-slate-400">Verdict compares each campaign's cost per visitor (or per registration before the event) with the blended average: ≤80% → SCALE, ≥115% → CHANGE, ≥150% → STOP / CAP. Click a header to sort.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="px-4 py-3">Campaign</th><th className="px-3 py-3">Status</th>
                {cols.map(([k, l]) => (
                  <th key={k} onClick={() => toggle(k)} className="px-3 py-3 text-right cursor-pointer hover:text-white select-none">
                    <span className="inline-flex items-center gap-1 justify-end">{l}<ArrowUpDown className="w-3 h-3 opacity-60" /></span>
                  </th>
                ))}
                <th className="px-4 py-3">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {sorted.map((c) => (
                <tr key={c.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3"><div className="font-semibold text-white">{c.name}{c.manual_adjusted && <span className="ml-1 text-amber-400" title="Includes manual adjustments">*</span>}</div><div className="text-[11px] text-slate-400">{c.id} · {c.owner}</div></td>
                  <td className="px-3 py-3"><span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 capitalize text-[11px]">{c.status}</span></td>
                  <td className="px-3 py-3 text-right font-mono text-slate-100">{inr(c.spend_inr)}{c.credits_inr < 0 && <div className="text-[10px] text-emerald-400">credit {inr(c.credits_inr)}</div>}</td>
                  <td className="px-3 py-3 text-right text-slate-200">{fmt(c.identified)}</td>
                  <td className="px-3 py-3 text-right font-semibold text-white">{fmt(c.registered)}</td>
                  <td className="px-3 py-3 text-right text-slate-200">{c.identified_to_reg_pct ?? '—'}%</td>
                  <td className="px-3 py-3 text-right text-emerald-300">{fmt(c.visitors)}</td>
                  <td className="px-3 py-3 text-right text-slate-200">{c.reg_to_visit_pct ?? '—'}%</td>
                  <td className="px-3 py-3 text-right font-mono">{inr(c.cost_per_reg)}</td>
                  <td className="px-3 py-3 text-right font-mono font-semibold text-slate-100">{inr(c.cost_per_visitor)}</td>
                  <td className="px-4 py-3"><span title={c.verdict_reason} className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${verdictStyle(c.verdict)}`}>{c.verdict}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// CAMPAIGNS & TASKS (all edits go through dispatch → saved)
// ============================================================================
const input = 'bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none';

function ExecutionTab({ snap, state, dispatch, asOf }) {
  const t = snap.target;
  const [targetForm, setTargetForm] = useState({ budget_inr: t.budget_inr, visitor_goal: t.visitor_goal, registration_goal: t.registration_goal });
  useEffect(() => setTargetForm({ budget_inr: t.budget_inr, visitor_goal: t.visitor_goal, registration_goal: t.registration_goal }), [t.version, t.budget_inr, t.visitor_goal, t.registration_goal]);
  const [adj, setAdj] = useState({ campaign_id: 'C01', field: 'spend', amount: 5000, date: asOf, note: '' });
  useEffect(() => setAdj((a) => ({ ...a, date: asOf })), [asOf]);
  const [camp, setCamp] = useState({ name: '', channel: '', owner: '', budget_inr: '' });
  const [task, setTask] = useState({ title: '', campaign_id: '', owner: '', priority: 'high', due_date: asOf, notes: '' });
  const nextStatus = { todo: 'in_progress', in_progress: 'done', done: 'todo' };

  return (
    <div className="space-y-5">
      <form onSubmit={(e) => { e.preventDefault(); dispatch({ type: 'update_target', payload: { version: t.version, changes: { budget_inr: Number(targetForm.budget_inr), visitor_goal: Number(targetForm.visitor_goal), registration_goal: Number(targetForm.registration_goal) } } }); }}
        className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-end gap-4">
        <div className="flex items-center gap-2 text-indigo-300 font-semibold text-xs pb-2"><Target className="w-4 h-4" /> Edit "{t.version}"</div>
        {[['budget_inr', 'Approved budget (₹)'], ['registration_goal', 'Registration goal'], ['visitor_goal', 'Visitor goal']].map(([k, l]) => (
          <div key={k}><label className="block text-[11px] text-slate-400 mb-1">{l}</label>
            <input type="number" min="0" value={targetForm[k]} onChange={(e) => setTargetForm({ ...targetForm, [k]: e.target.value })} className={`${input} w-36`} /></div>
        ))}
        <button className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white">Save target</button>
      </form>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div><h3 className="text-sm font-semibold text-white">Campaigns</h3><p className="text-xs text-slate-400">Status, owner and budget changes are saved and feed the dashboard and AI.</p></div>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {snap.campaigns.map((c) => (
              <div key={c.id} className="bg-slate-950/80 border border-slate-800 rounded-lg p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-white">{c.name} <span className="text-slate-500">({c.id})</span></div>
                  <select value={c.status} onChange={(e) => dispatch({ type: 'set_campaign_status', payload: { campaign_id: c.id, status: e.target.value } })} className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200">
                    {['active', 'scaling', 'capped', 'paused'].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="text-[11px] text-slate-400">Spend {inr(c.spend_inr)}{c.budget_inr ? ` of ${inr(c.budget_inr)} (${c.budget_used_pct}%)` : ''} · {fmt(c.registered)} regs · {fmt(c.visitors)} visitors · {inr(c.cost_per_visitor)}/visitor</div>
                <div className="flex flex-wrap gap-2">
                  <InlineEdit label="Owner" value={c.owner} onSave={(v) => dispatch({ type: 'set_campaign_owner', payload: { campaign_id: c.id, owner: v } })} />
                  <InlineEdit label="Budget ₹" type="number" value={c.budget_inr ?? ''} onSave={(v) => dispatch({ type: 'set_campaign_budget', payload: { campaign_id: c.id, budget_inr: Number(v) } })} />
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); dispatch({ type: 'add_adjustment', payload: { ...adj, amount: Number(adj.amount) } }); }} className="pt-3 border-t border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-indigo-300">Post a data update (new spend, clicks, registrations or visitors)</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select value={adj.campaign_id} onChange={(e) => setAdj({ ...adj, campaign_id: e.target.value })} className={input}>{state.campaigns.map((c) => <option key={c.id} value={c.id}>{c.id} {c.name}</option>)}</select>
              <select value={adj.field} onChange={(e) => setAdj({ ...adj, field: e.target.value })} className={input}>{['spend', 'clicks', 'impressions', 'registrations', 'visitors'].map((f) => <option key={f}>{f}</option>)}</select>
              <input type="number" value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} className={input} placeholder="+/- amount" />
              <input type="date" min="2025-01-15" max="2025-04-20" value={adj.date} onChange={(e) => setAdj({ ...adj, date: e.target.value })} className={input} />
            </div>
            <input value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} className={`${input} w-full`} placeholder="Note (e.g. vendor invoice, offline registrations)" />
            <button className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white">Post update</button>
            {state.adjustments.length > 0 && (
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {state.adjustments.map((a) => (
                  <div key={a.id} className="flex items-center justify-between text-[11px] text-slate-300 bg-slate-950 rounded px-2 py-1">
                    <span>{a.date} · {a.campaign_id} · {a.field} {a.amount > 0 ? '+' : ''}{fmt(a.amount)} {a.note && `· ${a.note}`}</span>
                    <button type="button" onClick={() => dispatch({ type: 'delete_adjustment', payload: { id: a.id } })} className="text-slate-500 hover:text-rose-400"><Trash2 className="w-3 h-3" /></button>
                  </div>
                ))}
              </div>
            )}
          </form>

          <form onSubmit={(e) => { e.preventDefault(); if (!camp.name.trim()) return; dispatch({ type: 'add_campaign', payload: camp }); setCamp({ name: '', channel: '', owner: '', budget_inr: '' }); }} className="pt-3 border-t border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-indigo-300">Add a new campaign</div>
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Name" value={camp.name} onChange={(e) => setCamp({ ...camp, name: e.target.value })} className={input} />
              <input placeholder="Channel" value={camp.channel} onChange={(e) => setCamp({ ...camp, channel: e.target.value })} className={input} />
              <input placeholder="Owner" value={camp.owner} onChange={(e) => setCamp({ ...camp, owner: e.target.value })} className={input} />
              <input type="number" placeholder="Budget ₹" value={camp.budget_inr} onChange={(e) => setCamp({ ...camp, budget_inr: e.target.value })} className={input} />
            </div>
            <button className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white flex items-center justify-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Add campaign</button>
          </form>
        </div>

        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div><h3 className="text-sm font-semibold text-white">Tasks ({state.tasks.length})</h3><p className="text-xs text-slate-400">Click the icon to move: to do → in progress → done.</p></div>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {state.tasks.length === 0 && <div className="text-xs text-slate-500">No tasks yet. Add one below or ask the AI analyst to propose one.</div>}
              {state.tasks.map((tk) => (
                <div key={tk.id} className="bg-slate-950/80 border border-slate-800 rounded-lg p-3 flex items-start gap-2.5 text-xs">
                  <button onClick={() => dispatch({ type: 'update_task', payload: { task_id: tk.id, changes: { status: nextStatus[tk.status] } } })} className="mt-0.5 shrink-0" title="Change status">
                    {tk.status === 'done' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : tk.status === 'in_progress' ? <Clock className="w-4 h-4 text-amber-400" /> : <Circle className="w-4 h-4 text-slate-500" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={`font-medium ${tk.status === 'done' ? 'line-through text-slate-500' : 'text-white'}`}>{tk.title}</div>
                    <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-1.5">
                      <span>{tk.owner}</span><span>· due {tk.due_date}</span>{tk.campaign_id && <span className="px-1.5 rounded bg-slate-800">{tk.campaign_id}</span>}
                      <span className={`px-1.5 rounded text-[10px] font-bold uppercase ${tk.priority === 'high' ? 'bg-rose-500/20 text-rose-300' : tk.priority === 'medium' ? 'bg-amber-500/20 text-amber-300' : 'bg-slate-800 text-slate-400'}`}>{tk.priority}</span>
                      <span className="text-slate-500">{tk.status.replace('_', ' ')}</span>
                    </div>
                    {tk.notes && <p className="text-[11px] text-slate-500 mt-1">{tk.notes}</p>}
                  </div>
                  <button onClick={() => dispatch({ type: 'delete_task', payload: { task_id: tk.id } })} className="text-slate-500 hover:text-rose-400 p-1"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); if (!task.title.trim()) return; dispatch({ type: 'create_task', payload: task }); setTask({ ...task, title: '', notes: '' }); }} className="pt-3 border-t border-slate-800 space-y-2">
              <input required placeholder="Task title" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} className={`${input} w-full`} />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input placeholder="Owner" value={task.owner} onChange={(e) => setTask({ ...task, owner: e.target.value })} className={input} />
                <select value={task.campaign_id} onChange={(e) => setTask({ ...task, campaign_id: e.target.value })} className={input}><option value="">No campaign</option>{state.campaigns.map((c) => <option key={c.id} value={c.id}>{c.id}</option>)}</select>
                <select value={task.priority} onChange={(e) => setTask({ ...task, priority: e.target.value })} className={input}>{['high', 'medium', 'low'].map((p) => <option key={p}>{p}</option>)}</select>
                <input type="date" value={task.due_date} onChange={(e) => setTask({ ...task, due_date: e.target.value })} className={input} />
              </div>
              <button className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white flex items-center justify-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Create task</button>
            </form>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-2"><History className="w-4 h-4 text-indigo-400" /> Change log</h3>
            <div className="space-y-1 max-h-40 overflow-y-auto text-[11px]">
              {state.log.length === 0 && <div className="text-slate-500">No changes yet.</div>}
              {state.log.map((l, i) => <div key={i} className="text-slate-300"><span className="text-slate-500">{new Date(l.at).toLocaleString('en-IN')} · {l.by}</span> — {l.msg}</div>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function InlineEdit({ label, value, onSave, type = 'text' }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (String(v) !== String(value) && String(v).trim() !== '') onSave(v); }} className="flex items-center gap-1">
      <span className="text-[10px] text-slate-500">{label}</span>
      <input type={type} value={v} onChange={(e) => setV(e.target.value)} className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-white w-28" />
      {String(v) !== String(value) && <button className="text-emerald-400"><Check className="w-3.5 h-3.5" /></button>}
    </form>
  );
}

// ============================================================================
// AI ANALYST PANEL
// ============================================================================
const QUICK_PROMPTS = [
  ['Best & worst channels', 'Which campaigns have the best and worst cost per verified visitor? Show the numbers.'],
  ['Why are we short?', 'Why did we miss the visitor goal and where is the biggest drop-off in the funnel?'],
  ['Paid Social drop', 'What happened to Paid Social clicks, and what should we do with its budget?'],
  ['Create a task', 'Create a high-priority task to scale the most efficient campaign, assigned to its owner.'],
  ['Data limit test', 'Which gender attended more, and did nurture emails cause higher attendance?']
];

function AiPanel({ state, asOf, dispatch, externalPrompt, clearExternal }) {
  const [messages, setMessages] = useState([{ id: 'w', role: 'assistant', content: 'Hi! I am the **AI Growth Analyst**. I answer from the live data and your saved changes, using tools (funnel, campaign comparison, trends, tasks, calculator). I can stage changes for you to confirm, and I will tell you when the data cannot answer a question.' }]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const bottom = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, loading]);

  const send = async (text) => {
    const q = text.trim();
    if (!q || loading) return;
    const next = [...messages, { id: `u${Date.now()}`, role: 'user', content: q }];
    setMessages(next); setInputText(''); setLoading(true);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ as_of: asOf, state: stateRef.current, messages: next.filter((m) => m.id !== 'w').map((m) => ({ role: m.role, content: m.content })) })
      });
      const out = await res.json().catch(() => ({ error: `Server returned ${res.status}` }));
      if (!res.ok || out.error) throw new Error(out.error || `Server returned ${res.status}`);
      setMessages((p) => [...p, { id: `a${Date.now()}`, role: 'assistant', content: out.reply, tools: out.tools_used, actions: out.actions, model: out.model }]);
    } catch (e) {
      setMessages((p) => [...p, { id: `e${Date.now()}`, role: 'assistant', error: true, content: `AI analyst unavailable: ${e.message}` }]);
    } finally { setLoading(false); }
  };

  useEffect(() => { if (externalPrompt) { send(externalPrompt); clearExternal(); } }, [externalPrompt]);

  const resolve = (msgId, action, ok) => {
    let status = ok ? 'confirmed' : 'rejected';
    if (ok) {
      try { dispatch({ ...action, by: 'AI analyst (confirmed by user)' }); }
      catch (e) { status = `failed: ${e.message}`; }
    }
    setMessages((p) => p.map((m) => (m.id === msgId ? { ...m, actions: m.actions.map((a) => (a.id === action.id ? { ...a, status } : a)) } : m)));
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl flex flex-col h-[calc(100vh-110px)] min-h-[560px]">
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center"><Sparkles className="w-4 h-4 text-indigo-400" /></div>
          <div><div className="text-sm font-semibold text-white leading-tight">AI Growth Analyst</div><div className="text-[10px] text-slate-400">Tool-based · answers from live data · changes need your confirm</div></div>
        </div>
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/35">{asOf}</span>
      </div>
      <div className="px-3 py-2 border-b border-slate-800/80 flex flex-wrap gap-1.5 bg-slate-950/40">
        {QUICK_PROMPTS.map(([l, t]) => (
          <button key={l} onClick={() => send(t)} disabled={loading} className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-slate-800/90 hover:bg-indigo-600/30 text-slate-200 border border-slate-700 disabled:opacity-50">{l}</button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div className={`max-w-[94%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${m.role === 'user' ? 'bg-indigo-600 text-white' : m.error ? 'bg-rose-950/40 border border-rose-500/40 text-rose-200' : 'bg-slate-950 border border-slate-800 text-slate-200'}`}>
              {m.tools?.length > 0 && (
                <div className="flex flex-wrap gap-1 mb-2 pb-1.5 border-b border-slate-800">
                  {[...new Set(m.tools)].map((t) => <span key={t} className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-indigo-300 border border-slate-700"><Wrench className="w-2.5 h-2.5" /> {t}</span>)}
                </div>
              )}
              {m.role === 'user' ? m.content : <RichText text={m.content} />}
              {m.actions?.map((a) => (
                <div key={a.id} className="mt-3 rounded-lg bg-slate-900 border border-indigo-500/45 p-3">
                  <div className="text-[10px] uppercase tracking-wider font-bold text-indigo-300 mb-1">Proposed change · needs your approval</div>
                  <div className="text-xs font-medium text-white mb-1">{a.summary}</div>
                  <div className="text-[10px] text-slate-500 mb-2 font-mono break-all">{a.type} {JSON.stringify(a.payload)}</div>
                  {a.status === 'pending' ? (
                    <div className="flex gap-2">
                      <button onClick={() => resolve(m.id, a, true)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"><Check className="w-3.5 h-3.5" /> Confirm</button>
                      <button onClick={() => resolve(m.id, a, false)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"><X className="w-3.5 h-3.5" /> Reject</button>
                    </div>
                  ) : (
                    <div className={`text-[11px] font-semibold ${a.status === 'confirmed' ? 'text-emerald-400' : 'text-rose-400'}`}>{a.status === 'confirmed' ? '✓ Saved — dashboard updated' : a.status === 'rejected' ? 'Rejected — nothing changed' : a.status}</div>
                  )}
                </div>
              ))}
              {m.model && <div className="mt-2 pt-1 text-[10px] text-slate-500 text-right">{m.model}</div>}
            </div>
          </div>
        ))}
        {loading && <div className="flex items-center gap-2 text-xs text-slate-400 px-1"><Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" /> Analysing live data…</div>}
        <div ref={bottom} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(inputText); }} className="p-3 border-t border-slate-800 flex gap-2 bg-slate-950/40">
        <input value={inputText} onChange={(e) => setInputText(e.target.value)} placeholder="Ask about funnel, channels, budget, tasks…" className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500" />
        <button type="submit" disabled={loading || !inputText.trim()} className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white"><Send className="w-4 h-4" /></button>
      </form>
    </div>
  );
}

// ============================================================================
// APP
// ============================================================================
export default function App() {
  const [data, setData] = useState(null);
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [saveStatus, setSaveStatus] = useState('saved');
  const [asOf, setAsOf] = useState('2025-04-20');
  const [tab, setTab] = useState('overview');
  const [externalPrompt, setExternalPrompt] = useState(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const d = await (await fetch('/data.json')).json();
        let s = null;
        try { s = await loadState(); } catch (e) { setLoadError(e.message); }
        setData(d);
        setState(s && s.campaigns ? s : defaultState(d));
      } catch (e) { setLoadError(`Could not load data: ${e.message}`); }
    })();
  }, []);

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 3000); };

  const persist = async (next) => {
    setState(next); setSaveStatus('saving');
    try { await saveState(next); setSaveStatus('saved'); }
    catch (e) { setSaveStatus('error'); showToast(e.message); }
  };

  const dispatch = (action) => {
    const next = applyAction(state, action, asOf); // throws on invalid action
    persist(next);
    showToast(next.log[0]?.msg || 'Saved');
  };

  const snap = useMemo(() => (data && state ? computeSnapshot(data, state, asOf) : null), [data, state, asOf]);

  if (!snap) return <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm gap-2">{loadError ? <span className="text-rose-300">{loadError}</span> : <><Loader2 className="w-4 h-4 animate-spin" /> Loading CampusFest data…</>}</div>;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 bg-slate-950/95 backdrop-blur border-b border-slate-800 px-4 sm:px-6 py-3">
        <div className="max-w-[1620px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center font-extrabold text-sm text-white">CF</div>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-white leading-tight">CampusFest Growth Center <span className="text-indigo-400 font-semibold">· Attendee Growth</span></h1>
              <p className="text-[11px] text-slate-400">Abhishek Kumar · RISA Labs Growth APM assignment · source: CampusFest 2025 attendee dataset (fictional)</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {[['2025-03-14', 'Mar 14 (pre-revision)'], ['2025-04-11', 'Apr 11 (eve of fest)'], ['2025-04-20', 'Apr 20 (final)']].map(([d, l]) => (
              <button key={d} onClick={() => setAsOf(d)} className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold ${asOf === d ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'}`}>{l}</button>
            ))}
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" />
              <input type="date" min="2025-01-15" max="2025-04-20" value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} className="bg-transparent text-white text-xs focus:outline-none [color-scheme:dark]" />
            </div>
            <button onClick={() => { if (window.confirm('Reset all saved changes (tasks, edits, adjustments) to the original dataset?')) { persist(defaultState(data)); showToast('Reset to original dataset'); } }} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200">
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" /> Reset
            </button>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-[10px] text-slate-300" title={storageMode}>
              <Database className={`w-3 h-3 ${saveStatus === 'error' ? 'text-rose-400' : saveStatus === 'saving' ? 'text-amber-400' : 'text-emerald-400'}`} />
              {saveStatus === 'saving' ? 'Saving…' : saveStatus === 'error' ? 'Save failed' : 'Saved'} · {storageMode.split(' (')[0]}
            </span>
          </div>
        </div>
        {loadError && <div className="max-w-[1620px] mx-auto mt-2 text-[11px] text-amber-300 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> {loadError}</div>}
      </header>

      {toast && <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold shadow-xl flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> {toast}</div>}

      <main className="max-w-[1620px] mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-8 space-y-5">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
            {[['overview', 'Funnel & Trends', BarChart3], ['diagnostics', 'Diagnostics & Verdicts', Activity], ['execution', 'Campaigns & Tasks', CheckSquare]].map(([id, label, Icon]) => (
              <button key={id} onClick={() => setTab(id)} className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${tab === id ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'}`}>
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>
          <KpiStrip snap={snap} />
          {tab === 'overview' && <FunnelTab snap={snap} data={data} />}
          {tab === 'diagnostics' && <DiagnosticsTab snap={snap} onAsk={setExternalPrompt} />}
          {tab === 'execution' && <ExecutionTab snap={snap} state={state} dispatch={(a) => { try { dispatch(a); } catch (e) { showToast(e.message); } }} asOf={asOf} />}
        </section>
        <aside className="lg:col-span-4">
          <div className="sticky top-20">
            <AiPanel state={state} asOf={asOf} dispatch={dispatch} externalPrompt={externalPrompt} clearExternal={() => setExternalPrompt(null)} />
          </div>
        </aside>
      </main>
    </div>
  );
}
