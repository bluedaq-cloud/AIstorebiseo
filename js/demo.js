// 가상 매장 데모 자료 — 공개 화면에서 리포트를 보여 주기 위한 가짜 숫자.
// 실제 매장 자료와 무관하다. 같은 씨앗값·같은 달이면 언제나 같은 자료가 나온다.
// 날짜는 '오늘'의 지난 3개월로 맞춘다 — 예측이 늘 앞날을 가리키도록.
// 그 앞 9개월은 월별현황(월 합계)만 둔다 — 월 회귀(상품할인 중·휴일 수·방학 일수)를 보여 주기 위해.
// 소매 예시는 일별 자료 4개월 전부터 상품할인(할인 전 매출의 약 15%)을 시작해 매출이 약 20% 오른 가상 매장이다.

import { makeCalendar, addDays, daysInMonth, dow, nextMonth } from './calendar.js?v=20261210d';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

const MENU = [
  // [구역, 카테고리, 상품, 가격, 기본 비중, 계절성(+면 따뜻해질수록 증가)]
  ['가상카페(1층)', '커피', 'ICE 아메리카노', 4500, 14, 0.25], ['가상카페(1층)', '커피', 'HOT 아메리카노', 4500, 10, -0.3],
  ['가상카페(1층)', '커피', 'ICE 카페라떼', 5000, 6, 0.2], ['가상카페(1층)', '커피', 'HOT 카페라떼', 5000, 5, -0.3],
  ['가상카페(1층)', '시그니처', '흑당라떼', 6000, 6, 0], ['가상카페(1층)', '시그니처', '쑥라떼', 6000, 4, 0],
  ['가상카페(1층)', '음료', '자몽 에이드', 5500, 4, 0.35], ['가상카페(1층)', '음료', '레몬 에이드', 5500, 3, 0.35],
  ['가상카페(1층)', '음료', '딸기 스무디', 6500, 3, 0.3], ['가상카페(1층)', '음료', '초코 프라페', 6500, 2, 0.3],
  ['가상카페(1층)', '디저트', '버터 크루아상', 3800, 5, 0], ['가상카페(1층)', '디저트', '치즈 케이크', 6500, 4, 0],
  ['가상카페(1층)', '디저트', '소금빵', 3500, 4, 0], ['가상카페(1층)', '디저트', '마카롱', 2800, 2, -0.1],
  ['가상키친(2층)', '푸드', '크림 파스타', 13000, 5, -0.1], ['가상키친(2층)', '푸드', '토마토 파스타', 12000, 4, 0],
  ['가상키친(2층)', '푸드', '치킨 샐러드', 11000, 3, 0.15], ['가상키친(2층)', '푸드', '떡볶이 세트', 14000, 4, 0],
  ['가상키친(2층)', '푸드', '감자튀김', 6000, 3, 0], ['가상키친(2층)', '푸드', '핫도그', 5500, 2, 0],
  ['가상놀이터(3층)', '이용권', '주말 종일 이용권', 18000, 3, -0.4], ['가상놀이터(3층)', '이용권', '평일 2시간 이용권', 9000, 2, 0],
];

const RETAIL = [
  // [구역, 카테고리, 상품, 가격, 기본 비중, 계절성] — 무인 반찬·간편식 가게 (가상)
  ['가상 무인마켓', '반찬', '오늘의 반찬 3종', 10000, 16, 0], ['가상 무인마켓', '반찬', '멸치볶음', 5000, 5, 0],
  ['가상 무인마켓', '반찬', '진미채무침', 5500, 4, 0], ['가상 무인마켓', '반찬', '계란장조림', 6000, 4, 0],
  ['가상 무인마켓', '반찬', '시금치나물', 4000, 3, -0.1], ['가상 무인마켓', '반찬', '깍두기', 6500, 3, 0],
  ['가상 무인마켓', '국·찌개', '된장찌개 밀키트', 8000, 6, -0.3], ['가상 무인마켓', '국·찌개', '부대찌개 밀키트', 11000, 6, -0.3],
  ['가상 무인마켓', '국·찌개', '미역국', 6000, 3, -0.2], ['가상 무인마켓', '간편식', '제육볶음 도시락', 7500, 6, 0],
  ['가상 무인마켓', '간편식', '김밥 2줄', 6000, 5, 0.1], ['가상 무인마켓', '간편식', '닭가슴살 샐러드', 7000, 3, 0.3],
  ['가상 무인마켓', '음료', '생수 2L', 1500, 3, 0.4], ['가상 무인마켓', '음료', '탄산음료', 2000, 3, 0.3],
  ['가상 무인마켓', '음료', '두유 팩', 1200, 2, 0], ['가상 무인마켓', '간식', '아이스크림', 2000, 2, 0.6],
  ['가상 무인마켓', '간식', '과자 묶음', 3000, 2, 0], ['가상 무인마켓', '간식', '컵라면', 1800, 3, -0.2],
  ['가상 무인마켓', '생활', '키친타월', 3500, 0.6, 0], ['가상 무인마켓', '생활', '건전지 4입', 5000, 0.15, 0],
  ['가상 무인마켓', '생활', '고무장갑', 3000, 0.1, 0], ['가상 무인마켓', '간식', '수제 쿠키', 4500, 0.12, 0],
];

// 지난 3개월(이번 달 제외)
function lastThreeMonths(today) {
  const cur = today.slice(0, 7);
  return [3, 2, 1].map((k) => nextMonth(cur, -k));
}
// 따뜻한 정도 (7~8월 1, 1~2월 -1) — 계절 상품 비중을 움직인다
const warm = (ym) => Math.cos((2 * Math.PI * (+ym.slice(5) - 7.5)) / 12);

export function demoTables(type = 'food', today = new Date().toISOString().slice(0, 10), seed = 7) {
  const retail = type === 'retail';
  const r = rng(seed + (retail ? 100 : 0));
  const cal = makeCalendar();
  // 3개월 전 1일부터 어제까지 — 예측이 늘 오늘 이후를 가리키도록
  const start = `${lastThreeMonths(today)[0]}-01`, end = addDays(today, -1);
  const periods = [];
  for (let m = start.slice(0, 7); m <= end.slice(0, 7); m = nextMonth(m, 1)) periods.push(m);
  const daily = [];
  let d = start, i = 0;
  const promoFrom = nextMonth(start.slice(0, 7), -4); // 소매: 상품할인 시작 달
  // 하루 매출(로그). 소매는 토요일·금요일이 높고 일요일은 평일과 비슷한 무인 가게 모양, 외식은 쉬는 날·방학에 크게 는다.
  const dayLog = (d, t, g, promo) => retail
    ? 13.85 - (promo ? 0 : 0.18) + 0.22 * (dow(d) === 6 ? 1 : 0) + 0.15 * (dow(d) === 5 && !cal.isPublicHoliday(d) ? 1 : 0) + 0.03 * (dow(d) === 0 ? 1 : 0) + 0.01 * t + 0.09 * g
    : Math.log(2.6e6) + 0.95 * (cal.isRestDay(d) ? 1 : 0) + 0.18 * (cal.isVacation(d) ? 1 : 0) - 0.015 * t + (dow(d) === 5 ? 0.15 : 0) + 0.11 * g;
  // 소매 예시에는 '평소와 크게 다른 날'을 하루 넣는다 (가상의 결제기 고장 같은 날)
  const oddDay = addDays(start, 52);
  while (d <= end) {
    const t = i / 30;
    const lg = dayLog(d, t, gauss(r), true) + (retail && d === oddDay ? -0.9 : 0);
    const sales = Math.round(Math.exp(lg) / 100) * 100;
    const orders = Math.round(sales / ((retail ? 11000 : 9500) + 600 * gauss(r)));
    // 소매: 상품할인 금액(할인 전 매출의 약 15%)
    const discount = retail ? Math.round(sales * (0.15 + 0.02 * gauss(r)) / 0.85 / 100) * 100 : undefined;
    daily.push(retail ? { date: d, sales, orders, discount } : { date: d, sales, orders });
    d = addDays(d, 1); i++;
  }
  const MENU_ = retail ? RETAIL : MENU;
  const products = [], hourly = [], hourlyProducts = [], channels = [];
  const hourShape = retail
    // 무인 반찬가게의 대략적인 하루 모양(저녁 장보기 16~19시가 가장 크고, 밤에도 조금 팔림)을 둥글게 만든 가상 값
    ? [1.5, 1, 1, 0.5, 0.5, 0.5, 0.5, 1, 2, 2.5, 3, 4, 5, 5.5, 6, 8, 10, 11.5, 11.5, 9, 6, 4, 3, 2]
    : [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 4, 8, 11, 10, 9, 8, 8, 9, 8, 7, 6, 4, 2, 0];
  // 상품·시간대·채널은 POS 월별 내보내기처럼 다 끝난 달만 만든다 (이번 달은 일별만)
  periods.filter((p) => p < end.slice(0, 7) || end.endsWith(String(daysInMonth(p)))).forEach((p, k) => {
    const total = daily.filter((x) => x.date.startsWith(p)).reduce((s, x) => s + x.sales, 0);
    const w = MENU_.map((m) => m[4] * Math.exp(m[5] * warm(p) * 1.2) * (m[2].includes('주말 종일') ? Math.exp(-0.45 * k) : 1) * (1 + 0.08 * gauss(r)));
    const W = w.reduce((s, x) => s + x, 0);
    MENU_.forEach((m, j) => {
      const amount = Math.round(total * w[j] / W / m[3]) * m[3];
      products.push({ period: p, zone: m[0], category: m[1], product: m[2], qty: amount / m[3], amount });
    });
    // 달이 갈수록 외식은 오후가 약해지고, 소매는 해가 짧아지며 저녁 장보기가 몰리고 밤·점심이 조금 줄어든다 (가상)
    const hs = hourShape.map((h, hh) => h * (retail
      ? (hh >= 16 && hh <= 19 ? Math.exp(0.06 * k) : hh >= 22 || hh <= 1 ? Math.exp(-0.1 * k) : hh >= 11 && hh <= 13 ? Math.exp(-0.05 * k) : 1)
      : (hh >= 15 && hh <= 18 ? Math.exp(-0.12 * k) : 1)));
    const H = hs.reduce((s, x) => s + x, 0);
    const per = retail ? 11000 : 9500;
    hs.forEach((h, hour) => { if (h) hourly.push({ period: p, hour, qty: Math.round(total / per * h / H), amount: Math.round(total * h / H) }); });
    if (!retail) {
      const ord = (v) => Math.round(v / 9500);
      const kiosk = Math.round(total * 0.72), qr = Math.round(total * 0.2), pos = total - kiosk - qr;
      channels.push({ period: p, channel: '키오스크', sub: '', delivery: '전체', orders: ord(kiosk), sales: kiosk, discount: 0 });
      channels.push({ period: p, channel: '스마트주문', sub: 'QR주문(매장)', delivery: '전체', orders: ord(qr), sales: qr, discount: 0 });
      channels.push({ period: p, channel: '포스', sub: '', delivery: '전체', orders: ord(pos), sales: pos, discount: 0 });
    }
  });
  // 월별현황: 일별 자료 앞 9개월(가상 일별 매출을 만들어 합친 값) + 일별 자료로 꽉 찬 달
  const r2 = rng(seed + (retail ? 150 : 50));
  const monthly = [];
  for (let k = 9; k >= 1; k--) {
    const m = nextMonth(start.slice(0, 7), -k), promo = retail && m >= promoFrom;
    let sales = 0;
    for (let x = 1; x <= daysInMonth(m); x++) sales += Math.round(Math.exp(dayLog(`${m}-${String(x).padStart(2, '0')}`, 0, gauss(r2), promo)) / 100) * 100;
    const rate = promo ? 0.15 + 0.01 * gauss(r2) : retail ? 0.004 : 0;
    const discount = Math.round(sales * rate / (1 - rate) / 100) * 100;
    monthly.push({ month: m, sales, orders: Math.round(sales / (retail ? 11000 : 9500)), gross: sales + discount, discount });
  }
  for (const p of periods.filter((p) => p < end.slice(0, 7) || end.endsWith(String(daysInMonth(p))))) {
    const ds = daily.filter((x) => x.date.startsWith(p));
    const sales = ds.reduce((s, x) => s + x.sales, 0), discount = ds.reduce((s, x) => s + (x.discount || 0), 0);
    monthly.push({ month: p, sales, orders: ds.reduce((s, x) => s + x.orders, 0), gross: sales + discount, discount });
  }
  return { daily, products, hourly, hourlyProducts, channels, monthly, summaries: [] };
}

export const DEMO_STORES = {
  food: { id: 'demo', name: '가상 복합매장 (예시)', storeType: 'food', industry: '카페·외식', region: '가상시 가상구', vacationsSet: true },
  retail: { id: 'demo', name: '가상 무인마켓 (예시)', storeType: 'retail', industry: '무인 반찬·간편식', region: '가상시 가상구', vacationsSet: true },
};
export const DEMO_STORE = DEMO_STORES.food;
