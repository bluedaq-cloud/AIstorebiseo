// 달력 — 예측의 핵심 변수(휴일·방학)를 정한다.
// 공휴일 표는 기본값이다. 화면에서 점주가 더하거나 뺄 수 있다(설정에 저장).
// special: 명절처럼 효과가 유난히 큰 날 (예측 때 평일 공휴일 배수를 과대평가하지 않으려고 표시)

export const HOLIDAYS = {
  2025: [
    ['2025-01-01', '신정'], ['2025-01-27', '임시공휴일'], ['2025-01-28', '설날 연휴', 1], ['2025-01-29', '설날', 1], ['2025-01-30', '설날 연휴', 1],
    ['2025-03-01', '삼일절'], ['2025-03-03', '대체공휴일(삼일절)'], ['2025-05-05', '어린이날·부처님오신날'], ['2025-05-06', '대체공휴일'],
    ['2025-06-03', '대통령 선거일'], ['2025-06-06', '현충일'], ['2025-08-15', '광복절'], ['2025-10-03', '개천절'],
    ['2025-10-05', '추석 연휴', 1], ['2025-10-06', '추석', 1], ['2025-10-07', '추석 연휴', 1], ['2025-10-08', '대체공휴일(추석)', 1],
    ['2025-10-09', '한글날'], ['2025-12-25', '성탄절'],
  ],
  2026: [
    ['2026-01-01', '신정'], ['2026-02-16', '설날 연휴', 1], ['2026-02-17', '설날', 1], ['2026-02-18', '설날 연휴', 1],
    ['2026-03-01', '삼일절'], ['2026-03-02', '대체공휴일(삼일절)'], ['2026-05-01', '노동절'], ['2026-05-05', '어린이날'],
    ['2026-05-24', '부처님오신날'], ['2026-05-25', '대체공휴일(부처님오신날)'], ['2026-06-03', '전국동시지방선거'],
    ['2026-06-06', '현충일'], ['2026-07-17', '제헌절'], ['2026-08-15', '광복절'], ['2026-08-17', '대체공휴일(광복절)'],
    ['2026-09-24', '추석 연휴', 1], ['2026-09-25', '추석', 1], ['2026-09-26', '추석 연휴', 1],
    ['2026-10-03', '개천절'], ['2026-10-05', '대체공휴일(개천절)'], ['2026-10-09', '한글날'], ['2026-12-25', '성탄절'],
  ],
  // 2027은 추정값 — 정부 발표 후 확인 필요
  2027: [
    ['2027-01-01', '신정'], ['2027-02-06', '설날 연휴', 1], ['2027-02-07', '설날', 1], ['2027-02-08', '설날 연휴', 1], ['2027-02-09', '대체공휴일(설날)', 1],
    ['2027-03-01', '삼일절'], ['2027-05-01', '노동절'], ['2027-05-05', '어린이날'], ['2027-05-13', '부처님오신날'],
    ['2027-06-06', '현충일'], ['2027-07-17', '제헌절'], ['2027-08-15', '광복절'], ['2027-08-16', '대체공휴일(광복절)'],
    ['2027-09-14', '추석 연휴', 1], ['2027-09-15', '추석', 1], ['2027-09-16', '추석 연휴', 1],
    ['2027-10-03', '개천절'], ['2027-10-04', '대체공휴일(개천절)'], ['2027-10-09', '한글날'], ['2027-10-11', '대체공휴일(한글날)'],
    ['2027-12-25', '성탄절'], ['2027-12-27', '대체공휴일(성탄절)'],
  ],
};

export const DEFAULT_VACATIONS = [
  // 매년 반복: 겨울방학(전년 12/24 ~ 3/2), 여름방학(7/22 ~ 8/20) — 지역·학교마다 다르므로 점주가 고친다
  { name: '겨울방학', from: '12-24', to: '03-02' },
  { name: '여름방학', from: '07-22', to: '08-20' },
];

export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function toDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
export function fmt(d) { return d.toISOString().slice(0, 10); }
export function addDays(s, n) { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return fmt(d); }
export function dow(s) { return toDate(s).getUTCDay(); }
export function daysInMonth(ym) { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export function nextMonth(ym, n = 1) { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); }

// 설정(추가/제외 공휴일, 방학)을 합쳐 달력 객체를 만든다.
export function makeCalendar(settings = {}) {
  const map = new Map();
  for (const list of Object.values(HOLIDAYS)) for (const [d, name, sp] of list) map.set(d, { name, special: !!sp });
  for (const h of settings.extraHolidays || []) map.set(h.date, { name: h.name || '추가 휴일', special: !!h.special });
  for (const d of settings.removedHolidays || []) map.delete(d);
  const vacations = settings.vacations || DEFAULT_VACATIONS;
  const useVacation = settings.useVacation !== false;

  function isVacation(s) {
    if (!useVacation) return false;
    const md = s.slice(5);
    return vacations.some((v) => (v.from <= v.to ? md >= v.from && md <= v.to : md >= v.from || md <= v.to));
  }
  return {
    holiday: (s) => map.get(s) || null,
    isPublicHoliday: (s) => map.has(s),
    isWeekend: (s) => { const w = dow(s); return w === 0 || w === 6; },
    isRestDay: (s) => { const w = dow(s); return w === 0 || w === 6 || map.has(s); },
    isVacation,
    vacations, useVacation,
    holidaysBetween: (a, b) => [...map.entries()].filter(([d]) => d >= a && d <= b).sort(([x], [y]) => x.localeCompare(y)).map(([date, v]) => ({ date, ...v })),
  };
}
