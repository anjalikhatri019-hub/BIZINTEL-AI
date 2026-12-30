"use client";
import { useId, useRef, useState } from 'react';
import { ChartColumn, ChartLine, Download, Table2 } from 'lucide-react';
import { money } from '../lib/analytics';
import { download } from '../lib/reports';

export type ChartRow = { label: string; values: (number | null)[]; x?: number };
export type ChartSeries = { name: string; color: string; dashed?: boolean };
export const chartColors = ['#70b1ff', '#41dec0', '#c0a0ff', '#ffc77a'];

export function ForecastChart({ title, rows, series, unit, initialBars = false }: { title: string; rows: ChartRow[]; series: ChartSeries[]; unit: string; initialBars?: boolean }) {
  const uid = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [bars, setBars] = useState(initialBars), [table, setTable] = useState(false);
  const [selection, setSelection] = useState<number | null>(null), [hidden, setHidden] = useState<number[]>([]);
  const selected = Math.min(selection ?? rows.length - 1, rows.length - 1);
  const available = series.map((_, i) => i).filter(i => rows.some(r => r.values[i] !== null && Number.isFinite(r.values[i])));
  const shown = available.filter(i => !hidden.includes(i));
  const visible = shown.length ? shown : available.slice(0, 1);
  const values = rows.flatMap(r => r.values.filter((v, i): v is number => v !== null && Number.isFinite(v) && visible.includes(i)));
  if (!rows.length || !values.length) return <p className="fc-empty">No chart values are available for this selection.</p>;
  const min = Math.min(0, ...values), max = Math.max(0, ...values), span = max - min || 1;
  const low = min < 0 ? min - span * .08 : 0, high = max + span * .12;
  const left = 85, right = 825, top = 22, bottom = 234;
  const y = (v: number) => bottom - (v - low) / (high - low) * (bottom - top);
  const firstX = rows[0].x ?? 0, lastX = rows.at(-1)!.x ?? rows.length - 1;
  const step = Math.min(65, (right - left) / Math.max(rows.length, 1));
  const inset = bars ? step / 2 : 0;
  const x = (i: number) => rows.length === 1 ? (left + right) / 2 : left + inset + ((rows[i].x ?? i) - firstX) / (lastX - firstX || 1) * (right - left - 2 * inset);
  const path = (s: number) => rows.map((r, i) => {
    const v = r.values[s];
    if (v === null || !Number.isFinite(v)) return '';
    const broken = !i || rows[i - 1].values[s] === null || ((r.x ?? i) - (rows[i - 1].x ?? i - 1) > 1);
    return `${broken ? 'M' : 'L'}${x(i)},${y(v)}`;
  }).join(' ');
  return <div className="fc-chart">
    <div className="fc-chart-toolbar"><div className="fc-legend" aria-label={`${title} series`}>{series.map((s, i) => <button key={s.name} aria-pressed={visible.includes(i)} disabled={!available.includes(i)} onClick={() => setHidden(h => h.includes(i) ? h.filter(n => n !== i) : visible.length > 1 ? [...h, i] : h)}><span style={{ background: s.color }} />{s.name}</button>)}</div><div className="actions"><button className="btn square" title={bars ? 'Show line chart' : 'Show bar chart'} aria-label={bars ? 'Show line chart' : 'Show bar chart'} onClick={() => setBars(!bars)}>{bars ? <ChartLine size={17} /> : <ChartColumn size={17} />}</button><button className="btn square" aria-label={`Show ${title} table`} title="Show chart data" aria-pressed={table} onClick={() => setTable(!table)}><Table2 size={17} /></button><button className="btn square" aria-label={`Download ${title} chart`} title="Download chart as SVG" onClick={() => { if (svg.current) download(`BIZINTEL-${title.replace(/[^a-z0-9 -]/gi, '')}.svg`, svg.current.outerHTML, 'image/svg+xml'); }}><Download size={17} /></button></div></div>
    <div className="fc-plot-scroll"><svg ref={svg} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 295" role="group" aria-label={`${title}. Select a point to inspect its values.`} style={{ background: '#101a30', color: '#b8c8e7', fontFamily: 'Arial, sans-serif' }}>
      <title>{title}</title><desc>{series.map(s => s.name).join(', ')}. Values in {unit || 'units'}. {rows.length} points. Full values are available in the chart table.</desc>
      {[0, 1, 2, 3, 4].map(i => { const v = low + (high - low) * i / 4; return <g key={i}><line x1={left} y1={y(v)} x2={right} y2={y(v)} stroke="#293851" strokeDasharray="3 5" /><text x={left - 10} y={y(v) + 5} textAnchor="end" fill="#b8c8e7" fontSize="14">{money(v, unit, true)}</text></g>; })}
      <line x1={left} x2={right} y1={y(0)} y2={y(0)} stroke="#667891" />
      {visible.map((s, index) => bars ? <g key={s}>{rows.map((r, i) => r.values[s] !== null && <rect key={i} x={x(i) - step / 2 + index * step / visible.length} y={Math.min(y(r.values[s]!), y(0))} width={Math.max(2, step / visible.length - 3)} height={Math.max(1, Math.abs(y(r.values[s]!) - y(0)))} rx="3" fill={series[s].color} opacity=".85" />)}</g> : <path key={s} d={path(s)} fill="none" stroke={series[s].color} strokeWidth="3" strokeDasharray={series[s].dashed ? '7 6' : undefined} />)}
      <line x1={x(selected)} x2={x(selected)} y1={top} y2={bottom} stroke="#a4b9db" strokeDasharray="4 4" opacity=".6" />
      {rows.map((r, i) => <g key={i} role="button" tabIndex={i === selected ? 0 : -1} aria-label={`${r.label}: ${r.values.map((v, j) => v === null ? '' : `${series[j].name} ${money(v, unit)}`).filter(Boolean).join(', ')}`} onMouseEnter={() => setSelection(i)} onFocus={() => setSelection(i)} onClick={() => setSelection(i)} onKeyDown={e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const next = Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1))); setSelection(next); (e.currentTarget.parentElement?.querySelectorAll<SVGGElement>('[role="button"]')[next])?.focus(); } }}>
        <rect x={x(i) - Math.min(20, step / 2)} y={top} width={Math.min(40, step)} height={bottom - top} fill="transparent" />
        {visible.map(s => r.values[s] === null ? null : <circle key={s} cx={x(i)} cy={y(r.values[s]!)} r={i === selected ? 5 : 3} fill={series[s].color} stroke="#101a30" strokeWidth="2" />)}
        {(i === 0 || i === rows.length - 1 || (rows.length <= 8) || i % Math.ceil(rows.length / 5) === 0) && <text x={x(i)} y={266} fill="#b8c8e7" textAnchor="middle" fontSize="14">{r.label.length > 18 ? r.label.slice(0, 16) + '…' : r.label}</text>}
      </g>)}
    </svg></div>
    <div className="fc-chart-readout"><label htmlFor={uid}>Inspect<select id={uid} value={selected} onChange={e => setSelection(+e.target.value)}>{rows.map((r, i) => <option value={i} key={i}>{r.label}</option>)}</select></label><div aria-live="polite">{series.map((s, i) => <span key={s.name}><small>{s.name}</small><b style={{ color: s.color }}>{rows[selected].values[i] === null ? '—' : money(rows[selected].values[i]!, unit)}</b></span>)}</div></div>
    {table && <div className="gridtable"><table><caption>{title} · {unit || 'units'}</caption><thead><tr><th>Period / category</th>{series.map(s => <th key={s.name}>{s.name}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}><th scope="row">{r.label}</th>{r.values.map((v, j) => <td key={j}>{v === null ? '—' : money(v, unit)}</td>)}</tr>)}</tbody></table></div>}
  </div>;
}

export function ForecastIllustration() {
  return <svg className="fc-illustration" viewBox="0 0 420 160" role="img" aria-label="Illustration: business records become a forecast, then scenarios and decisions. Decorative shapes are not dataset values.">
    <defs><linearGradient id="forecast-art-glow"><stop stopColor="#70b1ff" /><stop offset="1" stopColor="#bfa0ff" /></linearGradient></defs>
    <path d="M87 70H160M265 70H332" stroke="#53698f" strokeWidth="2" strokeDasharray="4 6" />
    <rect x="14" y="25" width="76" height="92" rx="14" fill="#142440" stroke="#3b5982" />
    {[0, 1, 2, 3].map(i => <g key={i}><rect x="27" y={43 + i * 16} width="9" height="6" rx="2" fill="#75afff" /><path d={`M44 ${46 + i * 16}h29`} stroke="#6682ad" strokeWidth="4" strokeLinecap="round" /></g>)}
    <rect x="143" y="13" width="128" height="114" rx="18" fill="#142440" stroke="#6186c1" />
    <path d="M157 101h99M157 39v62" stroke="#334b70" /><path d="m158 91 21-14 19 5 18-23 19 7 21-33" fill="none" stroke="url(#forecast-art-glow)" strokeWidth="4" />
    <path d="M330 70l22-33m-22 33h28m-28 0 22 33" stroke="#7e8fb5" strokeWidth="2" />
    {[37, 70, 103].map((y, i) => <circle key={y} cx="364" cy={y} r="11" fill={['#41dec0', '#70b1ff', '#c0a0ff'][i]} opacity=".9" />)}
    <g fill="#c6d5ed" fontSize="13" fontFamily="Arial, sans-serif" textAnchor="middle"><text x="52" y="147">Your data</text><text x="207" y="147">Forecast</text><text x="355" y="147">Decisions</text></g>
  </svg>;
}
