// 서버 보관 (AWS) — 시범 매장의 매출 통계(표준 표)와 예측 리포트 숫자를 다온시스템 서버에 보낸다.
// 설계: docs/서버설계안.md · 서버 틀: server/template.yaml
// SERVER_URL이 비어 있으면 아무것도 보내지 않고, 화면에도 서버 보관 안내를 보이지 않는다.
// 보내지 않는 것: 엑셀 원본·파일 이름, 법인명·사업자번호(읽을 때 이미 버림), 매장명, 연락처, 아이디·비밀번호, 홍보글.
// 매장명과 POS의 매장(구역) 이름은 보내기 전에 '구역1'처럼 바꾼다.

// CloudFormation 스택 aistorebiseo-trial(시드니 ap-southeast-2)의 ApiUrl (2026-12-11 배포).
// 비밀값이 아니다 — 매장 열쇠가 있어야 올릴 수 있고, 다른 사이트에서는 브라우저가 막는다(CORS).
export const SERVER_URL = 'https://c2rkstvw75.execute-api.ap-southeast-2.amazonaws.com';
export const SITE_VERSION = '20261211';
const SCHEMA = 1;

// 로컬(localhost)에서는 실서버로 보내지 않는다 — 시험 자료가 실제 매장 자료에 섞이지 않게.
// 로컬 시험은 localStorage 'aisb.devServer'에 시험 서버 주소를 넣을 때만 켜진다.
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const serverUrl = () => (LOCAL ? (localStorage.getItem('aisb.devServer') || '') : SERVER_URL).replace(/\/+$/, '');
export const serverOn = () => !!serverUrl();

const OUTBOX = (id) => `aisb.outbox.${id}`;
const LAST = (id) => `aisb.sent.${id}`;

// 지역 글자 → 시·도 (그 아래는 보내지 않는다)
const SIDO = [['서울', /^서울/], ['부산', /^부산/], ['대구', /^대구/], ['인천', /^인천/], ['광주', /^광주(광역시|시)?(\s|$)|^광주광역/], ['대전', /^대전/],
  ['울산', /^울산/], ['세종', /^세종/], ['경기', /^경기/], ['강원', /^강원/], ['충북', /^(충북|충청북)/], ['충남', /^(충남|충청남)/],
  ['전북', /^(전북|전라북)/], ['전남', /^(전남|전라남)/], ['경북', /^(경북|경상북)/], ['경남', /^(경남|경상남)/], ['제주', /^제주/]];
export const sidoOf = (region) => { const r = String(region || '').trim(); return (SIDO.find(([, re]) => re.test(r)) || [''])[0]; };

async function post(path, body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(serverUrl() + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    let data = null; try { data = await res.json(); } catch { /* 빈 응답 */ }
    return { ok: res.ok, status: res.status, data };
  } finally { clearTimeout(t); }
}

// 가입: 시범 참여 코드를 서버가 확인하고 매장 번호·올리기 열쇠를 준다. 아이디·매장명은 보내지 않는다.
export async function registerStore({ code, storeType, industry, region }) {
  try {
    const r = await post('/register', { code, storeType, industry: String(industry || '').slice(0, 40), sido: sidoOf(region), site: SITE_VERSION });
    if (r.ok && r.data?.storeId && r.data?.key) return { ok: true, server: { storeId: r.data.storeId, key: r.data.key, at: new Date().toISOString() } };
    return { ok: false, reason: r.status === 403 ? 'code' : 'server' };
  } catch { return { ok: false, reason: 'network' }; }
}

// ── 보낼 내용 만들기 ────────────────────────────────
const DROP = new Set(['resid', 'fitted', 'predict', 'beta', 'byM', 'sst', 'sse', 'ssr']);
const round = (x) => (Number.isFinite(x) && !Number.isInteger(x) ? +x.toPrecision(6) : x);

// 매장명·POS 매장(구역) 이름을 '구역1'처럼 바꾸는 함수
function masker(tables, store) {
  const names = new Map();
  for (const t of ['products', 'hourlyProducts']) for (const r of tables[t] || []) if (r.zone && !names.has(r.zone)) names.set(r.zone, `구역${names.size + 1}`);
  if (store?.name && store.name.length >= 2 && !names.has(store.name)) names.set(store.name, '매장');
  const list = [...names].filter(([n]) => n.length >= 2).sort((a, b) => b[0].length - a[0].length);
  return (s) => { for (const [n, a] of list) if (s.includes(n)) s = s.split(n).join(a); return s; };
}

export function buildPayload({ tables, res, store, fileInfo = [], checks = [] }) {
  const mask = masker(tables, store);
  const clean = (o) => JSON.parse(JSON.stringify(o, (k, v) => (DROP.has(k) || typeof v === 'function' ? undefined
    : typeof v === 'string' ? mask(v) : typeof v === 'number' ? round(v) : v)));
  const kinds = {};
  for (const f of fileInfo) (kinds[f.kind] ||= new Set()); for (const f of fileInfo) for (const p of f.periods || []) kinds[f.kind].add(p);
  return {
    schema: SCHEMA, site: SITE_VERSION, at: new Date().toISOString(),
    store: { storeType: store?.storeType || '', industry: mask(String(store?.industry || '')).slice(0, 40), sido: sidoOf(store?.region) },
    files: Object.fromEntries(Object.entries(kinds).map(([k, s]) => [k, [...s].sort()])),
    checks: { n: checks.length, ok: checks.filter((c) => c.ok).length },
    tables: clean({ daily: tables.daily || [], monthly: tables.monthly || [], products: tables.products || [], hourly: tables.hourly || [], channels: tables.channels || [] }),
    report: clean(res),
  };
}

async function gzipB64(obj) {
  const stream = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

// 보내기: 실패하면 마지막 1건만 이 브라우저에 두었다가 다음에 다시 보낸다
export async function sendPayload(userId, server, payload) {
  const gz = await gzipB64(payload);
  const item = { storeId: server.storeId, key: server.key, schema: SCHEMA, gz };
  return trySend(userId, item, { at: payload.at, rows: Object.fromEntries(Object.entries(payload.tables).map(([k, v]) => [k, v.length])), kb: Math.round(gz.length * 0.75 / 1024), preview: previewPayload(payload) });
}
async function trySend(userId, item, info) {
  try {
    const r = await post('/upload', item);
    if (r.ok) { localStorage.removeItem(OUTBOX(userId)); localStorage.setItem(LAST(userId), JSON.stringify({ ...info, sentAt: r.data?.at || new Date().toISOString() })); return { ok: true }; }
    if (r.status === 401) { localStorage.removeItem(OUTBOX(userId)); return { ok: false, reason: 'auth' }; }
  } catch { /* 인터넷 끊김 등 */ }
  try { localStorage.setItem(OUTBOX(userId), JSON.stringify({ item, info })); } catch { /* 저장 공간 부족 — 다음 리포트 때 다시 */ }
  return { ok: false, reason: 'retry' };
}
export async function retryOutbox(userId) {
  let o = null; try { o = JSON.parse(localStorage.getItem(OUTBOX(userId)) || 'null'); } catch { /* 깨진 값 */ }
  return o ? trySend(userId, o.item, o.info) : null;
}
export const lastSent = (userId) => { try { return JSON.parse(localStorage.getItem(LAST(userId)) || 'null'); } catch { return null; } };
export const hasOutbox = (userId) => !!localStorage.getItem(OUTBOX(userId));

// [보낼 내용 보기] — 표는 앞 3줄만 보여 주고 줄 수를 적는다
export function previewPayload(payload) {
  const p = structuredClone(payload);
  for (const [k, v] of Object.entries(p.tables)) p.tables[k] = v.length > 3 ? [...v.slice(0, 3), `… 모두 ${v.length}줄`] : v;
  const rep = JSON.stringify(p.report);
  p.report = `예측 리포트 숫자 결과 (항목 ${Object.keys(payload.report || {}).length}개, 약 ${Math.round(rep.length / 1024)}KB): ${Object.keys(payload.report || {}).join(', ')}`;
  return JSON.stringify(p, null, 2);
}
