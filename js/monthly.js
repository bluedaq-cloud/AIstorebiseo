// 월 단위 리포트 — 일별 매출 파일 없이 '월별 합계 + 달별 상품 판매' 파일만 주는 POS용.
// 날짜별 예측은 할 수 없으므로: 월 흐름 · 할인과 매출 · 명절 달 · 상품(새로 자리 잡은 상품·줄어든 상품)
// · 보충 기준 · 다음 3개월 범위를 보여 준다. 숫자는 모두 여기서 계산하고, 문장은 그 숫자로만 쓴다.
// 월 합계가 10개월 이상이면 2단계 예측과 같은 월 회귀식 ln(하루 평균 실매출) = 상품할인 중 + 휴일 수 (+ 방학 일수)를 만들고,
// 검정·적합도·지난달 맞히기 기준을 넘으면 다음 3개월 예측에 쓴다(못 넘으면 최근 흐름 방식 + 회귀식은 참고로만).

import { makeCalendar, daysInMonth, nextMonth } from './calendar.js?v=20261210d';
import { ols } from './stats.js?v=20261210d';
import { esc, 억, 만, 백만, 원, P, P0, mlabel, josa, table, bars } from './report.js?v=20261211c';

const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
const avg = (a, f) => (a.length ? sum(a, f) / a.length : 0);
const median = (a) => { const s = [...a].sort((x, y) => x - y); const k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const ylabel = (ym) => `${ym.slice(2, 4)}년 ${+ym.slice(5)}월`;
const n1 = (v) => (v >= 10 ? Math.round(v).toLocaleString() : v.toFixed(1));
const pv = (p) => (p == null ? '-' : p < 0.001 ? '<0.001' : p.toFixed(3));
const sigTxt = (p) => (p < 0.05 ? '유의함' : p < 0.1 ? '10% 수준에서만 유의' : '유의하지 않음');
const okBad = (ok, mid) => (ok ? '좋음' : mid ? '보통' : '낮음');
const VAR_DEF = { '상품할인 중': '할인금액이 할인 전 매출의 3% 이상인 달 = 1', '휴일 수': '그 달 토·일·공휴일 수', '방학 일수': '그 달 방학 일수' };

// 월 회귀식 설명·검정 (월 단위 리포트 2부)
function monthModelHtml(r) {
  const mm = r.monthModel;
  if (!mm) {
    return r.meta.n < 10 ? `<p class="note">월 합계가 10개월 이상이면 상품할인·휴일 수로 <b>월 회귀식</b>을 만들어 예측합니다(지금 ${r.meta.n}개월).</p>` : '';
  }
  const promoC = mm.coefs.find((c) => c.name === '상품할인 중');
  const why = [mm.Fp >= 0.05 ? `식 전체가 5% 수준에서 유의하지 않습니다(p ${pv(mm.Fp)})` : '', mm.adjR2 < 0.3 ? `설명력이 ${Math.round(mm.adjR2 * 100)}%(수정 R²)에 그칩니다` : '',
    mm.bt && Math.abs(mm.bt.err) > 0.2 ? `지난달 맞히기 오차가 ${P(mm.bt.err)}입니다` : ''].filter(Boolean).join('. ');
  const lead = mm.used
    ? `<p><b>예측 방법: 월 회귀식.</b> 월 합계 ${mm.n}개월(${mlabel(mm.from)}~${mlabel(mm.to)})로 ln(하루 평균 실매출) = ${mm.names.join(' + ')} 식을 만들어, 다음 달들의 휴일 수${mm.names.includes('방학 일수') ? '·방학 일수' : ''}를 넣고 그달 날수를 곱했습니다. 상품할인은 ${mlabel(mm.to)}처럼 ${mm.promoNow ? '계속한다' : '하지 않는다'}고 보았습니다.${promoC ? ` 상품할인(할인율 3% 이상) 중인 달은 하루 평균이 약 <b>${P0(Math.exp(promoC.b) - 1)}</b>(p ${pv(promoC.p)}).` : ''} 범위는 회귀식 오차(±${Math.round(mm.band * 100)}%)입니다.</p>`
    : `<p><b>월 회귀식도 만들어 보았지만</b> 예측에 쓰기에는 아직 이릅니다 — ${why}. 그래서 예측은 위의 최근 흐름 방식으로 냈고, 회귀식은 참고로만 둡니다. 월 자료가 더 쌓이면 다시 판단합니다.</p>`;
  const mAC = mm.bg && mm.bg.p < 0.05;
  const sigRows = [
    ['식 전체 (F검정)', `F(${mm.k}, ${mm.df}) = ${mm.F.toFixed(2)}`, pv(mm.Fp), ...(mAC ? ['-'] : []), sigTxt(mm.Fp)],
    ...mm.coefs.map((c) => [`${c.name} (t검정)`, `t = ${c.t.toFixed(2)}`, pv(c.p), ...(mAC ? [pv(c.hacP)] : []), sigTxt(mAC ? c.hacP : c.p)]),
  ];
  const fitRows = [
    ['결정계수 R² / 수정 R² (월별 변동)', `${mm.r2.toFixed(3)} / ${mm.adjR2.toFixed(3)}`, '0.5 이상 좋음 · 0.3~0.5 보통', okBad(mm.adjR2 >= 0.5, mm.adjR2 >= 0.3)],
    ...(mm.bt ? [[`지난달 맞히기 — ${mlabel(mm.bt.month)} 합계 오차`, P(mm.bt.err), '±10% 이내 좋음 · ±20%까지 보통', okBad(Math.abs(mm.bt.err) <= 0.1, Math.abs(mm.bt.err) <= 0.2)]] : []),
    ...(mm.bg ? [['잔차 자기상관 (더빈-왓슨 · BG 검정)', `${mm.dw.toFixed(2)} · p ${pv(mm.bg.p)}`, 'BG p 0.05 이상이면 문제 없음', mAC ? '있음 → 보정 p값 사용' : '없음']] : []),
    ...(mm.jb ? [['잔차 정규성 (Jarque-Bera)', `${mm.jb.stat.toFixed(2)} · p ${pv(mm.jb.p)}`, 'p 0.05 이상이면 정규분포로 봄', mm.jb.p >= 0.05 ? '문제 없음' : '치우침 있음']] : []),
    ...(mm.bp ? [['잔차 등분산 (Breusch-Pagan)', `${mm.bp.stat.toFixed(2)} · p ${pv(mm.bp.p)}`, 'p 0.05 이상이면 등분산', mm.bp.p >= 0.05 ? '문제 없음' : '달마다 오차 크기가 다름']] : []),
  ];
  return `${lead}
    <details class="stat"><summary>통계 자세히 보기 — 월 회귀식·계수·검정</summary>
      <p>월 ${mm.n}개(${mlabel(mm.from)}~${mlabel(mm.to)}) · R² ${mm.r2.toFixed(3)}(수정 R² ${mm.adjR2.toFixed(3)}) · F p ${pv(mm.Fp)}. 예측할 때는 하루 평균에 그달 날수를 곱합니다. 월 자료는 수가 적어 p값이 흔들릴 수 있습니다.</p>
      <p class="eq">ln(하루 평균 실매출) = ${mm.b0.toFixed(3)} ${mm.coefs.map((c) => `${c.b >= 0 ? '+' : '−'} ${Math.abs(c.b).toFixed(3)}·${c.name}`).join(' ')}</p>
      ${table(['변수', '정의', '계수', '매출 영향', '95% 신뢰구간', 'p값'], mm.coefs.map((c) => [c.name, VAR_DEF[c.name] || '', c.b.toFixed(3), c.name === '상품할인 중' ? P0(Math.exp(c.b) - 1) : `하루당 ${P(Math.exp(c.b) - 1)}`, `${c.lo.toFixed(3)} ~ ${c.hi.toFixed(3)}`, pv(c.p)]))}
      ${table(['검정', '통계량', 'p값', ...(mAC ? ['보정 p값'] : []), '판정'], sigRows)}
      ${table(['적합도 지표', '값', '기준', '판정'], fitRows)}
      ${mAC ? `<p class="note">이웃한 달의 오차가 이어져 있어 변수 판정은 보정 p값(Newey-West, 시차 ${mm.hacLag}개월)으로 했습니다.</p>` : ''}
      <p class="note">예측에 쓰는 기준: 식 전체 유의(p&lt;0.05) · 수정 R² 0.3 이상 · 지난달 합계 오차 ±20% 이내. 지금은 <b>${mm.used ? '기준을 넘어 예측에 씀' : '기준에 못 미쳐 참고로만 둠'}</b>.</p>
    </details>`;
}

// 일별 자료가 모자라고 월 합계가 3개월 이상이면 월 단위로 만든다
export const canMonthly = (tables) => (tables?.monthly || []).filter((m) => m.sales > 0).length >= 3;

export function analyzeMonthly(tables, settings = {}) {
  const cal = makeCalendar(settings);
  const M = [...(tables.monthly || [])].filter((m) => m.sales > 0).sort((a, b) => a.month.localeCompare(b.month))
    .map((m, i, a) => {
      const days = daysInMonth(m.month);
      return { ...m, days, dailyAvg: m.sales / days, ticket: m.orders ? m.sales / m.orders : null,
        discRate: m.gross > 0 ? m.discount / m.gross : 0,
        mom: i ? m.sales / a[i - 1].sales - 1 : null, ordMom: i && a[i - 1].orders && m.orders ? m.orders / a[i - 1].orders - 1 : null };
    });
  if (M.length < 3) return { error: '월별 합계가 3개월 이상 있어야 월 단위 리포트를 만들 수 있습니다.' };
  const n = M.length, last = M[n - 1], prev = M[n - 2];

  // 흐름: 하루 평균 매출(로그)의 기울기 — 두 달씩 짝지은 기울기의 중앙값이라 튀는 한 달에 덜 흔들린다
  const ly = M.map((m) => Math.log(m.dailyAvg));
  const slopes = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) slopes.push((ly[j] - ly[i]) / (j - i));
  const slope = median(slopes);
  const icpt = median(ly.map((v, i) => v - slope * i));
  const resid = ly.map((v, i) => v - (icpt + slope * i));
  const sig = Math.sqrt(sum(resid, (r) => r * r) / Math.max(1, n - 2));
  const trM = Math.exp(slope) - 1;
  // 흐름선에서 크게 벗어난 달
  const odd = M.map((m, i) => ({ month: m.month, sales: m.sales, ratio: Math.exp(resid[i]), discRate: m.discRate }))
    .filter((x) => Math.abs(Math.log(x.ratio)) > Math.max(0.15, 1.5 * sig));

  // 명절(설·추석)이 든 달 — 평소 달(중앙값) 대비
  const med = median(M.map((m) => m.dailyAvg));
  const holMonths = M.map((m) => {
    const hs = cal.holidaysBetween(`${m.month}-01`, `${m.month}-${String(m.days).padStart(2, '0')}`).filter((h) => h.special);
    return hs.length ? { month: m.month, name: hs[0].name.replace(/^대체공휴일\((.+)\)$/, '$1'), ratio: m.dailyAvg / med } : null;
  }).filter(Boolean);

  // 월 회귀 — 2단계 예측의 월 회귀식과 같은 식. 학습 기간에 값이 변하지 않는 변수는 뺀다.
  const PROMO = 0.03;
  const dates = (m) => Array.from({ length: daysInMonth(m) }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`);
  const restN = (m) => dates(m).filter((d) => cal.isRestDay(d)).length;
  const vacN = (m) => dates(m).filter((d) => cal.isVacation(d)).length;
  const useVacM = cal.useVacation && settings.storeType && settings.storeType !== 'retail';   // 방학은 외식 매장만 (2단계와 같음)
  const FEATS = [['상품할인 중', (x) => (x.discRate >= PROMO ? 1 : 0)], ['휴일 수', (x) => restN(x.month)], ...(useVacM ? [['방학 일수', (x) => vacN(x.month)]] : [])];
  const fitM = (S) => {
    if (S.length < 10) return null;
    const feats = FEATS.filter(([, f]) => new Set(S.map(f)).size > 1);
    if (!feats.length) return null;
    const m = ols(S.map((x) => feats.map(([, f]) => f(x))), S.map((x) => Math.log(x.dailyAvg)), feats.map(([nm]) => nm));
    if (!m || m.df < 3) return null;
    const promo = S[S.length - 1].discRate;   // 앞으로도 마지막 달의 할인 여부가 이어진다고 본다
    return { m, feats, S, daily: (month) => Math.exp(m.predict(feats.map(([, f]) => f({ month, discRate: promo })))) * m.smear };
  };
  const MF = fitM(M);
  let mm = null;
  if (MF) {
    const { m } = MF;
    // 지난달 맞히기: 마지막 달을 빼고 만든 식으로 마지막 달 합계를 맞혀 본다
    const P1 = fitM(M.slice(0, -1));
    const bt = P1 ? { month: last.month, pred: P1.daily(last.month) * last.days, err: P1.daily(last.month) * last.days / last.sales - 1 } : null;
    const s = Math.sqrt(m.sse / m.df);
    const used = m.Fp < 0.05 && m.adjR2 >= 0.3 && (!bt || Math.abs(bt.err) <= 0.2);
    mm = { names: MF.feats.map(([nm]) => nm), n: m.n, from: M[0].month, to: last.month, promoNow: last.discRate >= PROMO,
      r2: m.r2, adjR2: m.adjR2, F: m.F, Fp: m.Fp, df: m.df, k: m.k, b0: m.coefs[0].b, dw: m.dw, bg: m.bg, jb: m.jb, bp: m.bp, hacLag: m.hac?.lag,
      coefs: m.coefs.slice(1).map((c, i) => ({ name: c.name, b: c.b, se: c.se, t: c.t, p: c.p, lo: c.lo, hi: c.hi, hacP: m.hac?.coefs[i + 1]?.p })),
      bt, s, used, band: Math.max(0.1, 1.28 * s) };
  }

  // 다음 3개월: 월 회귀식을 쓸 수 있으면 그 식으로(범위 = 회귀식 오차), 아니면 최근 3개월 하루 평균 × 그달 날수에
  // 흐름의 절반만 이어진다고 본다(범위 = 흐름선에서 벗어난 폭).
  const base = avg(M.slice(-3), (m) => m.dailyAvg);
  const useReg = !!mm?.used;
  const band = useReg ? mm.band : Math.max(0.1, 1.28 * sig);
  const ahead = [1, 2, 3].map((k) => {
    const month = nextMonth(last.month, k), days = daysInMonth(month);
    const d = useReg ? MF.daily(month) : base * Math.pow(1 + trM / 2, k);
    const hol = cal.holidaysBetween(`${month}-01`, `${month}-${String(days).padStart(2, '0')}`);
    return { month, days, dailyAvg: d, 기준: d * days, lo: d * days * Math.exp(-band), hi: d * days * Math.exp(band), hol,
      ...(useReg ? { restDays: restN(month), vacDays: useVacM ? vacN(month) : null } : {}) };
  });

  // 지난달 수준이 이어질 때 — 새 상품·행사로 수준이 바뀐 매장은 이쪽에 가까울 수 있다
  const lastLevel = Math.abs(last.dailyAvg / base - 1) >= 0.12 ? { dailyAvg: last.dailyAvg, total: last.dailyAvg * ahead[0].days } : null;
  const products = productsMonthly(tables, M, ahead);

  // 검산: 상품 금액 합 vs 그달 매출금액(할인 전)·실매출
  const checks = [];
  if (products) for (const p of products.periods) {
    const m = M.find((x) => x.month === p);
    if (!m) continue;
    const ps = sum(Object.values(products.byM[p]), (v) => v.amount);
    const dG = Math.abs(ps - m.gross) / m.gross, dS = Math.abs(ps - m.sales) / m.sales;
    checks.push({ month: p, ok: Math.min(dG, dS) <= 0.01, basis: dG <= dS ? '매출금액(할인 전)' : '실매출', diff: Math.min(dG, dS), ps });
  }

  return { mode: 'monthly', months: M, last, prev, trM, sig, band, odd, holMonths, med, base, ahead, lastLevel, products, checks, monthModel: mm, method: useReg ? '월 회귀' : '최근 흐름',
    meta: { first: M[0].month, last: last.month, n, hasProducts: !!products, calendar: cal } };
}

function productsMonthly(tables, M, ahead) {
  const per = [...new Set(tables.products.map((p) => p.period))].filter((p) => /^\d{4}-\d{2}$/.test(p)).sort();
  if (!per.length) return null;
  const byM = {};
  for (const m of per) {
    const o = {};
    for (const p of tables.products.filter((x) => x.period === m && x.amount >= 0)) {   // 음수 줄(묶음 할인)은 뺀다
      const v = (o[p.product] ||= { qty: 0, amount: 0, category: p.category });
      v.qty += p.qty; v.amount += p.amount;
    }
    byM[m] = o;
  }
  const pf = per[0], pl = per[per.length - 1];
  const L = byM[pl], daysL = daysInMonth(pl);
  const list = Object.entries(L).filter(([, v]) => v.amount > 0).map(([name, v]) => ({ name, ...v, perDay: v.qty / daysL }))
    .sort((a, b) => b.amount - a.amount);
  const tot = sum(list, (i) => i.amount);
  let cum = 0;
  for (const i of list) { const before = cum / tot; cum += i.amount; i.share = i.amount / tot; i.grade = before < 0.8 ? 'A' : before < 0.95 ? 'B' : 'C'; }
  const grade = (g) => { const xs = list.filter((i) => i.grade === g); return { n: xs.length, share: sum(xs, (i) => i.amount) / tot }; };
  // 보충 기준: 마지막 달 판매 속도 그대로 — 모자라지 않게 채우는 기준이라 평균으로 낮추지 않는다
  const factor = 1;
  const qtyBy = (name) => per.map((m) => byM[m][name]?.qty || 0);
  const restock = [...list].sort((a, b) => b.qty - a.qty).slice(0, 15)
    .map((i) => ({ ...i, byQty: qtyBy(i.name), next7: Math.round(i.perDay * 7 * factor), next14: Math.round(i.perDay * 14 * factor) }));
  // 새로 자리 잡은 상품: 첫 달 비중 1% 미만(또는 없음) → 마지막 달 3% 이상, 판매량 3배 이상
  const firstTot = sum(Object.values(byM[pf]), (v) => v.amount) || 1;
  const firstSeen = (name) => per.find((m) => (byM[m][name]?.amount || 0) > 0);
  const isNew = (i) => (byM[pf][i.name]?.amount || 0) / firstTot < 0.02 && i.share >= 0.03 && i.qty >= 3 * (byM[pf][i.name]?.qty || 0);
  const newItems = per.length > 1 ? list.filter(isNew).map((i) => ({ ...i, since: firstSeen(i.name), fromQty: byM[pf][i.name]?.qty || 0 })) : [];
  // 늘어난·줄어든 상품 (첫 달에도 한 달 10개 이상 팔린 상품, 새로 자리 잡은 상품 제외)
  const moves = per.length > 1 ? list.filter((i) => (byM[pf][i.name]?.qty || 0) >= 10 && !isNew(i))
    .map((i) => ({ name: i.name, from: byM[pf][i.name].qty, to: i.qty, change: i.qty / byM[pf][i.name].qty - 1 })) : [];
  const gone = per.length > 1 ? Object.entries(byM[pf]).filter(([k, v]) => v.qty >= 10 && !(L[k]?.qty > 0)).map(([name, v]) => ({ name, from: v.qty, to: 0, change: -1 })) : [];
  const dropped = moves.filter((x) => x.change <= -0.3).sort((a, b) => a.change - b.change).slice(0, 5);
  const grew = moves.filter((x) => x.change >= 0.3).sort((a, b) => b.change - a.change).slice(0, 5);
  const slow = list.filter((i) => i.perDay < 0.1).sort((a, b) => a.qty - b.qty);
  const free = Object.entries(L).filter(([, v]) => v.amount === 0 && v.qty > 0).map(([name, v]) => ({ name, qty: v.qty }));
  return { periods: per, pf, pl, byM, nItems: list.length, tot, top: list.slice(0, 10), abc: { A: grade('A'), B: grade('B'), C: grade('C') },
    factor, restock, newItems, dropped, gone: gone.sort((a, b) => b.from - a.from).slice(0, 6), grew, slow: slow.slice(0, 8), nSlow: slow.length, free };
}

export function renderMonthly(r, ctx) {
  const { store = {}, fileInfo = [], generatedAt = new Date() } = ctx;
  const retail = store.storeType === 'retail';
  const M = r.months, L = r.last, PV = r.prev, A = r.ahead, PR = r.products;
  const range = `${mlabel(A[0].month)}~${mlabel(A[2].month)}`;
  const prepWord = retail ? '보충' : '준비';

  // ── 점주 한 장 ──
  const today = generatedAt.toISOString().slice(0, 7);
  const gapM = (+today.slice(0, 4) - +L.month.slice(0, 4)) * 12 + (+today.slice(5) - +L.month.slice(5)) - 1;
  const stale = gapM >= 2 ? `<div class="stale">자료가 <b>${ylabel(L.month)}</b>에서 끝납니다(${gapM}개월 전). 아래 예측은 ${ylabel(A[0].month)}부터입니다. <b>최근 달 자료를 올리면 실제 앞날을 예측합니다.</b></div>` : '';
  const holNext = A[0].hol.filter((h) => h.special);
  const pastHol = holNext.length ? r.holMonths.find((h) => h.name.replace(/\s*연휴$/, '') === holNext[0].name.replace(/^대체공휴일\((.+)\)$/, '$1').replace(/\s*연휴$/, '')) : null;
  const holLine = holNext.length
    ? ` ${mlabel(A[0].month)}에는 <b>${esc(holNext[0].name)}</b>${josa(holNext[0].name, '이', '가')} 있습니다.${pastHol ? ` 지난 ${ylabel(pastHol.month)}(${esc(pastHol.name)})의 하루 평균은 평소 달의 ${pastHol.ratio.toFixed(2)}배였습니다.` : ''}`
    : '';

  const why = [PR?.newItems.length ? `새 상품(${esc(PR.newItems[0].name)})` : '', L.discRate >= 0.03 ? `할인(${Math.round(L.discRate * 100)}%)` : ''].filter(Boolean);
  const lvlLine = r.lastLevel
    ? `${mlabel(L.month)} 수준(하루 ${만(r.lastLevel.dailyAvg)}원)이 그대로 이어지면 ${mlabel(A[0].month)}은 약 <b>${억(r.lastLevel.total)}</b>입니다.${r.lastLevel.dailyAvg > r.base ? `${why.length ? ` ${mlabel(L.month)}의 ${why.join('·')}${josa(why.at(-1).replace(/\(.*\)$/, ''), '이', '가')} 계속된다면 이쪽에 가까울 수 있습니다.` : ''}` : ' 지난달이 일시적으로 낮았다면 기준 쪽에 가깝습니다.'}`
    : '';
  const acts = [];
  if (PR) {
    const top = PR.restock.slice(0, 3);
    acts.push(retail
      ? `<b>${prepWord} 기준 정하기.</b> 다음 7일 예상 판매량: ${top.map((i) => `${esc(i.name)} ${i.next7.toLocaleString()}개`).join(', ')}. 현재 재고와 비교해 모자란 것부터 채우십시오(재고 자료가 없어 품절 여부는 확인하지 못했습니다).`
      : `<b>많이 나가는 메뉴 준비량.</b> 다음 7일 예상: ${top.map((i) => `${esc(i.name)} ${i.next7.toLocaleString()}개`).join(', ')}. 재료 발주를 이에 맞추십시오.`);
    if (PR.newItems.length) {
      const x = PR.newItems[0];
      acts.push(`<b>새로 자리 잡은 상품: ${esc(x.name)}.</b> ${x.fromQty ? `${mlabel(PR.pf)} ${x.fromQty}개에서 ${mlabel(PR.pl)} ${x.qty.toLocaleString()}개로 늘어` : `${mlabel(x.since)}부터 팔려`} ${mlabel(PR.pl)} 매출의 ${Math.round(x.share * 100)}%를 냈습니다. ${retail ? '눈에 잘 띄는 자리와 재고를 우선으로 두십시오.' : '대표 메뉴로 알릴 만합니다.'}`);
    }
  }
  // 명절이 든 다음 달 — 지난 명절 달이 평소보다 높았으면 미리 채우라고
  if (pastHol && pastHol.ratio >= 1.1) acts.splice(1, 0, retail
    ? `<b>${esc(holNext[0].name.replace(/\s*연휴$/, ''))} 전에 보충 늘리기.</b> 지난 ${ylabel(pastHol.month)}(${esc(pastHol.name)})은 하루 평균이 평소 달의 ${pastHol.ratio.toFixed(2)}배였습니다. 연휴 전주에 많이 나가는 상품 재고를 평소보다 넉넉히 두고, 연휴 중 보충 일정을 미리 정하십시오.`
    : `<b>${esc(holNext[0].name.replace(/\s*연휴$/, ''))} 대비.</b> 지난 ${ylabel(pastHol.month)}(${esc(pastHol.name)})은 하루 평균이 평소 달의 ${pastHol.ratio.toFixed(2)}배였습니다. 인력·재료를 미리 맞추십시오.`);
  if (L.discRate >= 0.03) {
    acts.push(`<b>할인 결과 확인.</b> ${mlabel(L.month)} 할인 ${만(L.discount)}원(할인 전 매출의 ${Math.round(L.discRate * 100)}%). 같은 달 실매출 ${P0(L.mom)}${L.ordMom != null ? `, 거래건수 ${P0(L.ordMom)}` : ''}. 할인 때문인지 계절 때문인지는 이 자료로 나눌 수 없으니, 할인 상품의 판매량을 다음 달과 비교해 이어 갈지 정하십시오.`);
  }
  if (PR?.dropped.length) {
    const d = PR.dropped[0];
    acts.push(`<b>줄어든 상품 점검: ${esc(d.name)}.</b> ${mlabel(PR.pf)} ${d.from}개 → ${mlabel(PR.pl)} ${d.to}개(${P0(d.change)}). 가격·진열 위치·${retail ? '유통기한' : '맛·구성'}을 확인해 보십시오.`);
  }
  if (retail && PR?.nSlow) acts.push(`<b>진열 정리 후보 ${PR.nSlow}개.</b> 한 달에 3개도 안 팔린 상품입니다(예: ${PR.slow.slice(0, 3).map((i) => esc(i.name)).join(', ')}). 자리를 차지하거나 유통기한이 짧다면 발주를 줄이거나 빼는 것을 검토하십시오.`);

  const lastLine = `<b>${ylabel(L.month)} 실매출 ${억(L.sales)}</b>, ${mlabel(PV.month)}보다 ${P0(L.mom)}. ${L.orders ? `거래 ${L.orders.toLocaleString()}건(${P0(L.ordMom)}), 건당 ${원(L.ticket)}원.` : ''}${L.discRate >= 0.02 ? ` 할인 ${만(L.discount)}원(${Math.round(L.discRate * 100)}%).` : ''}`;
  const ownerHtml = `
  <section id="s-owner" class="owner">
    <h2>점주 한 장 <small>이것만 보셔도 됩니다</small></h2>
    ${ctx.demo ? '' : stale}
    <div class="o-card">
      <h3>다음 달 예상 매출 <small>${ylabel(A[0].month)}</small></h3>
      <p class="big"><b>${억(A[0].기준)}</b> <small>범위 ${억(A[0].lo)} ~ ${억(A[0].hi)} · 하루 평균 약 ${만(A[0].dailyAvg)}원</small></p>
      <p class="note">${A.slice(1).map((a) => `${mlabel(a.month)} ${억(a.기준)}`).join(' · ')}.${holLine}</p>
      ${lvlLine ? `<p class="note">${lvlLine}</p>` : ''}
      <p class="note small">근거: ${r.method === '월 회귀'
        ? `월 합계 ${r.meta.n}개월로 만든 월 회귀식(${r.monthModel.names.join('·')}). 범위는 회귀식 오차(±${Math.round(r.band * 100)}%)입니다.`
        : `월 합계 ${r.meta.n}개월. 최근 3개월 하루 평균에 1년 흐름(월 ${P(r.trM)})의 절반을 이었습니다. 범위는 지난 달들이 흐름에서 벗어났던 폭(±${Math.round(r.band * 100)}%)입니다.`}</p>
    </div>
    ${PR ? `<div class="o-card">
      <h3>${retail ? '보충 우선 상품' : '많이 나가는 메뉴'} <small>다음 7일 예상 판매량</small></h3>
      ${table(['상품', '하루 평균', '7일 예상(개)'], PR.restock.slice(0, 8).map((i) => [esc(i.name), n1(i.perDay), i.next7.toLocaleString()]))}
      <p class="note">${mlabel(PR.pl)} 판매량 기준입니다.${retail ? ' 재고 자료가 없어 품절 위험은 계산하지 않았습니다. 현재 재고와 비교해 주세요.' : ''} <a href="#m-restock">전체 보기 →</a></p>
    </div>` : ''}
    ${acts.length ? `<div class="o-card"><h3>할 일 ${Math.min(3, acts.length)}가지</h3><ol class="todo">${acts.slice(0, 3).map((a) => `<li>${a}</li>`).join('')}</ol></div>` : ''}
    <div class="o-card"><h3>지난달 한 줄</h3><p>${lastLine}</p></div>
  </section>`;

  // ── 1부 월 흐름 ──
  const hasOrd = M.some((m) => m.orders > 0), hasDisc = M.some((m) => m.discount > 0);
  const mRows = M.map((m) => [ylabel(m.month), 백만(m.sales), m.mom == null ? '-' : P(m.mom), ...(hasOrd ? [m.orders ? m.orders.toLocaleString() : '자료 없음', 원(m.ticket)] : []), 만(m.dailyAvg), ...(hasDisc ? [m.discRate >= 0.0005 ? `${(m.discRate * 100).toFixed(1)}%` : '-'] : [])]);
  mRows.push({ hl: true, cells: ['합계', 백만(sum(M, (m) => m.sales)), '-', ...(hasOrd ? [sum(M, (m) => m.orders).toLocaleString(), 원(sum(M, (m) => m.sales) / sum(M, (m) => m.orders))] : []), 만(sum(M, (m) => m.sales) / sum(M, (m) => m.days)), ...(hasDisc ? [`${(sum(M, (m) => m.discount) / sum(M, (m) => m.gross) * 100).toFixed(1)}%`] : [])] });
  const hi = [...M].sort((a, b) => b.dailyAvg - a.dailyAvg)[0], lo = [...M].sort((a, b) => a.dailyAvg - b.dailyAvg)[0];
  const flowNotes = [
    `하루 평균이 가장 높은 달은 <b>${ylabel(hi.month)}</b>(${만(hi.dailyAvg)}원), 가장 낮은 달은 ${ylabel(lo.month)}(${만(lo.dailyAvg)}원)입니다. 1년 흐름은 월 ${P(r.trM)}입니다.`,
    ...r.odd.map((o) => { const h = r.holMonths.find((x) => x.month === o.month); return `${ylabel(o.month)}은 흐름보다 <b>${o.ratio > 1 ? '높았습니다' : '낮았습니다'}</b>(흐름의 ${o.ratio.toFixed(2)}배)${h ? ` — ${esc(h.name)}${josa(h.name, '이', '가')} 든 달` : ''}${o.discRate >= 0.02 ? ` — 이 달 할인율 ${Math.round(o.discRate * 100)}%` : ''}.${h ? '' : ' 행사·휴무·새 상품 같은 원인을 확인해 두면 다음 예측에 도움이 됩니다.'}`; }),
    ...r.holMonths.map((h) => `${ylabel(h.month)}(${esc(h.name)})의 하루 평균은 평소 달의 ${h.ratio.toFixed(2)}배였습니다.`),
  ];
  const discRows = M.filter((m) => m.discRate >= 0.01).map((m) => [ylabel(m.month), 만(m.discount), `${(m.discRate * 100).toFixed(1)}%`, P0(m.mom), m.ordMom == null ? '-' : P0(m.ordMom)]);

  // ── 상품 ──
  let prodHtml = '';
  if (PR) {
    const multi = PR.periods.length > 1;
    prodHtml = `<h3>상품 <small>${PR.periods.map(mlabel).join('·')}</small></h3>
      <p>${mlabel(PR.pl)}에 ${PR.nItems}개 상품이 팔렸고, 상위 10개가 매출의 ${Math.round(sum(PR.top, (i) => i.share) * 100)}%를 냈습니다.${r.checks.length && r.checks.every((c) => c.ok) ? ` 상품별 금액 합은 그달 ${r.checks[0].basis}과 맞습니다.` : ''}</p>
      ${table(['상품', ...(multi ? PR.periods.map((m) => `${mlabel(m)}(개)`) : ['판매(개)']), `${mlabel(PR.pl)} 매출(만 원)`, '비중'], PR.top.map((i) => [esc(i.name), ...PR.periods.map((m) => (PR.byM[m][i.name]?.qty || 0).toLocaleString()), 만(i.amount).replace('만', ''), `${(i.share * 100).toFixed(1)}%`]))}
      ${PR.newItems.length ? `<p><b>새로 자리 잡은 상품</b>: ${PR.newItems.map((i) => `${esc(i.name)}(${i.fromQty ? `${mlabel(PR.pf)} ${i.fromQty}개 → ` : `${mlabel(i.since)}부터, `}${mlabel(PR.pl)} ${i.qty.toLocaleString()}개, 매출 비중 ${(i.share * 100).toFixed(0)}%)`).join(', ')}.</p>` : ''}
      ${PR.grew.length ? `<p><b>늘어난 상품</b>(${mlabel(PR.pf)}→${mlabel(PR.pl)} 판매량): ${PR.grew.map((x) => `${esc(x.name)} ${x.from}→${x.to}개(${P0(x.change)})`).join(', ')}.</p>` : ''}
      ${PR.dropped.length ? `<p><b>줄어든 상품</b>: ${PR.dropped.map((x) => `${esc(x.name)} ${x.from}→${x.to}개(${P0(x.change)})`).join(', ')}.</p>` : ''}
      ${PR.gone.length ? `<p><b>${mlabel(PR.pl)}에 팔리지 않은 상품</b>(${mlabel(PR.pf)}에는 10개 이상): ${PR.gone.map((x) => `${esc(x.name)}(${x.from}개)`).join(', ')} — 이름이 바뀌었거나 진열에서 빠졌을 수 있습니다.</p>` : ''}
      ${PR.free.length ? `<p class="note">0원으로 나간 상품 ${PR.free.length}개(${PR.free.slice(0, 4).map((x) => `${esc(x.name)} ${x.qty}개`).join(', ')}) — 증정·묶음 구성품일 수 있어 순위에서 뺐습니다.</p>` : ''}`;
  }
  let restockHtml = '';
  if (PR) {
    const g = PR.abc;
    restockHtml = `<h3 id="m-restock">${retail ? '상품 회전과 보충 기준' : '메뉴 준비 기준'} <small>${mlabel(PR.pl)} 기준</small></h3>
      <p>상품 ${PR.nItems}개 중 <b>${g.A.n}개(A등급)가 매출의 ${Math.round(g.A.share * 100)}%</b>를 냅니다. B등급 ${g.B.n}개(${Math.round(g.B.share * 100)}%), C등급 ${g.C.n}개(${Math.round(g.C.share * 100)}%).${retail ? ' A등급은 빠지지 않게, C등급은 자리·발주를 줄이는 쪽으로 보십시오.' : ''}</p>
      <p>'다음 7일 예상'은 ${mlabel(PR.pl)} 하루 평균 판매량에 7을 곱한 값입니다(마지막 달 판매 속도가 이어진다고 봄).${retail ? ' <b>재고 자료가 없어 품절 위험은 계산하지 않았습니다.</b>' : ''}</p>
      ${table(['상품', '등급', ...PR.periods.map((m) => `${mlabel(m)}(개)`), '하루 평균', '7일 예상', '14일 예상'], PR.restock.map((i) => [esc(i.name), i.grade, ...i.byQty.map((q) => q.toLocaleString()), n1(i.perDay), i.next7.toLocaleString(), i.next14.toLocaleString()]))}
      ${retail && PR.nSlow ? `<p><b>진열 정리 후보 ${PR.nSlow}개</b> — ${mlabel(PR.pl)}에 3개 미만 팔렸습니다: ${PR.slow.slice(0, 6).map((i) => `${esc(i.name)}(${i.qty}개)`).join(', ')}${PR.nSlow > 6 ? ' 등' : ''}.</p>` : ''}`;
  }

  // ── 예측 ──
  const fRows = A.map((a) => [ylabel(a.month), 억(a.기준), `${억(a.lo)} ~ ${억(a.hi)}`, 만(a.dailyAvg), ...(r.method === '월 회귀' ? [`${a.restDays}일`] : []), a.hol.length ? esc([...new Set(a.hol.map((h) => h.name.replace(/^대체공휴일\((.+)\)$/, '$1')))].join(', ')) : '-']);

  // ── 확인하지 못한 것 ──
  const unchecked = ['일별 매출 파일이 없어 요일·휴일 효과와 날짜별(앞으로 4주) 예측을 하지 못했습니다. POS에서 일자별 매출을 함께 내려받아 올리면 나옵니다.'];
  for (const c of r.checks.filter((c) => !c.ok)) unchecked.push(`${mlabel(c.month)} 상품별 금액 합(${만(c.ps)}원)이 그달 매출과 ${(c.diff * 100).toFixed(1)}% 다릅니다. 빠진 상품 파일이 있는지 확인해 주세요.`);
  for (const f of fileInfo.filter((f) => f.note)) unchecked.push(`${esc(f.name)}: ${esc(f.note)}`);
  if (!PR) unchecked.push('상품별 매출 파일이 없어 상품·보충 기준을 비웠습니다.');
  if (PR && PR.periods.length === 1) unchecked.push('상품 자료가 한 달뿐이라 늘어난·줄어든 상품은 비웠습니다.');
  if (r.meta.n < 24) unchecked.push(`월 합계가 ${r.meta.n}개월이라 '작년 같은 달'과 비교하지 못했습니다. 계절 차이(명절·여름·연말)는 2년치가 쌓이면 더 정확해집니다.`);
  if (retail) unchecked.push('재고·유통기한·폐기 자료가 없어 품절·폐기 위험은 계산하지 않았습니다.');

  const gen = `${generatedAt.getFullYear()}-${String(generatedAt.getMonth() + 1).padStart(2, '0')}-${String(generatedAt.getDate()).padStart(2, '0')}`;
  return `
<article class="report" id="report">
  <header class="rp-head">
    <div class="rp-kicker">클과장 매출 리포트 · 월 단위</div>
    <h1>${esc(store.name || '내 매장')} 매출 분석 · ${range} 예측</h1>
    <div class="rp-period">자료 <b>${ylabel(r.meta.first)}~${ylabel(r.meta.last)}</b> (월 합계 ${r.meta.n}개월${PR ? ` · 상품 ${PR.periods.map(mlabel).join('·')}` : ''}) · 예측 ${range} 월별</div>
    <div class="rp-meta">${gen} 작성 · ${esc(store.id || '')} · ${retail ? '소매 매장' : '외식 매장'}${store.industry ? `(${esc(store.industry)})` : ''} · 파일 ${fileInfo.length}개</div>
  </header>
  <div class="stale demo">일별 매출 파일 없이 <b>월 합계와 상품별 매출</b>로 만든 월 단위 리포트입니다. 일자별 매출 파일을 함께 올리면 요일·휴일 효과와 날짜별 예측이 더해집니다.</div>
  <nav class="rp-toc">${[['s-owner', '점주 한 장'], ['m1', '월 흐름'], ...(PR ? [['m-prod', '상품'], ['m-restock', retail ? '보충 기준' : '준비 기준']] : []), ['m2', '예측'], ['m3', '실행 제안'], ['m4', '확인하지 못한 것']].map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav>
  ${ownerHtml}

  <section id="m1">
    <h2>1부. 월 흐름</h2>
    ${bars(M.map((m) => ({ label: mlabel(m.month), value: m.sales, tone: r.odd.some((o) => o.month === m.month) ? 'accent' : '' })), { note: '월별 실매출(백만 원) · 주황은 흐름에서 크게 벗어난 달' })}
    ${table(['월', '실매출(백만 원)', '전월 대비', ...(hasOrd ? ['거래건수', '건당(원)'] : []), '하루 평균(만 원)', ...(hasDisc ? ['할인율'] : [])], mRows)}
    <ul>${flowNotes.map((x) => `<li>${x}</li>`).join('')}</ul>
    ${discRows.length ? `<h3>할인과 매출</h3><p>할인이 할인 전 매출의 1% 이상인 달입니다. 같은 달에 함께 일어난 변화일 뿐, 할인 때문이라고 단정할 수는 없습니다.</p>${table(['월', '할인(만 원)', '할인율', '실매출 전월 대비', '거래건수 전월 대비'], discRows)}` : ''}
  </section>
  ${PR ? `<section id="m-prod">${prodHtml}${restockHtml}</section>` : ''}

  <section id="m2">
    <h2>2부. 다음 3개월 예측</h2>
    ${lvlLine ? `<p>${lvlLine}</p>` : ''}
    ${r.method === '월 회귀' ? '' : `<p>최근 3개월(${M.slice(-3).map((m) => mlabel(m.month)).join('·')}) 하루 평균 ${만(r.base)}원에 그달 날수를 곱하고, 1년 흐름(월 ${P(r.trM)})은 절반만 이어진다고 보았습니다. 범위는 지난 ${r.meta.n}개월이 흐름에서 벗어났던 폭(±${Math.round(r.band * 100)}%)입니다.</p>`}
    ${monthModelHtml(r)}
    ${bars(A.map((a) => ({ label: mlabel(a.month), value: a.기준, lo: a.lo, hi: a.hi })), { note: '예상 매출(막대)과 범위(선), 백만 원' })}
    ${table(['월', '예상(기준)', '범위', '하루 평균(만 원)', ...(r.method === '월 회귀' ? ['휴일 수'] : []), '공휴일'], fRows)}
    <p class="note">${r.method === '월 회귀' ? '요일 구성·날씨·상품할인 외의 행사는' : '요일·휴일·날씨·행사는'} 월 합계만으로는 따로 계산할 수 없어 반영하지 않았습니다. 매달 새 달 자료를 더하면 다시 계산합니다.</p>
  </section>

  <section id="m3">
    <h2>점주 실행 제안</h2>
    ${acts.length ? `<ol class="acts">${acts.map((a) => `<li>${a}</li>`).join('')}</ol>` : '<p>자료가 더 쌓이면 제안을 드리겠습니다.</p>'}
    <p class="note">제안은 계산 결과에서 고른 것입니다. 실제 실행 여부와 방법은 점주가 결정합니다.</p>
  </section>

  <section id="m4">
    <h2>확인하지 못한 것</h2>
    <ul>${unchecked.map((u) => `<li>${u}</li>`).join('')}</ul>
  </section>

  <footer class="rp-foot">숫자는 모두 올린 자료에서 코드가 계산했습니다(계산은 이 브라우저 안에서 했습니다). 문장은 클과장이 그 숫자로만 썼습니다. 게시·발주·결제 등 결정은 점주가 합니다.</footer>
</article>`;
}
