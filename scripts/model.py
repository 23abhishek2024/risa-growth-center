# Slide 1 growth model: 2026 Bengaluru plan built from 2025 channel unit economics.
import json
# 2025 actuals per channel (from engine, as of 2025-04-20)
ch = {  # name: (spend_2025, registered, visitors)
 'College Partnerships': (31000, 450, 385), 'Student Referrals': (19000, 350, 275),
 'Campus Ambassadors': (42000, 520, 390), 'Organic Search': (14000, 250, 195),
 'Community Groups': (16000, 200, 165), 'Paid Social': (93000, 680, 340), 'Creator Partners': (59000, 350, 175)}
ELASTIC = 0.25  # assumption: each doubling of spend raises cost/visitor by ~19% (2^0.25)
def plan(alloc, showup_lift_pp=0.0, walkins=150):
    rows, tv, tr = [], 0, 0
    for k, spend in alloc.items():
        s0, r0, v0 = ch[k]
        cpr0 = s0 / r0; scale = max(spend / s0, 1e-9)
        cpr = cpr0 * (scale ** ELASTIC if scale > 1 else 1)
        regs = spend / cpr
        sr = v0 / r0 + showup_lift_pp / 100
        vis = regs * min(sr, 0.95)
        rows.append((k, spend, round(regs), round(sr*100,1), round(vis), round(spend/vis,1)))
        tv += vis; tr += regs
    total = sum(alloc.values())
    return rows, round(tr), round(tv + walkins), total
base = {'College Partnerships': 75000, 'Student Referrals': 45000, 'Campus Ambassadors': 50000, 'Organic Search': 25000,
        'Community Groups': 30000, 'Paid Social': 50000, 'Creator Partners': 25000}
stretch = {'College Partnerships': 120000, 'Student Referrals': 75000, 'Campus Ambassadors': 70000, 'Organic Search': 35000,
        'Community Groups': 45000, 'Paid Social': 70000, 'Creator Partners': 35000}
same2025 = {k: v[0] for k, v in ch.items()}
for name, a, lift, wk in [('2025 mix replayed', same2025, 0, 125), ('Base ₹3L reallocated', base, 0, 150), ('Base ₹3L + reminders', base, 6, 150), ('Stretch ₹4.5L + reminders + groups', stretch, 8, 250)]:
    rows, r, v, t = plan(a, lift, wk)
    print(f'\n== {name}: budget {t}, regs {r}, visitors {v}, cost/visitor {round(t/v,1)}')
    for x in rows: print('  ', x)

print('\n#### FINAL (reminders funded from Paid Social: ₹10k)')
base_f = dict(base, **{'Paid Social': 40000})
stretch_f = dict(stretch, **{'Paid Social': 55000})
for name, a, lift, wk in [('BASE ₹3L', base_f, 6, 150), ('STRETCH ₹4.5L', stretch_f, 8, 250)]:
    rows, r, v, t = plan(a, lift, wk); t_all = t + (10000 if 'BASE' in name else 15000)
    print(f'{name}: channel spend {t} + reminders => {t_all}; regs {r}; visitors {v}; cost/visitor {round(t_all/v,1)}')
    for x in rows: print('  ', x)
# contribution without reminders for base
rows, r, v, t = plan(base_f, 0, 150); print('base without reminders visitors', v)
