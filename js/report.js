// 리포트 화면 — analysis.js의 숫자를 클과장의 문장·표·그래프로 바꾼다.
// 규칙: 문장 속 숫자는 모두 분석 결과에서 온다. 매출을 보장·단정하는 말은 쓰지 않는다.

import { WEEKDAYS, dow, HOLIDAYS } from './calendar.js?v=20261210d';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const 억 = (v) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(2).replace(/0$/, '')}억 원` : `${Math.round(v / 1e4).toLocaleString()}만 원`);
const 만 = (v) => `${Math.round(v / 1e4).toLocaleString()}만`;
const 백만 = (v) => (v / 1e6).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const 원 = (v) => (v == null ? '-' : Math.round(v).toLocaleString());
// 반올림해 0이 되는 값은 '-0%'가 아니라 '0%'
const P = (v, d = 1) => { if (v == null || !isFinite(v)) return '-'; const s = (v * 100).toFixed(d); return +s === 0 ? `${(0).toFixed(d)}%` : `${v > 0 ? '+' : ''}${s}%`; };
const P0 = (v) => P(v, 0);
const 배 = (v) => `×${v.toFixed(2)}`;
const mlabel = (ym) => (String(ym).includes('~') ? `${+ym.slice(5, 7)}~${+ym.slice(-2)}월` : `${+ym.slice(5)}월`);
const dlabel = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const dlabelW = (d) => `${dlabel(d)}(${WEEKDAYS[dow(d)]})`;
// 받침에 맞는 조사: josa('가상카페(로비)', '이', '가') → '가'. 마지막 한글·숫자 기준.
const josa = (word, withB, noB) => {
  const s = String(word);
  for (let i = s.length - 1; i >= 0; i--) {
    const c = s.charCodeAt(i);
    if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? withB : noB;
    if (c >= 48 && c <= 57) return '013678'.includes(s[i]) ? withB : noB;
  }
  return withB;
};
const sum = (a, f = (x) => x) => a.reduce((s, x) => s + f(x), 0);
const pv = (p) => (p < 0.001 ? '<0.001' : p.toFixed(3));

// 휴대폰에서는 CSS가 줄마다 카드로 바꾼다 (td의 data-label이 칸 이름)
function table(head, rows, opts = {}) {
  const cls = opts.cls ? ` class="${opts.cls}"` : '';
  const label = head.map((h) => String(h).replace(/<[^>]+>/g, '').replace(/"/g, ''));
  return `<div class="tbl-wrap"><table${cls}><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${
    rows.map((r) => `<tr${r.hl ? ' class="hl"' : ''}>${(r.cells || r).map((c, i) => `<td data-label="${label[i] || ''}"${i && opts.num !== false ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')
  }</tbody></table></div>`;
}

// 날짜 칸 (앞으로 2주·4주 달력)
const hName = (n) => String(n || '').replace(/^대체공휴일\((.+)\)$/, '$1 대체');
function dayCell(d) {
  const cls = d.level === '바쁨' ? 'busy' : d.level === '한산' ? 'slow' : d.closed ? 'off' : '';
  const hn = d.hol ? `<span class="hn">${esc(hName(d.hol.name))}</span>` : '';
  if (d.closed) return `<div class="day ${cls}"><span class="dd">${dlabel(d.date)} <em>${WEEKDAYS[d.dow]}</em></span>${hn}<b>휴무</b><small>정기 휴무</small><i>휴무</i></div>`;
  return `<div class="day ${cls}"><span class="dd">${dlabel(d.date)} <em>${WEEKDAYS[d.dow]}</em></span>${hn}<b>${만(d.기준)}</b><small>${만(d.lo)}~${만(d.hi)}</small><i>${d.level}</i></div>`;
}

// 막대그래프 (SVG). items: [{label, value, lo?, hi?, tone?}]
function bars(items, { h = 180, unit = (v) => 백만(v), color = 'var(--blue)', note = '' } = {}) {
  const W = 640, pad = 28, top = 18, bottom = 30;
  const max = Math.max(...items.map((i) => i.hi ?? i.value)) * 1.08 || 1;
  const bw = (W - pad * 2) / items.length;
  const y = (v) => top + (h - top - bottom) * (1 - v / max);
  const g = items.map((it, i) => {
    const x = pad + i * bw + bw * 0.18, w = bw * 0.64;
    const c = it.tone === 'muted' ? 'var(--line)' : it.tone === 'accent' ? 'var(--orange)' : color;
    const err = it.lo != null ? `<line x1="${x + w / 2}" x2="${x + w / 2}" y1="${y(it.hi)}" y2="${y(it.lo)}" stroke="var(--ink2)" stroke-width="1.5"/><line x1="${x + w / 2 - 6}" x2="${x + w / 2 + 6}" y1="${y(it.hi)}" y2="${y(it.hi)}" stroke="var(--ink2)"/><line x1="${x + w / 2 - 6}" x2="${x + w / 2 + 6}" y1="${y(it.lo)}" y2="${y(it.lo)}" stroke="var(--ink2)"/>` : '';
    return `<g><title>${esc(it.label)}: ${unit(it.value)}</title><rect x="${x}" y="${y(it.value)}" width="${w}" height="${y(0) - y(it.value)}" rx="4" fill="${c}"/>${err}
      <text x="${x + w / 2}" y="${y(it.hi ?? it.value) - 5}" text-anchor="middle" class="bv">${unit(it.value)}</text>
      <text x="${x + w / 2}" y="${h - 10}" text-anchor="middle" class="bl">${esc(it.label)}</text></g>`;
  }).join('');
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${h}" role="img">${g}<line x1="${pad}" x2="${W - pad}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/></svg>${note ? `<figcaption>${note}</figcaption>` : ''}</figure>`;
}

// 증감 막대 (가로 0 기준). items: [{label, value(비율)}]
function changeBars(items, note = '') {
  const W = 640, rowH = 22, h = items.length * rowH + 16, mid = 330, scale = 280 / Math.max(0.1, ...items.map((i) => Math.abs(i.value)));
  const g = items.map((it, i) => {
    const y = 8 + i * rowH, w = Math.abs(it.value) * scale, neg = it.value < 0;
    return `<g><text x="${mid - 8 - (neg ? w : 0)}" y="${y + 15}" text-anchor="end" class="bl">${esc(it.label)}</text>
      <rect x="${neg ? mid - w : mid}" y="${y + 3}" width="${w}" height="${rowH - 8}" rx="3" fill="${neg ? 'var(--orange)' : 'var(--blue)'}"/>
      <text x="${neg ? mid + 6 : mid + w + 6}" y="${y + 15}" class="bv">${P0(it.value)}</text></g>`;
  }).join('');
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${h}" role="img">${g}<line x1="${mid}" x2="${mid}" y1="0" y2="${h}" stroke="var(--line)"/></svg>${note ? `<figcaption>${note}</figcaption>` : ''}</figure>`;
}

// ───────────────────────────────────────────────────────────
export function renderReport(r, ctx) {
  const { store = {}, checks = [], fileInfo = [], generatedAt = new Date() } = ctx;
  const M = r.months, F = r.forecast, md = r.model, core = md.core;
  const fm = F.months;
  const range = `${mlabel(fm[0].month)}~${mlabel(fm[2].month)}`;
  const coef = (name) => core.coefs.find((c) => c.name === name);
  const hol = coef('휴일'), vac = coef('방학'), tr = coef('추세');
  // 평일 영업 매장의 요일 변수(월~목, 금요일 기준)
  const wdC = core.coefs.filter((c) => /^[월화수목]요일$/.test(c.name));
  const wdTxt = wdC.length ? `요일별로는 금요일 대비 ${wdC.map((c) => `${c.name[0]} ${배(Math.exp(c.b))}`).join('·')}` : '';
  const coreLabel = [...new Set(md.coreNames.map((n) => (n === '휴일' ? ((r.closed?.types || []).includes('0') && (r.closed?.types || []).includes('6') ? '영업한 평일 공휴일' : '쉬는 날(토·일·공휴일)') : /^[월화수목]요일$/.test(n) ? '요일(월~목)' : n)))].join('·');
  const holX = hol ? Math.exp(hol.b) : null, vacX = vac ? Math.exp(vac.b) : null, trM = Math.exp(tr.b) - 1;
  // 정기 휴무 매장: 쉬는 날(토·일·공휴일)에 문을 닫으면 '휴일' 변수가 없다 → 평일 영업 매장으로 설명한다
  const CL = { 0: '일', 6: '토', H: '공휴일', 1: '월', 2: '화', 3: '수', 4: '목', 5: '금' };
  const closedTypes = r.closed?.types || [];
  const closedLabel = ['1', '2', '3', '4', '5', '6', '0', 'H'].filter((k) => closedTypes.includes(k)).map((k) => CL[k]).join('·');
  const weekdayOnly = !hol && !!r.closed?.rest;
  // 토·일은 쉬고 평일 공휴일에는 여는 매장: '휴일' 변수는 평일에 걸린 공휴일만 뜻한다
  const wkClosed = closedTypes.includes('0') && closedTypes.includes('6');
  const holName = wkClosed ? '공휴일' : '휴일', holDef = wkClosed ? '영업한 평일 공휴일' : '쉬는 날(토·일·공휴일)';
  const restTxt = (f) => (wkClosed && !closedTypes.includes('H')
    ? `휴무 ${f.weekend}일${f.pubWeekday ? ` · 평일 공휴일 ${f.pubWeekday}일(영업)` : ''}`
    : `${hol && !closedTypes.length ? '휴일' : '휴무'} ${f.weekend + f.pubWeekday}일${f.pubWeekday ? ` · 평일 공휴일 ${f.pubWeekday}일` : ''}`);
  // 휴일·방학·추세로 잘 설명되지 않는 매장(설명력 30% 미만) — '쉬는 날 장사'라고 단정하지 않는다
  const weakFit = core.r2 < 0.3, weakHol = holX == null || holX < 1.15;
  // 매장 구분: 외식(인력·메뉴·발주) / 소매(보충·진열·이상 매출) — 같은 숫자, 다른 쓰임
  const retail = store.storeType === 'retail';
  const prep = retail ? '보충·진열 점검' : '인력·재고';
  const noOrders = !M.some((m) => m.orders > 0);
  const fM = r.firstM, lM = r.lastM;
  const ordChg = fM.orders ? lM.orders / fM.orders - 1 : null;
  const tkChg = fM.ticket && lM.ticket ? lM.ticket / fM.ticket - 1 : null;
  const down = lM.sales < fM.sales;
  const zoneNames = r.meta.zones.join('·');

  // ── 핵심 요약 ──
  const sum1 = `${range} 실매출은 기준 시나리오로 약 <b>${억(F.totals.기준)}</b>(월 ${fm.map((f) => 억(f.기준).replace(' 원', '')).join(' → ')})으로 예측됩니다. 범위는 보수 ${억(F.totals.보수)} ~ 낙관 ${억(F.totals.낙관)}입니다.`;
  let cause = '';
  if (ordChg != null && tkChg != null && M.length > 1) {
    const byOrders = Math.abs(ordChg) >= Math.abs(tkChg);
    cause = byOrders
      ? ` ${down ? '감소' : '증가'} 원인은 <b>객수</b>입니다. 주문건수가 ${fM.orders.toLocaleString()}건 → ${lM.orders.toLocaleString()}건(${P0(ordChg)})으로 ${down ? '줄었고' : '늘었고'}, 객단가는 ${원(fM.ticket)}원 → ${원(lM.ticket)}원(${P0(tkChg)})으로 ${Math.abs(tkChg) < 0.05 ? '거의 그대로입니다' : '함께 움직였습니다'}.`
      : ` ${down ? '감소' : '증가'} 원인은 <b>객단가</b>입니다. 객단가가 ${원(fM.ticket)}원 → ${원(lM.ticket)}원(${P0(tkChg)}), 주문건수는 ${P0(ordChg)}였습니다.`;
  }
  const sum2 = `${mlabel(M[0].month)}~${mlabel(M[M.length - 1].month)} 실매출 ${억(F.pastTotal)}. ${M.map((m) => `${mlabel(m.month)} ${억(m.sales).replace(' 원', '')}`).join(' → ')}${M.length > 1 ? `으로 ${P0(lM.sales / fM.sales - 1)} ${down ? '줄었습니다' : '늘었습니다'}` : ''}.${cause}`;
  const sum3 = !hol
    ? `이 매장은 <b>${weekdayOnly ? '토·일' : closedLabel}${closedTypes.includes('H') ? '·공휴일' : ''}에 쉬는 ${weekdayOnly ? '평일 영업 ' : ''}매장</b>입니다. 그래서 쉬는 날 효과 대신 영업하는 날 안의 흐름(${coreLabel})으로 예측하고, 쉬는 날은 0원으로 둡니다. 이 변수들로 영업일 매출 변동의 ${Math.round(core.r2 * 100)}%가 설명됩니다.${wdC.length ? ` ${wdTxt}입니다.` : ''}${weakFit ? ' 설명력이 낮아 날짜별 예측은 평소 수준을 보여 주는 정도로 보십시오.' : ''}`
    : weakFit
    ? `이 매장은 <b>${wkClosed ? '토·일 정기 휴무 매장이고, 영업한 공휴일과 평일의 매출 차이가 작습니다' : '쉬는 날과 평일의 매출 차이가 작습니다'}</b>(${holName}은 평일의 약 ${holX.toFixed(1)}배). ${coreLabel}로는 하루 매출 변동의 ${Math.round(core.r2 * 100)}%만 설명되므로, 날짜별 예측은 평소 수준을 보여 주는 정도로 보십시오. ${wdC.length ? ` ${wdTxt}입니다.` : ''} 날씨·행사·배달 같은 다른 요인이 더 클 수 있습니다.${md.factors ? ' <a href="#s-factors">다른 요인 찾기 →</a>' : ''}`
    : `${wkClosed ? '토·일은 정기 휴무입니다. 매출을 움직이는 변수는 <b>\'평일 공휴일\'</b>입니다. 영업한 공휴일은' : '매출을 움직이는 변수는 <b>\'쉬는 날\'</b>입니다. 휴일(토·일·공휴일)은'} 평일의 약 ${holX.toFixed(1)}배${vac ? `, 방학 기간은 매출을 약 ${Math.round((vacX - 1) * 100)}% 끌어올립니다` : '입니다'}. ${wdC.length ? `${wdTxt}입니다. ` : ''}이 변수들만으로 일매출 변동의 ${Math.round(core.r2 * 100)}%가 설명됩니다.`;
  const hi = F.highMonth, lo = F.lowMonth;
  const sum4 = `${mlabel(hi.month)}이 가장 높고(${억(hi.기준)}, ${restTxt(hi)}), ${mlabel(lo.month)}이 저점(${억(lo.기준)}, ${restTxt(lo)})일 가능성이 큽니다.${F.vacStarts.length && vac ? ` ${F.vacStarts.map(dlabel).join(', ')}부터는 방학 효과가 붙습니다.` : ''}`;
  let sum5 = '';
  const pf = F.products;
  if (pf) {
    const seas = pf.items.filter((i) => i.seasonal);
    const up = seas.filter((i) => i.shares[2] > i.last / r.products.lastTotal).map((i) => i.name).slice(0, 3);
    const dn = seas.filter((i) => i.shares[2] < i.last / r.products.lastTotal).map((i) => i.name).slice(0, 3);
    if (up.length || dn.length) sum5 = `상품은 ${up.length ? `${up.map(esc).join('·')} 비중이 커지고` : ''}${up.length && dn.length ? ', ' : ''}${dn.length ? `${dn.map(esc).join('·')}${josa(dn[dn.length - 1], '은', '는')} 줄어들` : ''} 것으로 봅니다 (계절 상품 비중 변화 반영).`;
  }
  const scope = `분석 대상: ${zoneNames ? `${esc(zoneNames)} ` : ''}${r.meta.zones.length ? `${r.meta.zones.length}개 구역, ` : ''}${dlabel(r.meta.first).replace('/', '월 ')}일 ~ ${dlabel(r.meta.last).replace('/', '월 ')}일 (${r.meta.nDays}일). 금액은 모두 실매출(할인·제외 차감 후, 부가세 포함) 기준입니다.`;

  // ── 1부 ──
  // 주문건수가 자료에 없으면 0으로 채우지 않고 칸을 뺀다
  const ordCells = (o, t) => (noOrders ? [] : [o ? o.toLocaleString() : '자료 없음', 원(t)]);
  const hasDisc = r.hasDiscount && M.some((m) => m.discRate >= 0.005);   // 할인이 거의 없으면 칸을 숨긴다
  const discCell = (m) => (hasDisc ? [m.discRate >= 0.0005 ? `${(m.discRate * 100).toFixed(1)}%` : '-'] : []);
  const monthHead = ['월', '영업일', '실매출(백만 원)', '전월 대비', ...(noOrders ? [] : ['주문건수', '객단가(원)']), '일평균(백만 원)', ...(weekdayOnly ? [] : ['주말 매출 비중']), ...(hasDisc ? ['할인율'] : [])];
  const monthRows = M.map((m) => [mlabel(m.month) + (m.full ? '' : ` <small>(${m.days}일)</small>`), m.days, 백만(m.sales), m.mom == null ? '-' : P(m.mom), ...ordCells(m.orders, m.ticket), 백만(m.dailyAvg), ...(weekdayOnly ? [] : [`${Math.round(m.weekendShare * 100)}%`]), ...discCell(m)]);
  monthRows.push({ hl: true, cells: ['합계', sum(M, (m) => m.days), 백만(F.pastTotal), M.length > 1 ? `${P(lM.sales / fM.sales - 1)}<small>(${mlabel(fM.month)}→${mlabel(lM.month)})</small>` : '-',
    ...ordCells(sum(M, (m) => m.orders), F.pastTotal / sum(M, (m) => m.orders)), 백만(F.pastTotal / sum(M, (m) => m.days)), ...(weekdayOnly ? [] : [`${Math.round(sum(M, (m) => m.weekendShare * m.sales) / F.pastTotal * 100)}%`]), ...(hasDisc ? [`${(sum(M, (m) => m.discount) / sum(M, (m) => m.sales + m.discount) * 100).toFixed(1)}%`] : [])] });
  const monthNotes = [];
  for (const c of r.clusters) monthNotes.push(`<b>${esc(c.name)} 연휴(${dlabel(c.from)}~${dlabel(c.to)})</b> ${c.n}일에만 ${억(c.sales)}(그달 매출의 ${Math.round(c.share * 100)}%)이 나왔습니다.`);
  for (let i = 1; i < M.length; i++) {
    const a = M[i - 1], b = M[i];
    // 며칠뿐인 달(예: 1일 하루)은 평일이나 휴일이 아예 없을 수 있다 — 비교하지 않는다
    if (!hol && a.full && b.full && a.weekdayAvg && b.weekdayAvg) { monthNotes.push(`${mlabel(a.month)} → ${mlabel(b.month)}: 영업일 일평균 ${만(a.weekdayAvg)} → ${만(b.weekdayAvg)}원(${P0(b.weekdayAvg / a.weekdayAvg - 1)}).`); continue; }
    if (!a.full || !b.full || !a.weekdayAvg || !b.weekdayAvg || !a.restAvg || !b.restAvg) continue;
    const wd = b.weekdayAvg / a.weekdayAvg - 1, rs = b.restAvg / a.restAvg - 1;
    monthNotes.push(`${mlabel(a.month)} → ${mlabel(b.month)}: 평일 일평균 ${만(a.weekdayAvg)} → ${만(b.weekdayAvg)}원(${P0(wd)}), 휴일 일평균 ${만(a.restAvg)} → ${만(b.restAvg)}원(${P0(rs)}).`);
  }

  // 긴 흐름 (일별 자료보다 앞선 달)
  let longHtml = '';
  const LF = r.longFlow;
  if (LF) {
    const ny = (ym) => `${ym.slice(2, 4)}년 ${+ym.slice(5)}월`;
    const a = LF.rows[0], b = LF.rows.at(-1);
    const NI = r.products?.newItems || [];
    const niLine = LF.src === 'products' && NI.length
      ? ` 이 가운데 <b>${esc(NI[0].name)}</b>${josa(NI[0].name, '이', '가')} ${mlabel(r.products.from)} ${만(NI[0].byAmount[0])}원 → ${mlabel(r.products.to)} ${만(NI[0].byAmount.at(-1))}원으로, 늘어난 금액의 ${Math.round((NI[0].byAmount.at(-1) - NI[0].byAmount[0]) / Math.max(1, b.sales - a.sales) * 100)}%를 차지합니다.`
      : '';
    longHtml = `<h3>긴 흐름 <small>${ny(a.month)}~${ny(b.month)}</small></h3>
      <p>${LF.src === 'monthly' ? '월 합계 파일' : '<b>상품별 매출 파일의 금액 합(할인 전)</b>'}로 본 달별 매출입니다. ${mlabel(a.month)} ${만(a.sales)}원 → ${mlabel(b.month)} ${만(b.sales)}원(${P0(b.sales / a.sales - 1)}).${niLine}${LF.src === 'products' ? ' 할인 전 금액이라 위 실매출보다 큽니다.' : ''}</p>
      ${bars(LF.rows.map((x) => ({ label: mlabel(x.month), value: x.sales, tone: M.some((m) => m.month === x.month) ? '' : 'muted' })), { note: `달별 ${LF.src === 'monthly' ? '실매출' : '상품 금액 합(할인 전)'}(백만 원) · 회색은 일별 자료가 없는 달` })}`;
  }

  const ratioRest = r.byDow.find((d) => d.dow === 6)?.ratio || 0;
  const typeLabel = ratioRest >= 2 ? '주말·휴일형' : ratioRest <= 1.2 ? '평일형' : '균형형';
  const openDow = [1, 2, 3, 4, 5, 6, 0].map((i) => r.byDow[i]).filter((d) => d.n);   // 정기 휴무 요일은 뺀다
  const dowRows = openDow.map((d) => [d.name, 만(d.avg), d.ratio ? `${d.ratio.toFixed(2)}배` : '-', ...(noOrders ? [] : [Math.round(d.orders).toLocaleString(), 원(d.ticket)])]);
  const pubNote = r.pubDays.length ? `평일에 걸린 공휴일: ${r.pubDays.map((p) => `${dlabelW(p.date)} ${esc(p.name)} ${만(p.sales)}원(평소 같은 요일의 ${p.ratio.toFixed(1)}배)`).join(' · ')}.` : '';

  // 설명력이 낮을 때: 자료 안의 다른 변수 점검
  let factorHtml = '';
  const FX = md.factors;
  if (FX) {
    const lv = { yes: '함께 움직임', weak: '약함', no: '관련 없음' };
    const mean = (x) => (x.effect != null ? `그날 매출이 모델 예상보다 ${P0(x.effect)}` : x.kind === 'rate' ? `할인율이 높은 날 매출이 ${x.b > 0 ? '높음' : '낮음'}` : `${x.b > 0 ? '높으면 오늘도 높은 편' : '높으면 오늘은 낮은 편'}`);
    const hits = FX.rows.filter((x) => x.level === 'yes');
    const sp = FX.split;
    factorHtml = `<h3 id="s-factors">설명력이 낮을 때 — 다른 요인 찾기</h3>
      <p>${hol ? '휴일·' : ''}${vac ? '방학·' : ''}추세로는 하루 매출 변동의 <b>${Math.round(FX.r2 * 100)}%</b>만 설명됩니다. 그래서 올린 자료 안에서 매출과 함께 움직이는 변수를 하나씩 더 넣어 봤습니다(예측에는 넣지 않은 점검용).</p>
      ${sp ? `<p><b>매출 = 손님 수 × 객단가</b>로 나눠 보면, 하루 매출이 오르내리는 몫${sp.orders >= 0.97 ? '은 <b>거의 모두 손님 수(주문건수)</b>에서 오고 객단가는 거의 그대로입니다.' : `의 약 <b>${Math.round(Math.max(0, sp.orders) * 100)}%는 손님 수(주문건수)</b>, ${Math.round(Math.max(0, Math.min(1, sp.ticket)) * 100)}%는 객단가에서 옵니다.`}${sp.orders >= 0.6 ? ' 손님 수를 움직이는 바깥 요인(날씨·행사·주변 일정)을 찾는 것이 먼저입니다.' : sp.ticket >= 0.6 ? ' 한 번에 사는 양·상품 구성이 날마다 달라지는 것이 큽니다.' : ''}</p>` : ''}
      ${table(['변수', '함께 움직임(r)', '넣으면 늘어나는 R²', 'p값', '판정', '뜻'], FX.rows.map((x) => [esc(x.name), x.r.toFixed(2), `+${(x.gain * 100).toFixed(1)}%p`, x.p < 0.001 ? '<0.001' : x.p.toFixed(3), lv[x.level], mean(x)]))}
      <p>${hits.length
        ? `<b>${hits.map((x) => esc(x.name)).join(', ')}</b>${josa(hits.at(-1).name, '이', '가')} 매출과 함께 움직였습니다.${FX.ext ? ` 이 달력 변수를 모두 넣으면 R²가 ${Math.round(FX.r2 * 100)}% → <b>${Math.round(FX.ext.r2 * 100)}%</b>가 됩니다.` : ''} 여러 변수를 한꺼번에 시험했으므로 우연히 걸린 것이 있을 수 있습니다 — 다음 달 자료에서도 같으면 예측 변수로 넣을 후보입니다.`
        : '올린 자료 안의 달력·흐름 변수 가운데 뚜렷하게 함께 움직이는 것은 없었습니다. 하루 매출은 자료 밖의 요인에 더 좌우되는 것으로 보입니다.'}
      ${FX.rows.some((x) => x.group === '흐름' && x.level === 'yes') ? ' 전날·지난주 흐름이 이어지는 것은 날씨나 주변 행사처럼 며칠씩 이어지는 바깥 요인이 있다는 신호일 수 있습니다.' : ''}</p>
      <p class="note"><b>자료 밖에서 확인할 것</b>: 날씨(기온·비·눈), 주변 행사·학교 일정, ${retail ? '입고일·결품(품절)·마감 할인 날짜' : '단체 예약·배달 행사 날짜'}. 날짜별로 적어 두면 다음 리포트에서 같은 방법으로 함께 움직이는지 확인할 수 있습니다.</p>`;
  }

  let hourHtml = '';
  if (r.hourly && r.hourly.single) {
    const H = r.hourly;
    hourHtml = `<h3>시간대별 매출 (${mlabel(H.from)})</h3>
      <p>매출이 가장 큰 시간은 ${H.top3.map((x) => `<b>${x.hour}시</b>(${(x.share * 100).toFixed(1)}%)`).join(', ')}입니다.${retail && r.night ? ` 밤 22시~아침 6시 매출이 ${Math.round(r.night.share * 100)}%입니다.${r.night.quietHour != null ? ` 낮 시간 중 가장 한산한 때는 ${r.night.quietHour}시라 보충·청소에 알맞습니다.` : ''}` : ''} 시간대 자료가 한 달뿐이라 달 사이 변화는 다음 달 자료를 올리면 보여 드립니다.</p>
      ${bars(H.rows.filter((x) => x.share >= 0.01).map((x) => ({ label: `${x.hour}시`, value: x.b })), { note: '시간대별 매출 · 비중 1% 미만 시간 제외' })}`;
  } else if (r.hourly) {
    const H = r.hourly;
    const t3 = H.top3 || [H.peak];
    const nightTxt = retail && r.night ? ` 밤 22시~아침 6시 매출이 ${Math.round(r.night.share * 100)}%입니다.${r.night.quietHour != null ? ` 낮 시간 중 가장 한산한 때는 ${r.night.quietHour}시라 보충·청소에 알맞습니다.` : ''}` : '';
    const dist = `<p>${mlabel(H.to)} 매출이 가장 큰 시간은 ${t3.map((x) => `<b>${x.hour}시</b>(${(x.share * 100).toFixed(1)}%)`).join(', ')}입니다.${nightTxt}</p>
      ${bars(H.rows.filter((x) => x.share >= 0.01).map((x) => ({ label: `${x.hour}시`, value: x.b })), { note: `${mlabel(H.to)} 시간대별 매출 · 비중 1% 미만 시간 제외` })}`;
    const declining = H.worst.every((w) => w.change < -0.05) && H.best.every((w) => w.change < 0.03);   // 다 같이 줄 때만 "버텼다"
    const chgTxt = H.flat
      ? `${mlabel(H.from)} 대비 ${mlabel(H.to)} 시간대 매출은 모든 시간이 전체(${P0(H.all)})와 비슷하게 움직였습니다. 하루 중 매출이 몰리는 모양은 그대로입니다.`
      : declining
        ? `${mlabel(H.from)} 대비 ${mlabel(H.to)}에 ${H.worst.map((w) => `<b>${w.hour}시 ${P0(w.change)}</b>`).join(', ')}로 가장 많이 줄었고, ${H.best.map((w) => `${w.hour}시 ${P0(w.change)}`).join(', ')}는 비교적 버텼습니다. 가장 매출이 큰 시간은 ${H.peak.hour}시입니다.`
        : `${mlabel(H.from)} 대비 ${mlabel(H.to)} 전체 시간대 매출은 ${P0(H.all)}입니다. 전체보다 약했던 시간은 ${H.worst.map((w) => `<b>${w.hour}시 ${P0(w.change)}</b>`).join(', ')}, 강했던 시간은 ${H.best.map((w) => `${w.hour}시 ${P0(w.change)}`).join(', ')}입니다. 가장 매출이 큰 시간은 ${H.peak.hour}시입니다.`;
    hourHtml = `<h3>시간대별 매출 (${mlabel(H.to)})</h3>${dist}
      <h3>시간대 변화 (${mlabel(H.from)} → ${mlabel(H.to)})</h3>
      <p>${chgTxt}</p>
      ${H.flat ? '' : changeBars(H.main.map((x) => ({ label: `${x.hour}시`, value: x.change })), `시간대별 상품매출 합계 기준${H.excluded.length ? ` · 매출 비중 1% 미만 시간(${H.excluded.map((h) => h + '시').join(', ')}) 제외` : ''}`)}`;
  }

  let prodHtml = '';
  if (r.products) {
    const PR = r.products;
    const one = PR.from === PR.to;   // 상품 자료가 한 기간뿐이면 변화 칸·문장을 뺀다
    const chg = `${mlabel(PR.from)}→${mlabel(PR.to)}`;
    const zHead = ['구역', ...PR.periods.map((p) => `${mlabel(p)}(백만 원)`), `${mlabel(PR.to)} 비중`, ...(one ? [] : [chg])];
    const top = PR.zones[0], worst = [...PR.zones].sort((a, b) => a.change - b.change)[0];
    prodHtml = `<h3>구역·카테고리·상품 구조${one ? ` (${mlabel(PR.to)})` : ''}</h3>
      <p>${PR.zones.length > 1 ? `<b>${esc(top.zone)}</b>${josa(top.zone, '이', '가')} 매출의 ${Math.round(top.share * 100)}%를 차지${one ? '합니다.' : `하고, 가장 크게 줄어든 곳은 <b>${esc(worst.zone)}</b>(${P0(worst.change)})입니다.`}` : ''}${one ? ' 상품 자료가 한 기간뿐이라 기간 사이 변화는 비워 두었습니다.' : ''}</p>
      ${PR.zones.length > 1 ? table(zHead, PR.zones.map((z) => [esc(z.zone), ...z.by.map(백만), `${Math.round(z.share * 100)}%`, ...(one ? [] : [P0(z.change)])])) : ''}
      ${PR.categories.length > 1 ? table(['카테고리', `${mlabel(PR.to)}(백만 원)`, '비중', ...(one ? [] : [chg])], PR.categories.filter((c) => c.share >= 0.005).slice(0, 10).map((c) => [esc(c.category), 백만(c.last), `${(c.share * 100).toFixed(1)}%`, ...(one ? [] : [P0(c.change)])])) : ''}
      <p>${mlabel(PR.to)} 매출 상위 10개 상품이 전체의 ${Math.round(PR.top10Share * 100)}%입니다.${PR.unsold ? ` 메뉴에 있지만 ${mlabel(PR.to)}에 한 개도 안 팔린 상품이 ${PR.unsold}개 있습니다(메뉴 정리 후보).` : ''}</p>
      ${table(['순위', '상품', '카테고리', '매출(백만 원)', '수량', ...(one ? [] : [`${chg} 수량`])], PR.top10.map((i, k) => [k + 1, esc(i.name), esc(i.category), 백만(i.amount), i.qty.toLocaleString(), ...(one ? [] : [i.qtyChange == null ? '새 상품' : P0(i.qtyChange)])]))}
      ${PR.newItems?.length ? `<p><b>새로 자리 잡은 상품</b>: ${PR.newItems.map((i) => `${esc(i.name)}(${i.fromQty ? `${mlabel(PR.from)} ${i.fromQty.toLocaleString()}개 → ` : `${mlabel(i.since)}부터, `}${mlabel(PR.to)} ${i.qty.toLocaleString()}개, 비중 ${Math.round(i.share * 100)}%)`).join(', ')}.</p>` : ''}
      ${PR.discLines ? `<p class="note">상품 파일의 할인 줄(${PR.discLines.names.slice(0, 3).map(esc).join(', ')}) ${PR.discLines.n}건, ${원(PR.discLines.amount)}원은 상품이 아니라서 순위·합계에서 뺐습니다.</p>` : ''}
      <ul>${one ? '' : PR.held.length ? `<li><b>버틴 상품</b>: ${PR.held.map((i) => `${esc(i.name)}(${P0(i.qtyChange)})`).join(', ')}</li>` : ''}
      ${!one && PR.dropped.length ? `<li><b>급감 상품</b>: ${PR.dropped.map((i) => `${esc(i.name)}(${P0(i.qtyChange)})`).join(', ')}</li>` : ''}</ul>`;
  }

  // 소매: 상품 회전과 보충 기준
  let retailHtml = '';
  const RT = r.retail;
  if (retail && RT) {
    const g = RT.abc;
    const n1 = (v) => (v >= 10 ? Math.round(v).toLocaleString() : v.toFixed(1));
    retailHtml = `<h3 id="s-restock">상품 회전과 보충 기준 <small>${mlabel(RT.period)} 기준</small></h3>
      <p>상품 ${RT.nItems}개 중 <b>${g.A.n}개(A등급)가 매출의 ${Math.round(g.A.share * 100)}%</b>를 냅니다. B등급 ${g.B.n}개(${Math.round(g.B.share * 100)}%), C등급 ${g.C.n}개(${Math.round(g.C.share * 100)}%). A등급은 빠지지 않게, C등급은 자리·발주를 줄이는 쪽으로 보십시오.</p>
      <p>아래 '다음 7일 예상'은 ${mlabel(RT.period)} 하루 평균 판매량에 ${Math.abs(RT.factor - 1) < 0.03 ? '7을 곱한 값입니다(앞으로 7일 매출 전망이 평소와 비슷함)' : `앞으로 7일 매출 전망(평소 대비 ${RT.factor > 1 ? '+' : ''}${Math.round((RT.factor - 1) * 100)}%)을 반영한 값입니다`}. <b>재고 자료가 없어 품절 위험은 계산하지 않았습니다</b> — 현재 재고와 비교해 모자란 상품부터 채우십시오.</p>
      ${table(['상품', '분류', '등급', '하루 평균 판매', '다음 7일 예상(개)', '다음 14일 예상(개)'], RT.restock.map((i) => [esc(i.name), esc(i.category), i.grade, n1(i.perDay), i.next7.toLocaleString(), i.next14.toLocaleString()]))}
      ${RT.nSlow ? `<p><b>진열 정리 후보 ${RT.nSlow}개</b> — 하루 0.1개 미만(열흘에 1개 미만) 팔렸습니다: ${RT.slow.slice(0, 6).map((i) => `${esc(i.name)}(${RT.nDays}일간 ${i.qty}개)`).join(', ')}${RT.nSlow > 6 ? ' 등' : ''}.${RT.unsold ? ` 한 개도 안 팔린 상품도 ${RT.unsold}개 있습니다.` : ''}</p>` : ''}`;
  }

  // 평소와 크게 달랐던 날
  let oddHtml = '';
  if (r.unusual?.length) {
    const why = retail ? '결제기·키오스크 오류, 결품, 냉장고 고장, 도난, 주변 행사' : '휴무·단축 영업, 단체 손님·행사, 날씨, 결제 오류';
    oddHtml = `<h3>평소와 크게 달랐던 날</h3>
      <p>같은 요일·휴일·추세로 계산한 예상과 차이가 특히 컸던 날입니다. 원인(${why} 등)을 확인해 두면 다음 예측과 대비에 도움이 됩니다.</p>
      ${table(['날짜', '실매출(만 원)', '예상(만 원)', '예상 대비'], r.unusual.map((u) => [`${dlabelW(u.date)}${u.hol ? ` ${esc(u.hol)}` : ''}`, 만(u.sales), 만(u.expected), `${u.ratio.toFixed(2)}배`]))}`;
  }

  let chanHtml = '';
  if (r.channels) {
    const C = r.channels;
    const cOrd = C.rows.some((c) => c.orders > 0);   // 주문건수가 없는 자료면 0 대신 칸을 뺀다
    chanHtml = `<h3>주문 채널 (${mlabel(C.period)})</h3>${table(['채널', '세부', ...(cOrd ? ['주문건수'] : []), '실매출(백만 원)', '비중'], C.rows.map((c) => [esc(c.channel), esc(c.sub || '-'), ...(cOrd ? [c.orders ? c.orders.toLocaleString() : '자료 없음'] : []), 백만(c.sales), `${(c.share * 100).toFixed(1)}%`]))}${C.discount ? `<p>할인 합계 ${원(C.discount)}원.</p>` : ''}`;
  }

  // ── 2부 ──
  const eq = `ln(실매출) = ${core.coefs[0].b.toFixed(3)} ${core.coefs.slice(1).map((c) => `${c.b >= 0 ? '+' : '−'} ${Math.abs(c.b).toFixed(3)}·${c.name}`).join(' ')}`;
  const defs = { 월요일: '월요일 = 1 (금요일 기준)', 화요일: '화요일 = 1 (금요일 기준)', 수요일: '수요일 = 1 (금요일 기준)', 목요일: '목요일 = 1 (금요일 기준)', 휴일: wkClosed ? '영업한 평일 공휴일 = 1 (토·일은 휴무)' : '토·일·공휴일 = 1', 방학: '방학 기간 = 1', 추세: `${dlabel(r.meta.first)}부터 경과 개월` };
  // 잔차가 이웃한 날끼리 이어지면(BG 검정 p<0.05) 보통 p값이 작게 나온다 → Newey-West 보정 p값을 함께 보여 준다
  const AC = core.bg && core.bg.p < 0.05;
  const hacP = (j) => core.hac?.coefs[j]?.p;
  const coefRows = core.coefs.slice(1).map((c) => [c.name, defs[c.name] || '', c.b.toFixed(3), c.name === '추세' ? `월 ${P(Math.exp(c.b) - 1)}` : /^[월화수목]요일$/.test(c.name) ? `금요일의 ${배(Math.exp(c.b))}` : `평일의 ${배(Math.exp(c.b))}`, `${c.lo.toFixed(3)} ~ ${c.hi.toFixed(3)}`, pv(c.p)]);
  const sig = (p) => (p < 0.05 ? '유의함' : p < 0.1 ? '10% 수준에서만 유의' : '유의하지 않음');
  const lost = AC ? core.coefs.slice(1).filter((c, i) => c.p < 0.05 && hacP(i + 1) >= 0.05).map((c) => c.name) : [];
  // 부록: 유의성 검정과 적합도 판단
  const okBad = (ok, mid) => (ok ? '좋음' : mid ? '보통' : '낮음');
  const sigRows = [
    ['모델 전체 (F검정)', `F(${core.k}, ${core.df}) = ${core.F.toFixed(2)}`, pv(core.Fp), ...(AC ? ['-'] : []), sig(core.Fp)],
    ...core.coefs.slice(1).map((c, i) => [`${c.name} (t검정)`, `t = ${c.t.toFixed(2)}`, pv(c.p), ...(AC ? [pv(hacP(i + 1))] : []), sig(AC ? hacP(i + 1) : c.p)]),
  ];
  const btM = md.coreBT?.mape;
  const fitRows = [
    ['결정계수 R² / 수정 R²', `${core.r2.toFixed(3)} / ${core.adjR2.toFixed(3)}`, '0.5 이상 좋음 · 0.3~0.5 보통', okBad(core.adjR2 >= 0.5, core.adjR2 >= 0.3)],
    ['학습 기간 하루 오차율(MAPE)', `${(md.coreFit * 100).toFixed(1)}%`, '15% 이하 좋음 · 25%까지 보통', okBad(md.coreFit <= 0.15, md.coreFit <= 0.25)],
    ...(btM != null ? [['2주 검증 하루 오차율(MAPE)', `${(btM * 100).toFixed(1)}%`, '15% 이하 좋음 · 25%까지 보통', okBad(btM <= 0.15, btM <= 0.25)]] : []),
    ['잔차 자기상관 (더빈-왓슨 · BG 검정)', `${core.dw.toFixed(2)} · p ${pv(core.bg?.p ?? 1)}`, 'BG p 0.05 이상이면 문제 없음', AC ? '있음 → 보정 p값 사용' : '없음'],
    ...(core.jb ? [['잔차 정규성 (Jarque-Bera)', `${core.jb.stat.toFixed(2)} · p ${pv(core.jb.p)}`, 'p 0.05 이상이면 정규분포로 봄', core.jb.p >= 0.05 ? '문제 없음' : '치우침 있음']] : []),
    ...(core.bp ? [['잔차 등분산 (Breusch-Pagan)', `${core.bp.stat.toFixed(2)} · p ${pv(core.bp.p)}`, 'p 0.05 이상이면 등분산', core.bp.p >= 0.05 ? '문제 없음' : '날마다 오차 크기가 다름']] : []),
  ];
  const good = core.Fp < 0.05 && core.adjR2 >= 0.5 && (btM == null || btM <= 0.15);
  const usable = core.Fp < 0.05 && core.adjR2 >= 0.3 && (btM == null || btM <= 0.25);
  const verdict = good ? '<b>예측에 쓸 만한 모델</b>입니다. 모델 전체가 유의하고, 하루 매출 변동의 대부분을 설명하며, 검증 기간 오차도 작습니다.'
    : usable ? '<b>방향을 보는 데는 쓸 만한 모델</b>입니다. 유의하지만 설명하지 못하는 변동이 남아 있어 날짜별 숫자는 범위로 보십시오.'
    : `<b>휴일·추세만으로는 이 매장의 날짜별 매출을 설명하기 어렵습니다</b>. ${core.Fp >= 0.05 ? '모델 전체가 유의하지 않고' : '유의하더라도'} 설명력이 ${Math.round(core.adjR2 * 100)}%(수정 R²)에 그칩니다. 그래서 날짜별 예측은 이 식이 아니라 직전 달 요일 비율로 나누는 2단계 모델로 냈습니다.${md.factors ? ' 2부의 \'다른 요인 찾기\'도 함께 보십시오.' : ''}`;
  // 예측 모델(2단계)의 월 회귀식 검정 — 월 자료가 10개월 이상일 때
  const MMt = F.twoLevel.monthModel, TBt = F.twoLevel.bt;
  let mTestHtml = '';
  if (MMt) {
    const mAC = MMt.bg && MMt.bg.p < 0.05;
    const mSig = [
      ['모델 전체 (F검정)', `F(${MMt.k}, ${MMt.df}) = ${MMt.F.toFixed(2)}`, pv(MMt.Fp), ...(mAC ? ['-'] : []), sig(MMt.Fp)],
      ...MMt.coefs.map((c) => [`${c.name} (t검정)`, `t = ${c.t.toFixed(2)}`, pv(c.p), ...(mAC ? [pv(c.hacP)] : []), sig(mAC ? c.hacP : c.p)]),
    ];
    const tm = TBt?.two?.mape;
    const mFit = [
      ['결정계수 R² / 수정 R² (월별 변동)', `${MMt.r2.toFixed(3)} / ${MMt.adjR2.toFixed(3)}`, '0.5 이상 좋음 · 0.3~0.5 보통', okBad(MMt.adjR2 >= 0.5, MMt.adjR2 >= 0.3)],
      ...(TBt ? [['지난달 맞히기 — 월 합계 오차', P(TBt.two.sumErr), '±10% 이내 좋음 · ±20%까지 보통', okBad(Math.abs(TBt.two.sumErr) <= 0.1, Math.abs(TBt.two.sumErr) <= 0.2)],
        ['지난달 맞히기 — 하루 평균 오차(MAPE)', `${(tm * 100).toFixed(1)}%`, '15% 이하 좋음 · 25%까지 보통', okBad(tm <= 0.15, tm <= 0.25)]] : []),
      ...(MMt.bg ? [['잔차 자기상관 (더빈-왓슨 · BG 검정)', `${MMt.dw.toFixed(2)} · p ${pv(MMt.bg.p)}`, 'BG p 0.05 이상이면 문제 없음', mAC ? '있음 → 보정 p값 사용' : '없음']] : []),
      ...(MMt.jb ? [['잔차 정규성 (Jarque-Bera)', `${MMt.jb.stat.toFixed(2)} · p ${pv(MMt.jb.p)}`, 'p 0.05 이상이면 정규분포로 봄', MMt.jb.p >= 0.05 ? '문제 없음' : '치우침 있음']] : []),
      ...(MMt.bp ? [['잔차 등분산 (Breusch-Pagan)', `${MMt.bp.stat.toFixed(2)} · p ${pv(MMt.bp.p)}`, 'p 0.05 이상이면 등분산', MMt.bp.p >= 0.05 ? '문제 없음' : '달마다 오차 크기가 다름']] : []),
    ];
    const mGood = MMt.Fp < 0.05 && MMt.adjR2 >= 0.5 && (tm == null || tm <= 0.15);
    const mUse = MMt.Fp < 0.05 && MMt.adjR2 >= 0.3 && (tm == null || tm <= 0.25);
    const mVerdict = mGood ? '<b>예측에 쓸 만한 모델</b>입니다. 월 회귀식이 유의하고 월별 변동을 잘 설명하며, 지난달 맞히기 오차도 작습니다.'
      : mUse ? '<b>방향을 보는 데는 쓸 만한 모델</b>입니다. 유의하지만 남는 오차가 있어 월 총액·날짜별 숫자는 범위로 보십시오.'
      : `<b>아직 믿기 어려운 모델</b>입니다. ${[MMt.Fp >= 0.05 ? `월 회귀식 전체가 5% 수준에서 유의하지 않습니다(p ${pv(MMt.Fp)})` : '', MMt.adjR2 < 0.3 ? `설명력이 ${Math.round(MMt.adjR2 * 100)}%(수정 R²)에 그칩니다` : '', tm != null && tm > 0.25 ? `지난달 하루 오차가 ${(tm * 100).toFixed(0)}%입니다` : ''].filter(Boolean).join('. ') || '기준에 못 미치는 지표가 있습니다'}. 월 자료가 더 쌓이면 나아지니, 그때까지는 보수~낙관 범위로 보십시오.`;
    mTestHtml = `<h4>① 예측 모델(2단계)의 월 회귀식</h4>
      <p>월 ${MMt.n}개(${mlabel(MMt.from)}~${mlabel(MMt.to)})로 만든 ln(하루 평균 실매출) = ${MMt.names.join(' + ')} 를 검정했습니다. 월 자료는 수가 적어 p값이 흔들릴 수 있습니다.</p>
      ${table(['검정', '통계량', 'p값', ...(mAC ? ['보정 p값'] : []), '판정'], mSig)}
      ${table(['적합도 지표', '값', '기준', '판정'], mFit)}
      <p>${mAC ? `이웃한 달의 오차가 이어져 있어 변수 판정은 보정 p값(Newey-West, 시차 ${MMt.hacLag}개월)으로 했습니다. ` : ''}<b>종합:</b> ${mVerdict}</p>
      <h4>② 일별 회귀 (날짜별 차이 설명용)</h4>`;
  }
  const testHtml = `<h3>유의성 검정과 적합도 판단</h3>
      ${mTestHtml}
      <p>${MMt ? '' : '2부의 '}일별 핵심 모델(${md.coreNames.join('·')})을 검정했습니다. 판정은 5% 유의수준 기준입니다.${MMt ? ' 예측 숫자는 ①의 2단계 모델에서 나오고, 이 회귀식은 휴일·방학·추세가 날짜별 매출을 얼마나 움직이는지 설명하는 데 씁니다.' : ''}</p>
      ${table(['검정', '통계량', 'p값', ...(AC ? ['보정 p값'] : []), '판정'], sigRows)}
      ${table(['적합도 지표', '값', '기준', '판정'], fitRows)}
      <p>${AC ? `이웃한 날의 오차가 이어져 있어(BG 검정 p ${pv(core.bg.p)}, 전날 잔차와의 관계 ${core.bg.rho.toFixed(2)}) 보통 p값이 실제보다 작게 나옵니다. 변수 판정은 <b>보정 p값</b>(Newey-West, 시차 ${core.hac.lag}일)으로 했습니다.${lost.length ? ` 보정하면 <b>${lost.join(', ')}</b>${josa(lost.at(-1), '은', '는')} 5% 수준에서 유의하지 않습니다.` : ' 보정해도 5% 수준의 판단은 바뀌지 않습니다.'} 날씨·행사처럼 며칠씩 이어지는 요인이 모델 밖에 있다는 신호이기도 합니다. ` : ''}<b>종합:</b> ${verdict}</p>`;
  const bt = md.coreBT, dbt = md.detBT;
  const btText = bt ? `<b>검증.</b> ${dlabel(bt.trainTo)}까지만으로 모델을 만들고 ${dlabel(bt.from)}~${dlabel(bt.to)} 2주를 맞혀 봤습니다. 일별 평균 오차율(MAPE)은 ${(bt.mape * 100).toFixed(1)}%, 2주 합계는 실제보다 ${Math.abs(bt.sumErr * 100).toFixed(1)}% ${bt.sumErr > 0 ? '높게' : '낮게'} 예측했습니다.${bt.sumErr > 0.03 ? ' 최근 하락이 모델의 추세보다 가팔랐다는 뜻이므로, <b>기준 시나리오는 낙관적일 수 있습니다</b>.' : bt.sumErr < -0.03 ? ' 최근 흐름이 모델보다 좋았다는 뜻이므로, 기준 시나리오는 보수적일 수 있습니다.' : ''}` : '';
  const fHol = r.forecast.months.flatMap((f) => f.holidays);
  const vacs = r.meta.calendar.useVacation ? r.meta.calendar.vacations.map((v) => `${v.name} ${v.from.replace('-', '/')}~${v.to.replace('-', '/')}`).join(', ') : '방학 효과 사용 안 함';
  const fRows = fm.map((f) => [mlabel(f.month), 백만(f.보수), `<b>${백만(f.기준)}</b>`, 백만(f.낙관), P(f.vsLast), `${f.weekend}일 / ${f.pubWeekday}일`, f.restAvg ? 만(f.restAvg) : '휴무', 만(f.workAvg)]);
  fRows.push({ hl: true, cells: ['합계', 백만(F.totals.보수), `<b>${백만(F.totals.기준)}</b>`, 백만(F.totals.낙관), '-', '-', '-', '-'] });
  const fNotes = fm.map((f) => `<b>${mlabel(f.month)}(${억(f.기준)})</b>: ${closedTypes.length ? '휴무' : '휴일'} ${wkClosed && !closedTypes.includes('H') ? f.weekend : f.weekend + f.pubWeekday}일${f.holidays.length ? `, 평일 공휴일 ${f.holidays.map((h) => `${dlabelW(h.date)} ${esc(h.name)}`).join(', ')}` : ', 평일 공휴일 없음'}${f.vacDays ? `, 방학 ${f.vacDays}일` : ''}. 보수~낙관 폭 ${만(f.낙관 - f.보수)}원.`);

  let pfHtml = '';
  if (pf) {
    pfHtml = `<h3>구역·카테고리·상품별 예측</h3>
      <p>기준 시나리오의 월 매출을 ${mlabel(r.products.to)} 상품 비중대로 나눈 뒤, 기온 영향을 받는 상품(이름에 ICE·HOT·에이드·펀치 등)만 지난 기간 비중 변화 속도의 절반을 더해 보정했습니다. 수량은 예측 매출을 ${mlabel(r.products.to)} 평균 판매가로 나눈 값입니다.</p>
      ${table(['구역', ...fm.map((f) => mlabel(f.month)), '3개월 합계'], pf.zones.map((z) => [esc(z.name), ...z.f.map(백만), 백만(sum(z.f))]))}
      ${table(['카테고리', ...fm.map((f) => mlabel(f.month)), '3개월 합계', `비중 ${mlabel(r.products.to)}→${mlabel(fm[2].month)}`], pf.categories.filter((c) => c.shareLast >= 0.005).slice(0, 10).map((c) => [esc(c.name), ...c.f.map(백만), 백만(sum(c.f)), `${(c.shareLast * 100).toFixed(1)}% → ${(c.shareEnd * 100).toFixed(1)}%`]))}
      ${table(['상품', '카테고리', `${mlabel(r.products.to)} 실적`, ...fm.map((f) => mlabel(f.month)), '예상 수량'], pf.items.map((i) => [`${esc(i.name)}${i.seasonal ? ' <span class="tag">계절</span>' : ''}`, esc(i.category), 백만(i.last), ...i.f.map(백만), i.q.map((q) => (q == null ? '-' : q.toLocaleString())).join(' / ')]))}
      <p class="note">단위: 백만 원. 가격을 바꾸면 수량은 다시 계산해야 합니다.</p>`;
  }

  const D = F.daily4;
  // 일별 자료가 짧은데 긴 흐름과 방향이 반대면, 추세를 그대로 믿지 말라고 알린다
  const lf = r.longFlow, lfChg = lf ? lf.rows.at(-1).sales / lf.rows[0].sales - 1 : 0;
  const spanNote = lf && M.length < 4 && ((trM < -0.02 && lfChg > 0.1) || (trM > 0.02 && lfChg < -0.1))
    ? ` <b>주의:</b> 추세(매달 ${P(trM)})는 일별 자료 ${M.length}개월로만 잡은 것인데, ${mlabel(lf.rows[0].month)}~${mlabel(lf.rows.at(-1).month)} 긴 흐름은 ${P0(lfChg)}로 반대 방향입니다. 일별 자료가 3개월 이상 쌓이기 전에는 이 추세를 그대로 믿지 마십시오(2단계 예측은 추세를 쓰지 않습니다).`
    : '';
  // ── 2단계 예측 설명 ──
  const TL = F.twoLevel, TB = TL.bt, MMo = TL.monthModel;
  const promoC = MMo?.coefs.find((c) => c.name === '상품할인 중');
  const promoX = promoC ? Math.exp(promoC.b) : null;
  const errTxt = (x) => `월 합계 ${x.sumErr >= 0 ? '+' : ''}${(x.sumErr * 100).toFixed(1)}%, 하루 평균 ${(x.mape * 100).toFixed(1)}% 차이`;
  const regBest = TB ? [TB.core, TB.detail].filter(Boolean).sort((a, b) => a.mape - b.mape)[0] : null;
  const tlMethod = MMo
    ? `월 자료 ${MMo.n}개월(${mlabel(MMo.from)}~${mlabel(MMo.to)})로 만든 <b>월 회귀식</b> ln(하루 평균 실매출) = ${MMo.names.join(' + ')}${promoC ? ` — 상품할인(할인율 3% 이상) 중인 달은 매출이 약 ${P0(promoX - 1)}(p ${pv(promoC.p)})` : ''}`
    : `<b>${TL.pattern ? mlabel(TL.pattern) : '최근 4주'} 요일별 하루 평균 × 그 달 달력</b>(요일·공휴일 수). 월 자료가 10개월 이상이면 상품할인·휴일 수로 <b>월 회귀식</b>을 만듭니다(지금 ${TL.nMonths}개월). POS의 <b>월별현황</b>(영업월별 매출·할인금액) 파일을 함께 올리면 바로 적용됩니다`;
  const tlBT = TB ? `<b>검증.</b> ${mlabel(TB.prev)}까지 자료로 ${mlabel(TB.month)}을 맞혀 보니 ${errTxt(TB.two)}가 났습니다(월 총액을 정확히 알 때 날짜 배분만의 오차는 하루 ${(TB.alloc.mape * 100).toFixed(1)}%). ${regBest ? `같은 달을 일별 회귀로 맞히면 하루 ${(regBest.mape * 100).toFixed(1)}% 차이입니다.` : ''}${regBest && regBest.mape + 0.02 < TB.two.mape ? ' <b>이 매장은 일별 회귀가 더 잘 맞았으니</b> 부록의 회귀 예측도 함께 보십시오.' : ''}` : '꽉 찬 달이 2개월 이상 쌓이면 지난달을 맞혀 보는 검증이 나옵니다.';
  const tlHtml = `<p><b>예측 방법(2단계).</b> ① 월 총액: ${tlMethod}. ② 날짜 배분: ${TL.pattern ? mlabel(TL.pattern) : '최근 4주'} 요일별 매출 비율로 월 총액을 날짜에 나눕니다(평일 공휴일은 따로).</p>
    <p>${tlBT}</p>`;
  const btPlain = bt ? `<b>얼마나 맞나.</b> ${dlabel(bt.trainTo)}까지 자료로 그다음 2주(${dlabel(bt.from)}~${dlabel(bt.to)})를 맞혀 보니, 하루 평균 ${(bt.mape * 100).toFixed(0)}% 차이 났고 2주 합계는 실제보다 ${Math.abs(bt.sumErr * 100).toFixed(0)}% ${bt.sumErr > 0 ? '높게' : '낮게'} 나왔습니다.${bt.sumErr > 0.03 ? ' 최근 하락이 모델보다 가팔랐다는 뜻이라, <b>기준 예측은 낙관적일 수 있습니다</b>.' : bt.sumErr < -0.03 ? ' 최근 흐름이 모델보다 좋았다는 뜻이라, 기준 예측은 보수적일 수 있습니다.' : ''}${spanNote}` : spanNote;

  // ── 실행 제안 ──
  const NI0 = r.products?.newItems?.[0];
  const niAct = NI0 ? (`<b>새로 자리 잡은 상품: ${esc(NI0.name)}.</b> ${NI0.fromQty ? `${mlabel(r.products.from)} ${NI0.fromQty.toLocaleString()}개에서` : `${mlabel(NI0.since)}부터 팔려`} ${mlabel(r.products.to)} ${NI0.qty.toLocaleString()}개, 상품 매출의 ${Math.round(NI0.share * 100)}%가 되었습니다. ${retail ? '눈에 잘 띄는 자리와 재고를 우선으로 두고, 품목 구성을 늘릴지 검토하십시오.' : '대표 메뉴로 알리고 재료가 떨어지지 않게 하십시오.'}`) : null;
  const dM = hasDisc ? lM : null;
  const discAct = dM && dM.discRate >= 0.05 ? (`<b>할인 결과 확인.</b> ${mlabel(dM.month)} 할인 ${만(dM.discount)}원(할인 전 매출의 ${Math.round(dM.discRate * 100)}%). 할인이 손님 수를 늘렸는지는 이 자료로 단정할 수 없으니, 할인하는 상품과 안 하는 상품의 판매량을 다음 달과 비교해 할인 폭을 정하십시오.`) : null;
  const acts = [];
  const lowOdd = (r.unusual || []).filter((u) => u.ratio < 0.7);
  if (retail && RT) {
    const top = RT.restock.slice(0, 3);
    acts.push(`<b>보충 기준 정하기.</b> 다음 7일 예상 판매량: ${top.map((i) => `${esc(i.name)} ${i.next7.toLocaleString()}개`).join(', ')}. 현재 재고와 비교해 모자란 것부터 채우십시오(재고 자료가 없어 품절 여부는 확인하지 못했습니다).`);
    if (niAct) acts.push(niAct);
    if (discAct) acts.push(discAct);
    if (lowOdd.length) acts.push(`<b>${lowOdd.map((u) => dlabel(u.date)).join(', ')} 매출 확인.</b> 예상의 ${lowOdd.map((u) => `${u.ratio.toFixed(1)}배`).join(', ')}였습니다. 결제기·키오스크 오류, 결품, 냉장고 고장이 있었는지 확인하십시오.`);
    if (RT.nSlow) acts.push(`<b>진열 정리 후보 ${RT.nSlow}개.</b> 열흘에 1개도 안 팔린 상품입니다(예: ${RT.slow.slice(0, 3).map((i) => esc(i.name)).join(', ')}). 자리를 차지하거나 유통기한이 짧다면 발주를 줄이거나 빼는 것을 검토하십시오.`);
  }
  if (!retail || !RT) { if (niAct) acts.push(niAct); if (discAct) acts.push(discAct); }
  if (r.hourly && r.hourly.worst.length && r.hourly.worst[0].change < -0.1) {
    const ws = r.hourly.worst.filter((w) => w.hour >= 11 && w.hour <= 20).map((w) => w.hour).sort((a, b) => a - b);
    const hrs = ws.length ? `${ws[0]}~${ws[ws.length - 1] + 1}시` : `${r.hourly.worst[0].hour}시`;
    const lowWork = lo.days.filter((d) => !d.rest);
    const gain = sum(lowWork, (d) => d.기준) * 0.1;
    acts.push(`<b>${mlabel(lo.month)} 평일 ${hrs} 프로모션.</b> 지난 기간 감소가 가장 큰 시간대입니다. 평일 매출을 10%만 올려도 ${mlabel(lo.month)} 매출이 약 ${만(gain)}원 늘어납니다.`);
  }
  if (r.hourly && r.hourly.single) {
    // 시간대 자료가 한 달뿐: 변화 대신 매출이 몰리는 시간을 알려 준다
    const t3 = [...r.hourly.top3].sort((a, b) => a.hour - b.hour);
    const near = t3.at(-1).hour - t3[0].hour === 2;
    const hrs = near ? `${t3[0].hour}~${t3.at(-1).hour + 1}시` : t3.map((x) => `${x.hour}시`).join('·');
    acts.push(retail
      ? `<b>${hrs} 전에 보충 끝내기.</b> ${mlabel(r.hourly.from)} 매출의 ${Math.round(sum(t3, (x) => x.share) * 100)}%가 이 세 시간에 나왔습니다. 인기 상품은 이 시간 전에 채우고, 보충·청소는 ${r.night?.quietHour != null ? `${r.night.quietHour}시처럼 ` : ''}한산한 시간에 하십시오.`
      : `<b>${hrs} 준비 집중.</b> ${mlabel(r.hourly.from)} 매출의 ${Math.round(sum(t3, (x) => x.share) * 100)}%가 이 세 시간에 나왔습니다. 이 시간 전에 인력·준비를 맞추고, 그 밖의 한산한 시간은 홍보·정비에 쓰십시오.`);
  }
  if (!weakHol && (F.peaks.length || F.vacStarts.length)) {
    const vals = F.peaks.map((p) => p.value).filter(Boolean);
    const when = [...F.peaks.map((p) => dlabelW(p.date)), ...(F.vacStarts.length ? [`${F.vacStarts.map(dlabel).join(', ')} 이후 방학`] : [])].join(', ');
    acts.push(`<b>피크 구간 대비.</b> ${when}에 ${retail ? '앞서 인기 상품 보충을 주말 수준으로 해 두십시오' : '인력·재고를 주말 수준으로 맞추십시오'}.${vals.length ? ` 평일 공휴일 하루 예상 매출은 약 ${만(Math.min(...vals))}~${만(Math.max(...vals))}원입니다.` : ''}`);
  }
  if (r.products && r.products.from !== r.products.to) {
    const wz = [...r.products.zones].sort((a, b) => a.change - b.change)[0];
    const d1 = r.products.dropped[0];
    if (wz && wz.change < -0.4) acts.push(`<b>${esc(wz.zone)} 상품 재설계.</b> ${mlabel(r.products.from)} 대비 ${P0(wz.change)}로 가장 크게 줄었습니다.${d1 ? ` 특히 ${esc(d1.name)}(${P0(d1.qtyChange)}) — 평일 오후·가족 단위 상품을 검토해 볼 수 있습니다.` : ''}`);
    else if (d1) acts.push(`<b>급감 상품 점검.</b> ${esc(d1.name)} 수량이 ${P0(d1.qtyChange)} 줄었습니다. 가격·구성·노출 위치를 점검해 보십시오.`);
  }
  if (pf) {
    const ice = pf.items.filter((i) => /ICE|아이스/i.test(i.name)), hot = pf.items.filter((i) => /HOT|핫/i.test(i.name));
    const qr = (list) => { const t = [0, 1, 2].map((k) => sum(list, (i) => i.q[k] || 0)); return `${Math.min(...t).toLocaleString()}~${Math.max(...t).toLocaleString()}`; };
    if (!retail && ice.length && hot.length) acts.push(`<b>음료 재고를 계절에 맞게.</b> 주요 ICE 음료는 월 ${qr(ice)}잔, HOT 음료는 ${qr(hot)}잔으로 봅니다. 컵·얼음·원두 발주를 이에 맞추십시오.`);
  }

  if (!retail && lowOdd.length) acts.push(`<b>${lowOdd.map((u) => dlabel(u.date)).join(', ')} 매출 확인.</b> 예상의 ${lowOdd.map((u) => `${u.ratio.toFixed(1)}배`).join(', ')}였습니다. 휴무·단축 영업이나 결제 오류였다면 다음 예측에서 빼고 보십시오.`);

  // ── 한계 ──
  const nM = M.length;
  const limits = [
    `학습 자료가 ${mlabel(M[0].month)}~${mlabel(M[nM - 1].month)} ${nM}개월뿐이라, 다른 계절의 특성(폭염·장마 등)은 반영되지 않았습니다. 날씨·기온 변수를 추가하면 정확도를 높일 수 있습니다.`,
    TB ? `${mlabel(TB.month)} 검증에서 2단계 예측이 월 합계를 ${Math.abs(TB.two.sumErr * 100).toFixed(1)}% ${TB.two.sumErr > 0 ? '높게' : '낮게'} 잡았습니다${TB.two.sumErr > 0.03 ? ' — 실제 실적은 기준과 보수 사이에 놓일 가능성이 있습니다' : ''}.` : '',
    '프로모션, 가격 변경, 신메뉴, 주변 행사는 모델에 없습니다. 실행 제안을 적용하면 예측과 달라지는 것이 정상입니다.',
    '매월 실적을 더해 다시 리포트를 요청하면(롤링 예측) 오차가 줄어듭니다.',
  ].filter(Boolean);

  // ── 확인하지 못한 것 ──
  const unchecked = [];
  for (const c of checks.filter((c) => !c.ok)) unchecked.push(`${esc(c.file)}: ${esc(c.msg)}`);
  for (const f of fileInfo.filter((f) => f.note)) unchecked.push(`${esc(f.name)}: ${esc(f.note)}`);
  if (!r.meta.hasProducts) unchecked.push('상품 판매량 파일이 없어 구역·카테고리·상품 분석과 상품별 예측을 비웠습니다.');
  if (!r.meta.hasHourly) unchecked.push('시간대 파일이 없어 시간대 변화를 비웠습니다.');
  const yrs = [...new Set([r.meta.first.slice(0, 4), fm.at(-1).month.slice(0, 4)])].map(Number);
  const noHol = [];
  for (let y = Math.min(...yrs); y <= Math.max(...yrs); y++) if (!HOLIDAYS[y]) noHol.push(y);
  if (noHol.length) unchecked.push(`${noHol.join('·')}년 공휴일 표가 없어 그해 공휴일을 평일로 계산했습니다. 설정에서 공휴일을 더해 주세요.`);
  if (!r.months.some((m) => m.orders > 0)) unchecked.push('주문건수 열을 찾지 못해 객단가를 계산하지 못했습니다.');
  if (fm.some((f) => f.month >= '2027')) unchecked.push('2027년 공휴일은 추정값입니다. 정부 발표와 다르면 설정에서 고쳐 주세요.');
  if (!store.vacationsSet && r.meta.calendar.useVacation) unchecked.push(`방학 기간은 기본값(${esc(vacs)})을 썼습니다. 지역 학교 일정에 맞게 설정에서 고치면 예측이 정확해집니다.`);
  if (!unchecked.length) unchecked.push(checks.length ? `검산 ${checks.length}건 모두 일치했습니다. 확인하지 못한 항목이 없습니다.` : '확인하지 못한 항목이 없습니다.');

  // ── 부록 ──
  const contribRows = md.contrib.map((c) => [c.name, c.alone.toFixed(3), c.drop.toFixed(3)]);
  const compRows = [['핵심변수 모델', md.coreNames.length, core.r2.toFixed(3), core.adjR2.toFixed(3), bt ? `${(bt.mape * 100).toFixed(1)}%` : '-', 억(F.regTotal)]];
  if (md.detail) compRows.push(['세부 모델(토·일·금·공휴일 분리)', md.detNames.length, md.detail.r2.toFixed(3), md.detail.adjR2.toFixed(3), dbt ? `${(dbt.mape * 100).toFixed(1)}%` : '-', 억(F.detailTotal)]);
  const corrHead = ['', ...md.coreNames];
  const corrRows = md.coreNames.map((a, i) => [a, ...md.corr[i].map((v) => v.toFixed(2))]);

  // ── 점주 한 장 ──
  const lastDay = new Date(`${r.meta.last}T00:00:00`);
  const gap = Math.floor((new Date(generatedAt.getFullYear(), generatedAt.getMonth(), generatedAt.getDate()) - lastDay) / 864e5);
  const stale = gap <= 10 ? ''
    : ctx.demo ? `<div class="stale demo">가상 매장 예시라 자료가 ${dlabel(r.meta.last)}에서 끝납니다. 실제로 쓰실 때는 최근 달까지 올리면 <b>내일부터의 날짜별 예측</b>이 나옵니다.</div>`
    : `<div class="stale">자료 마지막 날(${dlabel(r.meta.last)})이 <b>${gap}일 전</b>입니다. 아래는 ${dlabel(D.from)}부터의 예측입니다. <b>최근 달 자료를 올리면 실제 앞날을 예측합니다.</b></div>`;
  const two = D.days.slice(0, 14);
  const busy2 = two.filter((d) => d.level === '바쁨'), slow2 = two.filter((d) => d.level === '한산');
  const weakNote = weakFit ? ' 이 매장은 날짜에 따른 차이가 작아 예측이 평소 수준에 가깝습니다. 범위를 넉넉히 보세요.' : '';
  const biasNote = D.bt && D.bt.sumErr > 0.03 ? ` 최근 검증에서 실제보다 ${Math.round(D.bt.sumErr * 100)}% 높게 맞혔으니 <b>범위 아래쪽</b>에 가깝게 보세요.` : D.bt && D.bt.sumErr < -0.03 ? ` 최근 검증에서 실제보다 ${Math.round(-D.bt.sumErr * 100)}% 낮게 맞혔으니 범위 위쪽에 가깝게 보세요.` : '';
  const iL = M.indexOf(lM), prevM = iL > 0 ? M[iL - 1] : null;
  const lastLine = prevM
    ? `<b>${mlabel(lM.month)} 실매출 ${억(lM.sales)}</b>, ${mlabel(prevM.month)}보다 ${P0(lM.sales / prevM.sales - 1)}. 평일 하루 평균 ${만(prevM.weekdayAvg)} → ${만(lM.weekdayAvg)}원(${P0(lM.weekdayAvg / prevM.weekdayAvg - 1)}), 휴일 하루 평균 ${만(prevM.restAvg)} → ${만(lM.restAvg)}원(${P0(lM.restAvg / prevM.restAvg - 1)}).`
    : `<b>${mlabel(lM.month)} 실매출 ${억(lM.sales)}</b>. 다음 달 자료를 올리면 비교가 나옵니다.`;
  const lastLine2 = prevM && (!prevM.restAvg || !lM.restAvg)
    ? `<b>${mlabel(lM.month)} 실매출 ${억(lM.sales)}</b>, ${mlabel(prevM.month)}보다 ${P0(lM.sales / prevM.sales - 1)}. 영업일 ${lM.days}일, 하루 평균 ${만(prevM.weekdayAvg)} → ${만(lM.weekdayAvg)}원(${P0(lM.weekdayAvg / prevM.weekdayAvg - 1)}).`
    : lastLine;
  const lastDisc = hasDisc && lM.discRate >= 0.02 ? ` 할인 ${만(lM.discount)}원(할인 전 매출의 ${Math.round(lM.discRate * 100)}%).` : '';
  const ownerHtml = `
  <section id="s-owner" class="owner">
    <h2>점주 한 장 <small>이것만 보셔도 됩니다</small></h2>
    ${ctx.demo ? '<div class="stale demo"><b>가상 매장 예시입니다.</b> 숫자는 모두 만든 값이며 실제 매장과 관계없습니다. 날짜는 오늘에 맞춰 지난 3개월로 만들었습니다.</div>' : ''}
    ${ctx.demo ? '' : stale}
    <div class="o-card">
      <h3>앞으로 2주 예상 매출 <small>${dlabel(two[0].date)}~${dlabel(two[13].date)}</small></h3>
      <div class="days">${two.map(dayCell).join('')}</div>
      <p class="note">1주차 ${만(D.weeks[0].기준)}원 · 2주차 ${만(D.weeks[1].기준)}원.${busy2.length ? ` <b>바쁜 날 ${busy2.length}일</b>(${busy2.map((d) => dlabel(d.date)).join(', ')})은 ${retail ? '전날까지 보충을 앞당기세요' : '인력·재고를 주말 수준으로'}.` : ''}${slow2.length ? ` 한산한 날 ${slow2.length}일은 ${retail ? '진열 정리·청소' : '홍보·정비'}에 쓰기 좋습니다.` : ''}${weakNote}${biasNote} <a href="#s-d4">4주 전체 보기 →</a></p>
      <p class="note small">근거: 자료 ${M.length}개월(${r.meta.nDays}일)${D.bt ? ` · ${mlabel(D.bt.month)} 검증에서 하루 평균 ${Math.round(D.bt.mape * 100)}% 차이` : ''}. 범위는 하루 매출이 대략 10번 중 8번 들어오는 폭입니다.</p>
    </div>
    ${retail && RT ? `<div class="o-card">
      <h3>보충 우선 상품 <small>다음 7일 예상 판매량</small></h3>
      ${table(['상품', '하루 평균', '7일 예상(개)'], RT.restock.slice(0, 8).map((i) => [esc(i.name), i.perDay >= 10 ? Math.round(i.perDay).toLocaleString() : i.perDay.toFixed(1), i.next7.toLocaleString()]))}
      <p class="note">재고 자료가 없어 품절 위험은 계산하지 않았습니다. 현재 재고와 비교해 주세요. <a href="#s-restock">전체 보기 →</a></p>
    </div>` : ''}
    ${acts.length ? `<div class="o-card">
      <h3>할 일 ${Math.min(3, acts.length)}가지</h3>
      <ol class="todo">${acts.slice(0, 3).map((a) => `<li>${a}</li>`).join('')}</ol>
    </div>` : ''}
    <div class="o-card">
      <h3>지난달 한 줄</h3>
      <p>${lastLine2}${lastDisc}</p>
    </div>
  </section>`;

  const gen = `${generatedAt.getFullYear()}-${String(generatedAt.getMonth() + 1).padStart(2, '0')}-${String(generatedAt.getDate()).padStart(2, '0')}`;

  return `
<article class="report" id="report">
  <header class="rp-head">
    <div class="rp-kicker">클과장 매출 리포트</div>
    <h1>${esc(store.name || '내 매장')} 매출 분석 · ${range} 예측</h1>
    <div class="rp-period">자료 <b>${dlabel(r.meta.first)}~${dlabel(r.meta.last)}</b> (${closedTypes.length ? `영업 ${r.meta.nDays}일 · ${closedLabel} 휴무` : `${r.meta.nDays}일`}) · 예측 <b>${dlabel(D.from)}부터</b> 4주 날짜별, ${range} 월별</div>
    <div class="rp-meta">${gen} 작성 · ${esc(store.id || '')} · ${retail ? '소매 매장' : '외식 매장'}${store.industry ? `(${esc(store.industry)})` : ''} · ${fileInfo.length ? `파일 ${fileInfo.length}개` : '가상 자료'}${checks.length ? ` · 검산 ${checks.filter((c) => c.ok).length}/${checks.length} 일치` : ''}</div>
  </header>

  <nav class="rp-toc">${[['s-owner', '점주 한 장'], ['s0', '핵심 요약'], ['s1', '1부 지난 매출'], ...(retail && RT ? [['s-restock', '보충 기준']] : []), ['s2', '2부 예측'], ['s-d4', '4주 날짜별'], ['s3', '실행 제안'], ['s4', '한계'], ['s5', '확인하지 못한 것'], ['s6', '부록']].map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav>
  ${ownerHtml}

  <section id="s0" class="rp-summary">
    <h2>핵심 요약</h2>
    <ul class="kpis">
      <li><span>${range} 예측(기준)</span><b>${억(F.totals.기준)}</b><small>보수 ${억(F.totals.보수)} ~ 낙관 ${억(F.totals.낙관)}</small></li>
      <li><span>지난 ${M.length}개월 실매출</span><b>${억(F.pastTotal)}</b><small>${M.length > 1 ? `${mlabel(fM.month)}→${mlabel(lM.month)} ${P0(lM.sales / fM.sales - 1)}` : ''}</small></li>
      ${holX != null ? `<li><span>${holName} 매출 배수</span><b>${배(holX).replace('×', '×')}</b><small>평일 대비 · 설명력 ${Math.round(core.r2 * 100)}%</small></li>` : `<li><span>정기 휴무</span><b>${closedLabel}</b><small>예측에서 0원 · 설명력 ${Math.round(core.r2 * 100)}%</small></li>`}
    </ul>
    <ol class="sum">${[sum1, sum2, sum3, sum4, sum5].filter(Boolean).map((s) => `<li>${s}</li>`).join('')}</ol>
    <p class="note">${scope}</p>
  </section>

  <section id="s1">
    <h2>1부. 지난 매출 핵심</h2>
    ${bars(M.map((m) => ({ label: mlabel(m.month), value: m.sales })), { note: '월별 실매출(백만 원)' })}
    ${table(monthHead, monthRows)}
    <ul>${monthNotes.map((n) => `<li>${n}</li>`).join('')}</ul>
    ${longHtml}

    <h3>요일·공휴일 패턴</h3>
    <p>${closedTypes.length ? `<b>${closedLabel}은 정기 휴무</b>라 영업하는 요일만 봅니다.` : `휴일(토·일) 하루가 평일(화~목) 하루의 <b>${ratioRest.toFixed(1)}배</b>를 파는 <b>'${typeLabel}'</b> 매장입니다.`} 아래는 ${esc(r.dowBasis)} 요일별 평균입니다.</p>
    ${bars(openDow.map((d) => ({ label: d.name, value: d.avg, tone: d.dow === 0 || d.dow === 6 ? 'accent' : '' })), { unit: (v) => 만(v), note: '요일별 일평균 실매출(만 원)' })}
    ${table(['요일', '일평균 실매출(만 원)', '화~목 대비', ...(noOrders ? [] : ['일평균 주문(건)', '객단가(원)'])], dowRows)}
    <p>${pubNote}${!noOrders && r.ticketCV < 0.05 ? ' 객단가는 요일과 거의 무관합니다. 매출 차이는 대부분 <b>몇 팀이 오느냐</b>에서 나옵니다.' : ''}</p>
    ${oddHtml}
    ${hourHtml}
    ${prodHtml}
    ${retailHtml}
    ${chanHtml}
  </section>

  <section id="s2">
    <h2>2부. 예측</h2>
    ${MMo ? `<p>월 매출은 ${MMo.names.join('·')}로 달마다 오르내리는 것의 <b>${Math.round(MMo.r2 * 100)}%</b>를 설명합니다${promoC && promoC.p < 0.05 ? `. 상품할인 중인 달은 <b>${P0(promoX - 1)}</b>` : ''}. 날짜별로는:</p>` : ''}
    <p>${coreLabel} ${md.coreNames.length}가지 변수로 하루 매출이 오르내리는 것의 <b>${Math.round(core.r2 * 100)}%</b>를 설명합니다. 점주용으로 줄이면: <b>${hol ? `${holName}은 평일의 ${holX.toFixed(1)}배${wkClosed ? '(토·일 휴무)' : ''}` : `${closedLabel} 휴무(0원)`}${wdC.length ? `, ${wdTxt}` : ''}${vac ? `, 방학은 ${P0(vacX - 1)}` : ''}, 매달 ${P(trM)}</b>.</p>
    ${tlHtml}
    <p>아래 회귀분석은 날짜별 차이(${md.coreNames.join('·')})를 설명하는 데 씁니다.</p>
    <details class="stat"><summary>통계 자세히 보기 — ${MMo ? '월 회귀식·' : ''}일별 회귀식·계수·신뢰구간</summary>
      ${MMo ? `<h4>예측 모델의 월 회귀식</h4>
      <p>월 ${MMo.n}개(${mlabel(MMo.from)}~${mlabel(MMo.to)}) · R² ${MMo.r2.toFixed(3)}(수정 R² ${MMo.adjR2.toFixed(3)}) · F p ${pv(MMo.Fp)}. 예측할 때는 하루 평균에 그 달 일수를 곱합니다.</p>
      <p class="eq">ln(하루 평균 실매출) = ${MMo.b0.toFixed(3)} ${MMo.coefs.map((c) => `${c.b >= 0 ? '+' : '−'} ${Math.abs(c.b).toFixed(3)}·${c.name}`).join(' ')}</p>
      ${table(['변수', '정의', '계수', '매출 영향', '95% 신뢰구간', 'p값'], MMo.coefs.map((c) => [c.name, c.name === '상품할인 중' ? '할인금액이 할인 전 매출의 3% 이상인 달 = 1' : c.name === '휴일 수' ? '그 달 토·일·공휴일 수' : '그 달 방학 일수', c.b.toFixed(3), c.name === '상품할인 중' ? P0(Math.exp(c.b) - 1) : `하루당 ${P(Math.exp(c.b) - 1)}`, `${c.lo.toFixed(3)} ~ ${c.hi.toFixed(3)}`, pv(c.p)]))}
      <h4>일별 회귀식 (날짜별 차이 설명용)</h4>` : ''}
      <p>${btPlain}</p>
      <p>일별 실매출 ${core.n}일치에 회귀분석을 적용했습니다. 매출은 배수로 움직이므로 로그를 취해 추정했고, 변수 ${md.coreNames.length}개(${md.coreNames.join('·')})로 R² ${core.r2.toFixed(3)}(수정 R² ${core.adjR2.toFixed(3)})입니다.</p>
      <p class="eq">${eq}</p>
      ${table(['변수', '정의', '계수', '매출 영향', '95% 신뢰구간', 'p값'], coefRows)}
      <p class="note">유의성 검정과 적합도 판단은 맨 아래 <a href="#s6">부록</a>에 있습니다.</p>
      <p>${btText}</p>
      <p>로그 모델을 원 단위로 되돌릴 때 평균 보정(×${F.regression[0].adj.toFixed(4)})을 적용했습니다. 이 회귀식으로 낸 ${range} 기준 예측은 ${억(F.regTotal)}입니다.</p>
    </details>
    ${factorHtml}

    <h3 id="s-d4">앞으로 4주 날짜별 예측 <small>${dlabel(D.from)}~${dlabel(D.to)}</small></h3>
    <p>2단계 예측입니다. 그 달 예상 총액을 ${TL.pattern ? mlabel(TL.pattern) : '최근 4주'} 요일별 비율로 나눴습니다${D.bt ? `(${mlabel(D.bt.month)} 검증에서 하루 평균 ${(D.bt.mape * 100).toFixed(0)}% 차이)` : ''}. 근무표·발주에 쓰세요. 칸 아래 작은 숫자는 하루 매출이 대략 10번 중 8번 들어오는 범위입니다.</p>
    <div class="days d28">${D.days.map(dayCell).join('')}</div>
    ${table(['주', '기간', '예상 합계(만 원)', '범위(대략)', '바쁜 날'], D.weeks.map((w, i) => [`${i + 1}주차`, `${dlabel(w.from)}~${dlabel(w.to)}`, 만(w.기준), `${만(w.lo)}~${만(w.hi)}`, `${w.busy}일`]))}

    <h3>예측 가정</h3>
    <ul>
      <li>월 총액: ${tlMethod}.</li>
      <li>시나리오: <b>기준</b>은 위 월 총액, <b>보수·낙관</b>은 기준·${TL.pattern ? mlabel(TL.pattern) : '최근'} 요일 평균 그대로${TL.flowG != null ? `·최근 흐름(${mlabel(TL.prevMonth)}→${mlabel(TL.pattern)}, 달력 보정 ${P(TL.flowG)})이 매달 이어질 때` : ''} 가운데 가장 낮은·높은 값입니다.</li>
      ${MMo && MMo.promoNow && promoC && promoC.p < 0.05 ? `<li>상품할인이 지금처럼 계속된다고 보았습니다. 멈추면 월 매출이 약 ${Math.round(Math.abs(1 - 1 / promoX) * 100)}% ${promoX > 1 ? '낮아질' : '높아질'} 수 있습니다.</li>` : ''}
      ${vac && !MMo ? '<li>방학 효과는 월 자료가 10개월 이상일 때 월 총액에 반영됩니다. 지금은 날짜 배분에만 들어가지 않으니 방학이 낀 달은 범위로 보십시오.</li>' : ''}
      <li>반영한 평일 공휴일: ${fHol.length ? fHol.map((h) => `${dlabelW(h.date)} ${esc(h.name)}`).join(', ') : '없음'}.</li>
      <li>방학: ${esc(vacs)}.</li>
    </ul>
    <h3>월별 예측</h3>
    ${bars(fm.map((f) => ({ label: mlabel(f.month), value: f.기준, lo: f.보수, hi: f.낙관 })), { note: '기준 시나리오(막대)와 보수~낙관 범위(선), 백만 원' })}
    ${table(['월', '보수(백만 원)', '기준', '낙관', `기준 vs ${mlabel(lM.month)}`, '주말 / 평일 공휴일', '휴일 일평균(기준)', '평일 일평균(기준)'], fRows)}
    <ul>${fNotes.map((n) => `<li>${n}</li>`).join('')}</ul>
    <p class="note">참고: 일별 회귀(휴일·추세)로 낸 기준 예측은 ${억(F.regTotal)}${md.detail ? `, 토·일·금·공휴일을 따로 둔 세부 모델은 ${억(F.detailTotal)}` : ''}입니다. 비교는 <a href="#s6">부록</a>에 있습니다.</p>
    ${pfHtml}
  </section>

  <section id="s3">
    <h2>점주 실행 제안</h2>
    ${acts.length ? `<ol class="acts">${acts.map((a) => `<li>${a}</li>`).join('')}</ol>` : '<p>자료가 더 쌓이면 제안을 드리겠습니다.</p>'}
    <p class="note">제안은 계산 결과에서 고른 것입니다. 실제 실행 여부와 방법은 점주가 결정합니다.</p>
  </section>

  <section id="s4">
    <h2>예측의 한계</h2>
    <ul>${limits.map((l) => `<li>${l}</li>`).join('')}</ul>
  </section>

  <section id="s5">
    <h2>확인하지 못한 것</h2>
    <ul>${unchecked.map((u) => `<li>${u}</li>`).join('')}</ul>
  </section>

  <section id="s6">
    <details>
      <summary><h2>부록 — 모델 자세히 보기</h2></summary>
      ${testHtml}
      <h3>변수 기여도</h3>
      ${table(['변수', '혼자 넣었을 때 R²', '뺐을 때 줄어드는 R²'], contribRows)}
      <h3>변수끼리의 상관</h3>
      ${table(corrHead, corrRows)}
      <p>매출(로그)과의 상관: ${md.coreNames.map((n, i) => `${n} r = ${md.corrY[i].toFixed(2)}`).join(', ')}.</p>
      <h3>결정계수(R²) 읽기</h3>
      <p>R² = 1 − SSE/SST = 1 − ${core.sse.toFixed(2)}/${core.sst.toFixed(2)} = ${core.r2.toFixed(3)}. 원 단위로 되돌려 계산하면 ${md.r2Won.toFixed(3)} — 하루 매출 변동의 ${Math.round(md.r2Won * 100)}%를 설명합니다.
      R²는 학습한 자료에 대한 적합도이지 예측 정확도가 아닙니다. 같은 모델의 하루 평균 오차율(MAPE)은 ${(md.coreFit * 100).toFixed(1)}%입니다.
      F = ${core.F.toFixed(1)} (p ${pv(core.Fp)}), 더빈-왓슨 ${core.dw.toFixed(2)}(2에 가까울수록 좋음${AC ? ' — 이웃한 날의 오차가 이어져 있어 위 표의 보정 p값으로 판단' : ''}).</p>
      <h3>모델 비교</h3>
      ${table(['모델', '변수 수', 'R²', '수정 R²', '2주 검증 MAPE', `${range} 기준 예측`], compRows)}
      <h3>2단계 예측 검증</h3>
      ${TB ? `<p>${mlabel(TB.prev)}까지 자료로 ${mlabel(TB.month)}(실제 ${억(TB.actual)})을 맞혀 본 결과입니다. 2단계의 월 총액은 ${esc(TB.method)}${josa(TB.method, '으로', '로')} 냈습니다.</p>
      ${table(['방법', '월 합계 오차', '하루 평균 오차(MAPE)'], [
        { hl: true, cells: ['2단계 (월 총액 → 요일 배분)', P(TB.two.sumErr), `${(TB.two.mape * 100).toFixed(1)}%`] },
        ['참고: 날짜 배분만 (월 총액을 안다고 가정)', '0%', `${(TB.alloc.mape * 100).toFixed(1)}%`],
        ...(TB.core ? [['일별 회귀 — 핵심변수 모델', P(TB.core.sumErr), `${(TB.core.mape * 100).toFixed(1)}%`]] : []),
        ...(TB.detail ? [['일별 회귀 — 세부 모델', P(TB.detail.sumErr), `${(TB.detail.mape * 100).toFixed(1)}%`]] : []),
      ])}` : '<p>꽉 찬 달이 2개월 이상 쌓이면 지난달을 맞혀 보는 검증이 나옵니다.</p>'}
      ${MMo ? '<p>월 회귀식의 계수와 검정은 위 \'유의성 검정과 적합도 판단\'과 2부 \'통계 자세히 보기\'에 있습니다.</p>' : `<p>월 회귀식은 월 자료가 10개월 이상일 때 만듭니다(지금 ${TL.nMonths}개월). 월별현황 파일을 함께 올리면 지난 달까지 늘어납니다.</p>`}
    </details>
  </section>

  <footer class="rp-foot">숫자는 모두 올린 자료에서 코드가 계산했습니다(계산은 이 브라우저 안에서 했습니다). 문장은 클과장이 그 숫자로만 썼습니다. 게시·발주·결제 등 결정은 점주가 합니다.</footer>
</article>`;
}

// 월 단위 리포트(monthly.js)가 같은 표·그래프·숫자 표기를 쓴다
export { esc, 억, 만, 백만, 원, P, P0, mlabel, josa, table, bars, changeBars };
