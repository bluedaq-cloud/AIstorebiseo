import { expandPeriod } from './adapters.js?v=20261211b';
// 달별로 쌓기 — 새 달을 올리면 더하고, 같은 달·같은 종류를 다시 올리면 바꾼다.
// 저장 모양: { tables: { daily, products, hourly, channels }, checks, fileInfo }

const KEYS = {
  daily: (x) => x.date.slice(0, 7),
  monthly: (x) => x.month,
  products: (x) => x.period,
  hourly: (x) => x.period,
  channels: (x) => x.period,
};
// 파일 종류 → 그 파일이 채우는 표
const GROUP = { daily: 'daily', monthly: 'monthly', weekdaySummary: 'daily', hourlySummary: 'hourly', hourlyProducts: 'hourly', products: 'products', channels: 'channels' };

export const emptyData = () => ({ tables: { daily: [], monthly: [], products: [], hourly: [], channels: [] }, checks: [], fileInfo: [] });

// 예전 저장본(시간별 상품 원자료를 통째로 저장하던 것)을 가볍게
export function slimData(d) {
  if (!d?.tables) return d;
  delete d.tables.hourlyProducts;
  delete d.tables.summaries;
  for (const k of Object.keys(KEYS)) d.tables[k] ||= [];
  d.checks ||= []; d.fileInfo ||= [];
  return d;
}

export function mergeData(old, add) {
  const base = old?.tables ? slimData(old) : emptyData();
  const keys = new Set();
  for (const [k, f] of Object.entries(KEYS)) for (const x of add.tables[k] || []) keys.add(`${k}|${f(x)}`);
  const tables = {};
  for (const [k, f] of Object.entries(KEYS)) {
    tables[k] = [...base.tables[k].filter((x) => !keys.has(`${k}|${f(x)}`)), ...(add.tables[k] || [])];
  }
  tables.daily.sort((a, b) => a.date.localeCompare(b.date));
  tables.monthly.sort((a, b) => a.month.localeCompare(b.month));
  tables.hourly.sort((a, b) => String(a.period).localeCompare(String(b.period)) || a.hour - b.hour);

  // 파일 목록·검산: 새 자료가 그 달·그 종류를 대신하면 옛 기록을 지운다. 같은 이름 파일도 바꾼다.
  const names = new Set(add.fileInfo.map((f) => f.name));
  const replaced = (kind, periods, name) => {
    if (names.has(name)) return true;
    const g = GROUP[kind];
    return !!g && (periods || []).length > 0 && periods.every((p) => keys.has(`${g}|${p}`));
  };
  const fileInfo = [...base.fileInfo.filter((f) => !replaced(f.kind, f.periods, f.name)), ...add.fileInfo];
  const checks = [...base.checks.filter((c) => !replaced(c.kind, c.periods, c.file)), ...add.checks];
  return { tables, checks, fileInfo };
}

// 달마다 어떤 자료가 있는지 (화면 표시용)
export function monthCoverage(d) {
  const t = d?.tables;
  if (!t) return [];
  const map = new Map();
  const add = (m, kind) => { if (!/^\d{4}-\d{2}$/.test(m || '')) return; (map.get(m) || map.set(m, new Set()).get(m)).add(kind); };
  for (const x of t.daily) add(x.date.slice(0, 7), 'daily');
  for (const x of t.monthly || []) add(x.month, 'monthly');
  for (const x of t.products) for (const m of expandPeriod(x.period)) add(m, 'products');
  for (const x of t.hourly) add(x.period, 'hourly');
  for (const x of t.channels) add(x.period, 'channels');
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, kinds]) => ({
    month, kinds, days: t.daily.filter((x) => x.date.startsWith(month)).length,
  }));
}
