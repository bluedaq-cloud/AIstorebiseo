// 읽기 어댑터 — 양식이 제각각인 엑셀/CSV를 "표준 표"로 바꾼다.
// 분석 코드는 표준 표만 본다. 새 양식이 오면 여기 대응표(SYN)와 판별 규칙만 고친다.
//
// 표준 표
//   daily    : { date:'YYYY-MM-DD', sales, orders }
//   products : { period:'YYYY-MM', zone, category, product, qty, amount }
//   hourly   : { period, hour(0~23), qty, amount }            (전체 매장 합)
//   hourlyProducts : { period, zone, product, hour, qty, amount }
//   channels : { period, channel, sub, delivery, orders, sales, discount }
//
// 법인명·사업자번호 열은 읽지 않는다 (저장·표시하지 않음).

import { readXlsx, readCsv } from './xlsx.js?v=20261210d';

// 열 이름 대응표: 표준 이름 → 양식별로 쓰이는 이름들 (공백 무시 비교)
export const SYN = {
  date: ['영업일자', '일자', '날짜', '매출일자', '판매일자', 'date'],
  period: ['영업기간', '기간'],
  weekday: ['요일'],
  hourLabel: ['영업시간', '시간대', '시간'],
  sales: ['실매출', '실매출액', '실판매금액', '매출', '매출액', 'sales'],
  orders: ['주문건수', '주문수', '거래건수', '결제건수', '건수', 'orders'],
  zone: ['매장명', '매장', '구역'],
  category: ['판매카테고리', '판매카테고리명', '카테고리', '카테고리명', '분류', '상품분류'],
  product: ['상품명', '메뉴명', '품목명', '상품'],
  qty: ['판매수량', '수량'],
  amount: ['실판매금액', '실상품매출', '실매출', '판매금액', '매출금액', '금액'],
  channel: ['주문채널', '채널'],
  sub: ['세부채널'],
  delivery: ['전달방식'],
  discount: ['총할인', '할인합계', '할인 합계', '할인금액'],
  month: ['영업월', '매출월', '년월', '월'],
  gross: ['매출금액', '총매출', '총매출액'],
};

// 'YYYY-MM~YYYY-MM' → 그 사이 달 목록
export function expandPeriod(p) {
  const m = /^(\d{4})-(\d{2})~(\d{4})-(\d{2})$/.exec(p || '');
  if (!m) return [p];
  const out = [];
  for (let y = +m[1], mo = +m[2]; y < +m[3] || (y === +m[3] && mo <= +m[4]); mo === 12 ? (y++, mo = 1) : mo++) out.push(`${y}-${String(mo).padStart(2, '0')}`);
  return out;
}

const norm = (s) => String(s ?? '').replace(/\s+/g, '').trim();

export function num(v) {
  if (v === null || v === undefined) return 0;
  const s = String(v).replace(/[,\s원]/g, '');
  if (s === '' || s === '-') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

// '26-02-28', '2026-02-28', '2026.02.28', '20260228', 엑셀 날짜 일련번호 → 'YYYY-MM-DD'
export function parseDate(v) {
  const s = String(v ?? '').trim();
  let m = /^(\d{2}|\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(s);
  if (m) {
    const y = m[1].length === 2 ? 2000 + +m[1] : +m[1];
    return `${y}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  }
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

function findHeader(rows, mustAny) {
  for (let i = 0; i < Math.min(rows.length, 8); i++) {
    const cells = rows[i].map(norm);
    if (mustAny.every((group) => group.some((g) => cells.includes(norm(g))))) return i;
  }
  return -1;
}

// 머리줄이 두 줄로 나뉜 양식 (윗줄 '상품명 … 판매량', 아랫줄 '판매수량 · 실 판매금액'): 아랫줄 값이 있으면 그것을, 없으면 윗줄을 쓴다.
// 돌려주는 것: { h: 마지막 머리줄 위치, header } 또는 null
function findHeader2(rows, mustAny) {
  const h = findHeader(rows, mustAny);
  if (h >= 0) return { h, header: rows[h] };
  for (let i = 0; i < Math.min(rows.length - 1, 8); i++) {
    const top = rows[i], sub = rows[i + 1];
    const header = Array.from({ length: Math.max(top.length, sub.length) }, (_, j) => (norm(sub[j]) ? sub[j] : top[j] ?? ''));
    const cells = header.map(norm);
    if (mustAny.every((group) => group.some((g) => cells.includes(norm(g))))) return { h: i + 1, header };
  }
  return null;
}

// 머리줄이 자료 줄보다 한 칸 밀린 양식: 머리줄 중간에 빈 칸(병합된 칸)이 있고, 자료 줄은 그보다 짧다.
// 그런 빈 칸을 빼서 이름을 자료 칸에 맞춘다.
function alignHeader(header, dataRows) {
  const last = (r) => { for (let j = r.length - 1; j >= 0; j--) if (String(r[j] ?? '').trim() !== '') return j; return -1; };
  const hl = last(header), dl = Math.max(-1, ...dataRows.slice(0, 5).map(last));
  if (dl < 0 || dl >= hl) return header;
  const firstName = header.findIndex((v) => String(v ?? '').trim() !== '');
  const out = header.slice(0, firstName + 1);
  let gaps = hl - dl;
  for (let j = firstName + 1; j < header.length; j++) {
    if (gaps > 0 && String(header[j] ?? '').trim() === '' && j < hl) { gaps--; continue; }
    out.push(header[j]);
  }
  return out;
}

function colMap(header) {
  const cells = header.map(norm);
  const map = {};
  for (const [key, names] of Object.entries(SYN)) {
    for (const n of names) {
      const i = cells.indexOf(norm(n));
      if (i >= 0) { map[key] = i; break; }
    }
  }
  return map;
}

const isTotalRow = (r) => /합계|총계|소계|total/i.test(norm(r[0])) || /합계/.test(norm(r[1] ?? ''));

// 파일 이름에서 'N월' 힌트와 내려받은 날짜(연도 추정용)를 뽑는다.
// 이름에 조회 기간(20221001-1130, 20221001~20221130)이 있으면 range로 돌려준다 — 이때 8자리 날짜는 내려받은 날이 아니다.
export function nameHints(name) {
  const m = /(\d{1,2})월/.exec(name);
  // '22년10월', '2022년 10월' — 파일 이름에 연도가 있으면 그대로 쓴다
  const ym = /(?:^|[^\d])(\d{2}|20\d{2})년\s*(\d{1,2})월/.exec(name);
  const year = ym ? (ym[1].length === 2 ? 2000 + +ym[1] : +ym[1]) : null;
  const r = /(20\d{2})(\d{2})(\d{2})\s*[-~_]\s*(?:(20\d{2}))?(\d{2})(\d{2})(?!\d)/.exec(name);
  if (r) {
    const from = `${r[1]}-${r[2]}-${r[3]}`;
    const ty = r[4] ? +r[4] : (+(r[5] + r[6]) < +(r[2] + r[3]) ? +r[1] + 1 : +r[1]);
    const to = `${ty}-${r[5]}-${r[6]}`;
    if (parseDate(from) && +r[5] >= 1 && +r[5] <= 12) return { month: m ? +m[1] : null, year, dlYear: +r[1], dlMonth: null, range: { from, to } };
  }
  const d = /(20\d{2})(\d{2})(\d{2})/.exec(name);
  return { month: ym ? +ym[2] : m ? +m[1] : null, year, dlYear: d ? +d[1] : null, dlMonth: d ? +d[2] : null, range: null };
}

// 조회 기간 → 기간 이름: 한 달 안이면 'YYYY-MM', 여러 달이면 'YYYY-MM~YYYY-MM'
export function rangePeriod(range) {
  if (!range) return null;
  const a = range.from.slice(0, 7), b = range.to.slice(0, 7);
  return a === b ? a : `${a}~${b}`;
}
// 그 기간이 달 전체인지 (요일별 10/1~10/28처럼 일부면 검산을 그 날짜들로만 한다)
const lastDay = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
const fullMonths = (range) => range && +range.from.slice(8) === 1 && +range.to.slice(8) === lastDay(range.to.slice(0, 7));

// '26-09-01 ~ 26-11-30' → { from, to } (날짜 두 개가 다 읽힐 때만)
function rangeFromCell(s) {
  const m = /^(\S+)\s*~\s*(\S+)/.exec(String(s ?? ''));
  const a = m && parseDate(m[1]), b = m && parseDate(m[2]);
  return a && b ? { from: a, to: b } : null;
}
function periodFromRange(s) {
  const m = /^(\S+)\s*~\s*(\S+)/.exec(String(s ?? ''));
  const a = parseDate(m ? m[1] : s);
  return a ? a.slice(0, 7) : null;
}

// 파일 하나의 종류를 알아낸다.
export function detectKind(name, rows) {
  const n = norm(name);
  const top = rows.slice(0, 3).map((r) => r.map(norm));
  const flat = top.flat();
  if (/시간별상품/.test(n) || flat.includes('00시')) return 'hourlyProducts';
  if (/주문채널|전달방식|배달포장/.test(n) || flat.includes('주문채널')) return 'channels';
  // 월별 합계(영업월·실매출) — 일별 자료 없이 달 합계만 주는 POS
  if (flat.includes('영업월') || flat.includes('매출월') || (/월별현황|월별매출/.test(n) && !flat.includes('상품명'))) return 'monthly';
  if (/상품판매량|상품별|상품명별/.test(n) || (flat.includes('상품명') && flat.includes('판매수량'))) return 'products';
  if (/시간별매출|시간대별/.test(n) || flat.includes('영업시간')) return 'hourlySummary';
  if (flat.includes('시간대') && rows.slice(1, 6).some((r) => /^\s*\d{1,2}\s*(시|~|-|:)/.test(String(r[0] ?? '')))) return 'hourlySummary';
  if (/요일별/.test(n)) return 'weekdaySummary';
  if (/일자별|일별/.test(n)) return 'daily';
  // 최소 양식(일별 CSV): 날짜 + 매출
  const h = findHeader(rows, [SYN.date, SYN.sales]);
  if (h >= 0) {
    const first = rows[h + 1]?.[colMap(rows[h]).date];
    if (parseDate(first)) return 'daily';
    if (/~/.test(String(first))) return 'weekdaySummary';
  }
  return 'unknown';
}

// 월별 합계: 영업월 · 실매출 · 거래건수 · (매출금액 · 할인금액)
function monthOf(v) {
  const s = String(v ?? '').trim();
  let m = /^(\d{4})\s*[-./년]\s*(\d{1,2})/.exec(s);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${String(m[2]).padStart(2, '0')}`;
  m = /^(\d{4})(\d{2})$/.exec(s);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${m[2]}`;
  return null;
}
function parseMonthly(rows, file, out, checks) {
  const h = findHeader(rows, [SYN.month, SYN.sales]);
  if (h < 0) throw new Error('월별 자료에서 영업월·실매출 열을 찾지 못했습니다 (확인 필요)');
  const c = colMap(rows[h]);
  const periods = [];
  let n = 0;
  for (const r of rows.slice(h + 1)) {
    if (isTotalRow(r)) continue;
    const month = monthOf(r[c.month]);
    if (!month) continue;
    const sales = num(r[c.sales]);
    out.monthly.push({ month, sales, orders: c.orders !== undefined ? num(r[c.orders]) : 0,
      gross: c.gross !== undefined && c.gross !== c.sales ? num(r[c.gross]) : sales, discount: c.discount !== undefined ? num(r[c.discount]) : 0 });
    periods.push(month); n++;
  }
  checkTotal(rows, h, c.sales, '실매출', file, checks);
  if (!n) throw new Error('월별 자료에 읽을 줄이 없습니다 (확인 필요)');
  return { rowsRead: n, periods };
}

// 합계 줄 대조
function checkTotal(rows, hIdx, col, label, file, checks) {
  // 합계 줄은 맨 아래나 머리줄 바로 아래(양식에 따라)에 있다
  const last = rows[rows.length - 1];
  const totRow = isTotalRow(last) ? last : rows.slice(hIdx + 1, hIdx + 3).find(isTotalRow);
  if (!totRow || col === undefined) return;
  let sum = 0;
  for (const r of rows.slice(hIdx + 1)) if (!isTotalRow(r)) sum += num(r[col]);
  const tot = num(totRow[col]);
  const ok = Math.abs(sum - tot) <= Math.max(1, Math.abs(tot) * 1e-6);
  checks.push({ file, ok, msg: ok ? `${label} 합계 일치` : `${label}: 줄 합 ${sum.toLocaleString()} ≠ 합계 줄 ${tot.toLocaleString()}` });
}

function parseDaily(rows, file, out, checks) {
  const h = findHeader(rows, [SYN.date, SYN.sales]);
  if (h < 0) throw new Error('일별 파일에서 날짜·매출 열을 찾지 못했습니다');
  const c = colMap(rows[h]);
  let n = 0;
  const months = new Set();
  for (const r of rows.slice(h + 1)) {
    if (isTotalRow(r)) continue;
    const d = parseDate(r[c.date]);
    if (!d) continue;
    const row = { date: d, sales: num(r[c.sales]), orders: c.orders !== undefined ? num(r[c.orders]) : 0 };
    if (c.discount !== undefined) row.discount = num(r[c.discount]);   // 할인 열이 있는 POS만
    out.daily.push(row);
    months.add(d.slice(0, 7));
    n++;
  }
  checkTotal(rows, h, c.sales, '실매출', file, checks);
  return { rowsRead: n, periods: [...months].sort() };
}

function parseSummary(rows, file, kind, out, checks, hint = {}) {
  const key = kind === 'hourlySummary' ? SYN.hourLabel : SYN.weekday;
  const h = findHeader(rows, [key, SYN.sales]);
  if (h < 0) throw new Error('요약 파일에서 열 이름을 찾지 못했습니다');
  const c0 = colMap(rows[h]);
  const periodCol = c0.date ?? c0.period;
  // 머리줄이 자료보다 한 칸 밀린 양식에 맞춘다 (기간 칸이 채워진 자료 줄 기준)
  const c = colMap(alignHeader(rows[h], rows.slice(h + 1).filter((r) => !isTotalRow(r) && String(r[periodCol ?? 0] ?? '').trim())));
  let period = null, total = 0, cellRange = null;
  const hourly = [];
  for (const r of rows.slice(h + 1)) {
    if (isTotalRow(r)) continue;
    period = period || periodFromRange(r[periodCol]);
    cellRange = cellRange || rangeFromCell(r[periodCol]);
    total += num(r[c.sales]);
    if (kind === 'hourlySummary') {
      const hm = /^\s*(\d{1,2})\s*(?:시|~|-|:)/.exec(String(r[c.hourLabel]));
      if (hm) hourly.push({ hour: +hm[1], qty: c.orders !== undefined ? num(r[c.orders]) : 0, amount: num(r[c.sales]) });
    }
  }
  checkTotal(rows, h, c.sales, '실매출', file, checks);
  // 기간 열이 없는 양식: 파일 이름의 조회 기간을 쓴다. 여러 달에 걸치면 달별로 나눌 수 없어 검산에만 쓴다
  let range = null;
  if (!period && hint.range) { period = rangePeriod(hint.range); range = hint.range; }
  // 기간 칸이 여러 달(예: 9/1~11/30)이면 그 기간 전체로 검산한다
  if (cellRange && cellRange.from.slice(0, 7) !== cellRange.to.slice(0, 7)) { period = rangePeriod(cellRange); range = cellRange; }
  if (period && period.includes('~')) { out.summaries.push({ kind, period: null, range, total, file }); return { period, periods: [] }; }
  out.summaries.push({ kind, period, range: range && !fullMonths(range) ? range : null, total, file });
  if (kind === 'hourlySummary') out._hourlySummary.push({ period, rows: hourly });
  return { period, periods: period ? [period] : [] };
}

function parseProducts(rows, file, hint, out, checks) {
  const hh = findHeader2(rows, [SYN.product, SYN.qty]);
  if (!hh) throw new Error('상품 파일에서 상품명·판매수량 열을 찾지 못했습니다');
  const h = hh.h, c = colMap(alignHeader(hh.header, rows.slice(h + 1).filter((r) => !isTotalRow(r) && String(r[colMap(hh.header).product] ?? '').trim())));
  let n = 0;
  const list = [];
  for (const r of rows.slice(h + 1)) {
    if (isTotalRow(r)) continue;
    const product = String(r[c.product] ?? '').trim();
    if (!product) continue;
    list.push({ period: null, zone: String(r[c.zone] ?? '').trim() || '전체', category: String(r[c.category] ?? '').trim() || '기타',
      product, qty: num(r[c.qty]), amount: num(r[c.amount]) });
    n++;
  }
  checkTotal(rows, h, c.amount, '실 판매금액', file, checks);
  out._pending.push({ hint, list, target: 'products', file });
  return { rowsRead: n };
}

function parseHourlyProducts(rows, file, hint, out, checks) {
  // 1행: 00시 … 23시, 합계 (각 2칸) / 2행: 매장명 · 상품번호 · 상품명 · (판매수량, 실 상품매출) × 25
  const hourRow = rows.findIndex((r) => r.map(norm).includes('00시'));
  if (hourRow < 0) throw new Error('시간별 상품 파일에서 시간 머리줄을 찾지 못했습니다');
  const head = rows[hourRow + 1];
  const c = colMap(head);
  const hourCols = [];
  rows[hourRow].forEach((v, i) => {
    const m = /^(\d{1,2})시$/.exec(norm(v));
    if (m) hourCols.push({ hour: +m[1], q: i, a: i + 1 });
  });
  const list = [];
  let zone = '';
  let totalRow = null;
  for (const r of rows.slice(hourRow + 2)) {
    const first = String(r[c.zone] ?? '').trim();
    if (/^총\s*합계/.test(first)) { totalRow = r; continue; }
    if (/합계$/.test(first)) continue;
    if (first) zone = first;
    const product = String(r[c.product] ?? '').trim();
    if (!product) continue;
    for (const hc of hourCols) {
      const qty = num(r[hc.q]), amount = num(r[hc.a]);
      if (qty || amount) list.push({ period: null, zone, product, hour: hc.hour, qty, amount });
    }
  }
  if (totalRow) {
    const byHour = hourCols.map((hc) => list.filter((x) => x.hour === hc.hour).reduce((s, x) => s + x.amount, 0));
    const bad = hourCols.filter((hc, i) => Math.abs(byHour[i] - num(totalRow[hc.a])) > 1);
    checks.push({ file, ok: bad.length === 0, msg: bad.length === 0 ? '시간대별 총 합계 일치' : `시간대 ${bad.map((b) => b.hour + '시').join(', ')} 총 합계 불일치` });
  }
  out._pending.push({ hint, list, target: 'hourlyProducts', file });
  return { rowsRead: list.length };
}

function parseChannels(rows, file, out, checks) {
  const h = findHeader(rows, [SYN.channel, SYN.delivery]);
  if (h < 0) throw new Error('주문채널 파일에서 열 이름을 찾지 못했습니다');
  const c = colMap(alignHeader(rows[h], rows.slice(h + 1)));
  // 전달방식별 양식: 주문채널은 모두 '전체'이고 줄이 내점·포장·배달로 나뉜다 → 전달방식을 채널로 본다
  const body = rows.slice(h + 1).filter((r) => !isTotalRow(r));
  const byDelivery = body.length > 0 && body.every((r) => /^전체$/.test(String(r[c.channel] ?? '').trim()) && String(r[c.delivery] ?? '').trim() !== '전체');
  let channel = '', sub = '', period = null, sum = 0;
  for (const r of rows.slice(h + 1)) {
    if (isTotalRow(r)) continue;
    if (String(r[c.channel] ?? '').trim()) { channel = String(r[c.channel]).trim(); sub = String(r[c.sub] ?? '').trim(); }
    period = period || periodFromRange(r[c.period ?? 0]);
    const delivery = String(r[c.delivery] ?? '').trim();
    if (byDelivery) { channel = delivery; sub = ''; } else if (delivery !== '전체') continue; // 채널마다 전체·배달·포장·내점 줄이 붙는다 → 전체 줄만 쓴다
    sum += num(r[c.sales]);
    out._channels.push({ period: null, channel, sub, delivery, orders: num(r[c.orders]), sales: num(r[c.sales]), discount: num(r[c.discount]) });
  }
  const last = rows[rows.length - 1];
  const totRow = isTotalRow(last) ? last : rows.slice(h + 1, h + 3).find(isTotalRow);
  if (totRow) {
    const tot = num(totRow[c.sales]);
    const ok = Math.abs(sum - tot) <= 1;
    checks.push({ file, ok, msg: ok ? '채널별 실매출 합계 일치' : `채널 '전체' 줄 합 ${sum.toLocaleString()} ≠ 합계 줄 ${tot.toLocaleString()}` });
  }
  return { period, periods: period ? [period] : [] };
}

// 여러 파일을 읽어 표준 표로 만든다. files: [{ name, data:ArrayBuffer|string }]
// opts.month('YYYY-MM'): 파일 이름에 'N월'이 없는 상품·시간별 상품 파일을 이 달로 본다 (점주가 고른 달).
// opts.known: 이미 저장된 달 목록 — 'N월'만 있고 연도를 알 수 없을 때 쓴다.
// 돌려주는 것: { tables, checks, fileInfo, undated:[파일 이름], months:[이번에 올린 달] }
// 시간별 상품 원자료(행이 매우 많음)는 시간대 합계로만 남긴다 — 분석에 쓰는 것은 합계뿐이다.
export async function loadFiles(files, opts = {}) {
  const out = { daily: [], monthly: [], products: [], hourly: [], hourlyProducts: [], channels: [],
    summaries: [], _pending: [], _hourlySummary: [], _channels: [] };
  const checks = [];
  const fileInfo = [];
  for (const f of files) {
    const hint = nameHints(f.name);
    let rows;
    try {
      rows = /\.csv$/i.test(f.name) ? readCsv(typeof f.data === 'string' ? f.data : new TextDecoder('utf-8').decode(f.data)) : await readXlsx(f.data);
    } catch (e) {
      fileInfo.push({ name: f.name, kind: 'error', note: '파일을 열지 못했습니다: ' + e.message });
      continue;
    }
    const kind = detectKind(f.name, rows);
    try {
      let info = {};
      if (kind === 'daily') info = parseDaily(rows, f.name, out, checks);
      else if (kind === 'hourlySummary' || kind === 'weekdaySummary') info = parseSummary(rows, f.name, kind, out, checks, hint);
      else if (kind === 'products') info = parseProducts(rows, f.name, hint, out, checks);
      else if (kind === 'monthly') info = parseMonthly(rows, f.name, out, checks);
      else if (kind === 'hourlyProducts') info = parseHourlyProducts(rows, f.name, hint, out, checks);
      else if (kind === 'channels') {
        const before = out._channels.length;
        const r = parseChannels(rows, f.name, out, checks);
        for (let i = before; i < out._channels.length; i++) out._channels[i].period = r.period;
        info = r;
      } else { fileInfo.push({ name: f.name, kind, note: '어떤 자료인지 알아보지 못했습니다 (확인 필요)' }); continue; }
      fileInfo.push({ name: f.name, kind, ...info });
    } catch (e) {
      fileInfo.push({ name: f.name, kind, note: e.message });
    }
  }

  // 일별: 같은 날짜가 여러 번 오면 마지막 것을 쓴다
  const byDate = new Map();
  for (const d of out.daily) byDate.set(d.date, d);
  out.daily = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  // 날짜가 없는 파일(상품·시간별 상품)의 기간 정하기:
  // ① 파일 이름 'N월' + 일별 자료의 연도 ② 점주가 고른 달 ③ 이번에 올린 날짜 있는 자료가 한 달뿐이면 그 달
  const months = [...new Set(out.daily.map((d) => d.date.slice(0, 7)).concat(out.summaries.map((s) => s.period).filter(Boolean)))].sort();
  const resolve = (hint) => {
    if (hint.range) return rangePeriod(hint.range);   // 이름에 조회 기간이 있으면 그것이 기간 (여러 달이면 'YYYY-MM~YYYY-MM')
    if (!hint.month) return opts.month || (months.length === 1 ? months[0] : null);
    const mm = String(hint.month).padStart(2, '0');
    if (hint.year) return `${hint.year}-${mm}`;
    const known = months.filter((m) => m.endsWith('-' + mm)).sort();
    if (known.length) return known[known.length - 1];
    if (hint.dlYear) return `${hint.dlMonth && hint.month > hint.dlMonth ? hint.dlYear - 1 : hint.dlYear}-${mm}`;
    // 이미 쌓아 둔 달 중 같은 'N월' → 없으면 오늘 기준 가장 가까운 지난 N월
    const stored = (opts.known || []).filter((m) => m.endsWith('-' + mm)).sort();
    if (stored.length) return stored[stored.length - 1];
    const now = opts.today ? new Date(opts.today) : new Date();
    const y = now.getFullYear(), cm = now.getMonth() + 1;
    return `${hint.month > cm ? y - 1 : y}-${mm}`;
  };
  const undated = [];
  for (const p of out._pending) {
    const period = resolve(p.hint) || '기간 미상';
    const fi = fileInfo.find((f) => f.name === p.file);
    if (period === '기간 미상') {
      undated.push(p.file);
      checks.push({ file: p.file, ok: false, msg: '몇 월 자료인지 알 수 없습니다 (확인 필요)' });
    } else if (fi) { fi.periods = [period]; if (period.includes('~')) fi.note = '여러 달을 합친 파일 — 달별 비교 없이 기간 합계로 봅니다'; }
    for (const x of p.list) { x.period = period; out[p.target].push(x); }
  }
  out.channels = out._channels;

  // 시간대 전체 합: 시간별 상품 파일 → 없으면 시간별 매출요약
  const hp = new Map();
  for (const x of out.hourlyProducts) {
    const k = x.period + '|' + x.hour;
    const v = hp.get(k) || { period: x.period, hour: x.hour, qty: 0, amount: 0 };
    v.qty += x.qty; v.amount += x.amount; hp.set(k, v);
  }
  for (const v of hp.values()) v.src = 'hp';
  const hpPeriods = new Set(out.hourlyProducts.map((x) => x.period));
  out.hourly = [...hp.values()];
  for (const s of out._hourlySummary) {
    if (s.period && !hpPeriods.has(s.period)) for (const r of s.rows) out.hourly.push({ period: s.period, ...r, src: 'sum' });
  }
  out.hourly.sort((a, b) => a.period.localeCompare(b.period) || a.hour - b.hour);

  // 같은 달 파일끼리 대조: 일별 합 vs 요일별·시간별 요약 합
  for (const s of out.summaries) {
    if (!s.period && !s.range) continue;
    const inRange = s.range ? (d) => d.date >= s.range.from && d.date <= s.range.to : (d) => d.date.startsWith(s.period);
    const days = out.daily.filter(inRange);
    if (!days.length) continue;
    // 기간 일부만 일별 자료가 있으면 대조하지 않는다
    if (s.range) { const n = Math.round((new Date(s.range.to) - new Date(s.range.from)) / 864e5) + 1; if (days.length < n) continue; }
    const dsum = days.reduce((a, d) => a + d.sales, 0);
    const label = s.range ? `${s.range.from.slice(5).replace('-', '/')}~${s.range.to.slice(5).replace('-', '/')}` : s.period;
    const ok = Math.abs(dsum - s.total) <= 1;
    checks.push({ file: s.file, ok, msg: ok ? `${label} 일별 합계와 일치` : `${label} 일별 합 ${dsum.toLocaleString()} ≠ 이 파일 ${s.total.toLocaleString()}` });
  }

  // 검산 결과에 그 파일의 종류·달을 붙인다 (달별로 쌓을 때 같은 달·같은 종류의 옛 결과를 지우려고)
  for (const c of checks) {
    const fi = fileInfo.find((f) => f.name === c.file);
    c.kind = fi?.kind; c.periods = fi?.periods || [];
  }
  const mByMonth = new Map(out.monthly.map((x) => [x.month, x]));
  out.monthly = [...mByMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
  const allMonths = [...new Set([...months, ...out.monthly.map((x) => x.month), ...out.products.flatMap((p) => expandPeriod(p.period)), ...out.channels.map((c) => c.period)].filter((m) => /^\d{4}-\d{2}$/.test(m || '')))].sort();
  delete out._pending; delete out._hourlySummary; delete out._channels;
  delete out.hourlyProducts; delete out.summaries;
  return { tables: out, checks, fileInfo, undated, months: allMonths };
}
