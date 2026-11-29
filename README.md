# CampusFest Growth Center — RISA Labs Growth APM Assignment

**Author:** Abhishek Kumar, IIT (BHU) Varanasi  
**Challenge:** A — Attendee Growth · **City:** Bengaluru  
**Live app:** https://risa-growth-center-inky.vercel.app  
**GitHub:** https://github.com/23abhishek2024/risa-growth-center  
**Strategy deck (3 slides):** PDF in the submission zip

---

## 1. What this is

A working "command center" for the festival growth team:

| Need in brief | Where it lives |
|---|---|
| Measure performance | **Funnel & Trends** tab and KPI strip: funnel, targets vs actuals, budget, projection |
| Diagnose performance | **Diagnostics & Verdicts** tab: automatic alerts + sortable campaign leaderboard with SCALE / CHANGE / STOP verdicts |
| Support decisions | Verdicts vs blended unit cost, gap-to-goal alerts, "Ask the AI analyst" on every alert |
| Manage execution | **Campaigns & Tasks** tab: edit targets, campaign status/owner/budget, post data updates, add campaigns, task board, change log. Everything is saved and every number recalculates |
| Embedded AI analyst | Right-hand panel: Gemini with **function calling** over the live data. It proposes changes as confirm cards, and a change is saved only after the user clicks Confirm |

A **snapshot date picker** (15 Jan – 20 Apr 2025) recomputes everything "as at end of that day in IST", so no later outcome leaks into an earlier view.

## 2. Data: sources, cleaning, definitions

**Source:** the provided *Attendee Dataset.xlsx* (CampusFest 2025, fictional). `scripts/build_data.py` converts it to `public/data.json`. The original file is kept in `scripts/attendee.xlsx` for re-testing.

The cleaning rules come from the dataset's own field guide:

| Rule | Effect (computed) |
|---|---|
| Exact repeated source IDs are import copies → count once | removed 2 daily rows, 4 status-history rows, 20 check-in rows |
| Only `person_type = external` counts toward targets | excluded 40 internal, 10 staff, 10 test people (and their 40 check-ins) |
| Registration status = latest history version at or before the date | e.g. 2,500 confirmed, 183 cancelled, 88 waitlisted at 20 Apr |
| Attendance = `admitted` **and** `verified` check-in, distinct person | 50 denied and 30 pending check-ins not counted |
| Spend = net posted ledger (debits − credits) on posting date | ₹2,74,000 net, incl. ₹6,500 vendor credits |
| Daily reach/impressions are anonymous events | never summed as unique people |

**Key definitions**

- *Identified* = distinct external people first seen by that date (attributed to their first-source campaign; walk-ins have none).
- *Registered* = distinct external people with a registration (by acquisition campaign).
- *Visitor* = distinct external person with an admitted + verified check-in. Attributed to the registration's campaign. No registration = walk-in.
- *Cost per visitor* = campaign net spend ÷ its visitors. *Blended* = total net spend ÷ all verified visitors.

**Final 2025 result (as at 20 Apr):** 3,625 identified (goal 3,600) · 2,800 registered (goal 3,200) · **2,050 verified visitors (goal 2,200)**, incl. 125 walk-ins · ₹2,74,000 spent of ₹3,00,000 · ₹133.66 per visitor.

| Campaign | Net spend | Registered | Visitors | ₹/visitor | Verdict |
|---|---:|---:|---:|---:|---|
| Student Referrals | ₹19,000 | 350 | 275 | 69.09 | SCALE |
| Organic Search | ₹14,000 | 250 | 195 | 71.79 | SCALE |
| College Partnerships | ₹31,000 | 450 | 385 | 80.52 | SCALE |
| Community Groups | ₹16,000 | 200 | 165 | 96.97 | SCALE |
| Campus Ambassadors | ₹42,000 | 520 | 390 | 107.69 | MONITOR |
| Paid Social | ₹93,000 | 680 | 340 | 273.53 | STOP / CAP |
| Creator Partners | ₹59,000 | 350 | 175 | 337.14 | STOP / CAP |

Detected shifts (change-point on daily clicks): Paid Social −65% from 10 Mar (141 → 50/day); College Partnerships +78% from 13 Mar; Student Referrals +46% from 15 Mar.

**Attribution caveat:** campaign attribution is observational (first source / registration source). It shows association, not causal lift. The AI analyst says so when asked.

## 3. Strategy model (Slide 1) — calculations

Script: `scripts/model.py` (run `python3 scripts/model.py`).

**Sourced facts**

- Bengaluru Urban district has 1,106 colleges, the most of any district in India (AISHE 2021-22). Karnataka has the highest college density, 66 per lakh population (AISHE 2021-22, reported by PTI / Deccan Herald / Udayavani, Jan 2024).
- Average enrolment per college in Karnataka is 413 (AISHE 2021-22, reported by Deccan Herald).

**Assumptions** (labelled; not from data)

- Addressable students ≈ 1,106 × 413 ≈ 4.57 lakh. P1 (clubs at colleges near the venue) ≈ 35% ≈ 1.6 lakh; P2 (all other students) ≈ 2.9 lakh.
- Each channel keeps its 2025 cost per registration and show-up rate. When spend is scaled by a factor *s* > 1, cost per registration rises by *s*^0.25 (about +19% per doubling: diminishing returns).
- Reminder flow adds +6 pts show-up (base) / +8 pts (stretch), capped at 95%.
- Walk-ins: 150 (base), 250 (stretch). 2025 had 125.
- Venue capacity: 3,000 per day (assumed), so the stretch fits across two days.

**Formula per channel:** registrations = spend ÷ (CPR₂₀₂₅ × max(1, s)^0.25); visitors = registrations × (show-up₂₀₂₅ + lift).

| Plan | Budget | Registrations | Visitors | ₹/visitor |
|---|---:|---:|---:|---:|
| 2025 mix replayed (model check) | ₹2,74,000 | 2,800 | 2,050 | 133.7 (matches actual) |
| **Base:** same ₹3L, reallocated + ₹10k reminders | ₹3,00,000 | 3,281 | **2,849** | 105.3 |
| **Stretch:** ₹4.5L (+₹1.5L sponsor co-marketing) | ₹4,50,000 | 4,526 | **4,068** | 110.6 |

Base allocation: College Partnerships ₹75k, Campus Ambassadors ₹50k, Student Referrals ₹45k, Paid Social (retargeting only) ₹40k, Community Groups ₹30k, Organic ₹25k, Creators (pay per registration) ₹25k, reminders ₹10k.

**Bridge 2,050 → 2,849:** Club packs +362 · Referrals +250 · Search + community +205 · Ambassadors +54 · walk-ins +25 · Paid Social −194 · Creators −101 · reminders +197.

The stretch needs 4,526 registrations, which is about 1% of the city's estimated students.

## 4. Prioritisation framework (Slide 2)

ICE = Impact × Confidence × Ease, each scored 1–10:

| Bet | I | C | E | ICE | Call |
|---|---:|---:|---:|---:|---|
| Club delegation packs | 8 | 8 | 7 | 448 | Double down |
| Show-up reminders | 6 | 7 | 9 | 378 | Double down |
| Squad referrals | 7 | 7 | 7 | 343 | Double down |
| Search + community content | 5 | 7 | 7 | 245 | Keep steady |
| More cold Paid Social / flat-fee creators | 4 | 3 | 6 | 72 | Deprioritise |

Confidence comes from 2025 unit costs: the top three have the lowest ₹/visitor or attack the biggest leak, the 31% registered no-show. Rejected: billboards (can't be measured) and a celebrity headliner (blows the budget).

## 5. Experiments and thresholds (Slide 3)

App verdicts use the same rules as the slide: a channel is **SCALE** at ≤80% of blended ₹/visitor, **CHANGE** at ≥115%, and **STOP / CAP** at ≥150%. A click shift of 30% or more (change-point) raises an alert. Bet-specific signals and thresholds are on Slide 3.

## 6. AI analyst — how it works

- `api/chat.js` (Vercel serverless) calls Gemini with **function declarations**. The key stays on the server.
- Tools (`src/engine.js → runTool`): `get_overview`, `get_campaign`, `compare_campaigns`, `get_trend`, `get_registration_status`, `get_engagement`, `get_targets`, `list_tasks`, `get_data_quality`, `data_limits`, `calculate`, `propose_action`.
- Every tool computes from the real rows **plus the current saved state**, so edited data, new campaigns, adjustments and tasks are visible to the AI immediately.
- The system prompt requires tool-backed numbers only, `calculate` for any arithmetic, Evidence and Recommendation kept separate, and an explicit "the data can't answer this" (using `data_limits`) for demographics, revenue, causality and reasons.
- **Insight → action:** the model calls `propose_action`, and the UI shows a confirm card. Nothing is written until the user confirms. A confirmed action is saved, logged in the change log, and reflected in the dashboard.
- Follow-ups: the last 12 messages are sent, and tools are re-called so answers follow changed data.

**Demo workflow:** Diagnostics → Paid Social click-drop alert → "Ask the AI analyst" → it pulls the trend + unit costs → recommends capping and moving budget to College Partnerships → proposes a task and a status change → Confirm → the task appears on the board, Paid Social shows "capped", and the log records it.

## 7. Persistence

All edits (targets, campaign status/owner/budget, data updates, new campaigns, tasks, change log) are stored as one JSON document in **Supabase** (`app_state` table, see `supabase.sql`). They survive refresh and are shared by everyone who opens the link. **Reset** restores the original dataset. If Supabase keys are absent, the app falls back to browser localStorage.

## 8. Setup

```bash
npm install
cp .env.example .env.local   # add VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm run dev                  # UI (the AI panel needs the serverless API: use `vercel dev`)
npm run test:engine          # prints all key numbers from the real data
python3 scripts/build_data.py scripts/attendee.xlsx public/data.json   # rebuild data
```
Vercel env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `GEMINI_API_KEY` (optional `GEMINI_MODEL`, default `gemini-flash-lite-latest`). Run `supabase.sql` once in the Supabase SQL editor.

## 9. Tools used

React 18 + Vite, Tailwind CSS, Recharts, lucide-react · Supabase (free tier) · Google Gemini API (free tier, function calling) · Vercel (Hobby) · Python + pandas for data prep and the model · Claude (AI pair-programmer) for code, analysis and review; every number was checked by running the scripts against the source file.

## 10. Known limitations

- Attribution is observational. There are no holdouts in the data, so channel "verdicts" are efficiency comparisons, not causal proof.
- The strategy model assumes 2025 unit economics carry over to a Bengaluru 2026 fest. The diminishing-returns exponent (0.25), reminder lift and capacity are assumptions to be validated with the week-1 tests on Slide 3.
- Manual data updates are campaign-level adjustments (not new person-level rows). They change totals and unit costs but not person-level breakdowns or daily trend rows.
- The shared state has no login (demo). Anyone with the link can edit; Reset restores the original data.
- Gemini free tier has rate limits. If they are hit, the panel shows a clear error instead of a made-up answer.
