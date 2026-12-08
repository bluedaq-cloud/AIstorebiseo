// 가상 매장 데모 자료 — 공개 화면에서 리포트를 보여 주기 위한 가짜 숫자.
// 실제 매장 자료와 무관하다. 같은 씨앗값이면 언제나 같은 자료가 나온다.

import { makeCalendar, addDays, daysInMonth, dow } from './calendar.js';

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

export function demoTables(seed = 7) {
  const r = rng(seed);
  const cal = makeCalendar();
  const start = '2026-02-01', end = '2026-04-30';
  const daily = [];
  let d = start, i = 0;
  while (d <= end) {
    const rest = cal.isRestDay(d), vac = cal.isVacation(d);
    const t = i / 30;
    const base = 2.6e6 * Math.exp(0.95 * (rest ? 1 : 0) + 0.18 * (vac ? 1 : 0) - 0.06 * t + (dow(d) === 5 ? 0.15 : 0) + 0.11 * gauss(r));
    const sales = Math.round(base / 100) * 100;
    const orders = Math.round(sales / (9500 + 600 * gauss(r)));
    daily.push({ date: d, sales, orders });
    d = addDays(d, 1); i++;
  }
  const periods = ['2026-02', '2026-03', '2026-04'];
  const products = [], hourly = [], hourlyProducts = [], channels = [];
  const hourShape = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 4, 8, 11, 10, 9, 8, 8, 9, 8, 7, 6, 4, 2, 0];
  periods.forEach((p, k) => {
    const total = daily.filter((x) => x.date.startsWith(p)).reduce((s, x) => s + x.sales, 0);
    const w = MENU.map((m) => m[4] * Math.exp(m[5] * k * 0.5) * (m[2].includes('주말 종일') ? Math.exp(-0.45 * k) : 1) * (1 + 0.08 * gauss(r)));
    const W = w.reduce((s, x) => s + x, 0);
    MENU.forEach((m, j) => {
      const amount = Math.round(total * w[j] / W / m[3]) * m[3];
      products.push({ period: p, zone: m[0], category: m[1], product: m[2], qty: amount / m[3], amount });
    });
    const hs = hourShape.map((h, hh) => h * (hh >= 15 && hh <= 18 ? Math.exp(-0.12 * k) : 1));
    const H = hs.reduce((s, x) => s + x, 0);
    hs.forEach((h, hour) => { if (h) hourly.push({ period: p, hour, qty: Math.round(total / 9500 * h / H), amount: Math.round(total * h / H) }); });
    channels.push({ period: p, channel: '키오스크', sub: '', delivery: '전체', orders: 0, sales: Math.round(total * 0.72), discount: 0 });
    channels.push({ period: p, channel: '스마트주문', sub: 'QR주문(매장)', delivery: '전체', orders: 0, sales: Math.round(total * 0.2), discount: 0 });
    channels.push({ period: p, channel: '포스', sub: '', delivery: '전체', orders: 0, sales: total - Math.round(total * 0.72) - Math.round(total * 0.2), discount: 0 });
  });
  return { daily, products, hourly, hourlyProducts, channels, summaries: [] };
}

export const DEMO_STORE = { id: 'demo', name: '가상 복합매장 (데모)', industry: '카페·외식', vacationsSet: true };
