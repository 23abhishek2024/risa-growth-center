# Converts the RISA attendee xlsx into clean, compact JSON for the app.
import pandas as pd, json, sys
src, out = sys.argv[1], sys.argv[2]
a = pd.read_excel(src, sheet_name=None)
def d(s): return pd.to_datetime(s).dt.strftime('%Y-%m-%dT%H:%M:%S')
audit = {}
def dedup(df, key, name):
    n = len(df); df = df.drop_duplicates(key); audit[name+'_duplicates_removed'] = n-len(df); return df
camp = a['Campaigns']
daily = dedup(a['Daily Marketing'], 'activity_id', 'daily')
people = dedup(a['People'], 'person_id', 'people')
inter = dedup(a['Interest and Engagement'], 'interaction_id', 'interactions')
regs = dedup(a['Registrations'], 'registration_id', 'registrations')
hist = dedup(a['Registration History'], 'history_id', 'reg_history')
chk = dedup(a['Check-ins'], 'event_id', 'checkins')
audit['person_types'] = people.person_type.value_counts().to_dict()
cid = lambda s: s.fillna('').astype(str)
data = {
 'event': {'name':'CampusFest 2025','start':'2025-04-12','end':'2025-04-13','history_start':'2025-01-15','history_end':'2025-04-20'},
 'targets': [{'effective_at': str(r.effective_at)[:10], 'version': r.target_version,
   'identified_goal': int(r.identified_external_people_goal), 'registration_goal': int(r.registration_goal),
   'visitor_goal': int(r.unique_external_visitors_goal), 'budget_inr': int(r.marketing_budget_inr)} for r in a['Targets'].itertuples()],
 'campaigns': [{'id': r.campaign_id, 'name': r.campaign_name, 'channel': r.channel, 'owner': r.owner_name,
   'audience': r.target_audience, 'objective': r.objective, 'start': str(r.planned_start_at)[:10], 'end': str(r.planned_end_at)[:10]} for r in camp.itertuples()],
 # daily: [campaign_id, date, impressions, clicks, reach, sessions, reg_starts, spend]
 'daily': daily[['campaign_id','activity_date','impressions','clicks','reported_reach','landing_page_sessions','registration_starts','marketing_spend_inr']]
     .assign(activity_date=lambda x: pd.to_datetime(x.activity_date).dt.strftime('%Y-%m-%d')).values.tolist(),
 # people: [id, type, first_seen, first_touch, first_campaign_id]
 'people': people.assign(t=d(people.first_seen_at), c=cid(people.first_campaign_id))[['person_id','person_type','t','first_touch_source','c']].values.tolist(),
 # interactions: [person_id, campaign_id, time, event_type]
 'interactions': inter.assign(t=d(inter.occurred_at), c=cid(inter.campaign_id))[['person_id','c','t','event_type']].values.tolist(),
 # registrations: [reg_id, person_id, campaign_id, time]
 'registrations': regs.assign(t=d(regs.registered_at))[['registration_id','person_id','campaign_id','t']].values.tolist(),
 # reg_history: [reg_id, time, status]
 'reg_history': hist.assign(t=d(hist.effective_at))[['registration_id','t','status']].values.tolist(),
 # checkins: [person_id, reg_id, campaign_id, time, result, verification, source]
 'checkins': chk.assign(t=d(chk.occurred_at), r=cid(chk.registration_id), c=cid(chk.campaign_id))[['person_id','r','c','t','result','verification','source']].values.tolist(),
 'audit': audit,
}
json.dump(data, open(out,'w'), separators=(',',':'), default=int)
print(audit)
