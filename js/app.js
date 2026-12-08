// 화면 흐름 — 로그인/가입 → 자료 올리기 → 설정 → 리포트 요청.
// 모든 정보는 이 브라우저(localStorage)에만 저장한다. 서버로 보내는 것은 없다.

import { loadFiles } from './adapters.js';
import { analyze } from './analysis.js';
import { renderReport } from './report.js';
import { DEFAULT_VACATIONS } from './calendar.js';
import { demoTables, DEMO_STORE } from './demo.js';

// 테스트 계정 공통 비밀번호의 SHA-256 값 (원문은 저장소에 두지 않는다)
const PW_HASH = '2c01c0c91aeb0ccde624289bcfa838df651e602ccbb16d315c8e21dcea5a77b8';
const K = { users: 'aisb.users', session: 'aisb.session', data: (id) => `aisb.data.${id}` };

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const users = () => JSON.parse(localStorage.getItem(K.users) || '[]');
const saveUsers = (u) => localStorage.setItem(K.users, JSON.stringify(u));
const current = () => users().find((u) => u.id === sessionStorage.getItem(K.session)) || null;
const KIND = { daily: '일자별 매출', weekdaySummary: '요일별 매출', hourlySummary: '시간별 매출', products: '상품 판매량', hourlyProducts: '시간별 상품매출', channels: '주문채널', unknown: '알 수 없음', error: '열기 실패' };

async function sha256(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function show(view) {
  for (const v of document.querySelectorAll('[data-view]')) v.hidden = v.dataset.view !== view;
  window.scrollTo(0, 0);
}

function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = bad ? 'toast bad' : 'toast'; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 3500);
}

// ── 가입 ─────────────────────────────────────────────
function nextId() {
  const n = users().map((u) => +(/^test(\d+)$/.exec(u.id)?.[1] || 0)).reduce((a, b) => Math.max(a, b), 0) + 1;
  return `test${String(n).padStart(2, '0')}`;
}

function softCheck(f) {
  // 형식이 틀려도 가입은 된다. 대신 '확인 필요'로 표시만 한다.
  const flags = [];
  if (!f.name.trim()) flags.push('매장명');
  if (!f.industry.trim()) flags.push('업종');
  if (!f.address.trim()) flags.push('주소');
  if (!/^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(f.phone.replace(/\s/g, ''))) flags.push('연락처');
  return flags;
}

$('#signup-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const f = Object.fromEntries(['name', 'industry', 'address', 'phone'].map((k) => [k, String(fd.get(k) || '')]));
  if (!fd.get('consent')) { toast('개인정보 수집·이용 동의에 체크해 주세요.', true); return; }
  const id = nextId();
  const u = { id, ...f, check: softCheck(f), consentAt: new Date().toISOString(), createdAt: new Date().toISOString(),
    settings: { vacations: DEFAULT_VACATIONS, useVacation: true, extraHolidays: [], removedHolidays: [] } };
  saveUsers([...users(), u]);
  e.target.reset();
  $('#issued').innerHTML = `<b>${id}</b> 아이디가 만들어졌습니다. 비밀번호는 안내받은 <b>테스트 공통 비밀번호</b>입니다.${u.check.length ? `<br><small>확인 필요: ${u.check.join(', ')} — 나중에 고쳐도 됩니다.</small>` : ''}`;
  $('#issued').hidden = false;
  $('#login-form [name=id]').value = id;
  $('#login-form').scrollIntoView({ behavior: 'smooth', block: 'start' });   // 휴대폰에서는 로그인 칸이 위에 있다
  $('#login-form [name=pw]').focus({ preventScroll: true });
  toast(`${id} 아이디가 만들어졌습니다. 이제 로그인하세요.`);
});

// ── 로그인 ───────────────────────────────────────────
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const id = String(fd.get('id') || '').trim().toLowerCase();
  const ok = (await sha256(String(fd.get('pw') || ''))) === PW_HASH;
  if (!ok) { toast('비밀번호가 맞지 않습니다.', true); return; }
  if (!users().some((u) => u.id === id)) { toast('이 브라우저에 가입된 아이디가 아닙니다. 먼저 가입해 주세요.', true); return; }
  sessionStorage.setItem(K.session, id);
  e.target.reset();
  openHome();
});

$('#logout').addEventListener('click', () => { sessionStorage.removeItem(K.session); show('login'); });

// ── 홈: 자료 · 설정 · 리포트 ─────────────────────────
function loadData(id) { try { return JSON.parse(localStorage.getItem(K.data(id)) || 'null'); } catch { return null; } }
function saveData(id, d) {
  try { localStorage.setItem(K.data(id), JSON.stringify(d)); return true; }
  catch { toast('브라우저 저장 공간이 부족합니다. 이번 화면에서는 쓸 수 있지만 다음에 다시 올려야 합니다.', true); return false; }
}

let session = { tables: null, checks: [], fileInfo: [] };

function openHome() {
  const u = current();
  if (!u) { show('login'); return; }
  $('#who').textContent = `${u.name || '이름 없는 매장'} · ${u.id}`;
  $('#store-info').innerHTML = `<b>${esc(u.name || '(매장명 없음)')}</b> · ${esc(u.industry || '업종 미입력')} · ${esc(u.address || '주소 미입력')}${u.check?.length ? ` <span class="tag warn">확인 필요: ${esc(u.check.join(', '))}</span>` : ''}`;
  const saved = loadData(u.id);
  session = saved || { tables: null, checks: [], fileInfo: [] };
  renderFiles();
  renderSettings(u);
  show('home');
}

function renderFiles() {
  const { tables, checks, fileInfo } = session;
  const box = $('#files');
  if (!tables) { box.innerHTML = '<p class="muted">아직 올린 자료가 없습니다.</p>'; $('#request').disabled = true; return; }
  const months = [...new Set(tables.daily.map((d) => d.date.slice(0, 7)))];
  const bad = checks.filter((c) => !c.ok);
  box.innerHTML = `
    <div class="filestat">
      <div><b>${tables.daily.length}</b>일치 일별 매출 <small>${months.map((m) => +m.slice(5) + '월').join(' · ')}</small></div>
      <div><b>${new Set(tables.products.map((p) => p.product)).size}</b>개 상품</div>
      <div><b>${fileInfo.length}</b>개 파일</div>
      <div class="${bad.length ? 'warn' : 'ok'}">${checks.length ? `검산 <b>${checks.length - bad.length}/${checks.length}</b> 일치` : '검산 항목 없음'}</div>
    </div>
    <details ${bad.length ? 'open' : ''}><summary>파일별 결과 보기</summary>
      <ul class="filelist">${fileInfo.map((f) => `<li><span class="tag ${f.note ? 'warn' : ''}">${KIND[f.kind] || f.kind}</span> ${esc(f.name)}${f.note ? ` — <em>${esc(f.note)}</em>` : ''}</li>`).join('')}</ul>
      ${bad.length ? `<p class="warn">확인 필요: ${bad.map((c) => esc(c.msg)).join(' / ')}</p>` : ''}
    </details>`;
  $('#request').disabled = tables.daily.length < 28;
  if (tables.daily.length < 28) box.insertAdjacentHTML('beforeend', '<p class="warn">일별 매출이 28일 이상 있어야 리포트를 만들 수 있습니다.</p>');
}

async function handleFiles(list) {
  const files = [];
  for (const f of list) {
    if (!/\.(xlsx|csv)$/i.test(f.name)) { toast(`${f.name}: .xlsx 또는 .csv 파일만 읽습니다.`, true); continue; }
    files.push({ name: f.name, data: /\.csv$/i.test(f.name) ? await f.text() : await f.arrayBuffer() });
  }
  if (!files.length) return;
  $('#files').innerHTML = '<p class="muted">읽는 중…</p>';
  const res = await loadFiles(files);
  session = res;
  saveData(current().id, res);
  renderFiles();
  toast(`${files.length}개 파일을 읽었습니다.`);
}

const drop = $('#drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handleFiles(e.dataTransfer.files); });
$('#file-input').addEventListener('change', (e) => { handleFiles(e.target.files); e.target.value = ''; });
$('#clear-data').addEventListener('click', () => {
  if (!confirm('이 브라우저에 저장된 매출 자료를 지울까요? (가입 정보는 남습니다)')) return;
  localStorage.removeItem(K.data(current().id)); session = { tables: null, checks: [], fileInfo: [] }; renderFiles();
});

// 설정: 방학·공휴일
function renderSettings(u) {
  const s = u.settings || {};
  const v = s.vacations || DEFAULT_VACATIONS;
  $('#use-vac').checked = s.useVacation !== false;
  $('#vac-rows').innerHTML = v.map((x, i) => `<div class="vac"><input name="vn${i}" value="${esc(x.name)}" aria-label="이름"><input name="vf${i}" value="${esc(x.from)}" placeholder="MM-DD" aria-label="시작"> ~ <input name="vt${i}" value="${esc(x.to)}" placeholder="MM-DD" aria-label="끝"></div>`).join('');
  $('#extra-hol').value = (s.extraHolidays || []).map((h) => `${h.date} ${h.name || ''}`.trim()).join('\n');
  $('#removed-hol').value = (s.removedHolidays || []).join('\n');
}

$('#settings-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const all = users(); const u = all.find((x) => x.id === current().id);
  const vacations = [];
  for (let i = 0; fd.has(`vn${i}`); i++) {
    const from = String(fd.get(`vf${i}`)).trim(), to = String(fd.get(`vt${i}`)).trim();
    if (/^\d{2}-\d{2}$/.test(from) && /^\d{2}-\d{2}$/.test(to)) vacations.push({ name: String(fd.get(`vn${i}`)).trim() || '방학', from, to });
  }
  const extra = String(fd.get('extra') || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [date, ...n] = l.split(/\s+/); return { date, name: n.join(' ') || '추가 휴일' }; }).filter((h) => /^\d{4}-\d{2}-\d{2}$/.test(h.date));
  const removed = String(fd.get('removed') || '').split('\n').map((l) => l.trim()).filter((l) => /^\d{4}-\d{2}-\d{2}$/.test(l));
  u.settings = { vacations, useVacation: fd.has('useVac'), extraHolidays: extra, removedHolidays: removed, vacationsSet: true };
  saveUsers(all);
  toast('설정을 저장했습니다.');
});

// ── 리포트 요청 ──────────────────────────────────────
function openReport(tables, store, checks, fileInfo, settings) {
  const res = analyze(tables, settings);
  if (res.error) { toast(res.error, true); return; }
  $('#report-slot').innerHTML = renderReport(res, { store, checks, fileInfo });
  show('report');
}

$('#request').addEventListener('click', () => {
  const u = current();
  const btn = $('#request');
  btn.disabled = true; btn.textContent = '클과장이 리포트를 만드는 중…';
  setTimeout(() => {
    try { openReport(session.tables, { ...u, vacationsSet: u.settings?.vacationsSet }, session.checks, session.fileInfo, u.settings); }
    catch (err) { console.error(err); toast('리포트를 만들지 못했습니다: ' + err.message, true); }
    btn.disabled = false; btn.textContent = '리포트 요청';
  }, 30);
});

$('#demo').addEventListener('click', () => openReport(demoTables(), DEMO_STORE, [], [], {}));
$('#back').addEventListener('click', () => (current() ? openHome() : show('login')));
$('#print').addEventListener('click', () => window.print());

// 시작
if (current()) openHome(); else show('login');
