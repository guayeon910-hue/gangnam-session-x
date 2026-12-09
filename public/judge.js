/* 저지 휴대폰: 코드 입장 → 점수 → 순위 확인 → 제출 */
const JK = 'gsx_judge';
const QC = new URLSearchParams(location.search).get('code'); // 관제에서 「종이 점수 입력」으로 연 창: 이 창에서만 그 저지로 입장
let code = QC || localStorage.getItem(JK) || '', jerr = '', TAB = 'score';
const keep = c => { if (!QC) localStorage.setItem(JK, c); };

const start = () => {
  Net.extra = code ? { c: code } : {};
  connect('role=j&c=' + encodeURIComponent(code), s => {
    setS(s);
    if (code && s.ji == null) { code = ''; if (!QC) localStorage.removeItem(JK); Net.extra = {}; jerr = '코드가 바뀌었거나 맞지 않습니다. 다시 입력하세요'; }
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
    const block = Rr.submitBlock(S, S.ji, j);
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
  render(); send('score', { id, v });
};

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const a = b.dataset.act, d = b.dataset;
  if (a === 'jout') { if (QC) { window.close(); return; } code = ''; localStorage.removeItem(JK); jerr = ''; start(); return; }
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
  n.blur(); setScore(id, snap(v));
});
/* Enter: 저장하고 다음 사람 칸으로 (종이 심사표 보고 연달아 입력) */
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.id || !e.target.id.startsWith('sc')) return;
  e.preventDefault(); const all = [...document.querySelectorAll('input[id^="sc"]')]; const nx = all[all.indexOf(e.target) + 1];
  e.target.blur(); if (nx) { const id = nx.id; setTimeout(() => { const n = $(id); if (n) { n.focus(); n.select(); n.scrollIntoView({ block: 'center' }); } }, 0); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); if (e.target.id !== 'jForm') return;
  const c = $('jCode').value.trim(); const j = await send('judgeLogin', { code: c });
  if (j) { code = c; keep(code); jerr = ''; start(); } else { jerr = '코드가 맞지 않습니다'; render(); }
});

start();
