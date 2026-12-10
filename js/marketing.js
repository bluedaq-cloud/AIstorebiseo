// 서비스 2 — AI 마케팅·홍보.
// 매출예측 리포트(서비스 1)가 찾은 '홍보 기회'를 넘겨받아, 점주가 적은 내용으로 게시글 초안을 만든다.
// 규칙: 글 속 사실(무엇·혜택·기간·시간·주소)은 점주 입력과 리포트에서만 온다.
//       매출 숫자는 손님이 보는 글에 쓰지 않는다. 게시는 점주가 한다.
// 지금은 정해진 문장 틀로 만든다. 클과장 클라우드 AI를 연결하면 이 부분만 바뀐다.

import { WEEKDAYS, dow, addDays, daysInMonth, makeCalendar } from './calendar.js?v=20261210d';

export const BANNED = ['보장', '확실', '100%', '무조건', '최고', '대박', '후회'];

const dl = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const dk = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`;
const mk = (ym) => `${+ym.slice(5)}월`;
const monthRange = (ym) => [`${ym}-01`, `${ym}-${String(daysInMonth(ym)).padStart(2, '0')}`];
const josa = (word, withB, noB) => {
  const s = String(word);
  for (let i = s.length - 1; i >= 0; i--) {
    const c = s.charCodeAt(i);
    if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? withB : noB;
    if (c >= 48 && c <= 57) return '013678'.includes(s[i]) ? withB : noB;
  }
  return withB;
};
const 만 = (v) => `${Math.round(v / 1e4).toLocaleString()}만 원`;
const hName = (n) => String(n || '').replace(/^대체공휴일\((.+)\)$/, '$1');
const pct = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;

// ── 1) 리포트 → 홍보 기회 ────────────────────────────
// 점주에게 보여 줄 '왜'에는 리포트 숫자를 쓰고, 손님용 글에는 쓰지 않는다.
export function buildHandoff(r, storeType = 'food') {
  const retail = storeType === 'retail';
  const F = r.forecast;
  const fm = F.months.map((m) => m.month);
  const ops = [];
  const holB = r.model?.core?.coefs?.find((c) => c.name === '휴일')?.b;
  const holX = holB != null ? Math.exp(holB) : null;

  // ① 한산한 평일(오후)
  const wk = r.byDow.filter((d) => d.dow >= 1 && d.dow <= 5 && d.n).sort((a, b) => a.avg - b.avg);
  if (wk.length) {
    let hours = '';
    const why = [];
    const worst = (r.hourly?.worst || []).filter((w) => w.change < -0.005);   // 0% 변화(매출 없는 밤 시간)는 뺀다
    if (worst.length) {
      const ws = worst.filter((w) => w.hour >= 11 && w.hour <= 20).map((w) => w.hour).sort((a, b) => a - b);
      if (ws.length) hours = `${ws[0]}~${ws[ws.length - 1] + 1}시`;
      why.push(`${mk(r.hourly.from)}→${mk(r.hourly.to)} 가장 많이 줄어든 시간: ${worst.map((w) => `${w.hour}시 ${pct(w.change)}`).join(', ')}`);
    }
    why.unshift(`가장 한산한 요일: ${wk.slice(0, 2).map((d) => `${d.name}요일(일평균 ${만(d.avg)})`).join(', ')}${r.restWeek ? ` — 주말 하루의 약 ${Math.round((r.workWeek / r.restWeek) * 100)}% 수준` : ''}`);
    why.push(`예측 저점: ${mk(F.lowMonth.month)}`);
    const [from, to] = monthRange(F.lowMonth.month);
    ops.push({ key: 'slow', type: 'slow', title: `평일${hours ? ` ${hours}` : ''} 손님 늘리기`, tag: '한산한 시간', why,
      days: '평일', hours, from, to, what: '', hint: retail ? '예: 오늘의 반찬, 저녁 도시락' : '예: 아메리카노, 오후 디저트 세트' });
  }

  // ② 다가오는 휴일
  const peaks = F.peaks.filter((p) => p.name);
  if (peaks.length) {
    // 기본은 손님이 기념하는 날(노동절·선거일 제외) 중 예상 매출이 가장 큰 날. 점주가 바꿀 수 있다.
    const pref = peaks.filter((x) => !/노동절|선거/.test(x.name));
    const p = [...(pref.length ? pref : peaks)].sort((a, b) => (b.value || 0) - (a.value || 0))[0];
    ops.push({ key: 'peak', type: 'peak', title: '다가오는 휴일 맞이', tag: '다가오는 휴일',
      holidays: peaks.map((x) => ({ date: x.date, name: hName(x.name) })),
      why: [`예측 기간의 평일 공휴일: ${peaks.map((x) => `${dl(x.date)} ${x.name}`).join(', ')}`,
        ...(holX ? [`휴일 매출은 평일의 약 ${holX.toFixed(1)}배`] : []),
        ...(p.value ? [`${dl(p.date)} 예상 매출 약 ${만(p.value)}`] : [])],
      holiday: { date: p.date, name: hName(p.name) }, days: '', hours: '', from: addDays(p.date, -7), to: p.date, what: '', hint: retail ? '예: 명절 반찬 세트, 간편식 묶음' : '예: 가족 세트, 어린이 메뉴' });
  }

  // ③ 방학 시작
  if (F.vacStarts.length) {
    const v = F.vacStarts[0];
    ops.push({ key: 'vacation', type: 'vacation', title: `${dl(v)}부터 방학 맞이`, tag: '방학',
      why: [`방학 기간은 매출이 높아지는 것으로 계산됨${r.model?.core?.coefs?.find((c) => c.name === '방학') ? ` (약 ${pct(Math.exp(r.model.core.coefs.find((c) => c.name === '방학').b) - 1)})` : ''}`, `${dl(v)}부터 방학 효과 시작`],
      days: '', hours: '', from: v, to: addDays(v, 27), what: '', hint: retail ? '예: 아이 간식, 간편식 묶음' : '예: 방학 특별 메뉴, 아이와 함께 세트' });
  }

  // ④ 계절 상품
  const pf = F.products;
  if (pf && r.products) {
    const up = pf.items.filter((i) => i.seasonal && i.shares[2] > i.last / r.products.lastTotal).slice(0, 3);
    if (up.length) {
      const summer = up.some((i) => /ICE|아이스|에이드|스무디|빙수|프라페|생수|냉면|수박/i.test(i.name));
      const [from] = monthRange(fm[0]); const [, to] = monthRange(fm[fm.length - 1]);
      ops.push({ key: 'season', type: 'season', title: `${summer ? '여름' : '겨울'} ${retail ? '상품' : '메뉴'} 알리기`, tag: '뜨는 상품', summer,
        why: [`비중이 커질 상품: ${up.map((i) => i.name).join(', ')}`, `${mk(fm[0])}~${mk(fm[fm.length - 1])} 예측에 계절 변화 반영`],
        days: '', hours: '', from, to, what: up[0].name, hint: up.map((i) => i.name).join(', ') });
    }
  }

  // ⑤ 다시 알리기 (급감 상품)
  const d1 = r.products?.dropped?.[0];
  if (d1) {
    const [from, to] = monthRange(fm[0]);
    const short = d1.name.replace(/\s*[(（].*[)）]\s*$/, '').trim() || d1.name;
    ops.push({ key: 'revive', type: 'revive', title: `다시 알리기: ${d1.name}`, tag: '줄어든 상품',
      why: [`${d1.name} 수량 ${mk(r.products.from)}→${mk(r.products.to)} ${pct(d1.qtyChange)}`, '가격·구성·노출을 바꾸면서 다시 알릴 후보'],
      days: '', hours: '', from, to, what: short, hint: d1.name });
  }

  // ⑥ 소매: 잘 팔리는 상품 알리기 — 손님이 이미 찾는 상품으로 가게를 기억하게
  const top = retail ? r.retail?.restock?.[0] : null;
  if (top) {
    const [from, to] = monthRange(fm[0]);
    const short = top.name.replace(/\s*[(（].*[)）]\s*$/, '').trim() || top.name;
    ops.push({ key: 'popular', type: 'popular', title: `인기 상품 알리기: ${top.name}`, tag: '잘 팔리는 상품',
      why: [`${mk(r.retail.period)} 판매량 1위: ${top.name} (하루 평균 ${top.perDay >= 10 ? Math.round(top.perDay) : top.perDay.toFixed(1)}개)`,
        `상위 ${r.retail.abc.A.n}개 상품이 매출의 ${Math.round(r.retail.abc.A.share * 100)}%`],
      days: '', hours: '', from, to, what: short, hint: r.retail.restock.slice(0, 3).map((i) => i.name).join(', ') });
  }

  // ⑦ 새로 자리 잡은 상품 (외식은 새 메뉴)
  const nw = r.products?.newItems?.[0];
  if (nw && nw.name !== top?.name) ops.push(newItemOp(nw, r.products.from, r.products.to, fm[0], retail));
  else if (nw && top) ops.find((o) => o.key === 'popular')?.why.push(newLine(nw, r.products.to));

  if (retail) {
    // ⑧ 장보기 시간 전 입고 알림 — 매출이 몰리는 시간 앞에 '채워 두었다'를 알린다
    const hr = r.hourly;
    const t3 = hr ? (hr.top3 || [...hr.rows].sort((a, b) => b.b - a.b).slice(0, 3)).map((x) => x.hour).sort((a, b) => a - b) : [];
    if (t3.length) {
      const near = t3.at(-1) - t3[0] <= 3;
      const hours = near ? `${t3[0]}~${t3.at(-1) + 1}시` : `${t3[0]}시`;
      const [from, to] = monthRange(fm[0]);
      ops.push({ key: 'stockin', type: 'stockin', title: `${hours} 장보기 전 입고 알림`, tag: '장보기 시간',
        why: [`${mk(hr.to)} 매출이 가장 많은 시간: ${t3.map((h) => `${h}시`).join(', ')}`, '이 시간 전에 인기 상품을 채우고, 채운 뒤 바로 알리면 퇴근길 손님이 보고 들릅니다'],
        days: '', hours, from, to, what: (r.retail?.restock || []).slice(0, 3).map((i) => shortName(i.name)).join(', '), hint: retail && r.retail?.restock ? r.retail.restock.slice(0, 3).map((i) => i.name).join(', ') : '예: 오늘 들어온 상품' });
    }
    // ⑨ 진열 정리 전 알리기 — 빼기 전에 한 번 알려 본다
    if (r.retail?.nSlow) ops.push(clearOp(r.retail.slow, r.retail.nSlow, fm[0], '열흘에 1개도 안 팔린 상품'));
  }
  const lastM = r.months?.at(-1);
  return { createdAt: new Date().toISOString(), months: fm, peakHour: r.hourly?.peak?.hour ?? null, storeType,
    discRate: lastM?.discRate || 0, discMonth: lastM?.month || null, ops: order(ops, retail, lastM) };
}

const newLine = (nw, pl) => (nw.since === pl
  ? `${mk(pl)}에 새로 들어와 바로 상품 매출의 ${Math.round(nw.share * 100)}%가 된 새 상품`
  : `${mk(nw.since)}부터 팔리기 시작해 ${mk(pl)} 상품 매출의 ${Math.round(nw.share * 100)}%가 된 새 상품`);
const shortName = (s) => s.replace(/\s*[(（].*[)）]\s*$/, '').trim() || s;
function newItemOp(nw, pf, pl, firstM, retail) {
  const [from, to] = monthRange(firstM);
  return { key: 'newitem', type: 'newitem', title: `${retail ? '새 상품' : '새 메뉴'} 알리기: ${nw.name}`, tag: retail ? '새 상품' : '새 메뉴',
    why: [`${nw.fromQty ? `${mk(pf)} ${nw.fromQty.toLocaleString()}개 → ` : `${mk(nw.since)}부터 팔려 `}${mk(pl)} ${nw.qty.toLocaleString()}개`, `${mk(pl)} 상품 매출의 ${Math.round(nw.share * 100)}% — 아직 모르는 단골에게 알릴 때`],
    days: '', hours: '', from, to, what: shortName(nw.name), hint: nw.name };
}
function clearOp(slow, n, firstM, label) {
  const [from, to] = monthRange(firstM);
  return { key: 'clear', type: 'clear', title: '진열 정리 전 한 번 알리기', tag: '안 팔리는 상품',
    why: [`${label} ${n}개 (예: ${slow.slice(0, 3).map((i) => i.name).join(', ')})`, '빼기 전에 한 번 알려 보고, 그래도 안 팔리면 발주를 줄이는 후보'],
    days: '', hours: '', from, to, what: '', hint: slow.slice(0, 3).map((i) => i.name).join(', ') };
}
// 소매는 상품 중심 기회를 앞에, 외식은 원래 순서. 지난달 할인이 크면 인기 상품 기회에 알린다
function order(ops, retail, lastM) {
  if (lastM?.discRate >= 0.1) {
    const p = ops.find((o) => o.key === 'popular') || ops[0];
    p?.why.push(`지난달(${mk(lastM.month)}) 할인이 이미 할인 전 매출의 ${Math.round(lastM.discRate * 100)}% — 할인을 더하기보다 상품 소식으로 알리는 것을 먼저 검토`);
  }
  if (!retail) return ops;
  const rank = ['popular', 'newitem', 'stockin', 'peak', 'vacation', 'season', 'slow', 'revive', 'clear'];
  return [...ops].sort((a, b) => rank.indexOf(a.key) - rank.indexOf(b.key));
}

// 월 단위 리포트(monthly.js)에서 넘기는 홍보 기회 — 인기 상품 · 새로 자리 잡은 상품 · 명절 · 줄어든 상품
export function buildHandoffMonthly(r, storeType = 'food') {
  const retail = storeType === 'retail';
  const A = r.ahead, PR = r.products;
  const [from, to] = monthRange(A[0].month);
  const ops = [];
  const short = (s) => s.replace(/\s*[(（].*[)）]\s*$/, '').trim() || s;
  const top = PR?.restock?.[0];
  if (top) ops.push({ key: 'popular', type: 'popular', title: `인기 상품 알리기: ${top.name}`, tag: '잘 팔리는 상품',
    why: [`${mk(PR.pl)} 판매량 1위: ${top.name} (${top.qty.toLocaleString()}개)`, `상위 ${PR.abc.A.n}개 상품이 매출의 ${Math.round(PR.abc.A.share * 100)}%`],
    days: '', hours: '', from, to, what: short(top.name), hint: PR.restock.slice(0, 3).map((i) => i.name).join(', ') });
  const nw = PR?.newItems?.[0];
  if (nw && nw.name !== top?.name) ops.push(newItemOp(nw, PR.pf, PR.pl, A[0].month, retail));
  else if (nw && top) ops[0].why.push(newLine(nw, PR.pl));
  // 다음 3개월 안의 명절·공휴일
  const hols = A.flatMap((a) => a.hol).filter((h) => !/노동절|선거/.test(h.name));
  const pick = hols.find((h) => h.special) || hols[0];
  if (pick) {
    const nm = (x) => x.replace(/^대체공휴일\((.+)\)$/, '$1 대체');
    ops.push({ key: 'peak', type: 'peak', title: '다가오는 휴일 맞이', tag: '다가오는 휴일',
      holidays: hols.map((h) => ({ date: h.date, name: nm(h.name) })),
      why: [`예측 기간의 공휴일: ${[...new Set(hols.map((h) => nm(h.name)))].join(', ')}`, ...r.holMonths.slice(0, 1).map((h) => `지난 ${mk(h.month)}(${h.name}) 하루 평균은 평소 달의 ${h.ratio.toFixed(2)}배`)],
      holiday: { date: pick.date, name: nm(pick.name) }, days: '', hours: '', from: addDays(pick.date, -7), to: pick.date, what: '',
      hint: retail ? '예: 명절 반찬 세트, 간편식 묶음' : '예: 가족 세트, 명절 선물' });
  }
  const d1 = PR?.dropped?.[0];
  if (d1) ops.push({ key: 'revive', type: 'revive', title: `다시 알리기: ${d1.name}`, tag: '줄어든 상품',
    why: [`${d1.name} 판매량 ${mk(PR.pf)} ${d1.from}개 → ${mk(PR.pl)} ${d1.to}개`, '가격·구성·노출을 바꾸면서 다시 알릴 후보'],
    days: '', hours: '', from, to, what: short(d1.name), hint: d1.name });
  if (retail && PR?.nSlow) ops.push(clearOp(PR.slow, PR.nSlow, A[0].month, '한 달에 3개도 안 팔린 상품'));
  const lastM = r.last || r.months?.at(-1);
  return { createdAt: new Date().toISOString(), months: A.map((a) => a.month), peakHour: null, storeType, mode: 'monthly',
    discRate: lastM?.discRate || 0, discMonth: lastM?.month || null, ops: order(ops, retail, lastM) };
}

// ── 2) 게시글 초안 ──────────────────────────────────
const ACTIONS = {
  visit: { label: '매장 방문', f: '매장에 들러 편하게 주문해 주세요.', p: '매장에 방문하셔서 주문해 주십시오.', short: '매장 방문' },
  kiosk: { label: '키오스크 주문', f: '매장 키오스크에서 바로 주문하실 수 있어요.', p: '매장 키오스크에서 바로 주문하실 수 있습니다.', short: '키오스크 주문' },
  qr: { label: 'QR 주문', f: '테이블의 QR코드로 자리에서 주문하실 수 있어요.', p: '테이블의 QR코드로 자리에서 주문하실 수 있습니다.', short: 'QR 주문' },
  reserve: { label: '예약', f: '미리 예약하시면 더 편하게 이용하실 수 있어요. 예약은 매장으로 문의해 주세요.', p: '미리 예약하시면 더 편하게 이용하실 수 있습니다. 예약은 매장으로 문의해 주십시오.', short: '예약 문의' },
  self: { label: '무인 계산대', f: '매장 무인 계산대에서 편하게 결제하실 수 있어요.', p: '매장 무인 계산대에서 편하게 결제하실 수 있습니다.', short: '무인 계산' },
  phone: { label: '전화 문의', f: '궁금한 점은 매장으로 전화 주세요.', p: '궁금하신 점은 매장으로 전화해 주십시오.', short: '전화 문의' },
};
export const ACTION_OPTIONS = Object.entries(ACTIONS).map(([k, v]) => [k, v.label]);
// 소매(무인) 매장은 테이블 QR·예약이 맞지 않는다
export const actionOptions = (type) => (type === 'retail'
  ? ['self', 'visit', 'kiosk', 'phone'].map((k) => [k, ACTIONS[k].label]) : ACTION_OPTIONS);

export const CHANNELS = {
  naver: { label: '네이버 플레이스 소식', tip: '제목은 그대로, 본문 앞 두 문장이 미리보기에 보입니다. 메뉴·상품 사진을 1장 이상 붙이세요.',
    tipR: '제목은 그대로, 본문 앞 두 문장이 미리보기에 보입니다. 진열대·냉장고에 채워 둔 상품 사진을 1장 이상 붙이세요.' },
  insta: { label: '인스타그램', tip: '짧은 버전을 첫 줄에 쓰고, 본문은 그 아래에 붙이세요. 주소 줄은 프로필 링크로 대신해도 됩니다.' },
  kakao: { label: '카카오톡 채널', tip: '메시지는 짧은 버전을 쓰고, 본문은 소식 게시물로 따로 올리세요.',
    tipR: '메시지는 짧은 버전을 쓰고, 상품을 채운 직후(장보기 시간 전)에 보내세요. 본문은 소식 게시물로 따로 올리세요.' },
  pop: { label: '매장 안내문(POP)', tip: '제목·혜택·기간·시간만 크게 넣고 나머지 문장은 빼세요.',
    tipR: '✔ 줄(상품·혜택·기간)만 크게 뽑아 해당 진열대·냉장고 문과 무인 계산대 옆에 붙이세요. 나머지 문장은 빼세요.' },
};

function periodText(from, to) {
  if (!from && !to) return '';
  if (from && to) {
    if (from.slice(0, 7) === to.slice(0, 7) && from.endsWith('-01') && +to.slice(8) === daysInMonth(to.slice(0, 7))) return `${mk(to.slice(0, 7))} 한 달 동안`;
    return `${dk(from)}부터 ${dk(to)}까지`;
  }
  return from ? `${dk(from)}부터` : `${dk(to)}까지`;
}

const pick = (arr, v) => arr[((v % arr.length) + arr.length) % arr.length];

export function makeDraft(op, input, ctx) {
  const tone = input.tone === 'polite' ? 'p' : 'f';
  const T = (f, p) => (tone === 'p' ? p : f);
  // 소매 매장은 '머무르기·맛보기'가 아니라 '필요한 것을 가까이서 챙기기'로 쓴다
  const retail = ctx.store.storeType === 'retail';
  const R = (food, ret) => (retail ? ret : food);
  const store = (ctx.store.name || '').trim() || '저희 매장';
  // 여러 상품은 '가, 나'로 고르게 적는다
  const items = input.what.split(/\s*[,，、]\s*/).map((x) => x.trim()).filter(Boolean);
  const what = items.join(', ');
  const benefit = input.benefit.trim();
  const hours = input.hours.trim();
  const desc = input.desc.trim();
  const v = ctx.variant || 0;
  const period = periodText(input.from, input.to);
  const core = benefit ? `${what} ${benefit}` : what;
  const H = op.holidays?.find((h) => h.date === input.holiday) || op.holiday;
  const hname = H?.name;

  // 언제
  let when;
  if (op.type === 'slow') when = [period, '평일', hours].filter(Boolean).join(' ');
  else if (op.type === 'peak') when = `${hname}(${dk(H.date)})을 맞아${period ? ` ${period}` : ''}`;
  else when = [period, hours].filter(Boolean).join(' ');

  // 문장 틀
  const obj = `${what}${josa(what, '을', '를')}${benefit ? ` ${benefit} 혜택으로` : ''}`;
  // 소매: 입고 알림은 '채워 두었다', 나머지는 '준비했다'
  const [vF, vP] = retail && op.type === 'stockin' ? ['채워 두었어요', '채워 두었습니다'] : ['준비했어요', '준비했습니다'];
  const first = when
    ? T(`${when}, ${store}에서 ${obj} ${vF}.`, `${when}, ${store}에서 ${obj} ${vP}.`)
    : T(`${store}에서 ${obj} ${vF}.`, `${store}에서 ${obj} ${vP}.`);
  const hooks = {
    slow: R([T('주말보다 한결 여유로운 평일이라 편하게 머무르실 수 있어요.', '주말보다 여유로운 평일이라 편하게 머무르실 수 있습니다.'),
      T('붐비지 않는 평일에 느긋하게 즐겨 보세요.', '붐비지 않는 평일에 여유롭게 즐겨 보시기 바랍니다.')],
    [T('퇴근길이나 장 보러 나온 길에 편하게 들러 보세요.', '퇴근길이나 장 보러 나오신 길에 편하게 들러 주십시오.'),
      T('붐비지 않는 평일에 천천히 둘러보고 골라 가세요.', '붐비지 않는 평일에 천천히 둘러보고 골라 가십시오.')]),
    peak: [T(`${hname}처럼 쉬는 날에는 평소보다 손님이 많아요.`, `${hname}처럼 쉬는 날에는 평소보다 손님이 많습니다.`),
      R(T(`가족, 친구와 함께 ${hname}${josa(hname, "을", "를")} 보내기 좋은 곳으로 준비했어요.`, `가족, 친구와 함께 ${hname}${josa(hname, "을", "를")} 보내실 수 있도록 준비했습니다.`),
        T(`${hname} 준비, 가까운 ${store}에서 간편하게 챙기세요.`, `${hname} 준비는 가까운 ${store}에서 간편하게 챙기십시오.`))],
    vacation: R([T('방학을 맞아 아이들과 함께 들르기 좋은 때예요.', '방학을 맞아 아이들과 함께 방문하시기 좋은 때입니다.'),
      T('긴 방학, 가족 나들이 코스로 들러 보세요.', '긴 방학 동안 가족 나들이 장소로 찾아 주십시오.')],
    [T('방학 동안 아이 간식과 끼니 준비, 가까이에서 챙기세요.', '방학 동안 아이 간식과 끼니 준비를 가까이에서 챙기십시오.'),
      T('긴 방학, 식사 준비가 한결 가벼워지도록 준비했어요.', '긴 방학 동안 식사 준비가 가벼워지도록 준비했습니다.')]),
    season: op.summer
      ? [T(`날이 더워지면서 시원한 ${R('메뉴', '상품')}${josa(R('메뉴', '상품'), '을', '를')} 찾는 분이 늘고 있어요.`, `날이 더워지면서 시원한 ${R('메뉴', '상품')}${josa(R('메뉴', '상품'), '을', '를')} 찾는 분이 늘고 있습니다.`),
        R(T('더운 날, 시원하게 쉬어 가실 수 있게 준비했어요.', '더운 날 시원하게 쉬어 가실 수 있도록 준비했습니다.'),
          T('더운 날, 가까운 곳에서 바로 챙겨 가실 수 있게 준비했어요.', '더운 날 가까운 곳에서 바로 챙겨 가실 수 있도록 준비했습니다.'))]
      : [T(`날이 쌀쌀해지면서 ${R('따뜻한 메뉴를', '겨울 상품을')} 찾는 분이 늘고 있어요.`, `날이 쌀쌀해지면서 ${R('따뜻한 메뉴를', '겨울 상품을')} 찾는 분이 늘고 있습니다.`),
        R(T('추운 날, 따뜻하게 쉬어 가실 수 있게 준비했어요.', '추운 날 따뜻하게 쉬어 가실 수 있도록 준비했습니다.'),
          T('추운 날, 멀리 가지 않고 가까이서 챙기실 수 있게 준비했어요.', '추운 날 멀리 가지 않고 가까이서 챙기실 수 있도록 준비했습니다.'))],
    revive: [T(`오랜만에 ${what}${josa(what, '을', '를')} 다시 소개해요.`, `${what}${josa(what, '을', '를')} 다시 소개해 드립니다.`),
      R(T(`${what}, 아직 안 드셔 보셨다면 이번에 꼭 맛보세요.`, `${what}${josa(what, '을', '를')} 아직 드셔 보지 않으셨다면 이번에 맛보시기 바랍니다.`),
        T(`${what}, 아직 안 골라 보셨다면 이번에 한번 챙겨 가세요.`, `${what}${josa(what, '을', '를')} 아직 고르지 않으셨다면 이번에 한번 챙겨 가십시오.`))],
    newitem: R([T(`새로 선보인 ${what}, 요즘 많이 찾으시는 메뉴예요.`, `새로 선보인 ${what}${josa(what, '은', '는')} 요즘 많이 찾으시는 메뉴입니다.`),
      T(`아직 ${what}${josa(what, '을', '를')} 안 드셔 보셨다면 이번에 맛보세요.`, `아직 ${what}${josa(what, '을', '를')} 드셔 보지 않으셨다면 이번에 맛보시기 바랍니다.`)],
    [T(`새로 들어온 ${what}, 요즘 많이 찾으시는 상품이에요.`, `새로 들어온 ${what}${josa(what, '은', '는')} 요즘 많이 찾으시는 상품입니다.`),
      T(`아직 ${what}${josa(what, '을', '를')} 못 보셨다면 이번에 한번 골라 보세요.`, `아직 ${what}${josa(what, '을', '를')} 보지 못하셨다면 이번에 한번 골라 보십시오.`)]),
    stockin: [T('저녁 장보기 전에 들르시면 원하시는 상품을 고르기 좋아요.', '저녁 장보기 전에 들르시면 원하시는 상품을 고르기 좋습니다.'),
      T('퇴근길에 들러 저녁거리를 가볍게 챙겨 가세요.', '퇴근길에 들러 저녁거리를 가볍게 챙겨 가십시오.')],
    clear: [T(`진열을 새로 정리하기 전에 ${what}${josa(what, '을', '를')} 한 번 더 소개해요.`, `진열을 새로 정리하기 전에 ${what}${josa(what, '을', '를')} 한 번 더 소개해 드립니다.`),
      T(`${what}${josa(what, '이', '가')} 필요하셨던 분은 이번에 챙겨 가세요.`, `${what}${josa(what, '이', '가')} 필요하셨던 분은 이번에 챙겨 가십시오.`)],
    popular: [T(`${store}에서 손님들이 가장 많이 찾는 ${what}${josa(what, '이에요', '예요')}.`, `${store}에서 손님들이 가장 많이 찾으시는 ${what}입니다.`),
      T(`${what}, 장 보실 때 함께 챙겨 가세요.`, `${what}${josa(what, '을', '를')} 장 보실 때 함께 챙겨 가십시오.`)],
  };
  const closings = {
    slow: [R(T(`조용한 평일, ${store}에서 쉬어 가세요.`, `여유로운 평일, ${store}에서 쉬어 가십시오.`), T(`평일에도 ${store}에서 편하게 장 보세요.`, `평일에도 ${store}에서 편하게 장 보십시오.`)), T('평일에 만나요.', '평일에 뵙겠습니다.')],
    peak: [T(`즐거운 ${hname} 보내세요.`, `즐거운 ${hname} 보내십시오.`), T(`${hname}에 ${store}에서 만나요.`, `${hname}에 ${store}에서 뵙겠습니다.`)],
    vacation: [T('방학 동안 자주 만나요.', '방학 동안 자주 뵙겠습니다.'), T('즐거운 방학 보내세요.', '즐거운 방학 보내십시오.')],
    season: [T(`이번 ${op.summer ? '여름' : '겨울'}, ${store}에서 만나요.`, `이번 ${op.summer ? '여름' : '겨울'}, ${store}에서 뵙겠습니다.`), T('많이 찾아 주세요.', '많은 이용 바랍니다.')],
    revive: [T(`다시 만나는 ${what}, 많이 사랑해 주세요.`, `다시 선보이는 ${what}, 많은 관심 바랍니다.`), T('많이 찾아 주세요.', '많은 이용 바랍니다.')],
    popular: [T(`가까운 ${store}에서 만나요.`, `가까운 ${store}에서 뵙겠습니다.`), T('많이 찾아 주세요.', '많은 이용 바랍니다.')],
    newitem: [T(`새로운 ${what}, ${store}에서 만나요.`, `새로운 ${what}, ${store}에서 뵙겠습니다.`), T('많이 찾아 주세요.', '많은 이용 바랍니다.')],
    stockin: [T(`오늘도 ${store}에서 편하게 장 보세요.`, `오늘도 ${store}에서 편하게 장 보십시오.`), T('퇴근길에 만나요.', '퇴근길에 뵙겠습니다.')],
    clear: [T('필요하신 분께 잘 닿기를 바라요.', '필요하신 분께 잘 전해지기를 바랍니다.'), T('많이 찾아 주세요.', '많은 이용 바랍니다.')],
  };
  const tip = !retail && op.type === 'peak' && ctx.peakHour != null
    ? T(`가장 붐비는 때는 보통 ${ctx.peakHour}시 전후라, 여유 있게 즐기시려면 이 시간을 피해 오시면 좋아요.`, `가장 붐비는 때는 보통 ${ctx.peakHour}시 전후이니, 여유 있게 이용하시려면 이 시간을 피해 방문해 주십시오.`)
    : '';
  // 기간은 첫 문장에 이미 있으니 여기서는 '기간 중'으로 줄인다
  const condWhen = period
    ? (op.type === 'slow' ? `기간 중 평일${hours ? ` ${hours}` : ''}` : `기간 중${hours ? ` ${hours}` : ''}`)
    : (op.type === 'peak' ? dk(H.date) : when);
  const condition = benefit && condWhen
    ? T(`혜택은 ${condWhen}에만 적용돼요.`, `혜택은 ${condWhen}에만 적용됩니다.`)
    : '';
  const action = ACTIONS[input.action] ? ACTIONS[input.action][tone] : '';
  // 길이를 채우는 문장 — 사실을 새로 만들지 않는 말만 쓴다.
  const pads = [
    R(T('혼자 오셔도, 여럿이 오셔도 편하게 즐기실 수 있어요.', '혼자 오셔도, 여럿이 오셔도 편하게 즐기실 수 있습니다.'), T('필요한 만큼만 골라 가실 수 있어요.', '필요한 만큼만 골라 가실 수 있습니다.')),
    T('처음 오시는 분도, 자주 오시는 분도 모두 반가워요.', '처음 오시는 분도, 자주 오시는 분도 모두 환영합니다.'),
    T('함께 가고 싶은 분이 있다면 이 소식을 공유해 주세요.', '함께 방문하실 분께 이 소식을 공유해 주십시오.'),
    R(T('좋은 시간 보내실 수 있도록 정성껏 준비할게요.', '좋은 시간 보내실 수 있도록 정성껏 준비하겠습니다.'), T('자주 찾으시는 상품을 정성껏 준비할게요.', '자주 찾으시는 상품을 정성껏 준비하겠습니다.')),
    ...(retail ? [T('유통기한과 보관 방법은 상품 포장에 적힌 내용을 확인해 주세요.', '유통기한과 보관 방법은 상품 포장에 적힌 내용을 확인해 주십시오.')] : []),
    T(`${store}에서 기다릴게요.`, `${store}에서 기다리겠습니다.`),
    T(`${R('메뉴와', '상품과')} 혜택은 매장 사정에 따라 바뀔 수 있으니 방문 전에 소식을 한 번 더 확인해 주세요.`, `${R('메뉴와', '상품과')} 혜택은 매장 사정에 따라 바뀔 수 있으니 방문 전에 소식을 한 번 더 확인해 주십시오.`),
  ];
  const place = (ctx.store.region || ctx.store.address || '').trim();   // 가입 때 적은 지역 (예전 계정은 주소)
  const addr = place ? `📍 ${store} · ${place}` : '';

  // 소매는 전단처럼 한눈에: 상품·혜택·기간·시간·이용 방법을 줄로 뽑는다 (모두 점주 입력)
  const flyer = retail ? [
    `✔ 상품: ${items.join(' · ')}`,
    benefit && `✔ 혜택: ${benefit}`,
    period && `✔ 기간: ${period}`,
    hours && `✔ 시간: ${op.type === 'slow' ? '평일 ' : ''}${hours}`,
    ACTIONS[input.action] && `✔ 이용: ${ACTIONS[input.action].short}`,
  ].filter(Boolean).join('\n') : '';

  const notes = [];
  let descUsed = desc;
  const build = (nPad, useTip) => [
    [first, pick(hooks[op.type], v), useTip ? tip : ''].filter(Boolean).join(' '),
    flyer,
    descUsed,
    [condition, action].filter(Boolean).join(' '),
    [...pads.slice(0, Math.max(0, nPad - 1)), ...(nPad ? [pads[pads.length - 1]] : [])].join(' '),
    pick(closings[op.type], v),
    addr,
  ].filter(Boolean).join('\n\n');

  let body = build(0, true);
  for (let n = 1; body.length < 360 && n <= pads.length; n++) body = build(n, true);
  if (body.length < 300) notes.push(`본문이 ${body.length}자로 짧습니다. '덧붙일 설명'에 ${R('메뉴 맛이나 분위기를', '상품 특징이나 매장 안내를')} 한두 줄 적으면 300자를 넘습니다.`);
  if (body.length > 600) body = build(0, false);
  if (body.length > 600 && descUsed) {
    const over = body.length - 590;
    descUsed = descUsed.slice(0, Math.max(0, descUsed.length - over - 1)) + '…';
    body = build(0, false);
    notes.push('덧붙인 설명이 길어 끝을 줄였습니다. 줄인 부분을 확인해 주세요.');
  }

  // 제목 (30자 이내) — 상품이 여럿이면 '첫 상품 등'
  const tWhat = items.length > 1 ? `${items[0]} 등` : what;
  const tCore = benefit ? `${tWhat} ${benefit}` : tWhat;
  const titles = {
    slow: `평일${hours ? ` ${hours}` : ''}, ${tCore}`,
    peak: `${hname} ${tCore}`,
    vacation: `방학 맞이 ${tCore}`,
    season: `${op.summer ? '여름' : '겨울'} ${R('메뉴', '상품')} ${tCore}`,
    popular: `인기 상품 ${tCore}`,
    newitem: `${R('새 메뉴', '새로 들어온')} ${tCore}`,
    stockin: `장보기 전 채워 둔 ${tCore}`,
    clear: benefit ? `진열 정리 ${tCore}` : `진열 정리 전 ${tWhat}`,
    revive: `다시 만나는 ${tWhat}${benefit ? ` ${benefit}` : ''}`,
  };
  let title = titles[op.type];
  if (title.length > 30) { title = title.slice(0, 29) + '…'; notes.push('제목이 30자를 넘어 줄였습니다.'); }

  // 해시태그 (5개 이하)
  // 지역은 가장 좁은 이름(구·동)을 쓴다: '서울 성동구' → 성동
  const area = (place.split(/\s+/).filter((w) => /[가-힣]/.test(w)).at(-1) || '').replace(/(특별시|광역시|시|군|구|동)$/, '');
  const typeTag = retail
    ? { slow: '평일장보기', peak: hname || '휴일', vacation: '방학', season: '계절상품', revive: '추천상품', popular: '인기상품', newitem: '신상품', stockin: '퇴근길장보기', clear: '알뜰장보기' }[op.type]
    : { slow: '평일오후', peak: hname || '휴일', vacation: '방학', season: op.summer ? '여름메뉴' : '겨울메뉴', revive: '추천메뉴', popular: '인기메뉴', newitem: '신메뉴' }[op.type];
  const tags = [...new Set([store, area && `${area}${R('맛집', '동네가게')}`, items[0] || what, typeTag, (ctx.store.industry || '').split(/[,·\s]/)[0]]
    .filter(Boolean).map((s) => '#' + s.replace(/[\s·,()（）\[\]&+]/g, '')).filter((s) => s.length > 1))].slice(0, 5);

  // 짧은 버전
  const short = `[${title}] ${[when && when.replace(/을 맞아/, ''), core].filter(Boolean).join(' · ')}${ACTIONS[input.action] ? ` · ${ACTIONS[input.action].short}` : ''} · ${store}`;

  // 점주 확인 필요
  const today = new Date().toISOString().slice(0, 10);
  if (!input.from || !input.to) notes.push('기간을 다 적지 않았습니다. 언제부터 언제까지인지 정해 주세요.');
  if (input.from && input.to && input.from > input.to) notes.push(`기간이 거꾸로입니다(${input.from} ~ ${input.to}). 시작일과 끝일을 확인해 주세요.`);
  if (input.to && input.to < today && !ctx.demo) notes.push(`기간(${input.to}까지)이 오늘(${today})보다 앞입니다. 리포트 예측 기간 기준으로 채운 값이라면 실제 날짜로 바꿔 주세요.`);
  if (op.type === 'slow' && input.from && input.to && input.from <= input.to) {
    const cal = makeCalendar(ctx.settings || {});
    const hol = cal.holidaysBetween(input.from, input.to).filter((h) => { const w = dow(h.date); return w >= 1 && w <= 5; });
    if (hol.length) notes.push(`기간 중 평일 공휴일이 있습니다: ${hol.map((h) => `${dl(h.date)}(${WEEKDAYS[dow(h.date)]}) ${h.name}`).join(', ')}. 이날도 평일 혜택을 줄지 정해 주세요.`);
  }
  if (!benefit) notes.push('혜택(할인·증정)을 적지 않아 소식 글로만 썼습니다. 혜택이 있으면 적어 주세요.');
  else if (ctx.discRate >= 0.1 && ctx.discMonth) notes.push(`지난달(${mk(ctx.discMonth)}) 할인이 이미 할인 전 매출의 ${Math.round(ctx.discRate * 100)}%였습니다. 혜택을 더하면 남는 돈이 줄어드니, 원가와 함께 할인 폭을 정해 주세요.`);
  if (retail && op.type === 'stockin' && !hours) notes.push('시간을 비웠습니다. 상품을 채우는 시간(예: 15시)과 손님이 몰리는 시간을 적으면 퇴근길 손님에게 더 잘 맞습니다.');
  if (!action) notes.push('손님이 할 행동(방문·주문·예약 방법)을 고르지 않았습니다.');
  const inputBanned = BANNED.filter((w) => [what, benefit, desc].some((s) => s.includes(w)));
  if (inputBanned.length) notes.push(`입력한 내용에 쓰지 않는 말이 있습니다: ${inputBanned.join(', ')}. 고쳐 주세요.`);

  // 자체 채점 (마케팅팀 기준 1~8)
  const sources = [what, benefit, hours, desc, input.from, input.to, store, place, H?.date, ctx.peakHour, when, title].join(' ');
  const nums = (s) => (String(s).match(/\d+/g) || []);
  const srcNums = new Set(nums(sources).flatMap((n) => [n, String(+n)]));
  const strayNums = [...new Set(nums(title + ' ' + body).filter((n) => !srcNums.has(n) && !srcNums.has(String(+n))))];
  const all = `${title}\n${body}\n${tags.join(' ')}`;
  const foundBanned = BANNED.filter((w) => all.includes(w));
  const firstSentence = body.split('\n')[0].split(/(?<=[.!?요다])\s/)[0];
  const checks = [
    { n: 1, q: '숫자·날짜·가격이 모두 점주 입력이나 리포트에서 왔나', ok: strayNums.length === 0, note: strayNums.length ? `출처 없는 숫자: ${strayNums.join(', ')}` : '' },
    { n: 2, q: '첫 문장에 무엇을·언제 하는지 있나', ok: firstSentence.includes(what) && (!when || firstSentence.includes(when.split(' ')[0])), note: when ? '' : '언제가 비어 있습니다' },
    { n: 3, q: '손님이 할 행동이 있나', ok: !!action },
    { n: 4, q: `금지어(${BANNED.join('·')})가 없나`, ok: foundBanned.length === 0, note: foundBanned.join(', ') },
    { n: 5, q: '확인 필요 항목을 본문에 쓰지 않았나', ok: true, note: '확인 필요는 아래 칸에만 적습니다' },
    { n: 6, q: '본문이 300~600자인가', ok: body.length >= 300 && body.length <= 600, note: `${body.length}자` },
    { n: 7, q: '해시태그가 5개 이하인가', ok: tags.length <= 5, note: `${tags.length}개` },
    { n: 8, q: '알리려는 핵심(혜택·기간)이 본문에 있나', ok: (!benefit || body.includes(benefit)) && (!period || body.includes(period)), note: '' },
  ];

  const unchecked = [
    R('영업시간, 재고, 실제 가격은 확인하지 못했습니다. 게시 전에 맞는지 봐 주세요.', '재고·유통기한·실제 가격은 확인하지 못했습니다. 게시 전에 진열대에 상품이 있는지 봐 주세요.'),
    `사진은 넣지 않았습니다. ${R('메뉴', '상품·매장')} 사진을 함께 올리면 반응이 좋아집니다.`,
    '게시한 뒤 반응(조회·방문)은 다음 달 매출 자료로 리포트를 다시 받으면 비교할 수 있습니다.',
    '문장은 정해진 문장 틀로 만들었습니다. 매장 말투에 맞게 고쳐 쓰셔도 됩니다.',
  ];

  const ch = CHANNELS[input.channel] || CHANNELS.naver;
  return { title, body, tags, short, channel: { label: ch.label, tip: (retail && ch.tipR) || ch.tip }, notes, checks, unchecked, createdAt: new Date().toISOString(), op: op.key, input };
}
