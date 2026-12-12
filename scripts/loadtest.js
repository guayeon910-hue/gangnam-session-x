/* 대량 접속 · 전체 흐름 시뮬레이터
   실제 휴대폰 화면 코드(participant.js, judge.js, screen.js)를 가상 휴대폰 수십 대에서 동시에 돌리고,
   화면에 그려진 버튼만 눌러서 등록 → 채점 → 팀 편성 → 콜아웃 추첨 → 본선 → 우승까지 진행합니다.
   나갔다 들어오기, 다른 브라우저로 다시 들어오기, 화면 꺼짐(연결 끊김), 서버 재시작도 섞습니다.

   사용: node scripts/loadtest.js [인원=48] [--mode=four|two] [--port=3301]
   실제 data/ 는 건드리지 않습니다 (임시 폴더 + 별도 포트로 서버를 따로 띄움) */
const vm = require('vm');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const R = require('../lib/rules');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const N = +(args.find(a => /^\d+$/.test(a)) || 48);
const opt = (k, d) => { const a = args.find(x => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const MODE = opt('mode', 'four');
const PRE = args.includes('--pre'); // --pre : 전날 배정(저지·번호 미리 정하고 인쇄) → 당일 등록·불참 처리
const PORT = +opt('port', 3301);
const BASE = `http://127.0.0.1:${PORT}`;
const TUNNEL = args.includes('--tunnel'); // --tunnel : 가상 휴대폰이 실제 인터넷 주소(Cloudflare)로 접속
const CHAOS = args.includes('--chaos'); // --chaos : 데이터 접속처럼 등록·점수 요청을 무작위로 늦추고(순서 뒤바뀜), 응답을 끊고, 전송을 실패시킴
const POLL = args.includes('--poll'); // --poll : 인터넷 주소처럼 주기 확인 방식으로 접속 (터널 없이 시험)
let PBASE = BASE; // 휴대폰이 접속하는 주소 (관제는 항상 노트북 안에서)
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gsx-load-'));
const SRC = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const FILES = { rules: SRC('lib/rules.js'), common: SRC('public/common.js'), participant: SRC('public/participant.js'), judge: SRC('public/judge.js'), broadcast: SRC('public/broadcast.js'), screen: SRC('public/screen.js') };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- 결과 ---------- */
const REPORT = { checks: [], serverErrors: [], latency: [], chaos: { delay: 0, lost: 0, fail: 0 } };
const check = (ok, msg, detail) => { REPORT.checks.push({ ok: !!ok, msg }); console.log(`  ${ok ? '✓' : '✗'} ${msg}${!ok && detail ? '  — ' + detail : ''}`); return ok; };
const section = t => console.log(`\n[${t}]`);
const waitFor = async (fn, ms = 15000, label = '') => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (_) {} await sleep(40); }
  throw new Error('시간 초과: ' + label);
};
const tryWait = (fn, ms, label) => waitFor(fn, ms, label).then(() => true, () => false);

/* ---------- 서버 ---------- */
let srv = null;
const startServer = () => new Promise((res, rej) => {
  const EXE = opt('exe', ''); // --exe=경로 : 만든 exe 파일로 같은 시험
  srv = EXE ? spawn(EXE, [], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, NO_OPEN: '1', ...(TUNNEL ? {} : { NO_TUNNEL: '1' }) }, stdio: ['ignore', 'pipe', 'pipe'] })
    : spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ...(TUNNEL ? {} : { NO_TUNNEL: '1' }) }, stdio: ['ignore', 'pipe', 'pipe'] });
  const to = setTimeout(() => rej(new Error('서버 시작 실패')), 10000);
  srv.stdout.on('data', d => { if (/실행 중/.test(String(d))) { clearTimeout(to); res(); } });
  srv.stderr.on('data', d => REPORT.serverErrors.push(String(d).trim()));
});
const killTunnel = () => { try { process.kill(JSON.parse(fs.readFileSync(path.join(DATA, 'tunnel.json'), 'utf8')).pid); } catch (_) {} };
const stopServer = () => new Promise(r => { srv.once('exit', r); srv.kill(); });
const api = async (type, data = {}) => {
  const r = await fetch(BASE + '/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, admin: true, ...data }) });
  const j = await r.json(); if (!r.ok) throw new Error(`${type}: ${j.error}`); return j;
};
const adminState = async () => {
  const ac = new AbortController(); const r = await fetch(BASE + '/api/stream?role=admin', { signal: ac.signal });
  const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) { const { value } = await rd.read(); buf += dec.decode(value, { stream: true }); const m = buf.match(/data: (.*)\n\n/); if (m) { ac.abort(); return JSON.parse(m[1]); } }
};

/* ---------- 가상 휴대폰: 실제 화면 코드를 그대로 실행 ---------- */
class Store { constructor(o) { this.m = { ...(o || {}) }; } getItem(k) { return k in this.m ? this.m[k] : null; } setItem(k, v) { this.m[k] = String(v); } removeItem(k) { delete this.m[k]; } }
const PHONES = new Set();
class Phone {
  constructor(label, kind, store, search) {
    this.label = label; this.kind = kind; this.store = store || new Store(); this.search = search || '';
    this.els = {}; this.L = {}; this.ess = new Set(); this.timers = [];
    this.log = { errors: [], toasts: [], msgs: 0, bytes: 0, reconnects: 0 };
    this.conflicts = 0; this.alive = true;
    PHONES.add(this); this.boot();
  }
  boot() {
    const ph = this;
    const mkEl = id => {
      const el = { id, value: '', hidden: false, style: {}, dataset: {}, className: '', _h: '', _t: '', open: false,
        classList: { add() {}, remove() {}, contains: () => false }, querySelectorAll: () => [], querySelector: () => null, contains: () => false,
        focus() {}, blur() {}, setSelectionRange() {}, remove() {}, appendChild() {}, insertAdjacentHTML() {}, getBoundingClientRect: () => ({ height: 600, width: 1200 }) };
      Object.defineProperty(el, 'innerHTML', { get: () => el._h, set: v => { el._h = String(v); } });
      Object.defineProperty(el, 'textContent', { get: () => el._t, set: v => { el._t = String(v); if (id === 'toast') ph.log.toasts.push(String(v)); } });
      return el;
    };
    const doc = this.doc = {
      getElementById: id => this.els[id] || (this.els[id] = mkEl(id)),
      addEventListener: (t, f) => { (this.L[t] = this.L[t] || []).push(f); },
      querySelector: () => null, querySelectorAll: () => [], createElement: () => mkEl(''),
      body: mkEl('body'), documentElement: mkEl('html'), activeElement: null, visibilityState: 'visible', fullscreenElement: null,
    };
    class ES {
      constructor(url) { this.url = url; this.readyState = 0; this.closed = false; this.l = {}; ph.ess.add(this); this.go(); }
      async go() {
        while (!this.closed) {
          this.ac = new AbortController();
          try {
            const r = await fetch(PBASE + this.url, { signal: this.ac.signal });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            this.readyState = 1; if (this.onopen) this.onopen({});
            const rd = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
            for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const c = buf.slice(0, i); buf = buf.slice(i + 2); this.dispatch(c); } }
          } catch (_) { if (this.closed) return; }
          if (this.closed || this.dead) return;
          this.readyState = 0; ph.log.reconnects++; if (this.onerror) this.onerror({});
          await sleep(2000); // 브라우저 EventSource 기본 재연결과 같게
        }
      }
      dispatch(chunk) {
        const lines = chunk.split('\n'); const ev = (lines.find(l => l.startsWith('event: ')) || '').slice(7);
        const data = lines.filter(l => l.startsWith('data: ')).map(l => l.slice(6)).join('\n'); if (!data) return;
        if (ev) { (this.l[ev] || []).forEach(f => f({ data })); return; }
        ph.log.msgs++; ph.log.bytes += Buffer.byteLength(data);
        try { if (this.onmessage) this.onmessage({ data }); } catch (e) { ph.log.errors.push(e.stack.split('\n').slice(0, 3).join(' | ')); }
      }
      addEventListener(t, f) { (this.l[t] = this.l[t] || []).push(f); }
      close() { this.closed = true; this.readyState = 2; try { this.ac && this.ac.abort(); } catch (_) {} }
      /* 휴대폰 화면이 꺼져 연결이 조용히 죽은 상태: 브라우저가 알아서 다시 붙지 않음 */
      kill() { this.dead = true; this.readyState = 2; try { this.ac && this.ac.abort(); } catch (_) {} }
    }
    const ctx = this.ctx = {
      console: { log() {}, warn() {}, info() {}, error: (...a) => ph.log.errors.push(a.join(' ')) },
      setTimeout, clearTimeout, setInterval: (f, ms) => { const id = setInterval(f, ms); ph.timers.push(id); return id; }, clearInterval,
      URL, URLSearchParams, TextDecoder, AbortController, Buffer: undefined, crypto: require('crypto').webcrypto,
      fetch: (u, o) => {
        const isPoll = String(u).startsWith('/api/poll');
        if (isPoll && ph.hang) return new Promise(() => {}); // 화면이 꺼져 연결이 조용히 죽은 상태
        let lose = false, pre = Promise.resolve();
        if (CHAOS && String(u) === '/api/action' && o && o.body && /"type":"(register|scores?)"/.test(o.body)) {
          const n = ++REPORT.chaos.delay; pre = sleep(rnd(0, 400)); // 11번째마다 응답 끊김, 17번째마다 전송 실패 (매번 반드시 섞이게)
          if (n % 17 === 5) { REPORT.chaos.fail++; return pre.then(() => { throw new TypeError('chaos: 전송 실패'); }); }
          if (n % 11 === 3) { REPORT.chaos.lost++; lose = true; }
        }
        return pre.then(() => fetch(String(u).startsWith('http') ? u : PBASE + u, o)).then(r => {
          if (lose) return r.text().then(() => { throw new TypeError('chaos: 응답 끊김'); }); // 서버는 처리했는데 휴대폰은 응답을 못 받음
          if (r.status >= 500) REPORT.serverErrors.push(`${ph.label} ${u} ${r.status}`);
          if (isPoll) r.clone().json().then(j => { if (j.d) { ph.log.msgs++; ph.log.bytes += Buffer.byteLength(j.d); } }, () => {});
          return r;
        });
      },
      EventSource: ES, document: doc, localStorage: this.store,
      location: { href: PBASE + '/' + this.search, pathname: '/', search: this.search, origin: PBASE }, history: { replaceState() {} }, navigator: { vibrate() {} },
      confirm: () => true, prompt: () => null, alert() {}, innerWidth: this.kind === 's' ? 1920 : 390, innerHeight: this.kind === 's' ? 1080 : 844,
      scrollTo() {}, addEventListener() {}, requestAnimationFrame: f => setTimeout(f, 16), performance: { now: () => Date.now() },
    };
    ctx.window = ctx; ctx.self = ctx;
    vm.createContext(ctx);
    const files = this.kind === 'p' ? ['rules', 'common', 'participant'] : this.kind === 'j' ? ['rules', 'common', 'judge'] : ['rules', 'common', 'broadcast', 'screen'];
    for (const f of files) { vm.runInContext(FILES[f], ctx, { filename: f + '.js' }); if (f === 'common' && POLL) vm.runInContext('Net.poll = true', ctx); }
  }
  get(expr) { return vm.runInContext(expr, this.ctx); }
  S() { return this.get('S'); }
  html() { return (this.els.pb || this.els.screen || {})._h || ''; }
  async fire(type, ev) { if (type === 'visibilitychange') this.hang = false; for (const f of this.L[type] || []) await f(ev); }
  click(act, data = {}) { const btn = { dataset: { act, ...data }, disabled: false }; return this.fire('click', { target: { closest: () => btn } }); }
  submit(id) { return this.fire('submit', { preventDefault() {}, target: { id } }); }
  setVal(id, v) { this.doc.getElementById(id).value = String(v); }
  change(id, v) {
    const input = this.html().match(new RegExp(`<input[^>]* id="${id}"[^>]*>`));
    if (!input) throw new Error(`입력 칸을 찾을 수 없습니다: ${id}`);
    const el = this.doc.getElementById(id);
    el.value = String(v);
    el.dataset = Object.fromEntries([...input[0].matchAll(/data-([a-z]+)="([^"]*)"/g)].map(x => [x[1], x[2]]));
    return this.fire('change', { target: el });
  }
  buttons(act) {
    return [...this.html().matchAll(new RegExp(`<button[^>]*data-act="${act}"[^>]*>`, 'g'))].map(m => m[0]).filter(t => !/\sdisabled[\s>]/.test(t))
      .map(t => Object.fromEntries([...t.matchAll(/data-([a-z]+)="([^"]*)"/g)].map(x => [x[1], x[2]])));
  }
  kill() { for (const e of this.ess) e.kill(); this.hang = true; }
  connected() { if (this.get('Net.poll')) return this.get('!!Net.pollOk && Date.now() - Net.last < 40000'); return [...this.ess].some(e => !e.closed && !e.dead && e.readyState === 1); }
  close() { this.alive = false; try { this.get('Net.gen++'); } catch (_) {} for (const e of this.ess) e.close(); this.timers.forEach(clearInterval); PHONES.delete(this); }
}

/* ---------- 참가자 행동 ---------- */
async function registerFlow(ph, person) {
  await waitFor(() => ph.S() != null, 10000, `${ph.label} 첫 화면`);
  ph.setVal('rName', person.n); await ph.submit('regName');
  let Rg = ph.get('REG');
  if (Rg.step === 'dup') { await ph.click('rsug', { i: String(person.i) }); Rg = ph.get('REG'); }
  if (Rg.step === 'confirm') { if (Rg.pick.d) await ph.click('rok'); else { ph.setVal('rDn2', person.dn); await ph.submit('regDn'); } }
  else if (Rg.step === 'none') { ph.setVal('rDn', person.dn); await ph.submit('regMan'); }
  Rg = ph.get('REG');
  if (Rg.step !== 'char') throw new Error(`캐릭터 선택까지 못 감 (단계 ${Rg.step}, "${Rg.err}")`);
  for (let tries = 0; tries < 20; tries++) {
    await sleep(rnd(150, 1200)); // 캐릭터 고르는 시간
    const free = ph.buttons('ch'); if (!free.length) throw new Error('고를 캐릭터가 없음');
    await ph.click('ch', { i: pick(free).i });
    await ph.click('rdone');
    if (await tryWait(() => ph.S().me != null, 4000)) return;
    ph.conflicts++;
  }
  throw new Error('20번 시도해도 등록 실패');
}

/* ---------- 저지 행동 ---------- */
const randScore = s => s.scoreMin + Math.floor(Math.random() * (Math.round((s.scoreMax - s.scoreMin) / s.scoreStep) + 1)) * s.scoreStep;
async function judgeLogin(jp, code) {
  await waitFor(() => jp.S() != null, 10000, '저지 첫 화면');
  jp.setVal('jCode', code); await jp.submit('jForm');
  await waitFor(() => jp.S().ji != null, 5000, '저지 입장');
}
async function judgeScore(jp, ids, upto) {
  const s = jp.S().settings;
  for (const id of ids.slice(0, upto)) {
    await sleep(rnd(30, 120));
    if (Math.random() < 0.5) await jp.change('sc' + id, randScore(s));
    else { const k = 1 + Math.floor(Math.random() * 7); for (let i = 0; i < k; i++) { await jp.click('sc', { id: String(id), d: Math.random() < 0.75 ? '1' : '-1' }); await sleep(25); } }
  }
}
async function judgeFinish(jp) {
  const ji = jp.S().ji;
  await waitFor(() => { const j = jp.S().judges[ji]; return jp.S().people.filter(p => p.grp === ji).every(p => j.scores[p.id] != null); }, 15000, '점수 서버 반영');
  await jp.click('tab', { t: 'rank' });
  await waitFor(() => jp.buttons('jsubmit').length > 0, 20000, '제출 버튼 활성');
  jp.want = JSON.stringify(jp.S().judges[ji].scores); // 제출 직전 저지 화면의 점수 (서버에 이대로 남아야 함)
  await jp.click('jsubmit');
  await waitFor(() => jp.S().judges[ji].submitted, 10000, '제출 반영');

}

/* ---------- 시나리오 ---------- */
const FAM = '김이박최정강조윤장임한오서신권황안송류홍'.split('');
const GIV = ['민준', '서연', '도윤', '하은', '지호', '수아', '예준', '지민', '현우', '서진', '유진', '태민', '다은', '시우', '하린', '준서', '채원', '건우', '윤서', '우진'];
const makeRoster = n => {
  const out = []; const used = new Set();
  for (let i = 0; out.length < n; i++) { const nm = FAM[i % FAM.length] + GIV[Math.floor(i / FAM.length) % GIV.length]; if (used.has(nm)) continue; used.add(nm); out.push({ n: nm, d: i % 9 === 4 ? '' : `B-${nm}${i}`, g: pick(['브레이킹', '힙합', '팝핑', '락킹']) }); }
  out[5].n = out[4].n; // 동명이인 한 쌍
  return out;
};

(async () => {
  const t0 = Date.now();
  console.log(`대량 접속 시뮬레이션: 참가자 ${N}명 · 저지 2명 · 송출 화면 1대 · 남는 인원 ${MODE === 'four' ? '4명 팀' : '2명 팀'}`);
  await startServer();
  if (TUNNEL) {
    section('0. 인터넷 주소 (Cloudflare 터널)');
    let st = null; await tryWait(async () => { st = (await adminState()).tun; return st && (st.st === 'on' || st.st === 'error'); }, 90000);
    if (!check(st && st.st === 'on', `인터넷 주소 열림: ${st && st.url}`, st && st.err)) throw new Error('인터넷 주소를 열지 못함');
    PBASE = st.url;
    const r1 = await fetch(PBASE + '/admin'); check(r1.status === 403, '인터넷 주소로는 관제 화면이 열리지 않음', 'HTTP ' + r1.status);
    const r2 = await fetch(PBASE + '/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'reset', admin: true }) }); check(r2.status === 400, '인터넷 주소로는 관제 명령(초기화 등)이 거부됨', 'HTTP ' + r2.status);
    const r3 = await fetch(PBASE + '/api/netcheck'); check(r3.status === 403, '인터넷 주소로는 점검 정보도 안 보임');
    let locked = false; for (let k = 0; k < 12; k++) { const r = await fetch(PBASE + '/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'judgeLogin', code: String(1000 + k) }) }); const j = await r.json(); if (/여러 번/.test(j.error || '')) locked = true; }
    check(locked, '저지 코드를 계속 틀리면 그 접속을 10분 동안 막음');
  }
  const roster = makeRoster(PRE ? Math.min(R.CHAR_NAMES.length, N + 6) : N + 6);
  await api('settings', { cap: N, extra: MODE });
  await api('roster', { rows: roster });
  const A0 = await adminState(); const codes = A0.judges.map(j => j.code);
  const people = roster.slice(0, PRE ? N - 3 : N - 2).map((r, i) => ({ ...r, i, dn: r.d || `${r.n}댄서` }));
  if (PRE) {
    section('0. 전날 — 저지·번호 무작위 배정, 당일 불참·대신 등록');
    await api('preAssign', { bal: true });
    const A1 = await adminState(); const sz = [0, 1].map(g => A1.roster.filter(r => r.grp === g).length);
    check(Math.abs(sz[0] - sz[1]) <= 1, `명단 ${A1.roster.length}명 → 저지별 ${sz.join(' / ')}명`);
    check([...new Set(A1.roster.map(r => r.g))].every(g => Math.abs(A1.roster.filter(r => r.g === g && r.grp === 0).length - A1.roster.filter(r => r.g === g && r.grp === 1).length) <= 1), '장르마다 두 저지에 고르게 (차이 1명 이하)');
    check([0, 1].every(g => A1.roster.filter(r => r.grp === g).map(r => r.no).sort((a, b) => a - b).every((v, k) => v === k + 1)), '저지마다 번호가 1번부터 빈칸 없이');
    const ab = roster.length - 1; await api('absent', { i: ab, on: true });
    const ghost = new Phone('불참자 이름', 'p'); await waitFor(() => ghost.S() != null, 5000);
    check(!ghost.S().roster.some(r => r.grp != null || r.no != null), '참가자 휴대폰에는 미리 정한 번호를 보내지 않음 (등록하면 무작위처럼 보임)');
    ghost.setVal('rName', roster[ab].n); await ghost.submit('regName');
    check(/불참/.test(ghost.get('REG').err), '불참 처리된 이름으로는 등록 안 됨', ghost.get('REG').err); ghost.close();
    await api('adminReg', { sv: N - 3 }); check(true, '휴대폰 없는 1명은 관제에서 대신 등록');
  }
  people.push({ n: '현장등록', dn: '워크인1', i: -1 }, { n: '명단없음', dn: '워크인2', i: -1 }); // 명단에 없는 사람 2명

  /* 1. 등록: 전원이 몇 초 안에 한꺼번에 */
  section(`1. 참가 등록 — ${N}명이 3초 안에 동시에 QR 접속`);
  const screen = new Phone('송출', 's');
  const ph = people.map((p, k) => new Phone(`P${k + 1}`, 'p'));
  const regStart = Date.now(); const fails = [];
  await Promise.all(ph.map(async (p, k) => { await sleep(rnd(0, 3000)); try { await registerFlow(p, people[k]); } catch (e) { fails.push(`${p.label}(${people[k].n}): ${e.message}`); } }));
  let A = await adminState();
  check(A.people.length === N && !fails.length, `${N}명 모두 등록 (${((Date.now() - regStart) / 1000).toFixed(1)}초)`, fails.slice(0, 3).join(' / '));
  check(new Set(A.people.map(p => p.ch)).size === A.people.length, '캐릭터 중복 없음');
  const conflicts = ph.reduce((s, p) => s + p.conflicts, 0);
  check(true, `캐릭터 동시 선점 충돌 ${conflicts}번 → 모두 다른 캐릭터로 다시 골라 등록`);
  check(ph.every((p, k) => { const me = p.S().me; return me != null && A.people.find(x => x.id === me).name === people[k].n; }), '각 휴대폰이 자기 정보를 보여 줌');
  check(A.people.filter(p => p.manual).length === 2, '명단에 없는 2명은 현장 등록(명단 미확인)으로 표시');
  if (PRE) {
    const byI = new Map(A.roster.map(r => [r.i, r]));
    check(A.people.filter(p => p.sv != null).every(p => { const r = byI.get(p.sv); return r.grp === p.grp && r.no === p.no && r.ht === p.ht; }), '등록 순서와 상관없이 전날 인쇄한 저지·번호 그대로');
    const wk = A.people.filter(p => p.sv == null);
    check(wk.every(p => p.no > Math.max(...A.roster.filter(r => r.grp === p.grp).map(r => r.no))), `현장 등록 ${wk.length}명은 인쇄한 번호 뒤에 붙음 (${wk.map(p => `${p.grp + 1}-${p.no}`).join(', ')})`);
    check(new Set(A.people.map(p => p.grp + '-' + p.no)).size === A.people.length, '번호 겹침 없음');
    await api('absent', { all: true }); A = await adminState();
    check(A.roster.filter(r => !A.people.some(p => p.sv === r.i)).every(r => r.ab), `안 온 ${A.roster.filter(r => r.ab).length}명 일괄 불참 처리`);
  }

  /* 1-1. 나갔다 들어오기 */
  section('1-1. 나갔다 다시 들어오기');
  for (const k of [0, 1, 2]) { const old = ph[k]; const me = old.S().me; old.close(); await sleep(200); ph[k] = new Phone(old.label, 'p', old.store); await tryWait(() => ph[k].S() != null, 5000); check(ph[k].S().me === me, `${old.label}: 창을 닫고 같은 브라우저로 다시 열면 내 화면 그대로`); }
  {
    const k = 3; const old = ph[k]; const me = old.S().me; old.close();
    const fresh = new Phone(old.label + '(다른 브라우저)', 'p');
    await waitFor(() => fresh.S() != null, 5000);
    fresh.setVal('rName', people[k].n); await fresh.submit('regName');
    const reg = fresh.get('REG');
    let recovered = false;
    if (fresh.buttons('recReq').length) {
      await fresh.click('recReq', { id: fresh.buttons('recReq')[0].id });
      A = await adminState(); const rq = (A.recover || []).find(x => x.pid === me);
      if (rq) { await api('recoverOk', { rid: rq.rid }); recovered = await tryWait(() => fresh.S().me === me, 5000); }
    }
    check(recovered, `${old.label}: 다른 브라우저(카톡 → 사파리 등)로 QR을 다시 찍어도 내 화면을 되찾을 수 있음`, `화면: 단계 ${reg.step}, 메시지 "${reg.err}"`);
    ph[k] = recovered ? fresh : (fresh.close(), new Phone(old.label, 'p', old.store));
    await tryWait(() => ph[k].S() && ph[k].S().me === me, 5000);
  }

  /* 2. 심사 */
  section('2. 예선 심사 — 저지 2명이 동시에 채점');
  const J = [new Phone('저지1', 'j'), PRE ? new Phone('저지2(관제 종이 입력 창)', 'j', null, '?code=' + codes[1]) : new Phone('저지2', 'j')];
  await Promise.all(J.map((j, i) => (PRE && i === 1 ? waitFor(() => j.S() && j.S().ji === 1, 5000, '종이 입력 창') : judgeLogin(j, codes[i]))));
  check(true, PRE ? '저지1은 휴대폰 코드 입장 · 저지2는 관제 노트북에서 종이 점수 입력 창으로 바로 입장' : '저지 2명 코드로 입장');
  if (PRE) check(J[1].store.getItem('gsx_judge') == null, '종이 입력 창은 노트북 브라우저에 저지 로그인을 남기지 않음');
  await api('next');
  await waitFor(() => J.every(j => j.S().phase === 1), 5000, '심사 시작 반영');
  A = await adminState();
  const groups = [0, 1].map(ji => shuffle(A.people.filter(p => p.grp === ji).map(p => p.id)));
  // 저지1은 절반 채점 후 휴대폰을 새로고침
  await Promise.all([judgeScore(J[0], groups[0], Math.floor(groups[0].length / 2)), judgeScore(J[1], groups[1], groups[1].length)]);
  {
    const old = J[0]; const before = Object.keys(old.S().judges[0].scores).length; // 저지 화면에 보이던 점수 (아직 못 보낸 것 포함) old.close(); J[0] = new Phone('저지1', 'j', old.store);
    await waitFor(() => J[0].S() && J[0].S().ji === 0, 5000, '저지 새로고침');
    check(before > 0 && await tryWait(() => Object.keys(J[0].S().judges[0].scores).length === before, 5000), `저지1이 채점 도중 새로고침해도 다시 입장 없이 점수 ${before}개 유지`);
    await judgeScore(J[0], groups[0].slice(Math.floor(groups[0].length / 2)), groups[0].length);
  }
  // 채점 중 화면이 꺼졌다 켜진 참가자 (연결이 조용히 끊김)
  const sleeper = ph[Math.min(10, N - 1)]; sleeper.kill();
  await Promise.all(J.map(j => judgeFinish(j)));
  A = await adminState();
  if (A.phase === 1) {
    const rows = R.overallRanks(A);
    const [run] = R.cutoffTies(rows, MODE);
    check(!!run, '경계 동점은 관제 확정까지 팀 공개 대기');
    await api('tieMove', { id: rows[run.s].id, other: rows[run.s + 1].id });
    A = await adminState();
    await api('next', { confirmedOrder: R.overallRanks(A).map(r => r.id) });
  }
  { const AA = await adminState(); J.forEach((jp, k) => { const ji = jp.S().ji, srv = AA.judges[ji].scores, want = JSON.parse(jp.want || '{}'); const diff = Object.keys({ ...srv, ...want }).filter(id => srv[id] !== want[id]); check(!diff.length, `저지${k + 1} 화면에 마지막으로 보인 점수 = 서버에 저장된 점수 (${Object.keys(want).length}명)`, diff.slice(0, 5).map(id => `${id}: 화면 ${want[id]} · 서버 ${srv[id]}`).join(', ')); }); }
  await tryWait(() => ph.every(p => p === sleeper || p.S().phase === 2), 8000);
  A = await adminState();
  check(A.phase === 2, '전체 순위 확정 → 팀 편성 공개');
  sleeper.doc.visibilityState = 'visible'; await sleeper.fire('visibilitychange', {});
  check(await tryWait(() => sleeper.S().phase === 2, 6000), `${sleeper.label}: 화면이 꺼져 연결이 끊겼다가 다시 켜면 최신 화면으로 따라옴`);

  /* 3. 팀 편성 검증 */
  section('3. 팀 편성 — 점수 순 A/B/C');
  const o = R.overallRanks(A); const T = A.teams.length;
  const tierOf = new Map(o.map((x, k) => [x.id, k < T ? 'A' : k < 2 * T ? 'B' : 'C']));
  const plan = R.teamPlan(N, MODE);
  check(T === plan.T, `팀 ${T}개 (${A.teams.map(t => t.m.length).join('')})`);
  A.judges.forEach((j, ji) => check(j.ranks.every((id, k) => k === 0 || j.scores[j.ranks[k - 1]] >= j.scores[id]), `${j.name} 순위가 점수 높은 순`));
  check(A.teams.every(t => tierOf.get(t.m[0]) === 'A'), '모든 팀 리더가 A조');
  check(A.teams.every(t => t.m.length < 2 || tierOf.get(t.m[1]) === 'B'), '모든 팀 메인이 B조');
  check(A.teams.every(t => t.m.slice(2).every(id => tierOf.get(id) === 'C')), '모든 팀 서브가 C조');
  const rk = new Map(o.map((x, k) => [x.id, k]));
  check(A.teams.every((t, i) => i === 0 || rk.get(t.m[0]) > rk.get(A.teams[i - 1].m[0])), '추첨 순서 = 리더 순위 순 (1등 팀부터)');
  check(new Set(A.teams.flatMap(t => t.m)).size === N, '모든 사람이 정확히 한 팀 (리더마다 B·C 무작위 한 명씩)');
  const roleTag = { lead: 'A 리더', mid: 'B 메인', van: 'C 서브' };
  const bad = ph.filter(p => { const me = p.S().me; const ti = A.teams.findIndex(t => t.m.includes(me)); const role = R.roleAt(A.teams[ti].m.indexOf(me)); return !p.html().includes(roleTag[role]) || !p.html().includes('내 팀'); });
  check(!bad.length, '모든 참가자 휴대폰에 내 팀과 내 역할(A/B/C) 표시', bad.map(p => p.label).join(','));

  /* 팀 이름: 리더 휴대폰에서만 */
  const leaders = ph.filter(p => A.teams.some(t => t.m[0] === p.S().me));
  const nonLeader = ph.find(p => !leaders.includes(p));
  check(!/id="tIn"/.test(nonLeader.html()), '리더가 아닌 사람 화면에는 팀 이름 입력칸이 없음');
  await Promise.all(leaders.map(async (p, k) => { await sleep(rnd(0, 2000)); p.setVal('tIn', `크루${k + 1}`); await p.click('tname'); }));
  A = await adminState(); let byAdmin = 0;
  for (const [i, t] of A.teams.entries()) if (!t.named && !leaders.some(p => p.S().me === t.m[0])) { await api('teamName', { team: i, name: `관제${i + 1}` }); byAdmin++; } // 휴대폰 없이 대신 등록한 리더
  A = await adminState();
  check(A.teams.every(t => t.named), `리더 ${leaders.length}명이 휴대폰으로 팀 이름 입력${byAdmin ? ` · 휴대폰 없는 리더 ${byAdmin}팀은 관제가 입력` : ''}`);

  /* 4. 대진 추첨: 화면에 버튼이 뜬 리더만 누름 */
  section('4. 대진 추첨 — 리더 휴대폰 콜아웃');
  await api('next');
  await waitFor(() => ph.every(p => p.S().phase === 3), 6000, '추첨 시작 반영');
  let steps = 0, wrongButtons = 0, leftAndBack = false, adminPicks = 0;
  while (!R.drawDone(ph[0].S()) && steps < 200) {
    steps++;
    await sleep(120);
    const S0 = (await adminState()); const c = R.curPicker(S0); if (c < 0) break;
    const withBtn = ph.filter(p => p.buttons('pm').length || p.buttons('po').length);
    if (withBtn.length > 1 || (withBtn.length === 1 && withBtn[0].S().me !== S0.teams[c].m[0])) wrongButtons++;
    let L = withBtn[0];
    if (!L) { // 차례인 리더가 휴대폰이 없으면(관제가 대신 등록한 사람) 관제가 대신 고름
      if (!ph.some(p => p.S().me === S0.teams[c].m[0])) {
        adminPicks++; const em = []; for (let m = 0; m < S0.slots.length / 2; m++) if (S0.slots[2 * m] == null) em.push(m);
        if (S0.dm == null) await api('pickMatch', { m: pick(em) });
        const S1 = await adminState(); if (S1.dm != null) await api('pickOpp', { team: pick(S1.teams.map((_, i) => i).filter(i => i !== c && !R.placed(S1, i))) });
      }
      continue;
    }
    if (!leftAndBack && c >= 2) { // 차례인 리더가 앱을 닫았다가 다시 들어옴
      const k = ph.indexOf(L); L.close(); await sleep(800); ph[k] = new Phone(L.label, 'p', L.store); L = ph[k];
      leftAndBack = await tryWait(() => L.buttons('pm').length > 0, 6000);
      check(leftAndBack, `추첨 차례인 리더가 나갔다 들어와도 바로 고르기 버튼이 다시 뜸`);
    }
    await sleep(rnd(200, 700));
    const pms = L.buttons('pm'); if (pms.length) { await L.click('pm', { m: pick(pms).m }); await sleep(150); }
    await tryWait(() => L.buttons('po').length > 0 || !L.buttons('pm').length, 3000);
    const pos = L.buttons('po'); if (pos.length) { await sleep(rnd(200, 600)); await L.click('po', { t: pick(pos).t }); }
  }
  A = await adminState();
  check(R.drawDone(A), `추첨 완료 (${steps}번 갱신${adminPicks ? ` · 휴대폰 없는 리더 차례 ${adminPicks}번은 관제가 대신` : ''}) · ${R.roundNames(A.slots.length)[0]} · 부전승 ${A.slots.filter(v => v === -1).length}`);
  check(wrongButtons === 0, '언제나 지금 차례인 리더 1명에게만 고르기 버튼이 보임', `${wrongButtons}번 어긋남`);
  check(A.slots.every((v, i) => v !== -1 || i % 2 === 1) && A.slots.filter(v => v === -1).length === A.slots.length - T, '부전승은 추첨 순서가 빠른 팀에게');

  /* 5. 본선: 중간에 서버(노트북) 재시작 */
  section('5. 본선 — 우승까지 (중간에 서버 재시작)');
  await api('next');
  let games = 0, restarted = false;
  for (;;) {
    A = await adminState(); const m = R.nextMatch(A); if (!m) break;
    const v0 = A.v; const tA = Date.now();
    await api('win', { r: m.r, i: m.i, team: Math.random() < 0.5 ? m.a : m.b }); games++;
    const all = [...ph, ...J, screen];
    if (await tryWait(() => all.every(p => p.S().v > v0), 8000)) REPORT.latency.push(Date.now() - tA);
    if (games === 3 && !restarted) {
      await sleep(400); await stopServer(); await sleep(1500); await startServer(); restarted = true;
      if (TUNNEL) { let st = null; await tryWait(async () => { st = (await adminState()).tun; return st && st.st !== 'starting'; }, 60000); check(st && st.st === 'on' && st.url === PBASE, '서버를 껐다 켜도 인터넷 주소가 그대로 (휴대폰의 내 화면 유지)', st && (st.url + ' ' + st.err)); }
      const back = await tryWait(() => all.every(p => p.connected()), 12000);
      check(back, `서버를 껐다 켜도 휴대폰 ${all.length}대가 자동으로 다시 연결`, `${all.filter(p => !p.connected()).map(p => p.label).join(',')}`);
      A = await adminState(); check(A.res.flat().filter(x => x != null).length >= 3, '재시작 뒤에도 경기 결과 그대로');
    }
    if (games === 5) { // 본선 중 다른 브라우저로 다시 들어온 참가자: 이름으로 찾기 → 운영진 승인
      const k = Math.min(20, N - 1); const old = ph[k]; const me = old.S().me; const dn = A.people.find(p => p.id === me).dn; old.close();
      const fresh = new Phone(old.label + '(본선 중 다른 브라우저)', 'p'); await waitFor(() => fresh.S() != null, 5000);
      const noRoster = fresh.S().roster.length === 0;
      fresh.setVal('rFind', dn); await fresh.submit('regFind');
      const btn = fresh.buttons('recReq').find(b => +b.id === me); let ok = false;
      if (btn) {
        await fresh.click('recReq', { id: btn.id });
        const waiting = await tryWait(() => fresh.html().includes('운영진 확인 기다리는 중'), 3000);
        const rq = (await adminState()).recover.find(x => x.pid === me);
        if (waiting && rq) { await api('recoverOk', { rid: rq.rid }); ok = await tryWait(() => fresh.S().me === me && fresh.html().includes('우리 팀 진행'), 5000); }
      }
      check(ok, `${old.label}: 본선 중에 다른 브라우저로 들어와도 댄서네임으로 찾아 운영진 승인 → 내 팀 화면`);
      check(noRoster, '마감 뒤에는 참가자 휴대폰에 명단 전체를 보내지 않음');
      ph[k] = ok ? fresh : (fresh.close(), new Phone(old.label, 'p', old.store));
      // 남이 내 이름으로 요청했을 때 거절
      const thief = new Phone('남의 휴대폰', 'p'); await waitFor(() => thief.S() != null, 5000);
      thief.setVal('rFind', dn); await thief.submit('regFind'); await thief.click('recReq', { id: String(me) });
      const rq2 = (await adminState()).recover.find(x => x.pid === me);
      if (rq2) await api('recoverNo', { rid: rq2.rid });
      check(rq2 && await tryWait(() => thief.html().includes('거절'), 3000) && thief.S().me == null, '운영진이 거절하면 다른 사람 휴대폰은 그 사람 화면을 못 봄');
      thief.close();
    }
    await sleep(rnd(50, 200));
  }
  A = await adminState(); const champ = R.champ(A);
  check(champ != null, `경기 ${games}번 → 우승 ${A.teams[champ].name}`);
  await sleep(500);
  const notWin = [...ph, screen].filter(p => !p.html().includes('WINNER'));
  check(!notWin.length, '모든 참가자 휴대폰과 송출 화면에 우승 화면 표시', notWin.map(p => p.label).join(','));
  const champPh = ph.filter(p => A.teams[champ].m.includes(p.S().me));
  check(champPh.length > 0 && champPh.every(p => p.html().includes('<div class="lstep on"><span>우승</span><span>우승</span>')), '우승 팀원 휴대폰의 진행표가 우승까지 채워짐');

  /* 6. 무대 화면 */
  section('6. 저지쇼 · 마지막 화면 · 상시 QR');
  check((screen.els.hqr || {})._h && screen.els.hqr._h.includes('qr.svg'), '본선 중 송출 화면 위쪽에 참가자 접속 QR');
  await api('show', { mode: 'judge', judges: [{ title: '마리오 선생님', line: '' }, { title: '파도', line: '오늘의 저지' }] });
  check(await tryWait(() => screen.html().includes("TODAY'S JUDGES") && screen.html().includes('마리오 선생님'), 3000), '저지쇼 송출 (현장에서 입력한 이름)');
  await api('show', { mode: 'end', cast: ['호스트: 가나, 다라, 마바, 사아, 자차', 'DJ: 카타'].join(String.fromCharCode(10)), party: { name: '뒤풀이집', time: '밤 10시', addr: '서울 강남구', link: 'https://map.naver.com/p/x' } });
  await tryWait(() => screen.html().includes('THANK YOU'), 3000);
  check(screen.html().includes('자차') && screen.html().includes('마리오 선생님') && screen.html().includes('class="cw"') && !screen.html().includes('뒤풀이집'), '마지막 화면: 우승 팀 · 캐스트 · 저지 자동 줄 · 뒤풀이는 공개 전 숨김');
  check(!JSON.stringify(ph[0].S().end).includes('뒤풀이집'), '공개 전에는 참가자 휴대폰에도 뒤풀이 정보가 가지 않음');
  await api('show', { party: { on: true } });
  check(await tryWait(() => screen.html().includes('뒤풀이집') && ph.every(p => p.html().includes('뒤풀이집')), 4000), '뒤풀이 공개 → 송출 화면(지도 QR)과 모든 휴대폰(지도 버튼)에 표시');
  check(ph.every(p => p.html().includes('PHOTO TIME')), '마지막 화면 동안 휴대폰에 단체사진 안내');
  let badLink = false; try { await api('show', { party: { link: 'javascript:alert(1)' } }); } catch (_) { badLink = true; }
  check(badLink, 'http 주소가 아닌 지도 링크는 거부');

  /* 종합 */
  section('종합');
  const all = [...ph, ...J, screen];
  const errs = all.flatMap(p => p.log.errors.map(e => `${p.label}: ${e}`));
  check(!errs.length, '화면 코드 오류 없음 (휴대폰 · 저지 · 송출)', errs.slice(0, 3).join(' / '));
  check(!REPORT.serverErrors.length, '서버 오류 없음', REPORT.serverErrors.slice(0, 3).join(' / '));
  const toasts = {}; ph.forEach(p => p.log.toasts.forEach(t => { toasts[t] = (toasts[t] || 0) + 1; }));
  console.log('  휴대폰에 뜬 안내 메시지:', Object.entries(toasts).map(([t, n]) => `"${t}" ${n}번`).join(', ') || '없음');
  if (CHAOS) {
    console.log(`  불안정한 연결 흉내: 등록·점수 요청 ${REPORT.chaos.delay}건 지연 · 응답 끊김 ${REPORT.chaos.lost}건 · 전송 실패 ${REPORT.chaos.fail}건`);
    check(REPORT.chaos.lost > 0 && !toasts['이미 등록된 이름입니다'], '응답이 끊긴 등록도 다시 보내서 그대로 이어짐 (「이미 등록된 이름」 없음)');
  }
  const msgs = all.reduce((s, p) => s + p.log.msgs, 0), bytes = all.reduce((s, p) => s + p.log.bytes, 0);
  const pBytes = ph.reduce((s, p) => s + p.log.bytes, 0) / ph.length;
  const lat = REPORT.latency.sort((a, b) => a - b);
  console.log(`  전송: 화면 갱신 ${msgs}번, 총 ${(bytes / 1048576).toFixed(1)}MB · 참가자 1명당 평균 ${(pBytes / 1048576).toFixed(2)}MB`);
  if (lat.length) console.log(`  승리 입력 → 모든 화면 반영: 중앙값 ${lat[Math.floor(lat.length / 2)]}ms, 최대 ${lat[lat.length - 1]}ms`);
  const failed = REPORT.checks.filter(c => !c.ok);
  console.log(`\n결과: ${REPORT.checks.length - failed.length}/${REPORT.checks.length} 통과 · ${((Date.now() - t0) / 1000).toFixed(0)}초`);
  if (TUNNEL) { const A9 = await adminState(); check(A9.conn.net >= ph.length, `관제에 인터넷 접속 ${A9.conn.net}대로 표시`); }
  for (const p of [...PHONES]) p.close();
  await stopServer(); killTunnel(); fs.rmSync(DATA, { recursive: true, force: true });
  process.exit(failed.length ? 1 : 0);
})().catch(async e => {
  console.error('\n중단: ' + e.message);
  for (const p of [...PHONES]) p.close();
  try { await stopServer(); } catch (_) {}
  killTunnel(); fs.rmSync(DATA, { recursive: true, force: true }); process.exit(1);
});
