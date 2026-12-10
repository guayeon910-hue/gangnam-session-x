/* 저지 휴대폰: 코드 입장 → 점수 → 순위 확인 → 제출 */
const JK = 'gsx_judge';
const QC = new URLSearchParams(location.search).get('code'); // 관제에서 「종이 점수 입력」으로 연 창: 이 창에서만 그 저지로 입장
const KK = 'gsx_jkey'; // 입장 열쇠: 같은 와이파이의 누군가가 코드를 여러 번 틀려 잠겨도 이 휴대폰은 계속 채점
let code = QC || localStorage.getItem(JK) || '', jkey = QC ? '' : localStorage.getItem(KK) || '', jerr = '', TAB = 'score';
const keep = (c, k) => { if (!QC) { localStorage.setItem(JK, c); if (k) localStorage.setItem(KK, k); else localStorage.removeItem(KK); } };
const forget = () => { code = ''; jkey = ''; if (!QC) { localStorage.removeItem(JK); localStorage.removeItem(KK); } Net.extra = {}; };

/* 점수 보내기: 데이터(LTE) 접속에서는 요청 순서가 바뀌거나 끊길 수 있어서
   - PEND: 아직 못 보낸 점수 (참가자 id → 점수, null은 지우기). 한 번에 모아 한 요청으로, 앞 요청이 끝난 뒤에만 다음을 보냄
     → +를 빠르게 눌러도 마지막 점수가 남음. 연결이 끊기면 2초마다 다시 보내고, 새로고침해도 이 휴대폰에 남아 있다가 다시 보냄
   - SENT: 보냈지만 서버 화면에 아직 안 나타난 점수. 그사이 늦게 온 옛 화면 때문에 점수가 잠깐 사라져 보이지 않게 유지 */
const PEND = new Map(), SENT = new Map(); let sending = false, pendLoaded = false;
const PK = () => 'gsx_pend_' + code;
const savePend = () => { try { if (!code) return; if (PEND.size) localStorage.setItem(PK(), JSON.stringify([...PEND])); else localStorage.removeItem(PK()); } catch (_) {} };
const loadPend = () => { try { JSON.parse(localStorage.getItem(PK()) || '[]').forEach(([id, v]) => { if (!PEND.has(id)) PEND.set(id, v); }); } catch (_) {} };
const overlay = () => {
  const j = S && S.ji != null && S.judges[S.ji]; if (!j || !j.scores) return; const now = Date.now();
  SENT.forEach((x, id) => {
    const cur = j.scores[id];
    if ((x.v == null ? cur == null : cur === x.v) || now - x.at > 10000) SENT.delete(id); // 서버에 반영된 것이 보이면 끝
    else if (x.v == null) delete j.scores[id]; else j.scores[id] = x.v;
  });
  PEND.forEach((v, id) => { if (v == null) delete j.scores[id]; else j.scores[id] = v; });
};
const flushScores = async () => {
  if (sending) return; sending = true;
  while (PEND.size) {
    const list = [...PEND];
    const x = await post('scores', { list });
    if (x.net) { render(); await sleepMs(2000); continue; } // 연결 실패: 같은 점수를 다시 보냄 (서버는 같은 값을 다시 받아도 그대로)
    list.forEach(([id, v]) => { if (PEND.get(id) === v) { PEND.delete(id); if (!x.err) SENT.set(id, { v, at: Date.now() }); } }); // 보내는 동안 또 바뀌었으면 새 점수를 이어서 보냄
    if (x.err) { toast(x.err); list.forEach(([id]) => PEND.delete(id)); }
    savePend();
  }
  sending = false; render();
};

const start = () => {
  Net.extra = code ? { c: code, ...(jkey ? { k: jkey } : {}) } : {};
  connect('role=j&c=' + encodeURIComponent(code) + (jkey ? '&k=' + jkey : ''), s => {
    setS(s);
    if (s.ji != null && !pendLoaded) { pendLoaded = true; loadPend(); if (PEND.size) flushScores(); }
    overlay();
    if (code && s.ji == null) { forget(); jerr = '코드가 바뀌었거나 맞지 않습니다. 다시 입력하세요'; }
    render();
  });
};

const st = () => S.settings;
const snap = v => { const s = st(); return Math.min(s.scoreMax, Math.max(s.scoreMin, s.scoreMin + Math.round((v - s.scoreMin) / s.scoreStep) * s.scoreStep)); };
const mid = () => snap((st().scoreMin + st().scoreMax) / 2);
const J = () => S.judges[S.ji];
const myList = () => byNo(S.people.filter(p => p.grp === S.ji));

const login = () => `<h3 style="margin-top:4px">저지 입장</h3><form id="jForm"><input type="text" id="jCode" inputmode="numeric" maxlength="4" placeholder="저지 코드 4자리" autocomplete="off"><button class="btn or full" type="submit">입장</button></form>${jerr ? `<div class="err">${esc(jerr)}</div>` : ''}<p class="small">코드는 운영진에게 받으세요.</p>`;

const scoreRow = p => {
  const v = J().scores[p.id];
  return `<div class="srow${v != null ? ' done' : ''}">${face(p.ch)}<div>${who(p)}<div class="meta">${heat(p)}그룹 ${pad(p.no)}번</div></div>
  <div class="stp"><button type="button" data-act="sc" data-id="${p.id}" data-d="-1" aria-label="${esc(p.dn)} 점수 내리기">−</button><input id="sc${p.id}" data-live data-id="${p.id}" class="${v != null ? 'set' : ''}" type="number" inputmode="decimal" step="${st().scoreStep}" min="${st().scoreMin}" max="${st().scoreMax}" value="${v != null ? v : ''}" placeholder="—" aria-label="${esc(p.dn)} 점수"><button type="button" data-act="sc" data-id="${p.id}" data-d="1" aria-label="${esc(p.dn)} 점수 올리기">+</button></div></div>`;
};

const rankList = (live) => {
  const j = J(); const sorted = live ? Rr.judgeSorted(j.scores, j.order) : j.ranks; const cuts = Rr.cutsFor(S, S.ji);
  const runs = live ? Rr.tieRuns(sorted, j.scores, cuts) : [];
  const tierName = k => (k < cuts[0] ? 'lead' : k < cuts[1] ? 'mid' : 'van');
  let h = ''; const scored = sorted.filter(id => j.scores[id] != null).length;
  sorted.forEach((id, k) => {
    const p = P(id), v = j.scores[id];
    if (k === cuts[0]) h += `<div class="cut">↑ A조 ${cuts[0]}명 · B조 ↓</div>`;
    if (k === cuts[1]) h += `<div class="cut">↑ B조 ${cuts[1] - cuts[0]}명 · C조 ↓</div>`;
    const run = runs.find(r => k >= r.s && k <= r.e);
    h += `<div class="rrow${run && !j.tieOk.includes(run.key) ? ' tie' : ''}"><span class="rk">${v != null ? k + 1 : '·'}</span>${face(p.ch)}<span>${who(p)}</span><span class="sc">${fmtScore(v)}</span>${run ? `<span class="mv"><button data-act="tm" data-id="${id}" data-d="-1" aria-label="위로"${k === run.s ? ' disabled' : ''}>▲</button><button data-act="tm" data-id="${id}" data-d="1" aria-label="아래로"${k === run.e ? ' disabled' : ''}>▼</button></span>` : (v != null ? tagFor(tierName(k)) : '<span></span>')}</div>`;
    if (run && k === run.e) h += j.tieOk.includes(run.key) ? `<div class="tiebox">동점 ${run.e - run.s + 1}명 순서 확정됨 ✓ <span class="small">(▲▼로 바꿀 수 있습니다)</span></div>` : `<div class="tiebox">${fmtScore(run.v)}점 동점 ${run.e - run.s + 1}명이 조 경계에 걸려 있습니다. ▲▼로 순서를 정하고 확정하세요.<button class="btn or full" data-act="tok" data-key="${run.key}">이 순서로 확정</button></div>`;
  });
  if (live && scored < sorted.length) h = `<p class="small">채점한 ${scored}명 기준 순위입니다. 점수 없는 참가자는 맨 아래에 있습니다.</p>` + h;
  return h;
};

const render = () => {
  if (!S) return;
  const pb = $('pb');
  if (S.ji == null) { paint(pb, login()); return; }
  const j = J(), list = myList(), N = list.length;
  let h = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div><div class="small">${esc(j.name)} 심사 · 배정 ${N}명</div><b style="font-size:20px">${esc(j.name)} 저지</b></div><button class="btn" data-act="jout">나가기</button></div>`;
  if (S.phase === 0) { paint(pb, h + `<div class="box">참가 등록 중입니다. 등록이 마감되면 채점이 열립니다. 지금 배정된 참가자를 미리 볼 수 있습니다.</div><div style="margin-top:10px">${byHeat(list, p => `<div class="jrow">${'<span class="rk">·</span>'}${face(p.ch)}<span>${who(p)}</span><span class="small">${heat(p)}그룹<br>${pad(p.no)}번</span></div>`)}</div>`); return; }
  if (!j.submitted && S.phase === 1) {
    const done = list.filter(p => j.scores[p.id] != null).length; const cuts = Rr.cutsFor(S, S.ji);
    h += `<div class="box">점수 ${st().scoreMin}~${st().scoreMax}점 (${st().scoreStep}점 단위) · 채점 <b>${done}/${N}</b><br><span class="small">점수 순으로 A조 ${cuts[0]}명 · B조 ${cuts[1] - cuts[0]}명 · C조 ${N - cuts[1]}명이 됩니다. A조가 리더입니다.</span></div>`;
    h += `<div class="jtabs"><button class="${TAB === 'score' ? 'on' : ''}" data-act="tab" data-t="score">채점</button><button class="${TAB === 'rank' ? 'on' : ''}" data-act="tab" data-t="rank">순위 · 조 확인</button></div>`;
    h += TAB === 'score' ? byHeat(list, scoreRow) : rankList(true);
    const block = PEND.size ? `점수 전송 중 ${PEND.size}건 · 연결되면 자동으로 보냅니다` : Rr.submitBlock(S, S.ji, j);
    h += `<div class="sticky-sub">${block ? `<div class="small" style="margin-bottom:6px;color:var(--or2)">${esc(block)}</div>` : ''}<button class="btn or full" data-act="jsubmit"${block ? ' disabled' : ''}>순위 제출</button></div>`;
    paint(pb, h); return;
  }
  const lst = j.ranks ? rankList(false) : '';
  if (S.phase === 1) h += `<div class="box or">제출 완료 · 다른 저지가 제출하면 조 편성이 자동으로 공개됩니다</div><div style="margin-top:10px">${lst}</div>`;
  else if (S.phase === 2) h += `<div class="box or">조 편성이 공개되었습니다</div><div style="margin-top:10px">${lst}</div>`;
  else if (S.phase === 3) h += `<h3>대진 추첨 진행</h3>${bracket('view', null, true)}<details id="dl"><summary class="small">내 순위 제출 내역</summary>${lst}</details>`;
  else if (S.phase === 4) h += `<div class="pvs" style="margin-top:12px">${vsCard(false)}</div>${bracket('view')}<details id="dl"><summary class="small">내 순위 제출 내역</summary>${lst}</details>`;
  paint(pb, h); FL = null;
};

const setScore = (id, v) => {
  const j = J(); if (v == null) delete j.scores[id]; else j.scores[id] = v;
  PEND.set(id, v); savePend(); render(); flushScores();
};

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const a = b.dataset.act, d = b.dataset;
  if (a === 'jout') { if (PEND.size && !confirm(`아직 서버에 못 보낸 점수 ${PEND.size}건이 있습니다. 나가면 사라집니다. 나갈까요?`)) return; PEND.clear(); SENT.clear(); savePend(); pendLoaded = false; if (QC) { window.close(); return; } forget(); jerr = ''; start(); return; }
  if (a === 'tab') { TAB = d.t; render(); window.scrollTo(0, 0); return; }
  if (a === 'sc') { const id = +d.id, cur = J().scores[id]; setScore(id, cur == null ? mid() : snap(cur + (+d.d) * st().scoreStep)); return; }
  if (a === 'tm') { send('tieMove', { id: +d.id, dir: +d.d }); return; }
  if (a === 'tok') { send('tieOk', { key: d.key }); return; }
  if (a === 'jsubmit') { if (confirm('제출하면 고칠 수 없습니다. 순위를 제출할까요?')) { if (await send('submit')) toast('제출했습니다', true); } }
});
document.addEventListener('change', e => {
  const n = e.target; if (!n.id || !n.id.startsWith('sc')) return;
  const id = +n.dataset.id, raw = n.value.trim();
  if (raw === '') return setScore(id, null);
  const v = +raw; if (!isFinite(v) || v < st().scoreMin || v > st().scoreMax) { toast(`${st().scoreMin}~${st().scoreMax}점 사이로 입력하세요`); n.value = J().scores[id] != null ? J().scores[id] : ''; return; }
  const sv = snap(v); if (Math.abs(sv - v) > 1e-9) toast(`${st().scoreStep}점 단위라서 ${fmtScore(sv)}점으로 맞췄습니다`);
  n.blur(); setScore(id, sv);
});
/* Enter: 저장하고 다음 사람 칸으로 (종이 심사표 보고 연달아 입력) */
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.id || !e.target.id.startsWith('sc')) return;
  e.preventDefault(); const all = [...document.querySelectorAll('input[id^="sc"]')]; const nx = all[all.indexOf(e.target) + 1];
  e.target.blur(); if (nx) { const id = nx.id; setTimeout(() => { const n = $(id); if (n) { n.focus(); n.select(); n.scrollIntoView({ block: 'center' }); } }, 0); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); if (e.target.id !== 'jForm') return;
  const c = $('jCode').value.trim(); const x = await post('judgeLogin', { code: c });
  if (x.j) { code = c; jkey = x.j.key || ''; keep(code, jkey); jerr = ''; start(); }
  else { jerr = x.net ? '서버에 연결할 수 없습니다. 잠시 뒤 다시 하세요' : x.err; render(); } // 잠금(10분)일 때도 그 이유를 그대로 보여 줌
});

start();
