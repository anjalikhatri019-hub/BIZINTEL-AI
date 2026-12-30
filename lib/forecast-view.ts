import { type Analysis, type Config, type Sheet, type Cell, numeric, parseDay, measure, text, predict } from './analytics.ts';

export type Projection = NonNullable<ReturnType<typeof predict>>;
export const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function forecastSummary(result: Projection) {
  const h = result.future.length;
  const recent = result.points.slice(-h);
  const comparable = recent.length === h && recent.at(-1)!.k - recent[0].k + 1 === h;
  const projected = total(result.future.map(p => p.v));
  const previous = comparable ? total(recent.map(p => p.v)) : null;
  return { projected, average: projected / h, previous, change: previous !== null && previous > 0 ? (projected - previous) / previous * 100 : null };
}

export function scenarioRows(result: Projection, adjustment: number, target?: number) {
  const rate = Number.isFinite(adjustment) ? Math.max(-50, Math.min(50, adjustment)) : 0;
  const validTarget = typeof target === 'number' && Number.isFinite(target) && target > 0 ? target : null;
  let cumulative = 0;
  return result.future.map((p, i) => {
    cumulative += p.v;
    // A fixed percentage of each baseline magnitude; not compounding or an uncertainty interval.
    const scenario = p.v + Math.abs(p.v) * rate / 100;
    return { ...p, scenario, difference: scenario - p.v, cumulative, target: validTarget, cumulativeTarget: validTarget === null ? null : validTarget * (i + 1), gap: validTarget === null ? null : p.v - validTarget };
  });
}

export function forecastHealth(a: Analysis, c: Config, result: Projection) {
  const invalidDates = a.rows.filter(r => parseDay(r[c.date]) === null).length;
  const invalidValues = c.value < 0 ? 0 : a.rows.filter(r => numeric(r[c.value]) === null).length;
  return [
    { name: 'History depth', value: `${result.points.length} periods`, ok: result.points.length >= 12, detail: result.points.length >= 12 ? 'At least 12 training periods are available. Seasonality is not modelled by these methods.' : 'A short history can make projections unstable; add more complete periods.' },
    { name: 'Calendar continuity', value: `${result.gaps} gaps`, ok: result.gaps === 0, detail: result.gaps ? (result.gapPolicy === 'zero' ? 'Missing periods were filled with zero by your choice.' : 'Missing periods are unknown and skipped; they are not treated as zero.') : 'No gaps between the training periods.' },
    { name: 'Usable dates', value: `${invalidDates} excluded rows`, ok: invalidDates === 0, detail: 'Counts rows in the current filtered selection without a usable date. Date filters may already exclude other invalid rows.' },
    { name: 'Usable measure', value: `${invalidValues} excluded rows`, ok: invalidValues === 0, detail: c.value < 0 ? 'This forecast counts rows.' : 'Rows without a numeric measure do not enter forecast history.' },
    { name: 'Error range', value: result.rangeValidation.available ? 'One step validated' : 'Not validated', ok: result.rangeValidation.available, detail: result.rangeValidation.available ? 'Only the first future period has a validated empirical range. Later horizons are not validated.' : 'Requires 21 observations, no calendar gaps, and acceptable held-out coverage. No confidence percentage is claimed.' },
  ];
}

export function categoryForecasts(a: Analysis, c: Config, column: number, result: Projection) {
  if (column < 0) return [];
  const grouped = new Map<string, Map<number, number>>();
  for (const row of a.rows) {
    const date = parseDay(row[c.date]);
    if (date === null || (c.value >= 0 && numeric(row[c.value]) === null)) continue;
    const d = new Date(date), k = a.weekly ? Math.floor((date - Date.UTC(1970, 0, 5)) / (7 * 86400000)) : d.getUTCFullYear() * 12 + d.getUTCMonth();
    const group = text(row[column]);
    if (!grouped.has(group)) grouped.set(group, new Map());
    const bins = grouped.get(group)!;
    bins.set(k, (bins.get(k) || 0) + measure(row, c));
  }
  const end = result.points.at(-1)!.k;
  return [...grouped.entries()].map(([name, bins]) => {
    const history = [...bins].filter(([k]) => k <= end).sort(([x], [y]) => x - y).map(([k, v]) => ({ k, v, label: a.labelAt(k) }));
    return { name, history, observed: total(history.map(p => p.v)) };
  }).sort((x, y) => y.observed - x.observed).slice(0, 6).map(group => {
    const projection = group.history.at(-1)?.k === end ? predict({ ...a, history: group.history }, result.future.length, c.forecast?.model || 'Auto', { gaps: c.forecast?.gaps || 'skip' }) : null;
    return { ...group, projection, projected: projection ? total(projection.future.map(p => p.v)) : null, reason: group.history.at(-1)?.k !== end ? 'No observation in the latest training period' : !projection ? 'Fewer than four usable periods' : `${projection.chosen.name} · ${projection.gaps} gaps` };
  });
}

export type ReportSection = { title: string; note: string; headers: string[]; rows: Cell[][] };
export function forecastReportHTML(title: string, context: string, sections: ReportSection[]) {
  const esc = (x: Cell) => String(typeof x === 'number' ? x.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : x ?? 'Not available').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
  const chart = (s: ReportSection) => {
    const points = s.rows.filter(row => typeof row[1] === 'number' && Number.isFinite(row[1]));
    if (!points.length) return '';
    const values = points.map(row => row[1] as number), min = Math.min(0, ...values), max = Math.max(0, ...values), span = max - min || 1;
    const y = (v: number) => 155 - (v - min) / span * 130, width = 680 / points.length;
    return `<figure><figcaption>${esc(s.headers[1])} · visual summary (exact values below)</figcaption><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 210" role="img" aria-label="${esc(s.headers[1])}"><line x1="45" y1="${y(0)}" x2="730" y2="${y(0)}" stroke="#9aaac3"/>${points.map((row, i) => `<g><title>${esc(row[0])}: ${esc(row[1])}</title><rect x="${45 + i * width + 3}" y="${Math.min(y(row[1] as number), y(0))}" width="${Math.max(2, width - 6)}" height="${Math.max(1, Math.abs(y(row[1] as number) - y(0)))}" rx="3" fill="#3d77cb"/><text x="${45 + (i + .5) * width}" y="185" font-size="11" text-anchor="middle" fill="#243b5d">${esc(String(row[0]).slice(0, 18))}</text></g>`).join('')}</svg></figure>`;
  };
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{font:16px system-ui;color:#18243b;max-width:1100px;margin:40px auto;padding:0 24px;line-height:1.6}h1{color:#2756ae}h2{margin-top:36px}p{color:#46536b}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:10px;text-align:left;border:1px solid #d6deea;overflow-wrap:anywhere}th{background:#edf3ff}section{overflow:auto}tr{break-inside:avoid}svg{width:100%;max-height:200px}@media print{body{margin:0;font-size:12px}table{font-size:11px}section{overflow:visible}h2{break-after:avoid}}</style><body><h1>${esc(title)}</h1><p>${esc(context)}</p><p>Use your browser’s Print command to print or save this report as a PDF. Estimates and assumed scenarios are not guarantees.</p>${sections.map(s => `<section><h2>${esc(s.title)}</h2><p>${esc(s.note)}</p>${chart(s)}<table><thead><tr>${s.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`).join('')}</body></html>`;
}
