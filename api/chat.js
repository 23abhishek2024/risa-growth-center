// Vercel serverless function: AI Growth Analyst.
// Gemini decides which tools to call; the tools compute answers from the real
// dataset + the team's saved state. The Gemini key never reaches the browser.
import fs from 'fs';
import path from 'path';
import { runTool, DATA_LIMITS } from '../src/engine.js';

let DATA = null;
const loadData = () => (DATA ||= JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public', 'data.json'), 'utf8')));

const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
const ACTION_TYPES = ['create_task', 'update_task', 'set_campaign_status', 'set_campaign_budget', 'set_campaign_owner', 'add_adjustment', 'add_campaign', 'update_target'];

const asOfParam = { as_of: { type: 'string', description: 'Snapshot date YYYY-MM-DD (end of day IST). Omit to use the date selected in the app.' } };
const campaignParam = { campaign: { type: 'string', description: 'Campaign id (e.g. C02) or name (e.g. Paid Social)' } };
const TOOLS = [
  { name: 'get_overview', description: 'Funnel totals vs the active target, budget used, projection and current diagnostics.', parameters: { type: 'object', properties: { ...asOfParam } } },
  { name: 'get_campaign', description: 'All metrics for one campaign: activity, spend, identified, registered, statuses, visitors, conversion rates, unit costs, verdict.', parameters: { type: 'object', properties: { ...campaignParam, ...asOfParam }, required: ['campaign'] } },
  { name: 'compare_campaigns', description: 'Rank all campaigns by one metric, cheapest/lowest first. Metrics: cost_per_visitor, cost_per_reg, cost_per_identified, spend_inr, registered, visitors, identified, clicks, ctr_pct, identified_to_reg_pct, reg_to_visit_pct, identified_to_visit_pct, cancelled, opted_out.', parameters: { type: 'object', properties: { metric: { type: 'string' }, ...asOfParam }, required: ['metric'] } },
  { name: 'get_trend', description: 'Daily activity totals for a date range (one campaign or all): impressions, clicks, sessions, form starts, spend, registrations created, with weekly breakdown.', parameters: { type: 'object', properties: { ...campaignParam, start_date: { type: 'string' }, end_date: { type: 'string' } } } },
  { name: 'get_registration_status', description: 'Registration status breakdown (interested/confirmed/cancelled/waitlisted) and visitors, overall or for one campaign.', parameters: { type: 'object', properties: { ...campaignParam, ...asOfParam } } },
  { name: 'get_engagement', description: 'Identified interaction counts by type (page visits, brochure downloads, nurture emails, opt-outs) and per campaign.', parameters: { type: 'object', properties: { ...asOfParam } } },
  { name: 'get_targets', description: 'Active target and all target/budget versions.', parameters: { type: 'object', properties: { ...asOfParam } } },
  { name: 'list_tasks', description: 'List team tasks, optionally filtered by status (todo, in_progress, done) or owner.', parameters: { type: 'object', properties: { status: { type: 'string' }, owner: { type: 'string' } } } },
  { name: 'get_data_quality', description: 'How the data was cleaned: duplicates removed, excluded person types, check-ins not counted.', parameters: { type: 'object', properties: { ...asOfParam } } },
  { name: 'data_limits', description: 'What the dataset contains and does NOT contain. Call this before answering anything about demographics, revenue, causality, reasons, or fields you are unsure exist.', parameters: { type: 'object', properties: {} } },
  { name: 'calculate', description: 'Exact arithmetic. Use for every calculation you report (ratios, differences, what-if).', parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] } },
  {
    name: 'propose_action',
    description: 'Stage a change for the user to confirm in the UI. Nothing is saved until the user clicks Confirm. Types and payloads: create_task {title, owner, campaign_id?, priority (high|medium|low), due_date YYYY-MM-DD, notes}; update_task {task_id, changes}; set_campaign_status {campaign_id, status (active|scaling|capped|paused)}; set_campaign_budget {campaign_id, budget_inr}; set_campaign_owner {campaign_id, owner}; add_adjustment {campaign_id, field (spend|clicks|impressions|registrations|visitors), amount, date, note}; add_campaign {name, channel, owner, budget_inr}; update_target {version, changes}.',
    parameters: { type: 'object', properties: { type: { type: 'string', enum: ACTION_TYPES }, summary: { type: 'string', description: 'One line the user will read on the confirm card' }, payload: { type: 'object', properties: {
      title: { type: 'string' }, owner: { type: 'string' }, campaign_id: { type: 'string' }, priority: { type: 'string' }, due_date: { type: 'string' }, notes: { type: 'string' },
      task_id: { type: 'string' }, status: { type: 'string' }, budget_inr: { type: 'number' }, field: { type: 'string' }, amount: { type: 'number' }, date: { type: 'string' },
      note: { type: 'string' }, name: { type: 'string' }, channel: { type: 'string' }, version: { type: 'string' },
      changes: { type: 'object', properties: { status: { type: 'string' }, owner: { type: 'string' }, due_date: { type: 'string' }, priority: { type: 'string' }, title: { type: 'string' }, budget_inr: { type: 'number' }, visitor_goal: { type: 'number' }, registration_goal: { type: 'number' }, identified_goal: { type: 'number' } } }
    } } }, required: ['type', 'summary', 'payload'] }
  }
];

const systemPrompt = (asOf, state) => `You are the AI Growth Analyst inside the CampusFest Growth Center (attendee growth, CampusFest 2025, fictional dataset, 15 Jan–20 Apr 2025; event 12–13 Apr 2025).
The user has selected snapshot date ${asOf} (end of day IST). Campaigns: ${state.campaigns.map((c) => `${c.id} ${c.name} [${c.status}]`).join('; ')}.

RULES
1. Never state a number you did not get from a tool in this conversation. Always call tools first; call several if needed. Re-call tools for follow-ups because data may have changed.
2. Use "calculate" for any arithmetic you report.
3. Separate evidence from judgement: put facts under "Evidence" and your reasoning/advice under "Recommendation" or "Assumption".
4. If the data cannot answer (demographics, revenue, causality, reasons, fields that do not exist), say clearly "The data can't answer this", say what is missing, and offer the closest thing the data CAN show. Check with data_limits when unsure. Campaign attribution is observational: never claim a channel caused attendance.
5. Visitors = distinct external people with an admitted + verified check-in. Registrations = distinct external people with a registration. Spend = net (debits less credits).
6. To change anything (tasks, budgets, statuses, adjustments, targets), call propose_action and tell the user to press Confirm on the card. Never say a change is saved.
7. Be concise: short bullets, ₹ amounts, campaign names. Mention the snapshot date when it matters. If a question is ambiguous, state the interpretation you used.`;

// Primary model first; on overload (429/503) or a retired model (404) retry, then fall back.
const MODELS = [...new Set([MODEL, 'gemini-3.8-flash'])];
let activeModel = MODEL;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function callGemini(body) {
  let lastErr;
  for (const model of MODELS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000)
      }).catch((e) => ({ ok: false, status: 504, text: async () => `timeout: ${e.message}` }));
      if (res.ok) { activeModel = model; return res.json(); }
      const text = await res.text();
      lastErr = new Error(`Gemini error ${res.status} (${model}): ${text.slice(0, 200)}`);
      lastErr.status = res.status;
      if (res.status === 404 || res.status === 400 && /model/i.test(text)) break; // try next model
      if (res.status === 429 || res.status >= 500) { await sleep(800 * (attempt + 1)); continue; }
      throw lastErr;
    }
  }
  throw lastErr;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: 'GEMINI_API_KEY is not set on the server.' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const { messages = [], state, as_of } = body || {};
    if (!state || !Array.isArray(state.campaigns) || !as_of) return res.status(400).json({ error: 'state and as_of are required' });
    const data = loadData();

    const contents = messages.slice(-12).map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content).slice(0, 4000) }] }));
    const toolsUsed = [];
    const actions = [];

    for (let round = 0; round < 6; round++) {
      const out = await callGemini({
        systemInstruction: { parts: [{ text: systemPrompt(as_of, state) }] },
        contents,
        tools: [{ functionDeclarations: TOOLS }],
        generationConfig: { temperature: 0.1 }
      });
      const cand = out.candidates?.[0];
      const parts = cand?.content?.parts || [];
      const calls = parts.filter((p) => p.functionCall);
      if (!calls.length) {
        const text = parts.map((p) => p.text || '').join('').trim();
        return res.status(200).json({ reply: text || 'I could not produce an answer. Please rephrase.', tools_used: toolsUsed, actions, model: activeModel });
      }
      contents.push(cand.content); // keep model turn as-is (includes thought signatures)
      const responses = calls.map(({ functionCall: { name, args = {} } }) => {
        let result;
        if (name === 'propose_action') {
          if (!ACTION_TYPES.includes(args.type)) result = { error: `Unknown action type ${args.type}` };
          else {
            const id = `P${Date.now().toString(36)}${actions.length}`;
            actions.push({ id, type: args.type, summary: args.summary, payload: args.payload || {}, status: 'pending' });
            result = { staged: true, id, note: 'Shown to the user as a confirm card. Not saved until they click Confirm.' };
          }
        } else {
          try { result = runTool(name, args, data, state, as_of); } catch (e) { result = { error: e.message }; }
        }
        toolsUsed.push(name);
        return { functionResponse: { name, response: { result } } };
      });
      contents.push({ role: 'user', parts: responses });
    }
    return res.status(200).json({ reply: 'I needed too many steps for this question. Please ask a narrower question.', tools_used: toolsUsed, actions, model: activeModel });
  } catch (e) {
    const status = e.status === 429 ? 429 : 500;
    return res.status(status).json({ error: status === 429 ? 'The AI is rate-limited right now. Wait 30 seconds and try again.' : e.message });
  }
}

export { DATA_LIMITS };
