// 분석 — 표준 표 + 달력 → 리포트에 들어갈 모든 숫자. (문장은 report.js)
// 같은 자료·같은 설정이면 언제나 같은 결과가 나온다.

import { makeCalendar, toDate, dow, addDays, daysInMonth, nextMonth, WEEKDAYS } from './calendar.js?v=20261210d';
import { ols, mape, pearson } from './stats.js?v=20261210d';

const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
const avg = (a, f) => (a.length ? sum(a, f) / a.length : 0);
const groupBy = (a, k) => a.reduce((m, x) => { const key = typeof k === 'function' ? k(x) : x[k]; (m[key] ||= []).push(x); return m; }, {});
const pct = (a, b) => (b ? a / b - 1 : null);

// 계절 영향을 받는 상품 (이름으로 판별)
const SEASONAL = /ICE|아이스|HOT|핫|에이드|펀치|스무디|빙수|프라페/i;

export function analyze(tables, settings = {}) {
  const cal = makeCalendar(settings);
  const daily = tables.daily.filter((d) => d.sales > 0);
  if (daily.length < 28) return { error: '일별 매출이 4주(28일) 이상 있어야 리포트를 만들 수 있습니다.' };

  const first = daily[0].date, last = daily[daily.length - 1].date;
  const d0 = toDate(first);
  const trendOf = (s) => (toDate(s) - d0) / 864e5 / 30; // 첫날부터 경과 개월
  // 정기 휴무: 일별 파일 기간 안에서 매출이 0이거나 줄이 없는 날. 같은 요일(평일 공휴일은 'H')의 80% 이상이 휴무면
  // 그 요일은 문을 닫는 날로 보고, 예측에서 0원으로 둔다 (예: 토·일·공휴일 휴무인 평일 영업 매장).
  const dayType = (s) => (cal.isPublicHoliday(s) && !cal.isWeekend(s) ? 'H' : String(dow(s)));
  const rawDates = tables.daily.map((d) => d.date).sort();
  const rawFirst = rawDates[0] < first ? rawDates[0] : first, rawLast = rawDates[rawDates.length - 1] > last ? rawDates[rawDates.length - 1] : last;
  const openSet = new Set(daily.map((d) => d.date));
  const tyCount = {};
  for (let s = rawFirst; s <= rawLast; s = addDays(s, 1)) {
    const c = (tyCount[dayType(s)] ||= { n: 0, closed: 0 });
    c.n++; if (!openSet.has(s)) c.closed++;
  }
  const closedTypes = new Set(Object.entries(tyCount).filter(([, c]) => c.n >= 2 && c.closed / c.n >= 0.8).map(([k]) => k));
  const isClosed = (s) => closedTypes.has(dayType(s));
  const covered = (m) => { let n = 0; for (let i = 1; i <= daysInMonth(m); i++) { const s = `${m}-${String(i).padStart(2, '0')}`; if (s >= rawFirst && s <= rawLast) n++; } return n; };
  const days = daily.map((d) => ({
    ...d, dow: dow(d.date), month: d.date.slice(0, 7),
    pub: cal.isPublicHoliday(d.date), hol: cal.holiday(d.date),
    rest: cal.isRestDay(d.date), weekend: cal.isWeekend(d.date), vac: cal.isVacation(d.date), t: trendOf(d.date),
  }));

  // ── 1부: 월별 표 ─────────────────────────────────────────
  const months = Object.entries(groupBy(days, 'month')).sort(([a], [b]) => a.localeCompare(b)).map(([m, ds]) => {
    const sales = sum(ds, (d) => d.sales), orders = sum(ds, (d) => d.orders), discount = sum(ds, (d) => d.discount || 0);
    const wk = ds.filter((d) => !d.rest), rs = ds.filter((d) => d.rest);
    return { month: m, days: ds.length, sales, orders, discount, discRate: discount ? discount / (sales + discount) : 0, ticket: orders ? sales / orders : null, dailyAvg: sales / ds.length,
      weekendShare: sum(ds.filter((d) => d.weekend), (d) => d.sales) / sales,
      weekdayAvg: avg(wk, (d) => d.sales), restAvg: avg(rs, (d) => d.sales), full: covered(m) >= daysInMonth(m) - 1 };
  });
  months.forEach((m, i) => { m.mom = i ? pct(m.sales, months[i - 1].sales) : null; });
  const fullMonths = months.filter((m) => m.full);
  const firstM = fullMonths[0] || months[0], lastM = fullMonths[fullMonths.length - 1] || months[months.length - 1];

  // 연휴 구간(연속된 공휴일·주말 묶음 중 특별일 포함) — 월 매출 중 비중
  const clusters = [];
  for (let i = 0; i < days.length; i++) {
    if (!days[i].hol?.special) continue;
    let a = i, b = i;
    while (b < days.length - 1 && days[b + 1].hol?.special) b++;          // 이어진 명절 공휴일
    if (a > 0 && days[a - 1].rest) a--;                                   // 앞뒤 쉬는 날은 하루씩만 붙인다
    if (b < days.length - 1 && days[b + 1].rest) b++;
    const span = days.slice(a, b + 1);
    if (!clusters.some((c) => c.from === span[0].date)) {
      const mm = months.find((m) => m.month === span[0].month);
      clusters.push({ from: span[0].date, to: span[span.length - 1].date, n: span.length, name: days[i].hol.name.replace(/ 연휴/, ''),
        sales: sum(span, (d) => d.sales), share: sum(span, (d) => d.sales) / mm.sales });
    }
    i = b;
  }

  // 요일 패턴 (방학·공휴일 뺀 날 기준)
  const normal = days.filter((d) => !d.vac && !d.pub);
  const base = normal.length >= 14 ? normal : days;
  const byDow = WEEKDAYS.map((w, i) => {
    const ds = base.filter((d) => d.dow === i);
    return { dow: i, name: w, n: ds.length, closed: closedTypes.has(String(i)), avg: ds.length ? avg(ds, (d) => d.sales) : null, orders: avg(ds, (d) => d.orders), ticket: sum(ds, (d) => d.orders) ? sum(ds, (d) => d.sales) / sum(ds, (d) => d.orders) : null };
  });
  const midweek = avg(byDow.filter((d) => d.dow >= 2 && d.dow <= 4 && d.n), (d) => d.avg);
  byDow.forEach((d) => { d.ratio = midweek ? d.avg / midweek : null; });
  const restWk = byDow.filter((d) => (d.dow === 0 || d.dow === 6) && d.n);
  const restWeek = restWk.length ? avg(restWk, (d) => d.avg) : null;
  const workWeek = avg(byDow.filter((d) => d.dow >= 1 && d.dow <= 5 && d.n), (d) => d.avg);
  const dowBasis = base === normal ? `${normal[0]?.date} ~ ${normal[normal.length - 1]?.date} (방학·공휴일 제외)` : '전체 기간';

  // 공휴일(평일에 걸린 날) — 평소 같은 요일 대비
  const pubDays = days.filter((d) => d.pub && !d.weekend).map((d) => ({ date: d.date, name: d.hol.name, sales: d.sales,
    ratio: byDow[d.dow].avg ? d.sales / byDow[d.dow].avg : null }));
  // 평균 계산이 빈 요일(휴무)에 걸리지 않게
  const ticketDow = byDow.filter((d) => d.n);
  const ticketCV = (() => { const t = ticketDow.filter((d) => d.ticket).map((d) => d.ticket); const m = avg(t, (x) => x); return Math.sqrt(avg(t, (x) => (x - m) ** 2)) / m; })();

  // ── 1부: 시간대 변화 (첫 달 → 마지막 달) ──────────────────
  let hourly = null;
  // 일별 자료로 보아 달 일부만 있는 달(예: 이번 달)은 달끼리 비교에서 뺀다 — 합계가 작아 '급감'처럼 보이므로
  const partial = new Set(months.filter((m) => !m.full).map((m) => m.month));
  const keepFull = (ps) => { const f = ps.filter((p) => !partial.has(p)); return f.length ? f : ps; };
  const hPeriods = keepFull([...new Set(tables.hourly.map((h) => h.period))].sort());
  if (hPeriods.length === 1) {
    // 한 달뿐이면 변화 대신 그 달의 시간대 분포만
    const a = hPeriods[0], H = tables.hourly.filter((h) => h.period === a), tot = sum(H, (h) => h.amount);
    const rows = Object.entries(groupBy(H, 'hour')).map(([h, v]) => ({ hour: +h, b: sum(v, (x) => x.amount), share: sum(v, (x) => x.amount) / tot })).sort((x, y) => x.hour - y.hour);
    hourly = { single: true, from: a, to: a, rows, worst: [], best: [], main: rows, excluded: [],
      peak: [...rows].sort((x, y) => y.b - x.b)[0], top3: [...rows].sort((x, y) => y.b - x.b).slice(0, 3) };
  } else if (hPeriods.length >= 2) {
    const a = hPeriods[0], b = hPeriods[hPeriods.length - 1];
    const A = groupBy(tables.hourly.filter((h) => h.period === a), 'hour'), B = groupBy(tables.hourly.filter((h) => h.period === b), 'hour');
    const totA = sum(tables.hourly.filter((h) => h.period === a), (h) => h.amount);
    const rows = [];
    for (let h = 0; h < 24; h++) {
      const va = sum(A[h] || [], (x) => x.amount), vb = sum(B[h] || [], (x) => x.amount);
      if (!va && !vb) continue;
      rows.push({ hour: h, a: va, b: vb, change: pct(vb, va), shareA: va / totA });
    }
    const totB = sum(rows, (r) => r.b);
    rows.forEach((r) => { r.shareB = totB ? r.b / totB : 0; r.share = r.shareB; });
    const main = rows.filter((r) => r.shareA >= 0.01);
    const sorted = [...main].sort((x, y) => x.change - y.change);
    const all = pct(totB, totA);
    // 모든 시간이 전체와 3%p 안에서 같이 움직였으면 '모양은 그대로'
    const flat = main.every((r) => Math.abs(r.change - all) < 0.03);
    hourly = { from: a, to: b, rows, main, worst: sorted.slice(0, 3), best: sorted.slice(-2).reverse(), all, flat,
      peak: [...rows].sort((x, y) => y.b - x.b)[0], top3: [...rows].sort((x, y) => y.b - x.b).slice(0, 3),
      excluded: rows.filter((r) => r.shareA < 0.01).map((r) => r.hour) };
  }

  // ── 1부: 구역·카테고리·상품 ──────────────────────────────
  let products = null;
  // 달별 상품 자료가 있으면 그것을, 없으면 여러 달을 합친 파일(가장 최근 것 하나)을 기간 합계로 쓴다
  const allP = [...new Set(tables.products.map((p) => p.period))];
  const single = keepFull(allP.filter((p) => /^\d{4}-\d{2}$/.test(p)).sort());
  const pPeriods = single.length ? single : allP.filter((p) => /^\d{4}-\d{2}~\d{4}-\d{2}$/.test(p)).sort().slice(-1);
  if (pPeriods.length) {
    const pf = pPeriods[0], pl = pPeriods[pPeriods.length - 1];
    // '-1000원' 같은 음수 줄은 상품이 아니라 묶음 할인 — 순위·합계에서 빼고 따로 센다
    const P = tables.products.filter((p) => pPeriods.includes(p.period) && p.amount >= 0);
    const discLines = tables.products.filter((p) => pPeriods.includes(p.period) && p.amount < 0);
    const zones = [...new Set(P.map((p) => p.zone))];
    const zoneRows = zones.map((z) => {
      const by = pPeriods.map((m) => sum(P.filter((p) => p.zone === z && p.period === m), (p) => p.amount));
      return { zone: z, by, change: pct(by[by.length - 1], by[0]) };
    });
    const lastTotal = sum(P.filter((p) => p.period === pl), (p) => p.amount);
    zoneRows.forEach((r) => { r.share = r.by[r.by.length - 1] / lastTotal; });
    zoneRows.sort((a, b) => b.by[b.by.length - 1] - a.by[a.by.length - 1]);
    const cats = [...new Set(P.map((p) => p.category))];
    const catRows = cats.map((c) => {
      const vf = sum(P.filter((p) => p.category === c && p.period === pf), (p) => p.amount), vl = sum(P.filter((p) => p.category === c && p.period === pl), (p) => p.amount);
      return { category: c, last: vl, first: vf, change: pct(vl, vf), share: vl / lastTotal };
    }).filter((r) => r.last || r.first).sort((a, b) => b.last - a.last);
    // 상품 (구역 합침)
    const key = (p) => p.product;
    const agg = (m) => { const g = groupBy(P.filter((p) => p.period === m), key); const o = {}; for (const [k, v] of Object.entries(g)) o[k] = { qty: sum(v, (x) => x.qty), amount: sum(v, (x) => x.amount), category: v[0].category, zone: v[0].zone }; return o; };
    const byM = Object.fromEntries(pPeriods.map((m) => [m, agg(m)]));
    const L = byM[pl], F = byM[pf];
    const items = Object.entries(L).filter(([, v]) => v.amount > 0).map(([name, v]) => ({ name, ...v,
      qtyChange: F[name]?.qty ? pct(v.qty, F[name].qty) : null, share: v.amount / lastTotal })).sort((a, b) => b.amount - a.amount);
    const top10 = items.slice(0, 10);
    const top30 = items.slice(0, 30).filter((i) => i.qtyChange !== null);
    const held = [...top30].filter((i) => i.qtyChange >= -0.1).sort((a, b) => b.qtyChange - a.qtyChange).slice(0, 4);
    const dropped = [...top30].sort((a, b) => a.qtyChange - b.qtyChange).slice(0, 4);
    const unsold = Object.entries(L).filter(([, v]) => v.qty === 0).length;
    // 새로 자리 잡은 상품: 첫 기간 비중 2% 미만(또는 없음) → 마지막 기간 3% 이상, 수량 3배 이상
    const firstTot = sum(Object.values(F), (v) => v.amount) || 1;
    const newItems = pf === pl ? [] : items.filter((i) => (F[i.name]?.amount || 0) / firstTot < 0.02 && i.share >= 0.03 && i.qty >= 3 * (F[i.name]?.qty || 0))
      .map((i) => ({ name: i.name, qty: i.qty, amount: i.amount, share: i.share, fromQty: F[i.name]?.qty || 0,
        since: pPeriods.find((m) => (byM[m][i.name]?.amount || 0) > 0), byAmount: pPeriods.map((m) => byM[m][i.name]?.amount || 0) }));
    const discL = discLines.filter((p) => p.period === pl);
    products = { from: pf, to: pl, periods: pPeriods, zones: zoneRows, categories: catRows, top10, held, dropped, unsold, newItems,
      discLines: discL.length ? { n: sum(discL, (p) => p.qty), amount: sum(discL, (p) => p.amount), names: [...new Set(discL.map((p) => p.product))] } : null,
      top10Share: sum(top10, (i) => i.amount) / lastTotal, byM, lastTotal };
  }

  // ── 긴 흐름: 일별보다 앞선 달이 있으면 (월 합계 파일, 없으면 상품 파일 합계·할인 전) ──
  let longFlow = null;
  const mon = (tables.monthly || []).filter((m) => m.sales > 0);
  if (mon.length >= 3 && mon.length > months.length) longFlow = { src: 'monthly', rows: mon.map((m) => ({ month: m.month, sales: m.sales, discount: m.discount || 0 })) };
  else if (products && products.periods.length >= 3 && products.periods[0] < months[0].month) {
    longFlow = { src: 'products', rows: products.periods.map((m) => ({ month: m, sales: sum(Object.values(products.byM[m]), (v) => v.amount) })) };
  }

  // ── 채널 ─────────────────────────────────────────────────
  let channels = null;
  const cPeriods = [...new Set(tables.channels.map((c) => c.period))].filter(Boolean).sort();
  if (cPeriods.length) {
    const cl = cPeriods[cPeriods.length - 1];
    const rows = tables.channels.filter((c) => c.period === cl);
    const tot = sum(rows, (c) => c.sales);
    channels = { period: cl, rows: rows.map((c) => ({ ...c, share: c.sales / tot })).sort((a, b) => b.sales - a.sales), discount: sum(rows, (c) => c.discount) };
  }

  // ── 2부: 예측 모델 ───────────────────────────────────────
  const y = days.map((d) => Math.log(d.sales));
  const hasVac = days.some((d) => d.vac) && days.some((d) => !d.vac);
  // 자료 안에서 값이 변하지 않는 변수는 뺀다 (예: 휴일에 문을 닫는 매장은 '휴일'이 늘 0)
  const varying = (names, rowFn) => {
    const keep = names.map((_, j) => new Set(days.map((d) => rowFn(d)[j])).size > 1);
    return { names: names.filter((_, j) => keep[j]), row: (...a) => rowFn(...a).filter((_, j) => keep[j]) };
  };
  // 토·일 정기 휴무(평일만 영업) 매장: 영업일 안의 요일 차이를 월~목 변수로 넣는다 (금요일 기준)
  const weekdayStore = closedTypes.has('0') && closedTypes.has('6');
  const WD = weekdayStore ? [1, 2, 3, 4] : [];
  const C0 = varying(['휴일', ...WD.map((w) => `${WEEKDAYS[w]}요일`), ...(hasVac ? ['방학'] : []), '추세'],
    (d, t = d.t) => [d.rest ? 1 : 0, ...WD.map((w) => (d.dow === w ? 1 : 0)), ...(hasVac ? [d.vac ? 1 : 0] : []), t]);
  const coreNames = C0.names, coreRow = C0.row;
  const core = ols(days.map((d) => coreRow(d)), y, coreNames);
  const hasPubWeekday = days.some((d) => d.pub && !d.weekend);
  const D0 = varying(['토', '일', '금', '공휴일', ...(hasVac ? ['방학'] : []), '추세'], (d, t = d.t, pubAsSunday = false) => {
    const ph = d.pub && !d.weekend;
    return [d.dow === 6 ? 1 : 0, (d.dow === 0 || (pubAsSunday && ph)) ? 1 : 0, d.dow === 5 && !ph ? 1 : 0, ph && !pubAsSunday ? 1 : 0, ...(hasVac ? [d.vac ? 1 : 0] : []), t];
  });
  const detNames = D0.names, detRow = D0.row;
  const detail = hasPubWeekday ? ols(days.map((d) => detRow(d)), y, detNames) : null;
  if (!core) return { error: '회귀 계산을 할 수 없습니다 (자료가 너무 단조롭습니다).' };

  // 변수 기여도 (하나씩 뺐을 때 R² 하락) — 핵심 모델
  const contrib = coreNames.map((nm, j) => {
    const X = days.map((d) => coreRow(d).filter((_, i) => i !== j));
    const m = ols(X, y, coreNames.filter((_, i) => i !== j));
    const alone = ols(days.map((d) => [coreRow(d)[j]]), y, [nm]);
    return { name: nm, drop: m ? core.r2 - m.r2 : null, alone: alone ? alone.r2 : null };
  });
  const corr = coreNames.map((a, i) => coreNames.map((b, j) => pearson(days.map((d) => coreRow(d)[i]), days.map((d) => coreRow(d)[j]))));
  const corrY = coreNames.map((nm, i) => pearson(days.map((d) => coreRow(d)[i]), y));
  // 원 단위 R²
  const fittedWon = core.fitted.map((f) => Math.exp(f));
  const meanS = avg(days, (d) => d.sales);
  const r2Won = 1 - days.reduce((s, d, i) => s + (d.sales - fittedWon[i]) ** 2, 0) / days.reduce((s, d) => s + (d.sales - meanS) ** 2, 0);

  // 검증: 마지막 14일을 빼고 만든 모델로 그 14일 맞히기
  function backtest(rowFn, names) {
    const cut = days.length - 14;
    const tr = days.slice(0, cut), te = days.slice(cut);
    const m = ols(tr.map((d) => rowFn(d)), tr.map((d) => Math.log(d.sales)), names);
    if (!m) return null;
    const pred = te.map((d) => Math.exp(m.predict(rowFn(d))));
    const act = te.map((d) => d.sales);
    return { from: te[0].date, to: te[te.length - 1].date, mape: mape(act, pred), sumErr: sum(pred) / sum(act) - 1, trainTo: tr[tr.length - 1].date };
  }
  const coreBT = backtest((d) => coreRow(d), coreNames);
  const detBT = detail ? backtest((d) => detRow(d), detNames) : null;
  const coreFit = mape(days.map((d) => d.sales), fittedWon);

  // ── 다른 요인 찾기 — 설명력(R²)이 낮을 때, 자료 안에서 매출과 함께 움직이는 변수를 하나씩 넣어 본다 ──
  // 예측에는 넣지 않는다(점검용). 여러 변수를 한꺼번에 시험하므로 우연히 걸린 것이 있을 수 있다.
  let factors = null;
  if (core.r2 < 0.3) {
    const base = days.map((d) => coreRow(d));
    const idx = Object.fromEntries(days.map((d, i) => [d.date, i]));
    const dom = (d) => +d.date.slice(8);
    const lagRes = (k) => days.map((d) => { const j = idx[addDays(d.date, -k)]; return j == null ? null : core.resid[j]; });
    const cands = [
      ...[1, 2, 3, 4, 5, 6, 0].filter((w) => !coreNames.includes(`${WEEKDAYS[w]}요일`)).map((w) => ({ name: `${WEEKDAYS[w]}요일`, kind: 'dummy', group: '달력', x: days.map((d) => (d.dow === w ? 1 : 0)) })),
      { name: '월급날 무렵(25일~말일)', kind: 'dummy', group: '달력', x: days.map((d) => (dom(d) >= 25 ? 1 : 0)) },
      { name: '월초(1~5일)', kind: 'dummy', group: '달력', x: days.map((d) => (dom(d) <= 5 ? 1 : 0)) },
      { name: '쉬는 날 전날', kind: 'dummy', group: '달력', x: days.map((d) => (!d.rest && cal.isRestDay(addDays(d.date, 1)) ? 1 : 0)) },
      { name: '전날 매출이 예상보다 높았나', kind: 'lag', group: '흐름', x: lagRes(1) },
      { name: '지난주 같은 요일이 예상보다 높았나', kind: 'lag', group: '흐름', x: lagRes(7) },
    ];
    if (days.some((d) => d.discount > 0)) cands.push({ name: '그날 할인율', kind: 'rate', group: '할인', x: days.map((d) => (d.discount != null ? d.discount / (d.sales + d.discount) : null)) });
    const rows = cands.map((c) => {
      const ok = c.x.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0);
      const xs = ok.map((i) => c.x[i]);
      if (ok.length < 20 || new Set(xs).size < 2 || (c.kind === 'dummy' && sum(xs) < 3)) return null;
      const yy = ok.map((i) => y[i]);
      const m0 = ols(ok.map((i) => base[i]), yy, coreNames), m1 = ols(ok.map((i) => [...base[i], c.x[i]]), yy, [...coreNames, c.name]);
      if (!m0 || !m1) return null;
      const cf = m1.coefs.at(-1);
      const gain = m1.r2 - m0.r2;
      return { ...c, x: undefined, n: ok.length, r: pearson(xs, ok.map((i) => core.resid[i])), b: cf.b, p: cf.p, gain,
        effect: c.kind === 'dummy' ? Math.exp(cf.b) - 1 : null,
        level: cf.p < 0.05 && gain >= 0.02 ? 'yes' : cf.p < 0.1 ? 'weak' : 'no' };
    }).filter(Boolean).sort((a, b) => b.gain - a.gain);
    // 관련 있는 달력 변수를 모두 넣은 확장 모델 (흐름 변수는 앞날 값을 모르므로 뺀다)
    const pick = rows.filter((r) => r.level === 'yes' && r.group !== '흐름' && r.kind !== 'rate');
    let ext = null;
    if (pick.length) {
      const X = pick.map((r) => cands.find((c) => c.name === r.name).x);
      const m = ols(days.map((d, i) => [...base[i], ...X.map((x) => x[i])]), y, [...coreNames, ...pick.map((r) => r.name)]);
      if (m) ext = { names: pick.map((r) => r.name), r2: m.r2, adjR2: m.adjR2 };
    }
    // 매출 = 주문건수 × 객단가: 하루 매출이 오르내리는 몫이 어디서 오나 (로그 분산 분해)
    let split = null;
    const od = days.filter((d) => d.orders > 0);
    if (od.length >= 20) {
      const ly = od.map((d) => Math.log(d.sales)), lo = od.map((d) => Math.log(d.orders));
      const mean = (a) => sum(a) / a.length, my = mean(ly), mo = mean(lo);
      const vy = sum(ly, (v) => (v - my) ** 2), cov = sum(ly.map((v, i) => (v - my) * (lo[i] - mo)));
      if (vy > 0) split = { orders: cov / vy, ticket: 1 - cov / vy };
    }
    factors = { r2: core.r2, rows, ext, split, n: days.length };
  }

  // 예측: 마지막 달 다음 3개월, 시나리오 3개 (추세: 보수 그대로 / 기준 절반 / 낙관 멈춤)
  const fMonths = [1, 2, 3].map((i) => nextMonth(last.slice(0, 7), i)); // 마지막 자료 달의 다음 3개월
  const tLast = trendOf(last);
  const SC = { 보수: 1, 기준: 0.5, 낙관: 0 };
  // 로그 모델을 원 단위로 되돌릴 때 평균 보정: exp(σ²/2)
  function forecast(model, rowFn) {
    const adj = Math.exp(model.sse / model.df / 2);
    return fMonths.map((m) => {
      const n = daysInMonth(m);
      const out = { month: m, weekend: 0, pubWeekday: 0, holidays: [], vacDays: 0 };
      const dayList = [];
      for (let i = 1; i <= n; i++) {
        const date = `${m}-${String(i).padStart(2, '0')}`;
        const d = { date, dow: dow(date), pub: cal.isPublicHoliday(date), weekend: cal.isWeekend(date), rest: cal.isRestDay(date), vac: cal.isVacation(date) };
        if (d.weekend) out.weekend++; else if (d.pub) { out.pubWeekday++; out.holidays.push({ date, name: cal.holiday(date).name }); }
        if (d.vac) out.vacDays++;
        const t = trendOf(date);
        const v = {};
        d.closed = isClosed(date);
        for (const [k, f] of Object.entries(SC)) v[k] = d.closed ? 0 : adj * Math.exp(model.predict(rowFn(d, tLast + f * (t - tLast), true)));
        dayList.push({ ...d, ...v });
      }
      for (const k of Object.keys(SC)) out[k] = sum(dayList, (d) => d[k]);
      out.restAvg = avg(dayList.filter((d) => d.rest && !d.closed), (d) => d.기준);
      out.workAvg = avg(dayList.filter((d) => !d.rest && !d.closed), (d) => d.기준);
      out.closedDays = dayList.filter((d) => d.closed).length;
      out.days = dayList;
      out.adj = adj;
      return out;
    });
  }
  const regF = forecast(core, (d, t) => coreRow(d, t));
  const detF = detail ? forecast(detail, (d, t) => detRow(d, t, true)) : null;
  const total = (F, k) => sum(F, (f) => f[k]);

  // ── 2단계 예측 (기본) ─────────────────────────────────────
  // ① 월 총액: 월 자료가 10개월 이상이면 월 회귀 ln(하루 평균 실매출) = 상품할인 중(할인율 3% 이상) + 휴일 수 (+ 방학 일수) → × 그 달 일수,
  //    아니면 직전 달의 요일별 하루 평균 × 그 달 달력.
  // ② 날짜 배분: 직전 달의 요일별 매출 비율로 월 총액을 날짜에 나눈다 (평일 공휴일은 따로, 직전 달에 없으면 일요일처럼).
  // 시나리오: 기준 = ①, 보수·낙관 = ①·달력 기준·최근 흐름 지속(달력 보정한 전월 대비 증감) 가운데 가장 낮은·높은 값.
  const typeOf = (date) => (cal.isPublicHoliday(date) && !cal.isWeekend(date) ? 'H' : String(dow(date)));
  const monthDates = (m) => Array.from({ length: daysInMonth(m) }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`);
  const typeMeans = (ds) => {
    const o = {};
    for (const [k, v] of Object.entries(groupBy(ds.map((d) => ({ ty: typeOf(d.date), sales: d.sales })), 'ty'))) o[k] = avg(v, (x) => x.sales);
    o.all = avg(ds, (d) => d.sales);
    return o;
  };
  const wOf = (tm, date) => { const k = typeOf(date); if (closedTypes.has(k)) return 0; return tm[k] ?? (k === 'H' ? tm['0'] : null) ?? tm.all; };
  const calSum = (tm, m) => sum(monthDates(m), (d) => wOf(tm, d));
  const restN = (m) => monthDates(m).filter((d) => cal.isRestDay(d)).length;
  const vacN = (m) => monthDates(m).filter((d) => cal.isVacation(d)).length;
  const daysIn = (m) => days.filter((d) => d.month === m);
  // 월 자료: 월별 파일 + 일별 자료로 꽉 찬 달 (같은 달이면 일별 합계)
  const mSeries = (() => {
    const map = new Map();
    for (const m of tables.monthly || []) if (m.sales > 0) {
      const gross = m.gross > m.sales ? m.gross : m.sales + (m.discount || 0);
      map.set(m.month, { month: m.month, sales: m.sales, rate: gross ? (m.discount || 0) / gross : 0 });
    }
    for (const m of fullMonths) map.set(m.month, { month: m.month, sales: m.sales, rate: m.discRate });
    return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
  })();
  const PROMO = 0.03;
  function monthModel(before) {
    const S = mSeries.filter((m) => m.month < before);
    if (S.length < 10) return null;
    // 방학 일수: 일별 자료에 방학 효과가 보이거나 외식 매장일 때 (소매는 넣지 않는다)
    const useVacM = hasVac || (cal.useVacation && settings.storeType && settings.storeType !== 'retail');
    const feats = [['상품할인 중', (m) => (m.rate >= PROMO ? 1 : 0)], ['휴일 수', (m) => restN(m.month)], ...(useVacM ? [['방학 일수', (m) => vacN(m.month)]] : [])]
      .filter(([, f]) => new Set(S.map(f)).size > 1);
    if (!feats.length) return null;
    const m = ols(S.map((x) => feats.map(([, f]) => f(x))), S.map((x) => Math.log(x.sales / daysInMonth(x.month))), feats.map(([n]) => n));
    if (!m || m.df < 3) return null;
    const lastS = S[S.length - 1];
    const predict = (month) => Math.exp(m.predict(feats.map(([, f]) => f({ month, rate: lastS.rate })))) * m.smear * daysInMonth(month);
    return { m, names: feats.map(([n]) => n), n: S.length, from: S[0].month, to: lastS.month, promoNow: lastS.rate >= PROMO, predict };
  }
  // 직전 달 요일 패턴: 꽉 찬 마지막 달 (없으면 마지막 28일)
  const patDays = fullMonths.length ? daysIn(lastM.month) : days.slice(-28);
  const tmLast = typeMeans(patDays);
  const prevFull = fullMonths.length >= 2 ? fullMonths[fullMonths.length - 2] : null;
  // 최근 흐름: 마지막 달 실제 ÷ (그 전 달 요일 평균 × 마지막 달 달력) − 1, ±30%로 제한
  const flowG = prevFull ? Math.max(-0.3, Math.min(0.3, lastM.sales / calSum(typeMeans(daysIn(prevFull.month)), lastM.month) - 1)) : null;
  const MM = monthModel(fMonths[0]);
  const lvl = (m) => (MM ? MM.predict(m) : calSum(tmLast, m));
  // 날짜 배분 오차(80% 범위용): 직전 달 패턴으로 마지막 달을 나눠 본 로그 오차의 표준편차. 못 하면 마지막 달 안에서 계산
  const allocSig = (() => {
    const err = (tm, ds) => { const W = ds.map((d) => wOf(tm, d.date)), S = sum(W), T = sum(ds, (d) => d.sales); return ds.map((d, i) => Math.log(d.sales / (T * W[i] / S))); };
    const sd = (e, k = 0) => Math.sqrt(sum(e, (v) => v * v) / Math.max(1, e.length - k));
    if (prevFull) return sd(err(typeMeans(daysIn(prevFull.month)), daysIn(lastM.month)));
    return sd(err(tmLast, patDays), Object.keys(tmLast).length - 1);
  })();
  const twoF = fMonths.map((m, i) => {
    const k = i + 1, base = lvl(m), cs = calSum(tmLast, m);
    const cands = [base, cs, ...(flowG != null ? [cs * (1 + flowG) ** k] : [])];
    const T = { 기준: base, 보수: Math.min(...cands), 낙관: Math.max(...cands) };
    const out = { month: m, weekend: 0, pubWeekday: 0, holidays: [], vacDays: 0, adj: 1 };
    const dayList = monthDates(m).map((date) => {
      const d = { date, dow: dow(date), pub: cal.isPublicHoliday(date), weekend: cal.isWeekend(date), rest: cal.isRestDay(date), vac: cal.isVacation(date), closed: isClosed(date) };
      if (d.weekend) out.weekend++; else if (d.pub) { out.pubWeekday++; out.holidays.push({ date, name: cal.holiday(date).name }); }
      if (d.vac) out.vacDays++;
      const w = wOf(tmLast, date) / cs;
      return { ...d, 기준: T.기준 * w, 보수: T.보수 * w, 낙관: T.낙관 * w };
    });
    Object.assign(out, T, { days: dayList, calBase: cs, flow: flowG != null ? cs * (1 + flowG) ** k : null });
    out.restAvg = avg(dayList.filter((d) => d.rest && !d.closed), (d) => d.기준);
    out.workAvg = avg(dayList.filter((d) => !d.rest && !d.closed), (d) => d.기준);
    out.closedDays = dayList.filter((d) => d.closed).length;
    return out;
  });
  // 검증: 마지막 꽉 찬 달을 그 전 자료만으로 맞히기 — 2단계 vs 일별 회귀
  let twoBT = null;
  if (prevFull) {
    const tgt = lastM.month, te = daysIn(tgt), tr = days.filter((d) => d.month < tgt);
    const tmP = typeMeans(daysIn(prevFull.month)), csP = calSum(tmP, tgt);
    const mmP = monthModel(tgt);
    const act = te.map((d) => d.sales), A = sum(act);
    const allocBy = (T) => te.map((d) => T * wOf(tmP, d.date) / csP);
    const tot2 = mmP ? mmP.predict(tgt) : csP;
    const p2 = allocBy(tot2);
    const regPred = (rowFn, names) => {
      // 학습 기간에 값이 변하지 않는 변수(예: 방학이 검증 달에만 있음)는 뺀다
      const keep = names.map((_, j) => new Set(tr.map((d) => rowFn(d)[j])).size > 1);
      const row = (d) => rowFn(d).filter((_, j) => keep[j]);
      const m = ols(tr.map(row), tr.map((d) => Math.log(d.sales)), names.filter((_, j) => keep[j]));
      return m ? te.map((d) => Math.exp(m.predict(row(d))) * m.smear) : null;
    };
    const pc = regPred((d) => coreRow(d), coreNames), pd = detail ? regPred((d) => detRow(d), detNames) : null;
    const res = (p) => (p ? { mape: mape(act, p), sumErr: sum(p) / A - 1 } : null);
    twoBT = { month: tgt, prev: prevFull.month, actual: A, method: mmP ? '월 회귀' : '직전 달 요일 평균', two: res(p2), alloc: res(allocBy(A)), core: res(pc), detail: res(pd) };
  }
  const coreF = twoF;
  coreF.forEach((f) => { f.vsLast = pct(f.기준, lastM.sales); });
  regF.forEach((f) => { f.vsLast = pct(f.기준, lastM.sales); });
  const fTotals = { 보수: total(coreF, '보수'), 기준: total(coreF, '기준'), 낙관: total(coreF, '낙관') };
  const monthModelOut = MM ? { names: MM.names, n: MM.n, from: MM.from, to: MM.to, promoNow: MM.promoNow, r2: MM.m.r2, adjR2: MM.m.adjR2, F: MM.m.F, Fp: MM.m.Fp, df: MM.m.df, k: MM.m.k,
    b0: MM.m.coefs[0].b, dw: MM.m.dw, bg: MM.m.bg, jb: MM.m.jb, bp: MM.m.bp, hacLag: MM.m.hac?.lag,
    coefs: MM.m.coefs.slice(1).map((c, i) => ({ name: c.name, b: c.b, se: c.se, t: c.t, p: c.p, lo: c.lo, hi: c.hi, hacP: MM.m.hac?.coefs[i + 1]?.p })) } : null;
  const twoLevel = { method: MM ? '월 회귀' : '직전 달 요일 평균', pattern: fullMonths.length ? lastM.month : null, flowG, prevMonth: prevFull?.month || null,
    monthModel: monthModelOut, nMonths: mSeries.length, bt: twoBT, allocSig, typeMeans: tmLast };
  const pastTotal = sum(months, (m) => m.sales);

  // 상품·카테고리·구역 예측: 마지막 달 비중 + 계절 상품 비중 변화 속도의 절반
  let pForecast = null;
  if (products && products.periods.length >= 1) {
    const per = products.periods, byM = products.byM;
    const totals = per.map((m) => sum(Object.values(byM[m]), (v) => v.amount));
    const names = Object.keys(byM[products.to]).filter((n) => byM[products.to][n].amount > 0);
    const shareSeries = (n) => per.map((m, i) => (byM[m][n]?.amount || 0) / totals[i]);
    const rows = names.map((n) => {
      const s = shareSeries(n), sl = s[s.length - 1];
      const slope = per.length > 1 && SEASONAL.test(n) ? (sl - s[0]) / (per.length - 1) : 0;
      const L = byM[products.to][n];
      return { name: n, category: L.category, zone: L.zone, price: L.qty ? L.amount / L.qty : null, last: L.amount, seasonal: slope !== 0,
        shares: fMonths.map((_, i) => Math.max(0, sl + 0.5 * slope * (i + 1))) };
    });
    fMonths.forEach((_, i) => { const tot = sum(rows, (r) => r.shares[i]); rows.forEach((r) => { r.shares[i] /= tot; }); });
    rows.forEach((r) => {
      r.f = coreF.map((f, i) => r.shares[i] * f.기준);
      r.q = r.f.map((v) => (r.price ? Math.round(v / r.price) : null));
      r.total = sum(r.f);
    });
    rows.sort((a, b) => b.total - a.total);
    const roll = (k) => Object.entries(groupBy(rows, k)).map(([name, rs]) => ({ name, f: fMonths.map((_, i) => sum(rs, (r) => r.f[i])),
      shareLast: sum(rs, (r) => r.last) / products.lastTotal, shareEnd: sum(rs, (r) => r.shares[2]) })).sort((a, b) => sum(b.f) - sum(a.f));
    pForecast = { items: rows.slice(0, 15), categories: roll('category'), zones: roll('zone') };
  }

  // 실행 제안 재료
  const peaks = [];
  for (const f of coreF) for (const h of f.holidays) peaks.push({ ...h, value: f.days.find((d) => d.date === h.date)?.기준 });
  const vacStarts = coreF.flatMap((f) => f.days.filter((d, i, a) => d.vac && (i === 0 ? !cal.isVacation(addDays(d.date, -1)) : !a[i - 1].vac)).map((d) => d.date));
  const lowMonth = [...coreF].sort((a, b) => a.기준 - b.기준)[0];
  const highMonth = [...coreF].sort((a, b) => b.기준 - a.기준)[0];

  // 앞으로 4주 날짜별 예측 (근무표·발주용)
  // 2단계: 그 달 ① 총액을 ② 요일 비율로 나눈 값. 범위는 날짜 배분 오차(로그 표준편차) 기준 80%.
  const useDet = !!(detail && detBT && coreBT && detBT.mape < coreBT.mape);
  const dm = useDet ? detail : core;   // 이상 매출 찾기에만 쓴다
  const sig = Math.sqrt(dm.sse / dm.df), Z80 = 1.2816;
  const lvlCache = {};
  const factor = (m) => (lvlCache[m] ??= lvl(m) / calSum(tmLast, m));
  const ahead = [];
  for (let i = 1; i <= 28; i++) {
    const date = addDays(last, i);
    const d = { date, dow: dow(date), pub: cal.isPublicHoliday(date), weekend: cal.isWeekend(date), rest: cal.isRestDay(date), vac: cal.isVacation(date), hol: cal.holiday(date), closed: isClosed(date) };
    const v = wOf(tmLast, date) * factor(date.slice(0, 7));
    ahead.push({ ...d, 기준: v, lo: v * Math.exp(-Z80 * allocSig), hi: v * Math.exp(Z80 * allocSig) });
  }
  // 바쁨·한산: 4주 가운데 값(보통 평일 수준)보다 1.3배 이상이면 바쁨, 0.9배 이하면 한산
  // 휴무일은 빼고 가운데 값을 잡는다
  const openAhead = ahead.filter((d) => !d.closed).sort((a, b) => a.기준 - b.기준);
  const med = openAhead.length ? openAhead[openAhead.length >> 1].기준 : 0;
  ahead.forEach((d) => { d.level = d.closed ? '휴무' : d.기준 >= med * 1.3 ? '바쁨' : d.기준 <= med * 0.9 ? '한산' : '보통'; });
  const weeks = [0, 1, 2, 3].map((w) => {
    const ds = ahead.slice(w * 7, w * 7 + 7);
    return { from: ds[0].date, to: ds[6].date, 기준: sum(ds, (d) => d.기준), lo: sum(ds, (d) => d.lo), hi: sum(ds, (d) => d.hi), busy: ds.filter((d) => d.level === '바쁨').length };
  });
  const daily4 = { model: '2단계', bt: twoBT?.two ? { ...twoBT.two, month: twoBT.month } : null, days: ahead, weeks, from: ahead[0].date, to: ahead[27].date };

  // ── 평소와 크게 달랐던 날 (이상 매출) ─────────────────────
  // 같은 요일·휴일·추세로 계산한 예상값과 실제의 차이가 모델 오차의 2배를 넘은 날. 원인(행사·결품·기기 오류·날씨)은 점주가 확인한다.
  const unusual = days.map((d, i) => ({ date: d.date, sales: d.sales, expected: Math.exp(dm.fitted[i]), e: y[i] - dm.fitted[i] }))
    .filter((x) => Math.abs(x.e) > 2 * sig)
    .map((x) => ({ ...x, ratio: x.sales / x.expected, hol: cal.holiday(x.date)?.name || null }))
    .sort((a, b) => Math.abs(b.e) - Math.abs(a.e)).slice(0, 6).sort((a, b) => a.date.localeCompare(b.date));

  // ── 소매: 상품 회전·보충 기준 ─────────────────────────────
  // 재고 자료가 없으므로 '얼마나 팔릴지'까지만 계산한다. 품절 위험은 점주가 현재 재고와 비교한다.
  let retail = null;
  if (products) {
    const pMonths = [...new Set(products.periods.flatMap((p) => {
      const m = /^(\d{4}-\d{2})~(\d{4}-\d{2})$/.exec(p);
      if (!m) return [p];
      const out = []; for (let x = m[1]; x <= m[2]; x = nextMonth(x, 1)) out.push(x); return out;
    }))];
    const lastP = products.to;
    const lastMonths = /~/.test(lastP) ? pMonths : [lastP];
    const pDays = days.filter((d) => lastMonths.includes(d.month));
    const nDays = pDays.length || lastMonths.reduce((s, m) => s + daysInMonth(m), 0);
    const salesPerDay = pDays.length ? avg(pDays, (d) => d.sales) : null;
    const next7 = sum(ahead.slice(0, 7), (d) => d.기준);
    const factor = salesPerDay ? next7 / (salesPerDay * 7) : 1;
    const L = products.byM[lastP];
    const list = Object.entries(L).map(([name, v]) => ({ name, category: v.category, qty: v.qty, amount: v.amount, perDay: v.qty / nDays }))
      .filter((i) => i.amount > 0).sort((a, b) => b.amount - a.amount);
    const tot = sum(list, (i) => i.amount);
    let cum = 0;
    list.forEach((i) => { cum += i.amount; i.cum = cum / tot; i.grade = i.cum - i.amount / tot < 0.8 ? 'A' : i.cum - i.amount / tot < 0.95 ? 'B' : 'C'; });
    const grade = (g) => { const xs = list.filter((i) => i.grade === g); return { n: xs.length, share: sum(xs, (i) => i.amount) / tot }; };
    const restock = [...list].sort((a, b) => b.qty - a.qty).slice(0, 15)
      .map((i) => ({ ...i, next7: Math.round(i.perDay * 7 * factor), next14: Math.round(i.perDay * 14 * factor) }));
    const slow = list.filter((i) => i.perDay < 0.1).sort((a, b) => a.qty - b.qty);
    retail = { period: lastP, nDays, factor, abc: { A: grade('A'), B: grade('B'), C: grade('C') }, nItems: list.length,
      restock, slow: slow.slice(0, 10), nSlow: slow.length, unsold: products.unsold };
  }
  // 심야(22~06시) 매출 비중 — 무인 매장의 보충·점검 시간 판단용
  let night = null;
  if (hourly) {
    const rows = hourly.rows, key = hourly.single ? 'b' : 'b';
    const totH = sum(rows, (r) => r[key]);
    const nightSum = sum(rows.filter((r) => r.hour >= 22 || r.hour < 6), (r) => r[key]);
    const quiet = [...rows].filter((r) => r.hour >= 6 && r.hour < 22).sort((a, b) => a[key] - b[key])[0];
    night = { share: totH ? nightSum / totH : 0, period: hourly.to, quietHour: quiet?.hour ?? null };
  }

  return {
    meta: { first, last, nDays: days.length, months: months.map((m) => m.month), zones: products?.zones.map((z) => z.zone) || [],
      hasProducts: !!products, hasHourly: !!hourly, hasChannels: !!channels, calendar: { vacations: cal.vacations, useVacation: cal.useVacation } },
    months, firstM, lastM, clusters, byDow, closed: { types: [...closedTypes], rest: closedTypes.has("0") && closedTypes.has("6") },  dowBasis, midweek, restWeek, workWeek, pubDays, ticketCV,
    hourly, products, channels, unusual, retail, night, longFlow, hasDiscount: daily.some((d) => 'discount' in d),
    model: { core, detail, coreNames, detNames, contrib, corr, corrY, r2Won, coreBT, detBT, coreFit, hasVac, factors },
    forecast: { months: coreF, regression: regF, regTotal: total(regF, '기준'), twoLevel, detail: detF, totals: fTotals, detailTotal: detF ? total(detF, '기준') : null, pastTotal, products: pForecast,
      peaks, vacStarts, lowMonth, highMonth, daily4 },
  };
}
