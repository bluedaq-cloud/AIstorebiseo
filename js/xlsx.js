// 엑셀(.xlsx) 읽기 — 외부 라이브러리 없이 브라우저 안에서만 처리한다.
// .xlsx는 zip 안의 XML 파일 묶음이다. zip은 DecompressionStream('deflate-raw')로 푼다.
// 브라우저와 Node(18+) 양쪽에서 같은 코드가 돈다.

const td = new TextDecoder('utf-8');

async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// zip 중앙 디렉터리를 읽어 { 이름: 내용(Uint8Array) } 를 돌려준다 (필요한 파일만 푼다).
async function unzip(buf, wanted) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('엑셀(zip) 형식이 아닙니다');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = {};
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!wanted(name)) continue;
    const lNameLen = dv.getUint16(local + 26, true);
    const lExtraLen = dv.getUint16(local + 28, true);
    const start = local + 30 + lNameLen + lExtraLen;
    const data = u8.subarray(start, start + csize);
    out[name] = method === 0 ? data : await inflateRaw(data);
  }
  return out;
}

function unescapeXml(s) {
  return s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (m, e) => {
    if (e === 'lt') return '<';
    if (e === 'gt') return '>';
    if (e === 'amp') return '&';
    if (e === 'quot') return '"';
    if (e === 'apos') return "'";
    if (e[1] === 'x') return String.fromCodePoint(parseInt(e.slice(2), 16));
    return String.fromCodePoint(parseInt(e.slice(1), 10));
  });
}

function textOf(xml) {
  // <t>..</t> 들을 이어 붙인다 (서식이 섞인 문자열 포함). 발음표기(<rPh>)는 뺀다.
  const noPh = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let s = '';
  for (const m of noPh.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) s += m[1];
  for (const m of noPh.matchAll(/<t\b[^>]*\/>/g)) void m;
  return unescapeXml(s);
}

function colIndex(ref) {
  const letters = /^[A-Z]+/.exec(ref)[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// 첫 번째 시트를 2차원 배열(문자열)로 돌려준다.
export async function readXlsx(buf) {
  const files = await unzip(buf, (n) =>
    n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' ||
    n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = [];
  if (files['xl/sharedStrings.xml']) {
    const x = td.decode(files['xl/sharedStrings.xml']);
    for (const m of x.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));
  }
  // 첫 시트 경로 찾기
  let sheetPath = null;
  if (files['xl/workbook.xml'] && files['xl/_rels/workbook.xml.rels']) {
    const wb = td.decode(files['xl/workbook.xml']);
    const rels = td.decode(files['xl/_rels/workbook.xml.rels']);
    const first = /<sheet\b[^>]*r:id="([^"]+)"/.exec(wb);
    if (first) {
      const rel = new RegExp(`<Relationship\\b[^>]*Id="${first[1]}"[^>]*Target="([^"]+)"`).exec(rels)
        || new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${first[1]}"`).exec(rels);
      if (rel) {
        let t = rel[1].replace(/^\//, '');
        if (!t.startsWith('xl/')) t = 'xl/' + t;
        sheetPath = t;
      }
    }
  }
  if (!sheetPath || !files[sheetPath]) sheetPath = Object.keys(files).filter((k) => k.startsWith('xl/worksheets/')).sort()[0];
  if (!sheetPath) throw new Error('시트를 찾지 못했습니다');
  const xml = td.decode(files[sheetPath]);
  const rows = [];
  for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const inner = cm[2] || '';
      const r = /\br="([A-Z]+\d+)"/.exec(attrs);
      const t = /\bt="([^"]+)"/.exec(attrs);
      let val = '';
      if (t && t[1] === 'inlineStr') val = textOf(inner);
      else {
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner);
        if (v) val = t && t[1] === 's' ? (shared[+v[1]] ?? '') : unescapeXml(v[1]);
      }
      const idx = r ? colIndex(r[1]) : cells.length;
      cells[idx] = val;
    }
    for (let i = 0; i < cells.length; i++) if (cells[i] === undefined) cells[i] = '';
    if (cells.some((c) => String(c).trim() !== '')) rows.push(cells);
  }
  return rows;
}

// CSV 읽기 (최소 양식용). 쉼표 구분, 따옴표 지원.
export function readCsv(text) {
  const rows = [];
  let row = [], cur = '', q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}
