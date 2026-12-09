/* 리허설: 서버 API로 가짜 참가자·저지를 돌려 1~5단계를 끝까지 진행
   사용: node scripts/sim.js [인원=48] [--mode=four|two] [--stop=0..4] [--keep]
   --keep 이 없으면 시작 전에 초기화합니다 (지우기 전 data/ 에 자동 백업) */
const R = require('../lib/rules');
const BASE = process.env.BASE || 'http://localhost:3300';
const args = process.argv.slice(2);
const N = +(args.find(a => /^\d+$/.test(a)) || 48);
const opt = k => { const a = args.find(x => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : null; };
const mode = opt('mode') || 'four';
const stop = opt('stop') != null ? +opt('stop') : 4;

const post = async (body, expectFail) => {
  const r = await fetch(BASE + '/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (expectFail) { if (r.ok) throw new Error(`${body.type}: 거부돼야 하는데 통과함`); return j.error; }
  if (!r.ok) throw new Error(`${body.type}: ${j.error}`);
  return j;
};
const admin = (type, data = {}, f) => post({ type, admin: true, ...data }, f);
const state = async () => {
  const ac = new AbortController();
  const r = await fetch(BASE + '/api/stream?role=admin', { signal: ac.signal });
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) { const { value } = await reader.read(); buf += dec.decode(value, { stream: true }); const m = buf.match(/data: (.*)\n\n/); if (m) { ac.abort(); return JSON.parse(m[1]); } }
};
const rnd = () => Math.random();
const pick = a => a[Math.floor(rnd() * a.length)];
const ok = (cond, msg) => { if (!cond) throw new Error('확인 실패: ' + msg); console.log('  ✓ ' + msg); };

(async () => {
  console.log(`리허설: ${N}명, 남는 인원 ${mode === 'four' ? '4명 팀' : '2명 팀'}`);
  if (!args.includes('--keep')) await admin('reset');
  await admin('settings', { cap: Math.max(N, 6), extra: mode });
  let S = await state();

  /* 1. 등록 */
  const chars = R.CHAR_NAMES.map((_, i) => i).sort(() => rnd() - 0.5);
  const roster = S.roster.filter(r => !r.used);
  let usedCh = null;
  for (let k = S.people.length; k < N; k++) {
    if (k === N - 1 && usedCh != null) { const e = await post({ type: 'register', name: '중복테스트', dn: '중복캐릭터', ch: usedCh }, true); ok(/선점/.test(e), `이미 고른 캐릭터 거부 ("${e}")`); }
    const r = roster.shift(); const ch = chars.shift(); usedCh = ch;
    if (r) await post({ type: 'register', sv: r.i, ch });
    else await post({ type: 'register', name: `테스트${k}`, dn: `참가자${k}`, ch });
  }
  S = await state();
  ok(S.people.length === N, `${N}명 등록`);
  const e0 = await post({ type: 'register', name: '정원초과', dn: '정원초과', ch: chars[0] }, true); ok(/정원|마감/.test(e0), `정원 초과 등록 거부 ("${e0}")`);
  if (stop === 0) return console.log('등록 단계에서 멈춤');

  /* 2. 심사 */
  await admin('next'); S = await state(); ok(S.phase === 1, '예선 심사 시작');
  for (const [ji, j] of S.judges.entries()) {
    const ids = S.people.filter(p => p.grp === ji).map(p => p.id);
    for (const id of ids) await post({ type: 'score', c: j.code, id, v: 1 + Math.floor(rnd() * 10) });
    await post({ type: 'score', c: j.code, id: ids[0], v: 10.3 }, true).then(() => ok(true, '단위에 안 맞는 점수 거부'));
    S = await state(); const J = S.judges[ji];
    const runs = R.tieRuns(R.judgeSorted(J.scores, J.order), J.scores, R.cutsFor(S, ji));
    if (runs.length) { await post({ type: 'submit', c: j.code }, true); ok(true, `${j.name}: 경계 동점 ${runs.length}묶음 → 확정 전 제출 거부`); }
    for (const r of runs) await post({ type: 'tieOk', c: j.code, key: r.key });
    await post({ type: 'submit', c: j.code });
  }
  S = await state();
  ok(S.phase === 2, '두 저지 제출 → 팀 편성 자동 공개');
  const plan = R.teamPlan(N, mode);
  ok(S.teams.length === plan.T, `팀 ${plan.T}개 (${S.teams.map(t => t.m.length).join('')})`);
  ok(S.teams.flatMap(t => t.m).length === N, '모든 참가자가 한 팀씩');
  if (stop === 1) return;

  /* 3. 팀 이름: 리더만 */
  const tok = id => S.people.find(p => p.id === id).token;
  await post({ type: 'teamName', t: tok(S.teams[0].m[1]), name: '메인이바꿈' }, true).then(() => ok(true, '리더가 아니면 팀 이름 거부'));
  for (const [i, t] of S.teams.entries()) if (i % 4) await post({ type: 'teamName', t: tok(t.m[0]), name: `크루${i + 1}` });
  if (stop === 2) return;

  /* 4. 추첨: 지금 차례 리더만 */
  await admin('next'); S = await state(); ok(S.phase === 3, `대진 추첨 시작 · ${R.roundNames(S.slots.length)[0]}, 부전승 ${S.slots.length - S.teams.length}`);
  let first = true;
  while (R.curPicker(S) >= 0) {
    const c = R.curPicker(S); const t = tok(S.teams[c].m[0]);
    const empty = []; for (let m = 0; m < S.slots.length / 2; m++) if (S.slots[2 * m] == null) empty.push(m);
    if (first) { const other = S.teams.findIndex((_, i) => i !== c); await post({ type: 'pickMatch', t: tok(S.teams[other].m[0]), m: empty[0] }, true); ok(true, '차례가 아닌 리더의 추첨 거부'); first = false; }
    const byes = R.byesLeft(S);
    await post({ type: 'pickMatch', t, m: pick(empty) });
    if (!byes) { S = await state(); const c2 = R.curPicker(S); await post({ type: 'pickOpp', t, team: pick(S.teams.map((_, i) => i).filter(i => i !== c2 && !R.placed(S, i))) }); }
    S = await state();
  }
  ok(R.drawDone(S), '추첨 완료');
  ok(S.slots.filter(v => v === -1).length === S.slots.length - S.teams.length, '부전승 자리 수 맞음');
  if (stop === 3) return;

  /* 5. 본선 */
  await admin('next'); S = await state(); ok(S.phase === 4, '본선 시작');
  let m, games = 0;
  while ((m = R.nextMatch(S))) { await admin('win', { r: m.r, i: m.i, team: rnd() < 0.5 ? m.a : m.b }); S = await state(); games++; }
  const ch = S.teams[R.champ(S)];
  ok(ch, `경기 ${games}번 → 우승 ${ch.name} (${ch.m.map(id => S.people.find(p => p.id === id).dn).join(', ')})`);
})().catch(e => { console.error('\n실패: ' + e.message); process.exit(1); });
