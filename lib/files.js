/* 화면 파일 꺼내 주기: 개발 중에는 폴더에서, exe로 묶였을 때는 exe 안에서 읽음 */
const fs = require('fs');
const path = require('path');

let sea = null;
try { const s = require('node:sea'); if (s.isSea()) sea = s; } catch (_) {}
const ROOT = path.join(__dirname, '..');

/* 웹 주소 → 묶음 안의 이름 (exe를 만들 때 scripts/build-exe.js 가 같은 이름으로 넣음) */
const keyFor = url => {
  let p; try { p = decodeURIComponent(url.split('?')[0]); } catch (_) { return null; }
  // Windows는 \도 폴더 구분자라서 /..%5c.. 로 위 폴더(진행 기록 등)를 읽을 수 있었음 → \ · : 가 든 주소는 거부
  if (/[\0\\:]/.test(p) || p.split('/').includes('..')) return null;
  if (p === '/' || p === '') return 'public/index.html';
  if (p === '/rules.js') return 'lib/rules.js';
  if (p.startsWith('/fonts/')) return 'fonts/' + p.slice(7);
  return 'public/' + p.replace(/^\/+/, '');
};
const diskPath = key => {
  const base = key.startsWith('fonts/') ? path.join(ROOT, 'node_modules', '@fontsource') : path.join(ROOT, key.split('/')[0]);
  const full = path.resolve(base, key.startsWith('fonts/') ? key.slice(6) : key.split('/').slice(1).join('/'));
  if (!full.startsWith(base + path.sep)) throw new Error('outside'); // 화면 파일 폴더 밖은 읽지 않음
  return full;
};

const cache = new Map();
const read = key => {
  if (cache.has(key)) return cache.get(key);
  let buf = null;
  try { buf = sea ? Buffer.from(sea.getRawAsset(key)) : fs.readFileSync(diskPath(key)); } catch (_) { buf = null; }
  if (sea && buf) cache.set(key, buf); // exe 안의 파일은 바뀌지 않으니 기억해 둠 (없는 주소까지 기억하면 아무 주소나 계속 보내는 요청에 메모리가 늘어남)
  return buf;
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const send = (res, key) => {
  const buf = key && read(key); if (!buf) return false;
  res.setHeader('Content-Type', TYPES[path.extname(key)] || 'application/octet-stream');
  res.setHeader('Cache-Control', key.startsWith('fonts/') ? 'public, max-age=604800' : 'no-cache');
  res.end(buf); return true;
};

module.exports = { isSea: !!sea, keyFor, send, rawAsset: k => (sea ? sea.getRawAsset(k) : null) };
