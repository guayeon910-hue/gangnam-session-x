/* 대회 규칙: 서버와 브라우저가 같이 쓰는 순수 함수 모음 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const CHAR_NAMES = '불꽃 번개 바위 회오리 송곳 바람 비상 강철 폭풍 독수리 늑대 호랑이 표범 송골매 코브라 전갈 해골 유령 도깨비 망치 톱니 용수철 팽이 화산 빙하 천둥 태풍 모래폭풍 그림자 달빛 태양 혜성 은하 네온 철가면 고무줄 문어 원숭이 고양이 개구리 불곰 여우 까마귀 상어 황소 코뿔소 두더지 박쥐 메아리 지진 독사 올빼미 펭귄 판다 사자 하이에나 고릴라 해파리 가오리 매머드 불사조 백호 흑룡 낙뢰'.split(' ');
  const PHASES = ['참가 등록', '예선 심사', '조 편성', '대진 추첨', '본선 대진'];
  const MIN_PEOPLE = 6;

  /* 팀 수 계산
     four: 3명 팀 ⌊N/3⌋개, 남는 1~2명은 4번째 멤버로
     two : 팀 ⌈N/3⌉개, 모자라는 1~2자리는 2명 팀으로 */
  const teamPlan = (N, mode) => {
    if (mode === 'two') { const T = Math.ceil(N / 3); return { T, two: 3 * T - N, four: 0 }; }
    const T = Math.floor(N / 3); return { T, two: 0, four: N - 3 * T };
  };

  /* 두 저지 순위를 번갈아 합침: 저지1 1위, 저지2 1위, 저지1 2위 ... */
  const interleave = lists => {
    const o = []; const L = Math.max(0, ...lists.map(l => l.length));
    for (let k = 0; k < L; k++) lists.forEach((l, j) => { if (k < l.length) o.push({ id: l[k], j, k }); });
    return o;
  };

  /* 저지별 A/B 경계: [A조 인원, A+B조 인원] */
  const judgeCuts = (sizes, T) => {
    const o = interleave(sizes.map(n => Array.from({ length: n }, (_, k) => k)));
    const c = sizes.map(() => [0, 0]);
    o.forEach((x, idx) => { if (idx < T) c[x.j][0]++; if (idx < 2 * T) c[x.j][1]++; });
    return c;
  };

  /* 팀 편성. ranks = 저지별 순위(참가자 id 배열)
     A(리더)=상위 T명, B(메인)=다음 T명, C(서브)=나머지. 팀 순서(=추첨 순서)는 리더 순위 순.
     rnd(0~1 난수)를 주면: 리더마다 B에서 무작위 한 명, C에서 무작위 한 명 (대회 방식).
       남는 사람(four)·빈자리(two)도 무작위 팀에.
     rnd가 없으면 정해진 순서: B는 역순, C는 앞에서부터 (시험용) */
  const buildTeams = (ranks, mode, rnd) => {
    const o = interleave(ranks); const { T } = teamPlan(o.length, mode);
    const A = o.slice(0, T), B = o.slice(T, 2 * T), C = o.slice(2 * T);
    const teams = A.map((x, i) => ({ name: `${i + 1}팀`, named: false, lj: x.j, lk: x.k, m: [x.id] }));
    if (rnd) {
      const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
      mix(B).forEach((x, i) => teams[i].m.push(x.id));
      let order = []; mix(C).forEach((x, k) => { if (k % T === 0) order = mix(teams.map((_, i) => i)); teams[order[k % T]].m.push(x.id); }); // 한 바퀴마다 팀 순서를 새로 섞어 한 팀에 둘씩 안 가게
      return teams;
    }
    teams.forEach((t, i) => { const b = B[T - 1 - i]; if (b) t.m.push(b.id); });
    C.forEach((x, k) => teams[k % T].m.push(x.id));
    return teams;
  };

  const roleAt = k => (k === 0 ? 'lead' : k === 1 ? 'mid' : 'van');
  const bracketSize = T => { let B = 2; while (B < T) B *= 2; return B; };
  const roundNames = B => { const o = []; for (let s = B; s >= 2; s /= 2) o.push(s === 2 ? '결승' : `${s}강`); return o; };
  const newRes = B => { const o = []; for (let n = B / 2; n >= 1; n /= 2) o.push(Array(n).fill(null)); return o; };

  /* 대진: slots 값 = 팀 번호, -1 = 부전승, null = 빈자리 */
  const matches = st => {
    const out = []; let src = st.slots || []; let r = 0;
    for (let n = src.length / 2; n >= 1; n /= 2, r++) {
      const row = [];
      for (let i = 0; i < n; i++) {
        const a = src[2 * i], b = src[2 * i + 1];
        row.push({ r, i, a: a == null ? null : a, b: b == null ? null : b, w: st.res && st.res[r] && st.res[r][i] != null ? st.res[r][i] : null });
      }
      out.push(row); src = (st.res && st.res[r]) || [];
    }
    return out;
  };
  const placed = (st, t) => st.slots.includes(t);
  const byesLeft = st => (st.slots.length - st.teams.length) - st.slots.filter(v => v === -1).length;
  const curPicker = st => (st.slots.length ? st.teams.findIndex((_, i) => !placed(st, i)) : -1);
  const drawDone = st => st.slots.length > 0 && st.slots.every(v => v != null);
  const real = v => v != null && v >= 0;
  const nextMatch = st => matches(st).flat().find(m => m.w == null && real(m.a) && real(m.b));
  const champ = st => (st.res && st.res.length ? st.res[st.res.length - 1][0] : null);
  /* 본선 시작: 부전승 경기는 자동 진출 */
  const startFinals = st => {
    st.res = newRes(st.slots.length);
    st.res[0].forEach((_, i) => { if (st.slots[2 * i + 1] === -1) st.res[0][i] = st.slots[2 * i]; });
  };
  const setWin = (st, r, i, t) => {
    const m = matches(st)[r] && matches(st)[r][i];
    if (!m || !real(m.a) || !real(m.b) || (t !== m.a && t !== m.b)) return false;
    if (st.res[r][i] === t) return true;
    st.res[r][i] = t;
    for (let k = r + 1; k < st.res.length; k++) { i >>= 1; st.res[k][i] = null; }
    return true;
  };

  /* 점수 */
  const validScore = (v, s) => typeof v === 'number' && isFinite(v) && v >= s.scoreMin - 1e-9 && v <= s.scoreMax + 1e-9 &&
    Math.abs(Math.round((v - s.scoreMin) / s.scoreStep) * s.scoreStep + s.scoreMin - v) < 1e-6;
  /* 점수 높은 순, 같은 점수는 저지가 정한 순서(order) */
  const judgeSorted = (scores, order) => {
    const pos = new Map(order.map((id, k) => [id, k]));
    return order.slice().sort((a, b) => {
      const sa = scores[a], sb = scores[b];
      if (sa == null && sb == null) return pos.get(a) - pos.get(b);
      if (sa == null) return 1; if (sb == null) return -1;
      return sb - sa || pos.get(a) - pos.get(b);
    });
  };
  /* A/B, B/C 경계에 걸친 동점 묶음 */
  const tieRuns = (sorted, scores, cuts) => {
    const runs = [];
    cuts.forEach(c => {
      if (c <= 0 || c >= sorted.length) return;
      const v = scores[sorted[c - 1]];
      if (v == null || scores[sorted[c]] !== v) return;
      let s = c - 1, e = c;
      while (s > 0 && scores[sorted[s - 1]] === v) s--;
      while (e < sorted.length - 1 && scores[sorted[e + 1]] === v) e++;
      const key = sorted.slice(s, e + 1).slice().sort((x, y) => x - y).join(',');
      if (!runs.some(r => r.key === key)) runs.push({ s, e, key, v });
    });
    return runs;
  };
  /* 저지 i의 경계 위치 */
  const cutsFor = (st, ji) => {
    const sizes = st.judges.map((_, j) => st.people.filter(p => p.grp === j).length);
    const { T } = teamPlan(st.people.length, st.settings.extra);
    return judgeCuts(sizes, T)[ji];
  };
  const submitBlock = (st, ji, j) => {
    const ids = st.people.filter(p => p.grp === ji).map(p => p.id);
    const miss = ids.filter(id => j.scores[id] == null).length;
    if (miss) return `아직 점수가 없는 참가자 ${miss}명`;
    const sorted = judgeSorted(j.scores, j.order);
    const runs = tieRuns(sorted, j.scores, cutsFor(st, ji)).filter(r => !j.tieOk.includes(r.key));
    if (runs.length) return '조 경계에 동점이 있습니다. 순위 탭에서 순서를 정하고 확정하세요';
    return '';
  };

  return { CHAR_NAMES, PHASES, MIN_PEOPLE, teamPlan, interleave, judgeCuts, buildTeams, roleAt, bracketSize, roundNames, newRes,
    matches, placed, byesLeft, curPicker, drawDone, real, nextMatch, champ, startFinals, setWin,
    validScore, judgeSorted, tieRuns, cutsFor, submitBlock };
});
