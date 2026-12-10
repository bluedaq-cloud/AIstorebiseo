// 통계 계산 — 최소제곱 회귀, t분포, 오차율. 외부 라이브러리 없음.

function invert(A) {
  const n = A.length;
  const M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const v = M[c][c];
    for (let j = 0; j < 2 * n; j++) M[c][j] /= v;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map((r) => r.slice(n));
}

// 로그감마, 정규화 불완전 베타 → t분포
function lgamma(x) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const c of g) ser += c / ++y;
  return -tmp + Math.log(2.5066282746310005 * ser / x);
}
function betacf(a, b, x) {
  const MAXIT = 200, EPS = 3e-14, FPMIN = 1e-300;
  let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
function ibeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}
// 양측 p값
export function tPValue(t, df) { return ibeta(df / (df + t * t), df / 2, 0.5); }
// 양측 95% 임계값
export function tCrit(df, alpha = 0.05) {
  let lo = 0, hi = 50;
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (tPValue(mid, df) > alpha) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
export function fPValue(F, d1, d2) { return ibeta(d2 / (d2 + d1 * F), d2 / 2, d1 / 2); }

// 보조 회귀용: 계수와 R²만
function olsCore(X, y) {
  const n = y.length, Z = X.map((r) => [1, ...r]), p = Z[0].length;
  const XtX = Array.from({ length: p }, () => Array(p).fill(0)), Xty = Array(p).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) { Xty[a] += Z[i][a] * y[i]; for (let b = 0; b < p; b++) XtX[a][b] += Z[i][a] * Z[i][b]; }
  const inv = invert(XtX);
  if (!inv) return null;
  const beta = inv.map((r) => r.reduce((s, v, j) => s + v * Xty[j], 0));
  const mean = y.reduce((s, v) => s + v, 0) / n;
  let sse = 0, sst = 0;
  for (let i = 0; i < n; i++) { const f = Z[i].reduce((s, v, j) => s + v * beta[j], 0); sse += (y[i] - f) ** 2; sst += (y[i] - mean) ** 2; }
  return { beta, r2: sst ? 1 - sse / sst : 0 };
}

// 최소제곱 회귀. X: 설명변수 행렬(상수 열 없이), names: 변수 이름
export function ols(X, y, names) {
  const n = y.length, k = names.length;
  const Z = X.map((r) => [1, ...r]);
  const p = k + 1;
  const XtX = Array.from({ length: p }, () => Array(p).fill(0));
  const Xty = Array(p).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) {
    Xty[a] += Z[i][a] * y[i];
    for (let b = 0; b < p; b++) XtX[a][b] += Z[i][a] * Z[i][b];
  }
  const inv = invert(XtX);
  if (!inv) return null;
  const beta = inv.map((r) => r.reduce((s, v, j) => s + v * Xty[j], 0));
  const fitted = Z.map((r) => r.reduce((s, v, j) => s + v * beta[j], 0));
  const resid = y.map((v, i) => v - fitted[i]);
  const mean = y.reduce((s, v) => s + v, 0) / n;
  const sst = y.reduce((s, v) => s + (v - mean) ** 2, 0);
  const sse = resid.reduce((s, v) => s + v * v, 0);
  const df = n - p;
  const s2 = sse / df;
  const tc = tCrit(df);
  const coefs = beta.map((b, j) => {
    const se = Math.sqrt(s2 * inv[j][j]);
    const t = b / se;
    return { name: j === 0 ? '상수' : names[j - 1], b, se, t, p: tPValue(Math.abs(t), df), lo: b - tc * se, hi: b + tc * se };
  });
  const r2 = 1 - sse / sst;
  const adj = 1 - (1 - r2) * (n - 1) / df;
  const F = ((sst - sse) / k) / s2;
  let dwNum = 0;
  for (let i = 1; i < n; i++) dwNum += (resid[i] - resid[i - 1]) ** 2;
  // 잔차 자기상관 점검 (행이 날짜 순서라고 본다)
  // ① Breusch-Godfrey(1차): 잔차를 설명변수 + 전날 잔차로 회귀, LM = n·R² ~ χ²(1)
  let bg = null;
  {
    const auxX = Z.map((r, i) => [...r.slice(1), i ? resid[i - 1] : 0]);
    const aux = olsCore(auxX, resid);
    if (aux) { const lm = n * aux.r2; bg = { lm, p: fPValue(lm, 1, 1e7), rho: aux.beta[aux.beta.length - 1] }; }
  }
  // ② Newey-West(HAC) 표준오차: 이웃한 날 잔차가 이어져도 쓸 수 있는 표준오차. 시차 L = ⌊4(n/100)^(2/9)⌋
  const L = Math.max(1, Math.floor(4 * (n / 100) ** (2 / 9)));
  const Sm = Array.from({ length: p }, () => Array(p).fill(0));
  for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Sm[a][b] += resid[i] ** 2 * Z[i][a] * Z[i][b];
  for (let l = 1; l <= L; l++) {
    const w = 1 - l / (L + 1);
    for (let i = l; i < n; i++) {
      const ee = w * resid[i] * resid[i - l];
      for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Sm[a][b] += ee * (Z[i][a] * Z[i - l][b] + Z[i - l][a] * Z[i][b]);
    }
  }
  const V = inv.map((r) => Sm[0].map((_, j) => r.reduce((s, v, m) => s + v * Sm[m].reduce((t, u, q) => t + u * inv[q][j], 0), 0)));
  const hac = { lag: L, coefs: beta.map((b, j) => { const se = Math.sqrt(Math.max(0, V[j][j]) * n / df); const t = b / se; return { name: coefs[j].name, se, t, p: tPValue(Math.abs(t), df) }; }) };

  // 잔차 정규성(Jarque-Bera, χ²(2)) · 등분산(Breusch-Pagan Koenker형: 잔차²를 설명변수로 회귀, n·R² ~ χ²(k))
  const em = resid.reduce((a, v) => a + v, 0) / n;
  const m2 = resid.reduce((a, v) => a + (v - em) ** 2, 0) / n, m3 = resid.reduce((a, v) => a + (v - em) ** 3, 0) / n, m4 = resid.reduce((a, v) => a + (v - em) ** 4, 0) / n;
  const skew = m3 / m2 ** 1.5, kurt = m4 / m2 ** 2, jbS = n / 6 * (skew ** 2 + (kurt - 3) ** 2 / 4);
  const jb = { stat: jbS, p: Math.exp(-jbS / 2), skew, kurt };
  const bpAux = olsCore(X, resid.map((v) => v * v));
  const bp = bpAux ? { stat: n * bpAux.r2, p: fPValue(n * bpAux.r2 / k, k, 1e7) } : null;

  return { n, k, df, coefs, beta, r2, adjR2: adj, sst, sse, ssr: sst - sse, F, Fp: fPValue(F, k, df), dw: dwNum / sse, resid, fitted, bg, hac, jb, bp,
    smear: resid.reduce((s, e) => s + Math.exp(e), 0) / n,
    predict: (row) => beta[0] + row.reduce((s, v, j) => s + v * beta[j + 1], 0) };
}

export function mape(actual, pred) {
  let s = 0, n = 0;
  for (let i = 0; i < actual.length; i++) if (actual[i] > 0) { s += Math.abs(pred[i] - actual[i]) / actual[i]; n++; }
  return n ? s / n : NaN;
}

export function pearson(a, b) {
  const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return sab / Math.sqrt(saa * sbb);
}
