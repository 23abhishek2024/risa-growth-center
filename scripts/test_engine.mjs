import fs from 'fs';
import { computeSnapshot, defaultState, runTool, applyAction } from '../src/engine.js';
const data = JSON.parse(fs.readFileSync(new URL('../public/data.json', import.meta.url)));
const st = defaultState(data);
for (const d of ['2025-03-14', '2025-04-11', '2025-04-12', '2025-04-20']) {
  const s = computeSnapshot(data, st, d);
  console.log(d, s.target.version, JSON.stringify(s.totals), JSON.stringify(s.projection));
}
const s = computeSnapshot(data, st, '2025-04-20');
console.table(s.campaigns.map(c => ({ id: c.id, name: c.name, ident: c.identified, reg: c.registered, conf: c.confirmed, canc: c.cancelled, vis: c.visitors, spend: c.spend_inr, cpr: c.cost_per_reg, cpv: c.cost_per_visitor, verdict: c.verdict })));
console.log(s.diagnostics.map(d => d.title));
console.log(s.data_quality);
console.log(JSON.stringify(runTool('get_trend', { campaign: 'paid social', start_date: '2025-03-10', end_date: '2025-03-20' }, data, st, '2025-04-20')).slice(0, 400));
const st2 = applyAction(st, { type: 'add_adjustment', payload: { campaign_id: 'C04', field: 'spend', amount: 10000, date: '2025-04-01' } }, '2025-04-20');
console.log('after +10k C04 spend:', computeSnapshot(data, st2, '2025-04-20').campaigns[3].spend_inr);
