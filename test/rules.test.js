const test = require('node:test');
const assert = require('node:assert');
const R = require('../lib/rules');

const ranksFor = N => {
  const ids = Array.from({ length: N }, (_, i) => i);
  return ids.map(id => ({ id, j: id % 2, k: Math.floor(id / 2) }));
};
const sizes = teams => teams.map(t => t.m.length).sort().join('');

test('팀 편성: 인원별 팀 수와 팀 인원', () => {
  const cases = [
    [48, 'four', 16, { 3: 16 }], [48, 'two', 16, { 3: 16 }],
    [47, 'four', 15, { 3: 13, 4: 2 }], [47, 'two', 16, { 3: 15, 2: 1 }],
    [46, 'four', 15, { 3: 14, 4: 1 }], [46, 'two', 16, { 3: 14, 2: 2 }],
    [45, 'four', 15, { 3: 15 }], [42, 'two', 14, { 3: 14 }],
    [50, 'four', 16, { 3: 14, 4: 2 }], [50, 'two', 17, { 3: 16, 2: 1 }],
  ];
  for (const [N, mode, T, dist] of cases) {
    const teams = R.buildTeams(ranksFor(N), mode);
    assert.strictEqual(teams.length, T, `${N} ${mode}`);
    const got = {}; teams.forEach(t => { got[t.m.length] = (got[t.m.length] || 0) + 1; });
    assert.deepStrictEqual(got, Object.fromEntries(Object.entries(dist).map(([k, v]) => [k, v])), `${N} ${mode}`);
    const all = teams.flatMap(t => t.m).sort((a, b) => a - b);
    assert.deepStrictEqual(all, Array.from({ length: N }, (_, i) => i), '모든 사람이 정확히 한 팀');
  }
});

test('팀 편성: 리더는 A조, 메인은 역순', () => {
  const teams = R.buildTeams(ranksFor(48), 'four');
  // 합친 순서: 0,1,2,3... 이므로 리더 = 0..15, 메인 = 31..16
  assert.deepStrictEqual(teams.map(t => t.m[0]), Array.from({ length: 16 }, (_, i) => i));
  assert.deepStrictEqual(teams.map(t => t.m[1]), Array.from({ length: 16 }, (_, i) => 31 - i));
  assert.deepStrictEqual(teams.map(t => t.m[2]), Array.from({ length: 16 }, (_, i) => 32 + i));
});

test('팀 편성(대회 방식): 리더마다 B·C에서 무작위 한 명씩', () => {
  let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const seen = new Set();
  for (const [N, mode] of [[48, 'four'], [47, 'four'], [50, 'four'], [47, 'two'], [46, 'two'], [7, 'two'], [6, 'four']]) {
    const det = R.buildTeams(ranksFor(N), mode);
    for (let r = 0; r < 30; r++) {
      const teams = R.buildTeams(ranksFor(N), mode, rnd); const T = teams.length;
      const pos = new Map(ranksFor(N).map((x, k) => [x.id, k]));
      assert.strictEqual(T, det.length, `${N} ${mode} 팀 수`);
      assert.strictEqual(sizes(teams), sizes(det), `${N} ${mode} 팀 인원 분포`);
      assert.deepStrictEqual(teams.map(t => t.m[0]), det.map(t => t.m[0]), '리더·팀 순서는 리더 순위 순 그대로');
      assert.ok(teams.every(t => t.m.length < 2 || (pos.get(t.m[1]) >= T && pos.get(t.m[1]) < 2 * T)), '두 번째는 B조');
      assert.ok(teams.every(t => t.m.slice(2).every(id => pos.get(id) >= 2 * T)), '나머지는 C조');
      assert.deepStrictEqual(teams.flatMap(t => t.m).sort((a, b) => a - b), Array.from({ length: N }, (_, i) => i), '모든 사람이 정확히 한 팀');
      if (N === 48) seen.add(JSON.stringify(teams.map(t => t.m)));
    }
  }
  assert.ok(seen.size > 25, '뽑을 때마다 짝이 달라짐');
});

test('터널 주소 읽기: 발급 실패 문구의 api 주소를 받은 주소로 착각하지 않음', () => {
  const { pickUrl } = require('../lib/tunnel');
  assert.strictEqual(pickUrl('INF Requesting new quick Tunnel on trycloudflare.com...\nfailed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": context deadline exceeded'), '');
  assert.strictEqual(pickUrl('INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |\nINF |  https://brave-lion-river-cloud.trycloudflare.com  |'), 'https://brave-lion-river-cloud.trycloudflare.com');
  assert.strictEqual(pickUrl('see https://api.trycloudflare.com/tunnel'), '');
});

test('전체 점수로 48명을 나누고 두 저지 사이의 경계 동점을 반영한다', () => {
  const people = Array.from({ length: 48 }, (_, id) => ({ id, grp: id < 24 ? 0 : 1 }));
  const judges = [{ scores: {} }, { scores: {} }];
  for (const p of people) judges[p.grp].scores[p.id] = 100 - p.id;
  const st = { people, judges, tieOrder: people.map(p => p.id).reverse() };
  let rows = R.overallRanks(st);
  assert.deepStrictEqual(R.buildTeams(rows, 'four').map(t => t.m[0]), people.slice(0, 16).map(p => p.id));
  judges[1].scores[47] = 85;
  rows = R.overallRanks(st);
  assert.strictEqual(rows[15].id, 47);
  assert.deepStrictEqual(R.cutoffTies(rows, 'four').map(r => r.key), ['15,47']);
  st.tieOrder.reverse();
  assert.strictEqual(R.overallRanks(st)[15].id, 15);
});

test('대진표 크기와 부전승', () => {
  assert.strictEqual(R.bracketSize(16), 16);
  assert.strictEqual(R.bracketSize(14), 16);
  assert.strictEqual(R.bracketSize(17), 32);
  assert.deepStrictEqual(R.roundNames(16), ['16강', '8강', '4강', '결승']);
});

const drawAll = (st, rnd) => {
  let guard = 0;
  while (R.curPicker(st) >= 0 && guard++ < 100) {
    const c = R.curPicker(st);
    const empty = []; for (let m = 0; m < st.slots.length / 2; m++) if (st.slots[2 * m] == null) empty.push(m);
    const m = empty[Math.floor(rnd() * empty.length)];
    if (R.byesLeft(st) > 0) { st.slots[2 * m] = c; st.slots[2 * m + 1] = -1; continue; }
    const opp = st.teams.map((_, i) => i).filter(i => i !== c && !R.placed(st, i));
    st.slots[2 * m] = c; st.slots[2 * m + 1] = opp[Math.floor(rnd() * opp.length)];
  }
};

test('14팀 추첨 → 부전승 2개, 본선 끝까지', () => {
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const st = { teams: R.buildTeams(ranksFor(42), 'four'), slots: [] };
  st.slots = Array(R.bracketSize(st.teams.length)).fill(null);
  assert.strictEqual(R.byesLeft(st), 2);
  drawAll(st, rnd);
  assert.ok(R.drawDone(st));
  assert.strictEqual(st.slots.filter(v => v === -1).length, 2);
  assert.deepStrictEqual(st.slots.filter(v => v === 0 || v === 1).length, 2, '1·2번 팀이 부전승을 가져감');
  assert.ok([0, 1].every(t => st.slots[st.slots.indexOf(t) + 1] === -1));
  R.startFinals(st);
  assert.strictEqual(st.res[0].filter(v => v != null).length, 2);
  let m, n = 0;
  while ((m = R.nextMatch(st)) && n++ < 50) R.setWin(st, m.r, m.i, m.a);
  assert.strictEqual(n, 13, '14팀이면 경기 13번');
  assert.ok(R.champ(st) != null);
});

test('승자 수정 시 다음 라운드 초기화', () => {
  const st = { teams: R.buildTeams(ranksFor(12), 'four'), slots: [0, 1, 2, 3] };
  R.startFinals(st);
  R.setWin(st, 0, 0, 0); R.setWin(st, 0, 1, 2); R.setWin(st, 1, 0, 0);
  assert.strictEqual(R.champ(st), 0);
  R.setWin(st, 0, 0, 1);
  assert.strictEqual(R.champ(st), null);
  assert.strictEqual(R.setWin(st, 0, 0, 3), false, '그 경기에 없는 팀은 거부');
});

test('점수 정렬과 경계 동점', () => {
  const scores = { 1: 9, 2: 8, 3: 8, 4: 7, 5: 8 };
  const order = [1, 2, 3, 4, 5];
  const sorted = R.judgeSorted(scores, order);
  assert.deepStrictEqual(sorted, [1, 2, 3, 5, 4]);
  const runs = R.tieRuns(sorted, scores, [2, 4]);
  assert.deepStrictEqual(runs.map(r => r.key), ['2,3,5']);
  assert.ok(R.validScore(7.5, { scoreMin: 1, scoreMax: 10, scoreStep: 0.5 }));
  assert.ok(!R.validScore(7.3, { scoreMin: 1, scoreMax: 10, scoreStep: 0.5 }));
  assert.ok(!R.validScore(11, { scoreMin: 1, scoreMax: 10, scoreStep: 0.5 }));
});
