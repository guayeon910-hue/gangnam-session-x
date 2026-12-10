/* 강남세션 X 대회 서버: 노트북에서 실행, 휴대폰은 같은 Wi-Fi로 접속 */
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const QRCode = require('qrcode');
const ExcelJS = require('exceljs');
const R = require('./lib/rules');
const F = require('./lib/files');
const Tunnel = require('./lib/tunnel');
const netCheck = require('./lib/netcheck');
let TUN = null; // 인터넷 주소 (Cloudflare 터널)

let PORT = +process.env.PORT || 3300;
/* 진행 기록 폴더: exe로 실행하면 exe 옆 「강남세션X-데이터」, 거기에 못 쓰면 사용자 폴더 */
const pickData = () => {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  if (!F.isSea) return path.join(__dirname, 'data');
  const tries = [path.join(path.dirname(process.execPath), '강남세션X-데이터'), path.join(process.env.LOCALAPPDATA || os.homedir(), '강남세션X-데이터')];
  for (const d of tries) { try { fs.mkdirSync(d, { recursive: true }); const t = path.join(d, '.write-test'); fs.writeFileSync(t, '1'); fs.unlinkSync(t); return d; } catch (_) {} }
  return tries[1];
};
const DATA = pickData();
if (F.isSea) process.title = '강남세션 X 대회 서버 · 이 창을 닫으면 꺼집니다';
const FILE = path.join(DATA, 'state.json');
const TNAMES = ['사당 불도저', '월수 야간반', '역삼 회오리', '헤드스핀 연구소', '강남 바닥청소', '풋워크 공장', '프리즈 동호회', '논현 번개', '선릉 스윕', '교대 백락', '양재 에어트랙', '신논현 크루', '서초 무한루프', '삼성 체어맨', '도곡 브레이커스', '청담 플로어'];

/* ---------- 상태 ---------- */
const defaults = () => ({
  cap: 48, extra: 'four', scoreMin: 0, scoreMax: 100, scoreStep: 1, rehearsal: false, host: null,
  net: 'internet', // internet: 인터넷 주소(데이터·아무 와이파이) · wifi: 같은 와이파이 주소만
});
const code4 = () => String(crypto.randomInt(1000, 10000));
const newCodes = () => { const a = code4(); let b = code4(); while (b === a) b = code4(); return [a, b]; }; // 설치마다 다른 저지 코드
const freshJudges = (old) => (old || newCodes().map((code, i) => ({ name: ['마리오', '파도'][i], code })))
  .map(j => ({ name: j.name, code: j.code, title: j.title || '', line: j.line || '', img: j.img || null, keys: j.keys || [], scores: {}, order: [], tieOk: [], submitted: false, ranks: null }));
/* 마지막 화면 (캐스트·단체사진·뒤풀이): 현장에서 관제가 채움 */
const defEnd = () => ({ cast: '호스트: ', photo: '단체사진 찍어요! 모두 무대 앞으로 모여 주세요', party: { on: false, name: '', time: '', addr: '', link: '' } });
const fresh = (keep) => ({
  v: 0, phase: 0, nextId: 0,
  settings: keep ? keep.settings : defaults(),
  roster: keep ? keep.roster.map(r => ({ ...r, ab: false })) : [],
  pre: keep ? !!keep.pre : false, // 전날 저지·번호 미리 배정 (명단에 grp·no·ht)
  show: null, end: keep && keep.end ? keep.end : defEnd(), // 프로젝터 특별 화면: null | 'judge'(저지쇼) | 'end'(마지막 화면)
  people: [], judges: freshJudges(keep && keep.judges),
  teams: [], slots: [], dm: null, res: [], lastNew: null, flash: null,
  recover: [], // 다른 브라우저로 다시 들어온 참가자의 내 화면 되찾기 요청 (관제가 승인)
});
let S;
/* 진행 기록 불러오기. state.json이 깨졌으면(전원이 갑자기 꺼지는 등) 그 파일을 따로 남겨 두고
   가장 최근의 성한 기록(.tmp · 자동 백업)으로 이어 감. 그냥 새로 시작하면 다음 저장 때 기록이 덮여 사라짐 */
const readState = f => { const s = JSON.parse(fs.readFileSync(f, 'utf8')); if (!s || !Array.isArray(s.people) || !Array.isArray(s.judges)) throw new Error('형식이 다름'); return s; };
const loadState = () => {
  if (!fs.existsSync(FILE)) return null;
  try { return readState(FILE); } catch (e) {
    const keep = path.join(DATA, `state-깨짐-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    try { fs.copyFileSync(FILE, keep); } catch (_) {}
    console.error(`\n  ※ 진행 기록(state.json)이 깨져 있습니다: ${e.message}\n     깨진 파일은 ${path.basename(keep)} 로 남겨 두었습니다.`);
    let list = [];
    try { list = fs.readdirSync(DATA).filter(n => n === 'state.json.tmp' || n === 'state.bak.json' || /^backup-.*\.json$/.test(n)).map(n => path.join(DATA, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs); } catch (_) {}
    for (const f of list) { try { const s = readState(f); console.error(`     가장 최근의 성한 기록 ${path.basename(f)} 으로 이어 갑니다.\n`); return s; } catch (_) {} }
    console.error('     이어 갈 성한 기록이 없어 처음 상태로 시작합니다.\n');
    return null;
  }
};
try {
  S = loadState();
  if (S) { S.settings = { ...defaults(), ...S.settings }; S.recover = S.recover || []; S.pre = !!S.pre; S.show = S.show || null; S.end = { ...defEnd(), ...(S.end || {}) }; S.judges.forEach(j => { j.title = j.title || ''; j.line = j.line || ''; j.img = j.img || null; j.keys = j.keys || []; }); console.log(`저장된 상태 불러옴 (${R.PHASES[S.phase]}, ${S.people.length}명)`); }
} catch (_) { S = null; }
if (!S) S = fresh();

/* 저장은 요청과 분리: 실패해도 진행은 계속되고 잠시 뒤 다시 시도
   (Windows에서 백신·검색 색인이 파일을 잡고 있으면 rename이 가끔 막힘) */
let saveT = null, lastBak = 0;
const writeNow = () => {
  saveT = null;
  const json = JSON.stringify(S);
  try {
    fs.mkdirSync(DATA, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, json);
    try { fs.renameSync(tmp, FILE); } catch (_) { fs.writeFileSync(FILE, json); }
    if (Date.now() - lastBak > 120000) { lastBak = Date.now(); try { fs.writeFileSync(path.join(DATA, 'state.bak.json'), json); } catch (_) {} } // 2분마다 한 벌 더 (기록이 깨져도 길어야 2분 전으로)
  } catch (e) { console.error('저장 실패, 1초 뒤 다시 시도:', e.message); saveT = setTimeout(writeNow, 1000); }
};
const save = () => { if (!saveT) saveT = setTimeout(writeNow, 150); };
const flush = () => { if (saveT) { clearTimeout(saveT); writeNow(); } };
process.on('SIGINT', () => { flush(); process.exit(0); });
process.on('SIGTERM', () => { flush(); process.exit(0); });
// 검은 창의 X 버튼(SIGHUP)·Ctrl+Break: 마지막 변경까지 저장하고 종료
for (const sig of ['SIGHUP', 'SIGBREAK']) try { process.on(sig, () => { flush(); process.exit(0); }); } catch (_) {}
/* 예상 못 한 오류 하나로 대회 중 서버가 꺼지지 않게: 기록만 남기고 계속 */
process.on('uncaughtException', e => { console.error('예상 못 한 오류 (서버는 계속 돕니다):', e); try { flush(); } catch (_) {} });
process.on('unhandledRejection', e => { console.error('예상 못 한 오류 (서버는 계속 돕니다):', e); });
const backup = (tag = '') => {
  if (!S.people.length) return;
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(path.join(DATA, `backup-${ts}${tag}.json`), JSON.stringify(S));
};
const backupSafe = tag => { try { backup(tag); } catch (e) { console.error('백업 실패:', e.message); } };

/* ---------- 도우미 ---------- */
class E extends Error {}
const err = m => { throw new E(m); };
const clean = (v, n = 20) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const norm = v => String(v).replace(/\s/g, '').toLowerCase();
const P = id => S.people.find(p => p.id === id);
const group = ji => S.people.filter(p => p.grp === ji).sort((a, b) => a.no - b.no).map(p => p.id);
/* 미리 배정하지 않았으면 등록 순서대로 두 저지에 번갈아 배정. 미리 배정했으면 인쇄한 번호를 그대로 둠 */
const renumber = () => { if (S.pre) return; const c = [0, 0]; S.people.forEach((p, i) => { p.grp = i % 2; p.no = ++c[p.grp]; delete p.ht; }); };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/* 전날 배정: 명단을 무작위로 두 저지에 나누고 번호를 매김. bal이면 장르마다 두 저지에 고르게 */
const preAssign = bal => {
  if (S.phase !== 0) err('등록 단계에서만 배정할 수 있습니다');
  if (S.people.length) err('이미 등록한 사람이 있습니다. 「처음부터」로 지운 뒤 배정하세요');
  if (S.roster.length < R.MIN_PEOPLE) err('참가자 명단을 먼저 불러오세요');
  if (S.roster.length > R.CHAR_NAMES.length) err(`명단이 캐릭터 수(${R.CHAR_NAMES.length})보다 많습니다`);
  let list = shuffle(S.roster.slice());
  if (bal) { const by = {}; list.forEach(r => { const k = norm(r.g); (by[k] = by[k] || []).push(r); }); list = Object.values(by).sort((a, b) => b.length - a.length).flat(); }
  const G = [[], []], s0 = crypto.randomInt(2);
  list.forEach((r, k) => G[(k + s0) % 2].push(r));
  G.forEach((L, g) => { shuffle(L); const c = Math.ceil(L.length / 2); L.forEach((r, k) => { r.grp = g; r.no = k + 1; r.ht = k < c ? 1 : 2; r.ab = false; }); });
  S.pre = true; S.settings.cap = Math.max(S.settings.cap, S.roster.length);
};
const preClear = () => {
  if (S.phase !== 0) err('등록 단계에서만 바꿀 수 있습니다');
  if (S.people.length) err('이미 등록한 사람이 있어 배정을 취소할 수 없습니다 (인쇄한 번호가 바뀝니다)');
  S.pre = false; S.roster.forEach(r => { delete r.grp; delete r.no; delete r.ht; r.ab = false; }); renumber();
};
/* 미리 배정한 상태에서 명단에 없는 현장 참가자: 사람이 적은 저지 쪽 맨 뒤 번호 */
const walkIn = () => {
  const cnt = [0, 1].map(g => S.roster.filter(r => r.grp === g && !r.ab).length + S.people.filter(p => p.grp === g && p.sv == null).length);
  const g = cnt[0] <= cnt[1] ? 0 : 1;
  const no = Math.max(0, ...S.roster.filter(r => r.grp === g).map(r => r.no), ...S.people.filter(p => p.grp === g).map(p => p.no)) + 1;
  return { grp: g, no, ht: 2 };
};
const rnd = () => Math.random();
const pick = a => a[Math.floor(rnd() * a.length)];
const freeChars = () => R.CHAR_NAMES.map((_, i) => i).filter(i => !S.people.some(p => p.ch === i));
const teamOf = id => S.teams.findIndex(t => t.m.includes(id));
const isLeaderOf = (me, t) => me && t >= 0 && S.teams[t] && S.teams[t].m[0] === me.id;

const hosts = () => {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ name, address: a.address });
  const rank = n => (/wi-?fi|wlan|무선/i.test(n) ? 0 : /vethernet|virtualbox|vmware|hyper-v|wsl|tailscale|zerotier|vpn|bluetooth|loopback/i.test(n) ? 2 : 1); // 가상·VPN 어댑터는 뒤로
  out.sort((a, b) => rank(a.name) - rank(b.name));
  return out;
};
/* QR에 쓰는 주소: 인터넷 주소가 열려 있으면 그것, 아니면 와이파이 주소 */
const baseUrl = () => (S.settings.net === 'internet' && TUN && TUN.T.url && TUN.T.st !== 'off' && TUN.T.st !== 'error' ? TUN.T.url : lanUrl());
const lanUrl = () => {
  const h = hosts(); const host = S.settings.host && h.some(x => x.address === S.settings.host) ? S.settings.host : (h[0] ? h[0].address : 'localhost');
  return `http://${host}:${PORT}`;
};

const enterJudging = () => {
  S.judges.forEach((j, ji) => {
    const ids = group(ji);
    const keep = j.order.filter(id => ids.includes(id));
    j.order = keep.concat(shuffle(ids.filter(id => !keep.includes(id)))); // 같은 점수의 기본 순서는 무작위 (등록 순서가 유리하지 않게). 저지가 ▲▼로 바꿀 수 있음
    Object.keys(j.scores).forEach(k => { if (!ids.includes(+k)) delete j.scores[k]; });
    j.submitted = false; j.ranks = null; j.tieOk = [];
  });
};
const cryptoRnd = () => crypto.randomInt(2 ** 32) / 2 ** 32;
const buildKey = () => JSON.stringify([S.settings.extra, S.judges.map(j => j.ranks)]);
const makeTeams = () => {
  const L = S.lastBuild; delete S.lastBuild;
  if (L && L.key === buildKey()) S.teams = L.teams; // 「이전」으로 왔다가 순위가 그대로면 같은 팀·이름 그대로 (다시 뽑지 않음)
  else {
    S.teams = R.buildTeams(S.judges.map(j => j.ranks), S.settings.extra, cryptoRnd); // 리더마다 B·C에서 무작위 한 명씩
    if (L) S.teams.forEach(t => { const o = L.teams.find(x => x.named && x.m[0] === t.m[0]); if (o && !S.teams.some(x => x.name === o.name)) { t.name = o.name; t.named = true; } }); // 리더가 그대로면 정한 팀 이름 유지
  }
  S.phase = 2;
};
const submitJudge = ji => {
  const j = S.judges[ji];
  const b = R.submitBlock(S, ji, j); if (b) err(b);
  j.ranks = R.judgeSorted(j.scores, j.order); j.submitted = true;
  if (S.judges.every(x => x.submitted)) makeTeams();
};
const startDraw = () => { S.slots = Array(R.bracketSize(S.teams.length)).fill(null); S.dm = null; S.phase = 3; };
const pickMatch = m => {
  const c = R.curPicker(S);
  if (c < 0 || !(m >= 0 && m < S.slots.length / 2) || S.slots[2 * m] != null) err('고를 수 없는 경기입니다');
  if (R.byesLeft(S) > 0) { S.slots[2 * m] = c; S.slots[2 * m + 1] = -1; S.dm = null; S.flash = { m, v: S.v + 1 }; return; }
  S.dm = m;
};
const pickOpp = t => {
  const c = R.curPicker(S);
  if (c < 0 || S.dm == null) err('먼저 경기를 고르세요');
  if (t === c || !(t >= 0 && t < S.teams.length) || R.placed(S, t)) err('고를 수 없는 팀입니다');
  S.slots[2 * S.dm] = c; S.slots[2 * S.dm + 1] = t; S.flash = { m: S.dm, v: S.v + 1 }; S.dm = null;
};

const register = a => {
  /* 같은 휴대폰이 보낸 같은 등록 요청(응답이 끊겨 다시 보낸 것)이면 새로 만들지 않고 그대로 돌려줌 */
  const rid = /^[0-9a-f]{32}$/.test(String(a.rid || '')) ? String(a.rid) : null;
  if (rid) { const ex = S.people.find(p => p.rid === rid); if (ex) return { token: ex.token, id: ex.id }; }
  if (S.phase !== 0) err('등록이 마감되었습니다');
  if (S.people.length >= S.settings.cap) err('정원이 찼습니다');
  const ch = +a.ch;
  if (!(Number.isInteger(ch) && ch >= 0 && ch < R.CHAR_NAMES.length)) err('캐릭터를 고르세요');
  if (S.people.some(p => p.ch === ch)) err('방금 다른 참가자가 선점했습니다. 다른 캐릭터를 고르세요');
  let name, dn, sv = null, gn = '', manual = false;
  if (a.sv != null) {
    const r = S.roster[+a.sv]; if (!r) err('명단에서 찾을 수 없습니다');
    if (r.ab) err('불참으로 처리된 이름입니다. 운영진에게 말해 주세요');
    if (S.people.some(p => p.sv === r.i)) err('이미 등록된 이름입니다');
    name = r.n; sv = r.i; gn = r.g; dn = clean(a.dn) || r.d || r.n;
    if (S.people.some(p => p.dn === dn)) err(clean(a.dn) ? '이미 쓰는 댄서네임입니다' : `「${dn}」 댄서네임을 다른 참가자가 이미 쓰고 있습니다. 운영진에게 말해 주세요`); // 대진표에 같은 이름이 둘이 되지 않게
  } else {
    name = clean(a.name, 12); dn = clean(a.dn); manual = true;
    if (norm(name).length < 2) err('본명을 입력하세요');
    if (!dn) err('댄서네임을 입력하세요');
    if (S.people.some(p => p.dn === dn)) err('이미 쓰는 댄서네임입니다');
    if (S.roster.some(r => r.d === dn && !r.ab && !S.people.some(p => p.sv === r.i))) err('명단에 있는 다른 참가자의 댄서네임입니다. 다른 이름을 쓰세요'); // 나중에 그 사람이 등록할 때 겹치지 않게
  }
  const p = { id: S.nextId++, name, dn, ch, sv, manual, gn, token: crypto.randomBytes(12).toString('hex'), at: Date.now(), ...(rid ? { rid } : {}) };
  if (S.pre) { const r = sv != null ? S.roster[sv] : null; Object.assign(p, r && r.grp != null ? { grp: r.grp, no: r.no, ht: r.ht } : walkIn()); }
  S.people.push(p); renumber(); S.lastNew = p.id;
  return { token: p.token, id: p.id };
};

const setRoster = rows => {
  if (S.phase !== 0) err('등록 단계에서만 명단을 바꿀 수 있습니다');
  if (!Array.isArray(rows)) err('명단 형식이 맞지 않습니다');
  S.roster = rows.map((r, i) => ({ i, n: clean(r.n, 30), d: /^(없음|\.|-|)$/.test(clean(r.d)) ? '' : clean(r.d, 30), g: clean(r.g, 20) })).filter(r => r.n);
  S.roster.forEach((r, i) => { r.i = i; });
  /* 이미 등록한 사람을 새 명단에 다시 연결: 본명+댄서네임이 같은 줄 먼저, 없으면 본명만 같은 줄 (이미 다른 사람에게 연결된 줄은 건너뜀 → 동명이인이 한 줄에 겹치지 않게).
     새 명단에서 빠진 사람은 「명단 미확인」으로 */
  const taken = new Set(), linked = S.people.filter(p => p.sv != null);
  const link = (p, ok) => { const r = S.roster.find(x => !taken.has(x.i) && norm(x.n) === norm(p.name) && ok(x)); if (r) { taken.add(r.i); p.sv = r.i; p.gn = r.g; p.done = true; } };
  linked.forEach(p => link(p, x => x.d === p.dn));
  linked.forEach(p => { if (!p.done) link(p, () => true); });
  linked.forEach(p => { if (!p.done) { p.sv = null; p.manual = true; } delete p.done; });
  S.pre = false; renumber(); // 명단이 바뀌면 전날 배정도 새로 해야 함
};

const setSettings = a => {
  const s = S.settings; const n = { ...s };
  if (a.cap != null) { const c = Math.round(+a.cap); if (!(c >= R.MIN_PEOPLE && c <= R.CHAR_NAMES.length)) err(`정원은 ${R.MIN_PEOPLE}~${R.CHAR_NAMES.length}명`); if (c < S.people.length) err('이미 등록한 인원보다 작게 할 수 없습니다'); n.cap = c; }
  if (a.extra != null) { if (!['four', 'two'].includes(a.extra)) err('남는 인원 처리 값이 잘못되었습니다'); n.extra = a.extra; }
  for (const k of ['scoreMin', 'scoreMax', 'scoreStep']) if (a[k] != null) n[k] = +a[k];
  if (!(n.scoreStep > 0 && n.scoreMax > n.scoreMin)) err('점수 범위가 잘못되었습니다');
  if (a.rehearsal != null) n.rehearsal = !!a.rehearsal;
  if (a.host !== undefined) n.host = a.host || null;
  if (a.net != null) { if (!['internet', 'wifi'].includes(a.net)) err('접속 방식 값이 잘못되었습니다'); n.net = a.net; }
  const scoreChanged = n.scoreMin !== s.scoreMin || n.scoreMax !== s.scoreMax || n.scoreStep !== s.scoreStep;
  if (S.phase > 1 && (n.extra !== s.extra || scoreChanged)) err('조 편성 뒤에는 점수·남는 인원 설정을 바꿀 수 없습니다');
  if (S.phase === 1 && scoreChanged && S.judges.some(j => Object.keys(j.scores).length)) err('채점이 시작된 뒤에는 점수 범위를 바꿀 수 없습니다');
  if (Array.isArray(a.judges)) {
    const js = a.judges.map(j => ({ name: clean(j.name, 10), code: clean(j.code, 8) }));
    if (js.length !== S.judges.length || js.some(j => !j.name || !/^\d{4}$/.test(j.code))) err('저지 이름과 4자리 숫자 코드를 입력하세요');
    if (js[0].code === js[1].code) err('두 저지 코드가 같습니다');
    js.forEach((j, i) => { if (S.judges[i].code !== j.code) S.judges[i].keys = []; S.judges[i].name = j.name; S.judges[i].code = j.code; }); // 코드를 바꾸면 그 저지의 입장 열쇠도 무효
  }
  S.settings = n;
  if (S.phase === 1 && n.extra !== s.extra) S.judges.forEach(j => { j.submitted = false; j.ranks = null; j.tieOk = []; });
};

const autoStep = () => {
  if (!S.settings.rehearsal) err('리허설 모드에서만 쓸 수 있습니다');
  const p = S.phase;
  if (p === 0) {
    const left = S.roster.filter(r => !r.ab && !S.people.some(x => x.sv === r.i)); let k = 1;
    while (S.people.length < S.settings.cap && freeChars().length) {
      const r = left.shift();
      if (r) register({ sv: r.i, ch: pick(freeChars()) });
      else { while (S.people.some(x => x.dn === `참가자${k}`)) k++; register({ name: `테스트${k}`, dn: `참가자${k}`, ch: pick(freeChars()) }); }
    }
  }
  if (p === 1) S.judges.forEach((j, ji) => {
    if (j.submitted) return;
    const s = S.settings; const steps = Math.round((s.scoreMax - s.scoreMin) / s.scoreStep);
    group(ji).forEach(id => { if (j.scores[id] == null) j.scores[id] = s.scoreMin + Math.floor(rnd() * (steps + 1)) * s.scoreStep; });
    const sorted = R.judgeSorted(j.scores, j.order);
    R.tieRuns(sorted, j.scores, R.cutsFor(S, ji)).forEach(r => { if (!j.tieOk.includes(r.key)) j.tieOk.push(r.key); });
    if (S.phase === 1) submitJudge(ji);
  });
  if (p === 2) S.teams.forEach((t, i) => { if (!t.named) { const v = [TNAMES[i], ...TNAMES, `${i + 1}팀`].find(n => n && !S.teams.some(x => x !== t && x.name === n)) || `${i + 1}팀`; t.name = v; t.named = true; } });
  if (p === 3) {
    S.dm = null; let g = 0;
    while (R.curPicker(S) >= 0 && g++ < 200) {
      const c = R.curPicker(S);
      const em = []; for (let m = 0; m < S.slots.length / 2; m++) if (S.slots[2 * m] == null) em.push(m);
      pickMatch(pick(em));
      if (S.dm != null) pickOpp(pick(S.teams.map((_, i) => i).filter(i => i !== c && !R.placed(S, i))));
    }
  }
  if (p === 4) { const m = R.nextMatch(S); if (m) R.setWin(S, m.r, m.i, rnd() < 0.5 ? m.a : m.b); }
};

const go = d => {
  if (d > 0) {
    if (S.phase === 0) { if (S.people.length < R.MIN_PEOPLE) err(`최소 ${R.MIN_PEOPLE}명이 있어야 합니다`); S.phase = 1; enterJudging(); return; }
    if (S.phase === 1) { if (!S.judges.every(j => j.submitted)) err('두 저지가 모두 제출해야 합니다'); makeTeams(); return; }
    if (S.phase === 2) { startDraw(); return; }
    if (S.phase === 3) { if (!R.drawDone(S)) err('모든 팀의 자리가 정해져야 합니다'); R.startFinals(S); S.phase = 4; return; }
    err('마지막 단계입니다');
  }
  if (S.phase === 0) err('첫 단계입니다');
  if (S.phase === 4) S.res = [];
  if (S.phase === 3) { S.slots = []; S.dm = null; }
  if (S.phase === 2) { S.lastBuild = { key: buildKey(), teams: S.teams }; S.teams = []; }
  S.phase--;
};

const setShow = a => {
  if (Array.isArray(a.judges)) a.judges.slice(0, S.judges.length).forEach((j, i) => { S.judges[i].title = clean(j.title, 16); S.judges[i].line = clean(j.line, 40); });
  if (a.cast != null) S.end.cast = String(a.cast).slice(0, 1500);
  if (a.photo != null) S.end.photo = clean(a.photo, 80);
  if (a.party) { const p = a.party, o = S.end.party; S.end.party = { on: p.on != null ? !!p.on : o.on, name: p.name != null ? clean(p.name, 40) : o.name, time: p.time != null ? clean(p.time, 40) : o.time, addr: p.addr != null ? clean(p.addr, 80) : o.addr, link: p.link != null ? clean(p.link, 300) : o.link }; }
  if (S.end.party.link && !/^https?:\/\//i.test(S.end.party.link)) err('지도 링크는 http로 시작하는 주소를 붙여넣으세요');
  if (a.mode !== undefined) { if (![null, 'judge', 'end'].includes(a.mode)) err('화면 종류가 잘못되었습니다'); S.show = a.mode; }
};

/* ---------- 액션 ---------- */
const act = (a, ctx) => {
  const { admin, me, ji } = ctx;
  const need = ok => { if (!ok) err('권한이 없습니다'); };
  const J = ji != null ? S.judges[ji] : null;
  switch (a.type) {
    case 'register': return register(a);
    case 'regResume': { // 등록 응답을 못 받고 새로고침한 휴대폰: 그 등록 열쇠로 등록된 사람이 있으면 내 화면으로
      const rid = String(a.rid || ''); const p = /^[0-9a-f]{32}$/.test(rid) && S.people.find(x => x.rid === rid);
      return p ? { token: p.token } : {};
    }
    case 'judgeLogin': {
      const k = judgeIdx(clean(a.code), ctx.req); if (k === -2) err('코드를 여러 번 틀렸습니다. 10분 뒤에 다시 하세요'); if (k < 0) err('코드가 맞지 않습니다');
      // 입장 열쇠: 이 휴대폰은 이후 코드 대신 이 열쇠로 확인 → 같은 와이파이의 다른 사람이 코드를 틀려 잠겨도 채점이 끊기지 않음
      const key = crypto.randomBytes(16).toString('hex'); const j = S.judges[k]; j.keys = (j.keys || []).concat(key).slice(-20);
      return { ji: k, key };
    }
    case 'score': {
      need(J); if (S.phase !== 1) err('지금은 채점할 수 없습니다'); if (J.submitted) err('이미 제출했습니다');
      const id = +a.id; if (!group(ji).includes(id)) err('배정된 참가자가 아닙니다');
      if (a.v == null) delete J.scores[id]; else { const v = +a.v; if (!R.validScore(v, S.settings)) err('점수 범위를 벗어났습니다'); J.scores[id] = v; }
      return;
    }
    case 'scores': { // 여러 점수를 한 번에 (휴대폰에 쌓인 점수를 순서대로)
      need(J); if (S.phase !== 1) err('지금은 채점할 수 없습니다'); if (J.submitted) err('이미 제출했습니다');
      if (!Array.isArray(a.list) || a.list.length > 200) err('점수 형식이 맞지 않습니다');
      const ids = group(ji);
      const list = a.list.map(x => { const id = +(x && x[0]), v = x && x[1] != null ? +x[1] : null; if (!ids.includes(id)) err('배정된 참가자가 아닙니다'); if (v != null && !R.validScore(v, S.settings)) err('점수 범위를 벗어났습니다'); return [id, v]; });
      list.forEach(([id, v]) => { if (v == null) delete J.scores[id]; else J.scores[id] = v; });
      return;
    }
    case 'tieMove': {
      need(J); if (S.phase !== 1 || J.submitted) err('지금은 바꿀 수 없습니다');
      const sorted = R.judgeSorted(J.scores, J.order); const k = sorted.indexOf(+a.id); const n = k + (a.dir < 0 ? -1 : 1);
      if (k < 0 || n < 0 || n >= sorted.length || J.scores[sorted[k]] !== J.scores[sorted[n]]) return;
      const x = J.order.indexOf(sorted[k]), y = J.order.indexOf(sorted[n]); [J.order[x], J.order[y]] = [J.order[y], J.order[x]];
      return;
    }
    case 'tieOk': { need(J); if (S.phase !== 1 || J.submitted) err('지금은 바꿀 수 없습니다'); if (!J.tieOk.includes(String(a.key))) J.tieOk.push(String(a.key)); return; }
    case 'submit': need(J); if (S.phase !== 1 || J.submitted) err('지금은 제출할 수 없습니다'); submitJudge(ji); return;
    case 'unsubmit': need(admin); if (S.phase !== 1) err('예선 심사 단계에서만 됩니다'); { const j = S.judges[+a.j]; if (!j) err('없는 저지입니다'); j.submitted = false; j.ranks = null; } return;
    case 'teamName': {
      const t = admin && a.team != null ? +a.team : (me ? teamOf(me.id) : -1);
      need(admin || isLeaderOf(me, t)); if (S.phase < 2 || S.phase > 3) err('지금은 팀 이름을 정할 수 없습니다'); if (!S.teams[t]) err('없는 팀입니다');
      const v = clean(a.name, 12); if (!v) err('팀 이름을 입력하세요');
      if (S.teams.some((x, i) => i !== t && x.name === v)) err('다른 팀이 쓰는 이름입니다'); // 아직 안 정한 팀의 기본 이름(예: 2팀)과도 겹치면 안 됨
      S.teams[t].name = v; S.teams[t].named = true; return;
    }
    case 'pickMatch': case 'pickOpp': case 'pickCancel': {
      if (S.phase !== 3) err('대진 추첨 중이 아닙니다');
      need(admin || isLeaderOf(me, R.curPicker(S)));
      if (a.type === 'pickMatch') pickMatch(+a.m); else if (a.type === 'pickOpp') pickOpp(+a.team); else S.dm = null;
      return;
    }
    case 'recoverReq': {
      const p = P(+a.id); const rk = String(a.rk || '');
      if (!p) err('없는 참가자입니다'); if (!/^[0-9a-f]{32}$/.test(rk)) err('요청을 만들 수 없습니다. 새로고침해 주세요');
      const now = Date.now(); S.recover = S.recover.filter(r => now - r.at < 30 * 60000 && r.rk !== rk);
      if (S.recover.filter(r => r.st === 'wait').length >= 30) err('요청이 너무 많습니다. 운영진에게 직접 말해 주세요');
      const r = { rid: crypto.randomBytes(6).toString('hex'), pid: p.id, rk, st: 'wait', at: now }; S.recover.push(r);
      return { rid: r.rid };
    }
    case 'recoverCancel': { const rk = String(a.rk || ''); S.recover = S.recover.filter(r => r.rk !== rk || r.st === 'ok'); return; }
    case 'recoverOk': case 'recoverNo': {
      need(admin); const r = S.recover.find(x => x.rid === String(a.rid) && x.st === 'wait'); if (!r) err('이미 처리된 요청입니다');
      if (!P(r.pid)) err('없는 참가자입니다');
      r.st = a.type === 'recoverOk' ? 'ok' : 'no'; r.at = Date.now(); return;
    }
    case 'win': need(admin); if (S.phase !== 4) err('본선 중이 아닙니다'); if (!R.setWin(S, +a.r, +a.i, +a.team)) err('결과를 넣을 수 없는 경기입니다'); return;
    case 'next': need(admin); go(1); backupSafe(`-${S.phase + 1}단계`); return; // 단계가 넘어갈 때마다 자동 백업
    case 'prev': need(admin); go(-1); return;
    case 'auto': need(admin); autoStep(); return;
    case 'reset': need(admin); backup(); S = fresh(S); return;
    case 'settings': { need(admin); const was = S.settings.net; setSettings(a); if (S.settings.net !== was) setImmediate(applyNet); return; }
    case 'tunnelRestart': need(admin); if (S.settings.net !== 'internet') err('인터넷 주소 방식에서만 됩니다'); setImmediate(() => TUN && TUN.restart()); return;
    case 'roster': need(admin); setRoster(a.rows); return;
    case 'preAssign': need(admin); preAssign(!!a.bal); return;
    case 'preClear': need(admin); preClear(); return;
    case 'absent': {
      need(admin); if (S.phase !== 0) err('등록 단계에서만 됩니다'); if (!S.pre) err('전날 배정을 한 명단에서만 씁니다');
      const ids = a.all ? S.roster.filter(r => !S.people.some(p => p.sv === r.i)).map(r => r.i) : [+a.i];
      ids.forEach(i => { const r = S.roster[i]; if (!r) err('명단에 없는 사람입니다'); if (S.people.some(p => p.sv === i)) err(`${r.n} 님은 이미 등록했습니다. 참가자 관리에서 먼저 삭제하세요`); r.ab = a.on !== false; });
      return;
    }
    case 'adminReg': { // 휴대폰이 없는 참가자를 관제에서 대신 등록 (캐릭터는 남은 것 중 무작위)
      need(admin); const r = S.roster[+a.sv]; if (!r) err('명단에 없는 사람입니다'); const f = freeChars(); if (!f.length) err('남은 캐릭터가 없습니다');
      return register({ sv: r.i, ch: pick(f) });
    }
    case 'show': need(admin); setShow(a); return;
    case 'judgeImgDel': need(admin); { const j = S.judges[+a.j]; if (!j) err('없는 저지입니다'); j.img = null; } return;
    case 'editPerson': {
      need(admin); const p = P(+a.id); if (!p) err('없는 참가자입니다');
      const n = clean(a.name, 12), d = clean(a.dn); if (!n || !d) err('본명과 댄서네임을 입력하세요');
      if (S.people.some(x => x !== p && x.dn === d)) err('이미 쓰는 댄서네임입니다');
      p.name = n; p.dn = d; return;
    }
    case 'delPerson': {
      need(admin); if (S.phase !== 0) err('등록 단계에서만 삭제할 수 있습니다');
      S.people = S.people.filter(p => p.id !== +a.id); renumber(); if (S.lastNew === +a.id) S.lastNew = null; return;
    }
    default: err('알 수 없는 요청');
  }
};

/* ---------- 화면별로 보내는 데이터 ---------- */
const view = c => {
  const used = new Set(S.people.map(p => p.sv).filter(v => v != null));
  const me = c.role === 'p' ? S.people.find(x => x.token === c.t) : null;
  const out = {
    v: S.v, phase: S.phase, settings: { ...S.settings },
    roster: c.admin || (c.role === 'p' && !me && S.phase === 0) ? S.roster.map(({ grp, no, ht, ...r }) => (c.admin ? { ...r, grp, no, ht, used: used.has(r.i) } : { ...r, used: used.has(r.i) })) : [], // 명단은 관제와 등록 중인 휴대폰만
    people: S.people.map(({ token, at, rid, ...p }) => (c.admin ? { ...p, token } : p)),
    // 저지 순위(누가 A·B·C조인지)는 조 편성 공개 전에는 관제와 그 저지 본인에게만 보냄
    judges: S.judges.map((j, ji) => ({ name: j.name, title: j.title, line: j.line, img: j.img ? j.img.v : null, submitted: j.submitted, ranks: c.admin || c.ji === ji || S.phase >= 2 ? j.ranks : null, ...(c.role === 'p' ? {} : { n: Object.keys(j.scores).length }),
      ...(c.admin || c.ji === ji ? { scores: j.scores, order: j.order, tieOk: j.tieOk } : {}), ...(c.admin ? { code: j.code } : {}) })),
    teams: S.teams, slots: S.slots, dm: S.dm, res: S.res, lastNew: S.lastNew, flash: S.flash,
    pre: S.pre, show: S.show, end: c.admin || S.end.party.on ? S.end : { ...S.end, party: { on: false } }, // 뒤풀이는 공개 전까지 관제만
  };
  if (c.admin) { out.hosts = hosts(); out.url = baseUrl(); out.lan = lanUrl(); out.port = PORT; out.tun = TUN ? { st: TUN.T.st, url: TUN.T.url, err: TUN.T.err } : null;
    out.conn = { net: 0, lan: 0 }; for (const x of clients) if (x.via !== 'local') out.conn[x.via]++; /* 지금 연결된 휴대폰 (인터넷 · 와이파이) */ out.recover = S.recover.filter(r => r.st === 'wait').map(({ rk, ...r }) => r); }
  if (c.role === 'screen') out.url = baseUrl(); // 프로젝터 화면: QR용 주소만, 점수·코드·토큰 없음
  if (c.role === 'p') {
    out.me = me ? me.id : null;
    const r = c.rk && S.recover.find(x => x.rk === c.rk);
    if (r) { const p = P(r.pid); out.rec = { st: r.st, pid: r.pid, ...(r.st === 'ok' && p ? { token: p.token } : {}) }; } // 승인되면 요청한 그 휴대폰에만 열쇠 전달
  }
  if (c.role === 'j') out.ji = c.ji;
  return out;
};

/* ---------- HTTP ---------- */
const app = express();
/* 노트북 자신인지: 인터넷 주소(터널)로 들어온 요청도 노트북 안에서 오는 것처럼 보이므로 Cloudflare 표시와 주소창 호스트로 걸러 냄 */
const isLocal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['cf-connecting-ip'] && !req.headers['cf-ray'] && !req.headers['x-forwarded-for']
  && ['localhost', '127.0.0.1', '[::1]'].includes(String(req.headers.host || '').toLowerCase().replace(/:[0-9]+$/, ''));
const LOOP = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
// 휴대폰 주소: Cloudflare 표시는 터널(노트북 안의 터널 프로그램)로 들어온 요청일 때만 믿음. 와이파이로 직접 들어온 요청이 이 표시를 꾸며 잠금을 피하지 못하게
const ipOf = req => String((LOOP.includes(req.socket.remoteAddress) && req.headers['cf-connecting-ip']) || req.socket.remoteAddress).replace('::ffff:', '');
/* 저지 코드: 인터넷에 열려 있으니 틀린 시도가 많은 곳은 10분 동안 막음 */
const FAILS = new Map();
const judgeIdx = (code, req) => {
  if (!code) return -1;
  const ip = ipOf(req), now = Date.now(), L = (FAILS.get(ip) || []).filter(t => now - t < 600000);
  if (!isLocal(req) && L.length >= 10) return -2;
  const k = S.judges.findIndex(j => j.code === String(code));
  if (k < 0) { L.push(now); FAILS.set(ip, L); if (FAILS.size > 5000) FAILS.clear(); }
  return k;
};
/* 저지 확인: 입장 열쇠가 맞으면 그 저지 (잠금과 상관없음), 아니면 코드로 */
const judgeOf = (code, key, req) => {
  if (/^[0-9a-f]{32}$/.test(key)) { const k = S.judges.findIndex(j => (j.keys || []).includes(key)); if (k >= 0) return k; }
  return judgeIdx(code, req);
};
const applyNet = () => { if (!TUN) return; if (S.settings.net === 'internet') TUN.start(); else TUN.stop(); };
const clients = new Set();
/* 화면마다 바뀐 내용이 있을 때만 보냄 (예: 채점 중에는 참가자 휴대폰에 보낼 게 없음) */
const push = c => {
  const { v, ...rest } = view(c); const body = JSON.stringify(rest);
  if (body === c.last) return; c.last = body;
  c.res.write(`data: {"v":${v},${body.slice(1)}\n\n`);
};
let bT = null; // 짧은 시간에 몰린 요청(동시 등록 등)은 한 번에 모아서 보냄
const broadcast = () => { if (bT) return; bT = setTimeout(() => { bT = null; for (const c of clients) { try { push(c); } catch (_) { clients.delete(c); } } }, 25); };
// 15초마다 살아 있다는 신호: 휴대폰은 이게 끊기면 스스로 다시 연결
setInterval(() => {
  for (const c of clients) { try { c.res.write('event: ping\ndata: 1\n\n'); } catch (_) { clients.delete(c); } }
  let gone = false; // 주기 확인이 1분 동안 안 온 화면은 나간 것으로 봄
  for (const [k, c] of polls) if (!c.wait && Date.now() - c.seen > 60000) { polls.delete(k); clients.delete(c); gone = true; }
  if (gone) broadcast();
}, 15000);

app.use(express.json({ limit: '2mb' }));
app.get('/admin', (req, res) => (isLocal(req) ? F.send(res, 'public/admin.html') : res.status(403).send('관제 화면은 노트북에서만 열 수 있습니다')));
app.get('/judge', (req, res) => F.send(res, 'public/judge.html'));
app.get('/screen', (req, res) => F.send(res, 'public/screen.html'));
app.get('/api/hello', (req, res) => res.json({ app: 'gangnam-session-x', nonce: TUN ? TUN.NONCE : '' }));
/* 와이파이 주소로 실제로 들어와지는지: 노트북이 자기 와이파이 주소로 직접 접속해 봄.
   Windows 방화벽은 허용인데 백신(V3 등)의 방화벽이 막는 경우를 잡아냄 */
const selfReach = address => new Promise(done => {
  const req = require('http').get({ host: address, port: PORT, path: '/api/hello', timeout: 3000 }, r => { let b = ''; r.on('data', d => { b += d; }); r.on('end', () => { try { done(JSON.parse(b).app === 'gangnam-session-x'); } catch (_) { done(false); } }); });
  req.on('timeout', () => { req.destroy(); done(false); }); req.on('error', () => done(false));
});
app.get('/api/netcheck', async (req, res) => {
  if (!isLocal(req)) return res.status(403).json({ error: '권한이 없습니다' });
  const [r, reach] = await Promise.all([netCheck(), Promise.all(hosts().map(async h => ({ ...h, ok: await selfReach(h.address) })))]);
  res.json({ ...r, reach });
});
// 화면 파일·글꼴 (인터넷 없어도 글꼴 유지). exe 안에 묶여 있으면 거기서 꺼냄
app.get(/^\/(?!api\/).*/, (req, res, next) => {
  const key = F.keyFor(req.path);
  if (key === 'public/admin.html' && !isLocal(req)) return res.status(403).send('관제 화면은 노트북에서만 열 수 있습니다'); // /admin.html 로 돌아 들어오는 것도 막음
  return F.send(res, key) ? undefined : next();
});

/* 화면 하나의 연결 정보 (실시간 연결 · 주기 확인 공통) */
const mkClient = (req, res) => {
  const q = req.query;
  const c = { res, role: q.role, admin: q.role === 'admin' && isLocal(req), t: String(q.t || ''), rk: String(q.rk || '') };
  c.via = req.headers['cf-connecting-ip'] ? 'net' : isLocal(req) ? 'local' : 'lan';
  if (q.role === 'j') { const k = judgeOf(String(q.c || ''), String(q.k || ''), req); c.ji = k < 0 ? null : k; }
  return c;
};
const joined = (c, req) => {
  clients.add(c); push(c); if (c.via !== 'local') broadcast(); // 관제의 접속 수 갱신
  if (!isLocal(req)) {
    const ip = (c.via === 'net' ? '인터넷 ' : '와이파이 ') + ipOf(req);
    const who = c.role === 'j' ? `저지${c.ji != null ? ' ' + S.judges[c.ji].name : ''}` : (() => { const p = S.people.find(x => x.token === c.t); return p ? `참가자 ${p.dn}` : '참가자(미등록)'; })();
    console.log(`[접속] ${ip} · ${who} · 지금 연결 ${[...clients].filter(x => !x.admin).length}대`);
  }
};
app.get('/api/stream', (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 2000\n\n');
  const c = mkClient(req, res); joined(c, req);
  req.on('close', () => { clients.delete(c); if (c.via !== 'local') broadcast(); });
});
/* 인터넷 주소(Cloudflare 무료 터널)는 실시간 연결(SSE)을 중간에서 붙잡아 두어 화면이 안 옴.
   그래서 인터넷 주소로 들어온 화면은 "바뀐 게 생길 때까지 기다렸다 받기"(최대 25초)를 되풀이함 */
const polls = new Map();
app.get('/api/poll', (req, res) => {
  const q = req.query, id = String(q.id || '').slice(0, 40);
  if (!id) return res.status(400).json({ error: 'id' });
  const key = [id, q.role, q.t || '', q.rk || '', q.c || '', q.k || ''].join('|');
  let c = polls.get(key);
  if (!c) {
    c = mkClient(req, null); c.seq = 0; c.data = '';
    c.reply = () => { const w = c.wait; c.wait = null; clearTimeout(c.wt); try { w.json({ seq: c.seq, d: c.data }); } catch (_) {} };
    c.res = { write: s => { if (!s.startsWith('data: ')) return; c.seq++; c.data = s.slice(6).trim(); if (c.wait) c.reply(); } };
    if (polls.size > 3000) for (const [k, o] of polls) if (!o.wait) { polls.delete(k); clients.delete(o); } // 비정상적으로 많으면 기다리는 중이 아닌 것부터 정리
    polls.set(key, c); c.seen = Date.now(); joined(c, req);
  }
  c.seen = Date.now();
  if (c.wait) { const w = c.wait; c.wait = null; clearTimeout(c.wt); try { w.json({ seq: -1 }); } catch (_) {} }
  res.set('Cache-Control', 'no-store');
  if (String(q.got) !== String(c.seq) && c.data) return res.json({ seq: c.seq, d: c.data });
  c.wait = res; c.wt = setTimeout(() => { if (c.wait === res) { c.wait = null; c.seen = Date.now(); try { res.json({ seq: c.seq }); } catch (_) {} } }, 25000);
  req.on('close', () => { if (c.wait === res) { c.wait = null; clearTimeout(c.wt); c.seen = Date.now(); } });
});

app.post('/api/action', (req, res) => {
  const a = req.body || {};
  const ctx = { admin: !!a.admin && isLocal(req), req };
  if (a.t) ctx.me = S.people.find(p => p.token === String(a.t)) || null;
  if (a.c || a.k) { const k = judgeOf(String(a.c || ''), String(a.k || ''), req); ctx.ji = k < 0 ? null : k; }
  const snapshot = JSON.stringify(S);
  try {
    const out = act(a, ctx);
    S.v++; save(); broadcast();
    res.json({ ok: true, ...(out || {}) });
  } catch (e) {
    S = JSON.parse(snapshot); // 실패한 요청은 상태를 되돌림
    if (e instanceof E) return res.status(400).json({ error: e.message });
    console.error(e); res.status(500).json({ error: '서버 오류: ' + e.message });
  }
});

app.post('/api/xlsx', express.raw({ type: () => true, limit: '10mb' }), async (req, res) => {
  if (!isLocal(req)) return res.status(403).json({ error: '권한이 없습니다' });
  try {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(req.body);
    const sheets = wb.worksheets.map(ws => {
      const rows = [];
      ws.eachRow({ includeEmpty: false }, row => {
        const cells = []; for (let k = 1; k <= ws.columnCount; k++) cells.push(String(row.getCell(k).text || '').trim());
        if (cells.some(Boolean)) rows.push(cells);
      });
      return { name: ws.name, rows };
    }).filter(s => s.rows.length);
    res.json({ sheets });
  } catch (e) { res.status(400).json({ error: '엑셀 파일을 읽지 못했습니다 (.xlsx만 지원): ' + e.message }); }
});

const IMG = { 'image/png': 1, 'image/gif': 1, 'image/jpeg': 1, 'image/webp': 1 };
app.post('/api/judgeImg', express.raw({ type: () => true, limit: '8mb' }), (req, res) => {
  if (!isLocal(req)) return res.status(403).json({ error: '권한이 없습니다' });
  const j = S.judges[+req.query.j], t = String(req.headers['content-type'] || '');
  if (!j) return res.status(400).json({ error: '없는 저지입니다' });
  if (!IMG[t] || !req.body || !req.body.length) return res.status(400).json({ error: 'PNG · GIF · JPG · WEBP 그림만 올릴 수 있습니다' });
  try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(path.join(DATA, `judge-${+req.query.j}.img`), req.body); }
  catch (e) { return res.status(500).json({ error: '그림을 저장하지 못했습니다: ' + e.message }); }
  j.img = { t, v: Date.now() }; S.v++; save(); broadcast(); res.json({ ok: true });
});
app.get('/api/judgeImg/:j', (req, res) => {
  const j = S.judges[+req.params.j]; if (!j || !j.img) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=31536000').type(j.img.t).sendFile(path.resolve(DATA, `judge-${+req.params.j}.img`), e => { if (e && !res.headersSent) res.status(404).end(); });
});

app.get('/api/qr.svg', async (req, res) => {
  try { res.type('image/svg+xml').send(await QRCode.toString(String(req.query.text || ''), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })); }
  catch (e) { res.status(400).end(); }
});

const openBrowser = url => { try { require('child_process').spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch (_) {} };
const shouldOpen = F.isSea && process.platform === 'win32' && !process.env.NO_OPEN;
const isOurs = port => fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(1500) }).then(r => r.json()).then(j => j.app === 'gangnam-session-x', () => false);
/* 포트가 IPv4·IPv6 양쪽 다 비어 있는지 (Windows는 한쪽만 쓰고 있으면 겹쳐서 열리므로 직접 확인) */
const freeOn = (port, host, extra = {}) => new Promise(res => {
  const t = require('net').createServer();
  t.once('error', e => res(!['EADDRINUSE', 'EACCES'].includes(e.code))); // IPv6가 없는 컴퓨터 등은 비어 있는 것으로
  t.listen({ port, host, exclusive: true, ...extra }, () => t.close(() => res(true)));
});
const portFree = async port => (await freeOn(port, '0.0.0.0')) && (await freeOn(port, '::', { ipv6Only: true }));
const fail = msg => { console.error('서버를 시작하지 못했습니다:', msg); setTimeout(() => process.exit(1), F.isSea ? 15000 : 0); };
const START = PORT;
const boot = async () => {
  for (; PORT < START + 10; PORT++) {
    if (await isOurs(PORT)) { // 이미 켜져 있음: 두 개가 같은 기록을 덮어쓰지 않도록 새로 켜지 않고 관제만 엶
      console.log(`  이미 실행 중입니다. 관제 화면을 엽니다: http://localhost:${PORT}/admin`);
      if (shouldOpen) openBrowser(`http://localhost:${PORT}/admin`);
      setTimeout(() => process.exit(0), 4000); return;
    }
    if (await portFree(PORT)) return listen(); // 다른 프로그램이 쓰는 포트면 다음 번호로
  }
  fail(`${START}~${START + 9}번 포트를 모두 다른 프로그램이 쓰고 있습니다`);
};
const listen = () => {
  const srv = require('http').createServer(app); srv.listen(PORT, () => {
    console.log(`\n  강남세션 X 서버 실행 중`);
    console.log(`  관제 (이 노트북):  http://localhost:${PORT}/admin`);
    console.log(`  와이파이 주소:     ${lanUrl()}/`);
    if (S.settings.net === 'internet') console.log('  인터넷 주소:       여는 중… (데이터·아무 와이파이로 접속 가능, 열리면 여기에 표시)');
    console.log(`  진행 기록 저장:    ${DATA}\n`);
    if (F.isSea) console.log('  ※ 이 검은 창을 닫으면 대회 서버가 꺼집니다. 대회가 끝날 때까지 열어 두세요.\n     실수로 닫았다면 다시 실행하면 진행하던 상태 그대로 이어집니다.\n');
    if (shouldOpen) openBrowser(`http://localhost:${PORT}/admin`);
    try { fs.mkdirSync(DATA, { recursive: true }); } catch (_) {}
    let lastUrl = '';
    TUN = Tunnel({ dataDir: DATA, port: PORT, rawAsset: F.rawAsset, onChange: () => {
      broadcast();
      if (TUN.T.st === 'on' && TUN.T.url !== lastUrl) { lastUrl = TUN.T.url; console.log(`  인터넷 주소 열림:  ${TUN.T.url}/   (QR이 이 주소로 바뀜)`); }
      if (TUN.T.err) console.log('  인터넷 주소: ' + TUN.T.err);
    } });
    if (S.settings.net === 'internet' && !process.env.NO_TUNNEL) TUN.start();
  });
  srv.on('error', e => { if (e.code === 'EADDRINUSE') { PORT++; boot(); } else fail(e.message); });
};
boot();
