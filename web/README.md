# Insightal AI · Voice Analytics Dashboard

A four-page interactive dashboard for a fictional AI calling platform used by banks and lenders. It tracks call volume, how well the voice bot understands customers, loan collections, and how much agent time the bot saves. It runs in the browser with no login.

**[Open the live dashboard](https://insightal-live-dashboard.vercel.app)**

![Executive Overview](docs/executive-overview.png)
![Collections Performance](docs/collections.png)

## Pages

| Page | What it answers |
| :--- | :--- |
| Executive Overview | How many calls connect, how many the bot handles alone, and which intents drive volume |
| Conversational AI & Customer Journey | How often the bot recognises intent, how confident it is, and where conversations fall away |
| Collections Performance | Promise-to-pay rate, how many promises turn into payments, and amounts collected |
| Business Impact & Escalation | Where calls go to a human agent, and the agent hours and cost the bot saves |

Filter by date, campaign type, bot, customer segment or intent. Click a bar or table row to filter by it. On the last page, move the scenario sliders to change the cost and time assumptions.

## How it was built

This is the web version of the project's Power BI report (`../power-bi/`). The rest of this repository covers the data generator, MySQL star schema, SQL, Python analysis and an escalation model.

- `build_data.py` repeats the project's MySQL ETL in pandas: the same casts, the same rules for quarantining bad rows, and the same lookup tables. It turns 10,050 raw calls into the 9,885 the warehouse keeps.
- `app.js` computes every measure the way the Power BI model's DAX does, then draws the charts as SVG. There are no libraries and no build step.
- The totals match the project's SQL validation results: 9,885 calls, 6,183 connected, 52.05% containment, 83.39% intent accuracy.

## Run it locally

Open `index.html` in a browser. To rebuild the data, run `python build_data.py ../data/raw` from this folder (needs pandas).

## Files

| File | Purpose |
| :--- | :--- |
| `index.html` | Layout and styles |
| `app.js` | Measures, filters and charts |
| `data.js` | One row per call, with its conversation turns summed |
| `build_data.py` | Rebuilds `data.js` from the raw CSV files |
| `img/` | Icons and header image from the Power BI report |

## Data

All data is synthetic. There are no real customers, and Insightal AI is a fictional company.
