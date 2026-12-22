"""Builds data.js for the Insightal AI dashboard from the project's raw CSV files.
Usage: python build_data.py <folder with raw_customers.csv, raw_calls.csv, raw_conversations.csv>

It repeats the MySQL ETL (sql/05_transform_to_staging.sql and sql/09_populate_facts.sql):
the same casts, the same quarantine rules, and the dimension rows from sql/07_populate_dimensions.sql.
Then it writes one row per call, with that call's conversation turns summed up.
"""
import json, re, sys
import numpy as np, pandas as pd

CAMPAIGN = {1: ('Q1 Collections', 'Loan Collections'), 2: ('Q2 Collections', 'Loan Collections'),
            3: ('Payment Reminder Auto', 'Payment Reminder'), 4: ('Spring Loan Promo', 'Loan Application'),
            5: ('Auto Renewal Alerts', 'Insurance Renewal'), 6: ('General Support Inbound', 'Customer Support'),
            7: ('Credit Card Leads', 'Lead Qualification')}
BOT = {1: 'Insightal Voice', 2: 'Insightal Voice', 3: 'Insightal Voice', 4: 'Insightal Voice Pro',
       5: 'Insightal Voice', 6: 'Insightal Voice'}
INTENT = ['Payment Reminder', 'Promise to Pay', 'Payment Difficulty', 'Overdue Payment', 'Payment Confirmation',
          'Loan Application', 'Loan Status', 'Loan Eligibility', 'EMI Query', 'Outstanding Amount', 'Premium Query',
          'Policy Renewal', 'Claim Status', 'Claim Query', 'Payment Failure', 'Account Query', 'Complaint',
          'General Support', 'Product Interest']
CONNECTION = ['Connected', 'No Answer', 'Voicemail', 'Failed']
SENTIMENT = ['Positive', 'Neutral', 'Negative']
SEGMENT = ['Mass', 'Premium', 'High Value', 'Wealth']
RISK = ['Low', 'Medium', 'High']


def read(path):
    """Loads a raw file as run_etl.py does: every value as text, nan and NaT as NULL."""
    d = pd.read_csv(path)
    for c in d.columns:
        d[c] = d[c].astype(str)
        d.loc[d[c].isin(['nan', 'NaT']), c] = None
    return d


def num(s):
    """MySQL CAST: reads the leading number and ignores what follows; text with no number becomes 0."""
    def one(x):
        if x is None:
            return np.nan
        m = re.match(r'\s*[-+]?\d+(\.\d+)?', x)
        return float(m.group()) if m else 0.0
    return s.map(one)


def when(s):
    """MySQL STR_TO_DATE with '%Y-%m-%d %H:%i:%s': trailing text is ignored, a bad date gives NULL."""
    return pd.to_datetime(s.str[:19], format='%Y-%m-%d %H:%M:%S', errors='coerce')


def load(raw):
    cu = read(raw + '/raw_customers.csv').drop_duplicates()
    cu = cu[cu.age.notna()].copy()                      # stg_customers quarantines a missing age
    cu['customer_key'] = num(cu.customer_key)
    segment = cu.set_index('customer_key').customer_segment

    ca = read(raw + '/raw_calls.csv').drop_duplicates()
    for c in ['call_key', 'customer_key', 'campaign_key', 'bot_key', 'date_key', 'attempt_number',
              'call_duration_seconds', 'escalation_flag', 'task_completed_flag', 'resolution_flag',
              'containment_flag', 'ptp_flag', 'intent_key', 'outstanding_amount_at_call', 'ptp_amount',
              'payment_amount']:
        ca[c] = num(ca[c])
    start = when(ca.call_start_time)
    quarantined = ((ca.call_duration_seconds < 0) | ca.call_duration_seconds.isna() | start.isna()
                   | ca.customer_key.isna() | ~ca.customer_key.isin(cu.customer_key)
                   | ~ca.campaign_key.isin(CAMPAIGN) | ~ca.bot_key.isin(BOT)
                   | ~(ca.intent_key.isna() | ca.intent_key.between(1, len(INTENT))))
    ca = ca[~quarantined].copy()
    assert not ca.call_key.duplicated().any()
    ca['segment'] = ca.customer_key.map(segment)

    cv = read(raw + '/raw_conversations.csv').drop_duplicates()
    for c in ['call_key', 'expected_intent_key', 'detected_intent_key', 'fallback_flag', 'confidence_score']:
        cv[c] = num(cv[c])
    ok_key = lambda s: s.isna() | s.between(1, len(INTENT))
    cv = cv[cv.call_key.isin(ca.call_key) & when(cv.timestamp).notna()
            & ok_key(cv.expected_intent_key) & ok_key(cv.detected_intent_key)].copy()
    cv['confidence_score'] = cv.confidence_score.round(4)   # DECIMAL(5,4)
    return ca, cv


def main(raw, out='data.js'):
    ca, cv = load(raw)
    # Per call: turns, fallback turns, confidence sum and count, and customer turns scored for intent accuracy
    cv['scored'] = (cv.speaker == 'Customer') & cv.expected_intent_key.notna() & cv.detected_intent_key.notna()
    cv['right'] = cv.scored & (cv.expected_intent_key == cv.detected_intent_key)
    turns = cv.groupby('call_key').agg(tn=('call_key', 'size'), fb=('fallback_flag', 'sum'),
                                       cs=('confidence_score', 'sum'), cn=('confidence_score', 'count'),
                                       el=('scored', 'sum'), ok=('right', 'sum'))
    ca = ca.join(turns, on='call_key').sort_values('call_key')
    for c in ['tn', 'fb', 'cn', 'el', 'ok']:
        ca[c] = ca[c].fillna(0).astype(int)
    ca['cs'] = ca.cs.fillna(0).round(4)

    day0 = pd.Timestamp('2026-01-01')
    date = pd.to_datetime(ca.date_key.astype(int).astype(str))
    idx = lambda s, values: s.map(lambda v: values.index(v) if v in values else -1).astype(int)
    flags = (ca.containment_flag + 2 * ca.escalation_flag + 4 * ca.resolution_flag
             + 8 * ca.task_completed_flag + 16 * ca.ptp_flag).astype(int)
    money = lambda s: s.fillna(0).round(2).tolist()
    cols = {
        'day': (date - day0).dt.days.tolist(),
        'campaign': ca.campaign_key.astype(int).tolist(),
        'bot': ca.bot_key.astype(int).tolist(),
        'segment': idx(ca.segment, SEGMENT).tolist(),
        'intent': ca.intent_key.fillna(0).astype(int).tolist(),
        'connection': idx(ca.connection_status, CONNECTION).tolist(),
        'completed': (ca.call_status == 'Completed').astype(int).tolist(),
        'sentiment': idx(ca.sentiment, SENTIMENT).tolist(),
        'attempt': ca.attempt_number.astype(int).tolist(),
        'flags': flags.tolist(),
        'payment': ca.payment_status.map({'Success': 0, 'Failed': 1}).fillna(-1).astype(int).tolist(),
        'paid': money(ca.payment_amount),
        'promised': money(ca.ptp_amount),
        'outstanding': money(ca.outstanding_amount_at_call),
        'risk': idx(ca.risk_segment_at_call, RISK).tolist(),
        'customer': ca.customer_key.astype(int).tolist(),
        'turns': ca.tn.tolist(), 'fallbacks': ca.fb.tolist(), 'confSum': ca.cs.tolist(), 'confN': ca.cn.tolist(),
        'scored': ca.el.tolist(), 'right': ca.ok.tolist(),
    }
    data = {
        'start': '2026-01-01', 'end': date.max().strftime('%Y-%m-%d'),
        'campaigns': [[n, t] for n, t in CAMPAIGN.values()], 'bots': list(BOT.values()), 'intents': INTENT,
        'connection': CONNECTION, 'sentiment': SENTIMENT, 'segments': SEGMENT, 'risk': RISK, 'calls': cols,
    }
    text = json.dumps(data, separators=(',', ':'))
    with open(out, 'w', encoding='utf8') as f:
        f.write('// Built by build_data.py from the synthetic Insightal AI data\nconst DATA = ' + text + ';\n')
    print(f'{len(ca)} calls, {len(cv)} conversation turns, {len(text) / 1024:.0f} KB -> {out}')


if __name__ == '__main__':
    main(sys.argv[1])
