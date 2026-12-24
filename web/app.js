// Insightal AI voice analytics: four pages rebuilt from the Power BI report, measures as in its DAX.
const C = DATA.calls, N = C.day.length;
const BLUE = '#1E6FE0', BLUE2 = '#7FB0F5', GOOD = '#1BA57A', BAD = '#E5484D', GREY = '#9AA7BD', PALE = '#DCE5F2', INK = '#0B1F44', SUB = '#5B6B85';
const SENT_COL = [GOOD, GREY, BAD];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY0 = Date.UTC(2026, 0, 1);
const dayOf = s => { const [y, m, d] = s.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - DAY0) / 864e5); };
const monthOf = d => new Date(DAY0 + d * 864e5).getUTCMonth() + 12 * (new Date(DAY0 + d * 864e5).getUTCFullYear() - 2026);

// Row attributes used by the filters
const TYPES = [...new Set(DATA.campaigns.map(c => c[1]))];
const BOTS = [...new Set(DATA.bots)];
const rType = C.campaign.map(k => TYPES.indexOf(DATA.campaigns[k - 1][1]));
const rBot = C.bot.map(k => BOTS.indexOf(DATA.bots[k - 1]));
const rMonth = C.day.map(monthOf);
const COLL = TYPES.indexOf('Loan Collections');

const DEF = { d0: DATA.start, d1: DATA.end, type: -1, bot: -1, seg: -1, intent: 0 };
const SCN = { dur: 300, hrs: 6, cost: 40, imp: 0.05 };   // the Power BI model uses ₹50 per call; ₹40 here
const S = Object.assign({}, DEF, SCN);

// ---------- measures ----------
const div = (a, b) => (b ? a / b : null);
function rows() {
  const a = dayOf(S.d0), b = dayOf(S.d1), out = [];
  for (let i = 0; i < N; i++) {
    const d = C.day[i];
    if (d < a || d > b) continue;
    if (S.type >= 0 && rType[i] !== S.type) continue;
    if (S.bot >= 0 && rBot[i] !== S.bot) continue;
    if (S.seg >= 0 && C.segment[i] !== S.seg) continue;
    if (S.intent && C.intent[i] !== S.intent) continue;
    out.push(i);
  }
  return out;
}
function agg(ix) {
  let n = 0, conn = 0, cont = 0, esc = 0, res = 0, task = 0, colN = 0, colConn = 0, colPtp = 0, colPtpOk = 0,
    paid = 0, prom = 0, out = 0, turns = 0, fb = 0, cs = 0, cn = 0, sc = 0, ok = 0;
  const ptpCust = new Set(), okCust = new Set();
  for (const i of ix) {
    n++;
    const c = C.connection[i] === 0, f = C.flags[i], pay = C.payment[i];
    if (c) conn++;
    if (f & 1) cont++;
    if (f & 2) esc++;
    if (f & 4) res++;
    if (f & 8) task++;
    if (rType[i] === COLL) {
      colN++; if (c) colConn++;
      if (f & 16) { colPtp++; if (pay === 0) colPtpOk++; }
      prom += C.promised[i]; out += C.outstanding[i]; if (pay === 0) paid += C.paid[i];
    }
    if (f & 16) { ptpCust.add(C.customer[i]); if (pay === 0) okCust.add(C.customer[i]); }
    turns += C.turns[i]; fb += C.fallbacks[i]; cs += C.confSum[i]; cn += C.confN[i]; sc += C.scored[i]; ok += C.right[i];
  }
  const hours = cont * S.dur / 3600, add = conn * S.imp;
  return {
    total: n, conn, connRate: div(conn, n), cont: div(cont, conn), res: div(res, conn), esc: div(esc, conn), task: div(task, conn),
    avoided: cont, hours, fte: div(hours, S.hrs * 30), cost: cont * S.cost,
    acc: div(ok, sc), fallback: div(fb, turns), conf: div(cs, cn),
    colN, colConn, contact: div(colConn, colN), ptp: div(colPtp, colConn), ptpOk: div(colPtpOk, colPtp),
    conv: div(okCust.size, ptpCust.size), promised: prom, paid, outstanding: out, ratio: div(paid, out),
    addCalls: add, addHours: add * S.dur / 3600, addCost: add * S.cost,
  };
}
function groups(ix, key) {
  const g = new Map();
  for (const i of ix) { const k = key(i); if (k === null) continue; if (!g.has(k)) g.set(k, []); g.get(k).push(i); }
  return g;
}
const by = (ix, key) => new Map([...groups(ix, key)].map(([k, v]) => [k, agg(v)]));
function months() {
  const a = monthOf(dayOf(S.d0)), b = monthOf(dayOf(S.d1)), m = [];
  for (let k = a; k <= b; k++) m.push(k);
  return m;
}
const monthName = k => MONTHS[k % 12] + ' ' + (2026 + Math.floor(k / 12));

// ---------- formats ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NUM = new Intl.NumberFormat('en-US');
const fInt = v => (v == null ? '–' : NUM.format(Math.round(v)));
const fPct = v => (v == null ? '–' : (v * 100).toFixed(2) + '%');
const fDec = v => (v == null ? '–' : v.toFixed(2));
const fInr = v => v == null ? '–' : Math.abs(v) >= 1e6 ? '₹' + (v / 1e6).toFixed(2) + 'M' : Math.abs(v) >= 1e3 ? '₹' + (v / 1e3).toFixed(1) + 'K' : '₹' + v.toFixed(0);
const fInrFull = v => (v == null ? '–' : '₹' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(v));

// ---------- charts (SVG) ----------
const W = 400;
function nice(lo, hi, n = 4, zero = true) {
  if (zero) lo = Math.min(0, lo);
  if (hi <= lo) hi = lo + (Math.abs(lo) || 1);
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, t = [];
  for (let v = a; v <= b + step / 2; v += step) t.push(+v.toFixed(10));
  return t;
}
const axisFmt = (fmt, t) => {
  const step = t.length > 1 ? t[1] - t[0] : 1;
  if (fmt === fPct) return v => (v * 100).toFixed(step * 100 < 1 ? 1 : 0) + '%';
  if (fmt === fInr) return v => (v >= 1e6 ? '₹' + (v / 1e6).toFixed(step >= 1e6 ? 0 : 1) + 'M' : v >= 1e3 ? '₹' + (v / 1e3).toFixed(0) + 'K' : '₹' + v);
  if (fmt === fDec) return v => v.toFixed(step < 0.1 || Math.round(step * 10) !== step * 10 ? 2 : 1);
  return v => (v >= 1e3 ? (v / 1e3).toFixed(step >= 1e3 ? 0 : 1) + 'K' : String(v));
};
const tipAttr = html => ` data-t="${esc(html)}"`;
const colPath = (x, y, w, h, r = 4) => { r = Math.min(r, w / 2, h); return h <= 0 ? '' : `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
const barPath = (x, y, w, h, r = 4) => { r = Math.min(r, h / 2, w); return w <= 0 ? '' : `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`; };
const legend = s => (s.length > 1 ? `<div class="legend">${s.map(x => `<span><i style="background:${x.color}"></i>${esc(x.name)}</span>`).join('')}</div>` : '');
const none = '<div class="empty">No calls match these filters</div>';
const hasData = s => s.some(x => x.vals.some(v => v != null));

function grid(t, y, x0, x1, f) {
  return t.map(v => `<line x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? '#C9D5E6' : '#EDF2F9'}"/><text x="${x0 - 6}" y="${y(v) + 3.5}" text-anchor="end" font-size="10" fill="${SUB}">${f(v)}</text>`).join('');
}
// Line chart: categories along x, one or more series
function line({ cats, series, fmt, zero = false, H = 200 }) {
  if (!hasData(series)) return none;
  const all = series.flatMap(s => s.vals).filter(v => v != null), L = 46, R = 14, T = 14, B = 24;
  const t = nice(Math.min(...all), Math.max(...all), 4, zero), lo = t[0], hi = t[t.length - 1];
  const x = i => (cats.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (cats.length - 1)), y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  let s = grid(t, y, L, W - R, axisFmt(fmt, t));
  cats.forEach((c, i) => (s += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="${SUB}">${esc(c.short)}</text>`));
  series.forEach(se => {
    let d = '', pen = false;
    se.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i) + ',' + y(v); pen = true; });
    s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="2" stroke-linejoin="round"/>`;
    se.vals.forEach((v, i) => v != null && (s += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${se.color}" stroke="#fff" stroke-width="2"/>`));
    const k = se.vals.map((v, i) => [v, i]).filter(p => p[0] != null).pop();
    if (k && series.length === 1) s += `<text x="${x(k[1])}" y="${y(k[0]) - 9}" text-anchor="${k[1] ? 'end' : 'start'}" font-size="10.5" font-weight="600" fill="${INK}">${fmt(k[0])}</text>`;
  });
  const bw = cats.length === 1 ? W - L - R : (W - L - R) / (cats.length - 1);
  cats.forEach((c, i) => {
    const html = `<b>${esc(c.long)}</b>` + series.map(se => `<br>${esc(se.name)}: ${fmt(se.vals[i])}`).join('');
    s += `<rect x="${Math.max(L - 8, x(i) - bw / 2)}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent"${tipAttr(html)}/>`;
  });
  return legend(series) + `<svg viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}
// Vertical columns, clustered when there are several series
function cols({ cats, series, fmt, H = 200, labels = series.length === 1 }) {
  if (!hasData(series)) return none;
  const all = series.flatMap(s => s.vals).filter(v => v != null), L = 46, R = 8, T = 16, B = 24;
  const t = nice(0, Math.max(...all), 4), hi = t[t.length - 1], y = v => T + (H - T - B) * (1 - v / hi);
  const slot = (W - L - R) / cats.length, gw = Math.min(slot * 0.7, 26 * series.length + 2), bw = (gw - 2 * (series.length - 1)) / series.length;
  let s = grid(t, y, L, W - R, axisFmt(fmt, t));
  cats.forEach((c, i) => {
    const x0 = L + i * slot + (slot - gw) / 2;
    s += `<text x="${L + i * slot + slot / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="${SUB}">${esc(c.short)}</text>`;
    series.forEach((se, j) => {
      const v = se.vals[i]; if (v == null) return;
      const bx = x0 + j * (bw + 2), html = `<b>${esc(c.long)}</b><br>${esc(se.name)}: ${fmt(v)}`;
      s += `<path d="${colPath(bx, y(v), bw, y(0) - y(v))}" fill="${se.color}"${tipAttr(html)}${c.f ? ` class="mk" data-f="${c.f}"` : ''}/>`;
      if (labels) s += `<text x="${bx + bw / 2}" y="${y(v) - 4}" text-anchor="middle" font-size="10" font-weight="600" fill="${INK}">${fmt(v)}</text>`;
    });
  });
  return legend(series) + `<svg viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}
// Horizontal bars with value labels; long lists grow downward
function bars({ cats, series, fmt, lw = 118 }) {
  if (!hasData(series)) return none;
  const k = series.length, row = k === 1 ? (cats.length <= 4 ? 34 : 24) : 32, T = 4, H = T + cats.length * row + 4, R = 52;
  const max = Math.max(...series.flatMap(s => s.vals).filter(v => v != null)) || 1, bh = (row - 8 - 2 * (k - 1)) / k;
  const x = v => ((W - lw - R) * v) / max;
  let s = `<line x1="${lw}" x2="${lw}" y1="${T}" y2="${H - 4}" stroke="#C9D5E6"/>`;
  cats.forEach((c, i) => {
    const y0 = T + i * row + 4;
    s += `<text x="${lw - 6}" y="${y0 + (row - 8) / 2 + 3.5}" text-anchor="end" font-size="10.5" fill="${INK}"${c.f ? ` class="mk" data-f="${c.f}"` : ''}>${esc(c.short)}</text>`;
    series.forEach((se, j) => {
      const v = se.vals[i]; if (v == null) return;
      const by = y0 + j * (bh + 2), html = `<b>${esc(c.long)}</b>` + series.map(q => `<br>${esc(q.name)}: ${fmt(q.vals[i])}`).join('') + (c.f ? '<br><i>Click to filter</i>' : '');
      s += `<path d="${barPath(lw, by, x(v), bh)}" fill="${se.color}"${tipAttr(html)}${c.f ? ` class="mk" data-f="${c.f}"` : ''}/>`;
      s += `<text x="${lw + x(v) + 4}" y="${by + bh / 2 + 3.5}" font-size="10" fill="${INK}">${fmt(v)}</text>`;
    });
  });
  return legend(series) + `<svg viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}
// Donut with a legend that carries each value and share
function donut({ items, fmt }) {
  items = items.filter(d => d.v > 0);
  const tot = items.reduce((a, d) => a + d.v, 0);
  if (!tot) return none;
  const cx = 96, cy = 96, r = 78, r0 = 48, H = 192;
  let a = -Math.PI / 2, s = '';
  const pt = (rad, ang) => `${cx + rad * Math.cos(ang)},${cy + rad * Math.sin(ang)}`;
  items.forEach(d => {
    const b = a + (2 * Math.PI * d.v) / tot, big = b - a > Math.PI ? 1 : 0;
    const path = items.length === 1 ? `M${cx - r},${cy}A${r},${r} 0 1 1 ${cx + r},${cy}A${r},${r} 0 1 1 ${cx - r},${cy}M${cx - r0},${cy}A${r0},${r0} 0 1 0 ${cx + r0},${cy}A${r0},${r0} 0 1 0 ${cx - r0},${cy}Z`
      : `M${pt(r, a)}A${r},${r} 0 ${big} 1 ${pt(r, b)}L${pt(r0, b)}A${r0},${r0} 0 ${big} 0 ${pt(r0, a)}Z`;
    s += `<path d="${path}" fill="${d.color}" stroke="#fff" stroke-width="2" fill-rule="evenodd"${tipAttr(`<b>${esc(d.name)}</b><br>${fmt(d.v)} · ${fPct(d.v / tot)}`)}/>`;
    a = b;
  });
  s += `<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="17" font-weight="600" fill="${INK}">${fmt(tot)}</text><text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="10" fill="${SUB}">total</text>`;
  const ly = cy - (items.length * 34) / 2 + 12;
  items.forEach((d, i) => {
    const y = ly + i * 34;
    s += `<rect x="208" y="${y - 9}" width="10" height="10" rx="3" fill="${d.color}"/><text x="225" y="${y}" font-size="11" fill="${INK}">${esc(d.name)}</text><text x="225" y="${y + 14}" font-size="11" fill="${SUB}"><tspan font-weight="600" fill="${INK}">${fmt(d.v)}</tspan> · ${fPct(d.v / tot)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}
// 100% stacked columns
function stack({ cats, parts, H = 200 }) {
  const tots = cats.map((_, i) => parts.reduce((a, p) => a + (p.vals[i] || 0), 0));
  if (!tots.some(Boolean)) return none;
  const L = 40, R = 8, T = 8, B = 24, slot = (W - L - R) / cats.length, bw = Math.min(slot * 0.66, 44), y = v => T + (H - T - B) * (1 - v);
  let s = grid([0, 0.25, 0.5, 0.75, 1], y, L, W - R, v => v * 100 + '%');
  cats.forEach((c, i) => {
    const x0 = L + i * slot + (slot - bw) / 2;
    s += `<text x="${L + i * slot + slot / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="${SUB}">${esc(c.short)}</text>`;
    if (!tots[i]) return;
    let acc = 0;
    parts.forEach(p => {
      const sh = (p.vals[i] || 0) / tots[i]; if (!sh) return;
      const y1 = y(acc + sh), h = y(acc) - y1;
      s += `<rect x="${x0}" y="${y1}" width="${bw}" height="${h}" fill="${p.color}" stroke="#fff" stroke-width="1.5"${tipAttr(`<b>${esc(c.long)}</b><br>${esc(p.name)}: ${fInt(p.vals[i])} calls · ${fPct(sh)}`)}/>`;
      if (h > 15 && bw > 26) s += `<text x="${x0 + bw / 2}" y="${y1 + h / 2 + 3.5}" text-anchor="middle" font-size="9.5" fill="${p.color === GREY ? INK : '#fff'}" pointer-events="none">${Math.round(sh * 100)}%</text>`;
      acc += sh;
    });
  });
  return legend(parts) + `<svg viewBox="0 0 ${W} ${H}" role="img">${s}</svg>`;
}
function table({ head, body, total }) {
  if (!body.length) return none;
  const tr = (r, cls) => `<tr${r.f ? ` data-f="${r.f}" title="Click to filter"` : ''}${cls ? ` class="${cls}"` : ''}>${r.cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
  return `<div class="tw"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${body.map(r => tr(r)).join('')}${total ? tr(total, 'tot') : ''}</tbody></table></div>`;
}

// ---------- layout pieces ----------
const kpi = (icon, label, value) => `<div class="k"><img src="img/ic_kpi_${icon}.png" alt=""><div><small title="${esc(label)}">${esc(label)}</small><b>${value}</b></div></div>`;
const card = (title, body, sub = '') => `<section class="card"><h2>${esc(title)}</h2>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}${body}</section>`;
const mini = (label, value) => `<div class="mini"><b>${value}</b><small>${esc(label)}</small></div>`;
const panel = (icon, title, minis, text) => `<section class="panel"><h2><img src="img/ic_kpi_${icon}.png" alt="">${esc(title)}</h2><div class="minis">${minis.join('')}</div>${text ? `<p>${esc(text)}</p>` : ''}</section>`;
const monthCats = () => months().map(k => ({ short: MONTHS[k % 12].slice(0, 3), long: monthName(k) }));
const byMonth = (ix, fn) => { const g = by(ix, i => rMonth[i]); return months().map(k => (g.has(k) ? fn(g.get(k)) : null)); };
const intentName = k => DATA.intents[k - 1];

// ---------- pages ----------
const PAGES = [
  { id: 'executive-overview', name: 'Executive Overview', q: 'What is happening?', nav: 'grid', hdr: 'grid', render: executive },
  { id: 'ai-customer-journey', name: 'Conversational AI & Customer Journey', q: 'How well is the AI handling customers?', nav: 'chat', hdr: 'chat', render: journey },
  { id: 'collections', name: 'Collections Performance', q: 'What business outcome is generated?', nav: 'wallet', hdr: 'wallet', render: collections },
  { id: 'business-impact', name: 'Business Impact & Escalation', q: 'Where is human intervention needed and what value is generated?', nav: 'trend', hdr: 'trend', render: impact },
];

function executive(ix, m) {
  const intents = [...by(ix, i => C.intent[i] || null)].sort((a, b) => b[1].total - a[1].total).slice(0, 5);
  const sent = by(ix, i => (C.connection[i] === 0 && C.sentiment[i] >= 0 ? C.sentiment[i] : null));
  const bots = [...by(ix, i => rBot[i])].sort((a, b) => a[0] - b[0]);
  return `<div class="kpis">${kpi('phone', 'Total calls', fInt(m.total))}${kpi('signal', 'Connected calls', fInt(m.conn))}${kpi('pct', 'Connection rate', fPct(m.connRate))}${kpi('shield', 'Containment rate', fPct(m.cont))}${kpi('check', 'Resolution rate', fPct(m.res))}${kpi('user', 'Agent calls avoided', fInt(m.avoided))}</div>
  <div class="grid">
   ${card('Call volume trend', line({ cats: monthCats(), zero: true, fmt: fInt, series: [{ name: 'Total calls', color: BLUE, vals: byMonth(ix, a => a.total) }, { name: 'Connected calls', color: BLUE2, vals: byMonth(ix, a => a.conn) }] }))}
   ${card('Call outcome distribution', donut({ fmt: fInt, items: [{ name: 'Completed', v: ix.filter(i => C.completed[i]).length, color: BLUE }, { name: 'Failed', v: ix.filter(i => !C.completed[i]).length, color: BLUE2 }] }), 'Share of all calls')}
   ${card('Intent recognition accuracy', line({ cats: monthCats(), fmt: fPct, series: [{ name: 'Intent recognition accuracy', color: BLUE, vals: byMonth(ix, a => a.acc) }] }), 'Customer turns where the detected intent matched the expected one')}
   ${card('Top 5 intents by call volume', bars({ fmt: fInt, cats: intents.map(([k]) => ({ short: intentName(k), long: intentName(k), f: 'intent:' + k })), series: [{ name: 'Total calls', color: BLUE, vals: intents.map(([, a]) => a.total) }] }), 'Connected calls; click a bar to filter')}
   ${card('Sentiment distribution', donut({ fmt: fInt, items: DATA.sentiment.map((s, k) => ({ name: s, v: sent.has(k) ? sent.get(k).total : 0, color: SENT_COL[k] })) }), 'Share of connected calls')}
   ${card('Performance by bot', table({ head: ['Bot', 'Total calls', 'Connection rate', 'Containment rate'], body: bots.map(([k, a]) => ({ f: 'bot:' + k, cells: [esc(BOTS[k]), fInt(a.total), fPct(a.connRate), fPct(a.cont)] })), total: { cells: ['Total', fInt(m.total), fPct(m.connRate), fPct(m.cont)] } }), 'Click a row to filter')}
  </div>
  <section class="panel"><h2>Business impact snapshot <a href="#business-impact" style="margin-left:auto;font-weight:400;font-size:11px;color:var(--blue)">Escalation and capacity detail →</a></h2><div class="minis">
   ${[['clock', 'Agent hours freed (hrs)', fDec(m.hours)], ['user', 'FTE capacity freed', fDec(m.fte)], ['rupee', 'Estimated cost avoided', fInr(m.cost)], ['trend', 'Successful collection amount', fInr(m.paid)]].map(([i, l, v]) => `<div class="mini" style="display:flex;gap:10px;align-items:center"><img src="img/ic_kpi_${i}.png" alt="" width="28"><div><b>${v}</b><small>${l}</small></div></div>`).join('')}</div></section>`;
}

function journey(ix, m) {
  const conn = ix.filter(i => C.connection[i] === 0);
  const bySent = by(ix, i => (C.sentiment[i] >= 0 ? C.sentiment[i] : null));
  const intents = [...by(ix, i => C.intent[i] || null)].filter(([, a]) => a.conf != null).sort((a, b) => b[1].conf - a[1].conf);
  const att = [...by(ix, i => C.attempt[i])].sort((a, b) => a[0] - b[0]);
  const botLines = BOTS.map((b, k) => ({ name: b, color: k ? BLUE2 : BLUE, vals: byMonth(ix.filter(i => rBot[i] === k), a => a.acc) })).filter(s => s.vals.some(v => v != null));
  const sentMonths = by(conn, i => rMonth[i] * 3 + C.sentiment[i]);
  return `<div class="kpis">${kpi('target', 'Intent recognition accuracy', fPct(m.acc))}${kpi('gauge', 'Average confidence', fDec(m.conf))}${kpi('undo', 'Fallback rate', fPct(m.fallback))}${kpi('check', 'Task completion rate', fPct(m.task))}${kpi('shield', 'Containment rate', fPct(m.cont))}${kpi('flag', 'Resolution rate', fPct(m.res))}</div>
  <div class="grid">
   ${card('Intent recognition accuracy trend', line({ cats: monthCats(), fmt: fPct, series: botLines }), 'By bot')}
   ${card('Average confidence by sentiment', cols({ fmt: fDec, cats: DATA.sentiment.map(s => ({ short: s, long: s })), series: [{ name: 'Average confidence', color: BLUE, vals: DATA.sentiment.map((s, k) => (bySent.has(k) ? bySent.get(k).conf : null)) }] }), 'Bot confidence score, 0 to 1')}
   ${card('Sentiment trend', stack({ cats: monthCats(), parts: DATA.sentiment.map((s, k) => ({ name: s, color: SENT_COL[k], vals: months().map(mo => (sentMonths.has(mo * 3 + k) ? sentMonths.get(mo * 3 + k).total : 0)) })) }), 'Share of connected calls')}
   ${card('Confidence and fallback rate by intent', `<div style="max-height:236px;overflow:auto">${bars({ fmt: fDec, cats: intents.map(([k]) => ({ short: intentName(k), long: intentName(k), f: 'intent:' + k })), series: [{ name: 'Average confidence', color: BLUE, vals: intents.map(([, a]) => a.conf) }, { name: 'Fallback rate', color: BLUE2, vals: intents.map(([, a]) => a.fallback) }] })}</div>`, 'Fallback rate as a share of turns: 0.19 = 19%')}
   ${card('Call attempts distribution', cols({ fmt: fInt, cats: att.map(([k]) => ({ short: 'Attempt ' + k, long: 'Attempt ' + k })), series: [{ name: 'Total calls', color: BLUE, vals: att.map(([, a]) => a.total) }] }), 'Calls by attempt number')}
   ${card('Customer journey progression', bars({ fmt: fPct, lw: 124, cats: ['Connection rate', 'Task completion rate', 'Resolution rate', 'Containment rate'].map(s => ({ short: s, long: s })), series: [{ name: 'Rate', color: BLUE, vals: [m.connRate, m.task, m.res, m.cont] }] }), 'Connection rate uses all calls; the others use connected calls')}
  </div>
  <div class="grid">
   ${panel('target', 'AI quality insight', [mini('Intent accuracy', fPct(m.acc)), mini('Avg confidence', fDec(m.conf)), mini('Fallback rate', fPct(m.fallback))], 'Intent recognition and confidence for the selected period; fallback incidence is shown alongside for context.')}
   ${panel('trend', 'Customer journey insight', [mini('Task completion', fPct(m.task)), mini('Resolution', fPct(m.res)), mini('Containment', fPct(m.cont))], 'Share of connected calls reaching each outcome. Differences between outcomes show where interactions fall away.')}
   ${panel('user', 'Human intervention context', [mini('Escalation rate', fPct(m.esc)), mini('Fallback rate', fPct(m.fallback))], 'Escalation can be examined by sentiment, intent, confidence, fallback and customer segment. Associations are descriptive, not causal.')}
  </div>`;
}

function collections(ix, m) {
  const note = `<div class="pnote"><b>This page covers Loan Collections campaigns only</b> (Q1 and Q2 Collections, ${fInt(C.campaign.filter(k => DATA.campaigns[k - 1][1] === 'Loan Collections').length)} calls). Promises to pay and payments only happen in collections calls, so the other campaign types are left out here.</div>`;
  if (S.type >= 0 && S.type !== COLL) return note + `<section class="card nodata"><h2>No collections calls for ${esc(TYPES[S.type])}</h2><p>The campaign type filter is set to <b>${esc(TYPES[S.type])}</b>. Those calls aren't collections calls, so this page has nothing to show.</p><p><button type="button" class="btn" data-f="type:${COLL}">Show Loan Collections</button> <button type="button" class="btn ghost" data-f="type:${S.type}">Clear campaign filter</button></p></section>`;
  return note + collectionsPage(ix, m);
}
function collectionsPage(ix, m) {
  const tbl = (g, label, name, f) => {
    const body = [...g].filter(([, a]) => a.paid || a.conv != null).sort((a, b) => b[1].paid - a[1].paid).map(([k, a]) => ({ f: f && f(k), cells: [esc(name(k)), fInrFull(a.paid), fPct(a.conv)] }));
    return table({ head: [label, 'Collected', 'Conversion rate'], body, total: body.length ? { cells: ['Total', fInrFull(m.paid), fPct(m.conv)] } : null });
  };
  const col = ix.filter(i => rType[i] === COLL);
  const pay = [0, 1, -1].map(p => col.filter(i => C.payment[i] === p).length);
  const risk = by(ix, i => (C.risk[i] >= 0 ? C.risk[i] : null));
  const riskCats = DATA.risk.map((r, k) => [r, risk.has(k) ? risk.get(k).conv : null]).filter(r => r[1] != null).sort((a, b) => b[1] - a[1]);
  return `<div class="kpis">${kpi('phone', 'Collections calls', fInt(m.colN))}${kpi('signal', 'Connected collections calls', fInt(m.colConn))}${kpi('pct', 'Contact rate', fPct(m.contact))}${kpi('cal', 'PTP rate', fPct(m.ptp))}${kpi('check', 'Successful PTP rate', fPct(m.ptpOk))}${kpi('trend', 'Collection conversion rate', fPct(m.conv))}</div>
  <div class="amts"><div><small>PTP amount</small><b>${fInr(m.promised)}</b></div><div><small>Successful collection amount</small><b>${fInr(m.paid)}</b></div><div><small>Outstanding amount</small><b>${fInr(m.outstanding)}</b></div><div><small>Outstanding collected ratio</small><b>${fPct(m.ratio)}</b></div></div>
  <div class="grid">
   ${card('Collection amount trend', cols({ cats: monthCats(), fmt: fInr, series: [{ name: 'PTP amount', color: BLUE, vals: byMonth(ix, a => a.promised) }, { name: 'Successful collection amount', color: BLUE2, vals: byMonth(ix, a => a.paid) }] }), 'PTP = promise to pay')}
   ${card('Payment outcome distribution', donut({ fmt: fInt, items: [{ name: 'Success', v: pay[0], color: GOOD }, { name: 'Failed', v: pay[1], color: BAD }, { name: 'No payment recorded', v: pay[2], color: PALE }] }), 'Collections calls')}
   ${card('PTP vs successful PTP trend', line({ cats: monthCats(), fmt: fPct, series: [{ name: 'PTP rate', color: BLUE, vals: byMonth(ix, a => a.ptp) }, { name: 'Successful PTP rate', color: BLUE2, vals: byMonth(ix, a => a.ptpOk) }] }))}
   ${card('Performance by campaign', '<p class="sub">Collected = successful collection amount</p>' + tbl(by(ix, i => C.campaign[i]), 'Campaign', k => DATA.campaigns[k - 1][0]))}
   ${card('Performance by customer segment', tbl(by(ix, i => C.segment[i]), 'Segment', k => DATA.segments[k], k => 'seg:' + k), 'Click a row to filter')}
   ${card('Performance by intent', tbl(by(ix, i => C.intent[i] || null), 'Intent', intentName, k => 'intent:' + k), 'Click a row to filter')}
  </div>
  <div class="grid">
   ${panel('check', 'PTP conversion', [mini('Successful PTP rate', fPct(m.ptpOk))], 'Share of promises to pay that result in a successful payment in the selected period.')}
   ${panel('wallet', 'Collection efficiency', [mini('Collected relative to outstanding', fPct(m.ratio))], 'Successful collection amount as a share of the outstanding amount at call time.')}
   ${card('Segment performance', bars({ fmt: fPct, lw: 70, cats: riskCats.map(([r]) => ({ short: r + ' risk', long: r + ' risk' })), series: [{ name: 'Collection conversion rate', color: BLUE, vals: riskCats.map(r => r[1]) }] }), 'Collection conversion rate by risk segment at call')}
  </div>`;
}

function impact(ix, m) {
  const sorted = (g, name, f) => [...g].filter(([, a]) => a.esc != null).sort((a, b) => b[1].esc - a[1].esc).map(([k, a]) => [k, a, name(k), f && f(k)]);
  const escBars = (rowsIn, lw) => bars({ fmt: fPct, lw, cats: rowsIn.map(r => ({ short: r[2], long: r[2], f: r[3] })), series: [{ name: 'Escalation rate', color: BLUE, vals: rowsIn.map(r => r[1].esc) }] });
  const intents = sorted(by(ix, i => C.intent[i] || null), intentName, k => 'intent:' + k);
  const bots = [...by(ix, i => rBot[i])].sort((a, b) => a[0] - b[0]);
  const sent = sorted(by(ix, i => (C.sentiment[i] >= 0 ? C.sentiment[i] : null)), k => DATA.sentiment[k]);
  const segs = sorted(by(ix, i => C.segment[i]), k => DATA.segments[k], k => 'seg:' + k);
  return `<div class="kpis">${kpi('esc', 'Escalation rate', fPct(m.esc))}${kpi('shield', 'Containment rate', fPct(m.cont))}${kpi('user', 'Agent calls avoided', fInt(m.avoided))}${kpi('clock', 'Agent hours freed (hrs)', fDec(m.hours))}${kpi('user', 'FTE capacity freed', fDec(m.fte))}${kpi('rupee', 'Estimated cost avoided', fInr(m.cost))}</div>
  <div class="grid">
   ${card('Escalation by intent', `<div style="max-height:236px;overflow:auto">${escBars(intents, 118)}</div>`, 'Share of connected calls passed to a human agent')}
   ${card('Escalation by bot', cols({ fmt: fPct, cats: bots.map(([k]) => ({ short: BOTS[k], long: BOTS[k], f: 'bot:' + k })), series: [{ name: 'Escalation rate', color: BLUE, vals: bots.map(([, a]) => a.esc) }] }))}
   ${card('Escalation by sentiment', escBars(sent, 70))}
   ${card('Escalation by customer segment', escBars(segs, 80), 'Click a bar to filter')}
   ${card('Agent capacity freed trend', cols({ cats: monthCats(), fmt: fDec, series: [{ name: 'Agent hours freed', color: BLUE, vals: byMonth(ix, a => a.hours) }] }), 'Agent hours freed per month')}
   ${card('Business impact summary', `<table class="sum"><thead><tr><th>Metric</th><th>Actual</th><th>Scenario additional</th></tr></thead><tbody>
     <tr><td>Agent calls avoided</td><td>${fInt(m.avoided)}</td><td>${fInt(m.addCalls)}</td></tr>
     <tr><td>Agent hours freed</td><td>${fDec(m.hours)}</td><td>${fDec(m.addHours)}</td></tr>
     <tr><td>FTE capacity freed</td><td>${fDec(m.fte)}</td><td>n/a</td></tr>
     <tr><td>Estimated cost avoided</td><td>${fInr(m.cost)}</td><td>${fInr(m.addCost)}</td></tr></tbody></table>`, `Scenario: containment ${Math.round(S.imp * 100)} points higher, using the assumptions below`)}
  </div>
  <div class="grid">
   ${panel('esc', 'Human intervention', [mini('Escalation rate', fPct(m.esc)), mini('Containment rate', fPct(m.cont))], 'Escalation rates vary across intents, bots, sentiment categories and customer segments in this dataset.')}
   ${panel('clock', 'Capacity impact', [mini('Calls avoided', fInt(m.avoided)), mini('Hours freed', fDec(m.hours)), mini('FTE freed', fDec(m.fte))], 'Contained calls convert into agent hours and FTE capacity freed. Scenario additional values use the assumptions below.')}
   ${card('Escalation rate trend', line({ cats: monthCats(), fmt: fPct, series: [{ name: 'Escalation rate', color: BLUE, vals: byMonth(ix, a => a.esc) }] }), 'Monthly escalation rate across the selected period')}
  </div>`;
}
const SHOW = { dur: v => v + ' s', hrs: v => v + ' h', cost: v => '₹' + v, imp: v => '+' + Math.round(v * 100) + ' pts' };
function scenario() {
  const slider = (key, label, min, max, step) => `<div><label for="w-${key}">${label}<b id="o-${key}">${SHOW[key](S[key])}</b></label><input type="range" id="w-${key}" min="${min}" max="${max}" step="${step}" value="${S[key]}" data-show="${key}"></div>`;
  return card('Scenario assumptions', `<div class="scn">${slider('dur', 'Agent time per call', 0, 600, 10)}${slider('hrs', 'Productive hours per agent a day', 0.5, 12, 0.5)}${slider('cost', 'Cost per agent call', 0, 200, 5)}${slider('imp', 'Containment improvement', 0, 0.5, 0.01)}</div><p class="sub" style="margin-top:8px"><a href="#" id="scn-reset" style="color:var(--blue)">Back to defaults</a></p>`, "The Power BI model's what-if parameters. Defaults here: 300 s, 6 h, ₹40 per call (the Power BI model uses ₹50), +5 points. FTE assumes 30 working days.");
}

// ---------- shell ----------
const $ = id => document.getElementById(id);
function filtersUI() {
  const sel = (key, label, opts) => `<div><label for="f-${key}">${label}</label><select id="f-${key}" data-k="${key}"><option value="${key === 'intent' ? 0 : -1}">All</option>${opts.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select></div>`;
  $('filters').innerHTML = sel('type', 'Campaign type', TYPES.map((t, k) => [k, t])) + sel('bot', 'Bot', BOTS.map((b, k) => [k, b])) + sel('seg', 'Customer segment', DATA.segments.map((s, k) => [k, s])) + sel('intent', 'Intent', DATA.intents.map((s, k) => [k + 1, s]).sort((a, b) => a[1].localeCompare(b[1])));
  for (const k of ['d0', 'd1']) { $(k).min = DATA.start; $(k).max = DATA.end; }
}
function page() { return PAGES.find(p => '#' + p.id === location.hash) || PAGES[0]; }
function render() {
  const p = page();
  $('nav').innerHTML = PAGES.map(q => `<a href="#${q.id}"${q === p ? ' aria-current="page"' : ''}><img src="img/ic_nav_${q.nav}${q === p ? '_active' : ''}.png" alt="">${esc(q.name)}</a>`).join('');
  $('title').textContent = p.name; $('q').textContent = p.q; $('hic').src = `img/ic_hdr_${p.hdr}.png`;
  document.title = p.name + ' · Insightal AI';
  for (const k of ['type', 'bot', 'seg', 'intent']) $('f-' + k).value = S[k];
  $('d0').value = S.d0; $('d1').value = S.d1;
  update();
  $('x').innerHTML = p.id === 'business-impact' ? scenario() : '';
  $('x').style.display = p.id === 'business-impact' ? '' : 'none';
}
function update() { const ix = rows(); $('v').innerHTML = page().render(ix, agg(ix)); }
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.k) { S[t.dataset.k] = +t.value; render(); }
  if (t.id === 'd0' || t.id === 'd1') {
    let v = t.value || DEF[t.id];
    v = v < DATA.start ? DATA.start : v > DATA.end ? DATA.end : v;
    S[t.id] = v;
    if (S.d0 > S.d1) S[t.id === 'd0' ? 'd1' : 'd0'] = v;
    render();
  }
});
document.addEventListener('input', e => {
  const k = e.target.dataset.show; if (!k) return;
  S[k] = +e.target.value; $('o-' + k).textContent = SHOW[k](S[k]); update();
});
document.addEventListener('click', e => {
  if (e.target.id === 'scn-reset') { e.preventDefault(); Object.assign(S, SCN); render(); return; }
  const t = e.target.closest('[data-f]'); if (!t) return;
  const [k, v] = t.dataset.f.split(':');
  S[k] = S[k] === +v ? DEF[k] : +v;
  hideTip(); render();
});
$('reset').onclick = () => { Object.assign(S, DEF); render(); };
const tip = $('tip'), hideTip = () => (tip.style.display = 'none');
document.addEventListener('mousemove', e => {
  const t = e.target.closest && e.target.closest('[data-t]');
  if (!t) return hideTip();
  tip.innerHTML = t.dataset.t; tip.style.display = 'block';
  const r = tip.getBoundingClientRect(), x = e.clientX + 14 + r.width > innerWidth ? e.clientX - r.width - 10 : e.clientX + 14;
  tip.style.left = x + 'px'; tip.style.top = Math.max(4, e.clientY - r.height - 10) + 'px';
});
document.addEventListener('scroll', hideTip, { passive: true });
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
filtersUI(); render();
