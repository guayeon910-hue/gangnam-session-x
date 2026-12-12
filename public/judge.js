/* 저지 휴대폰: 코드 입장 → 점수 → 순위 확인 → 제출 */
const JK = 'gsx_judge';
const QC = new URLSearchParams(location.search).get('code'); // 관제에서 「종이 점수 입력」으로 연 창: 이 창에서만 그 저지로 입장
const KK = 'gsx_jkey'; // 입장 열쇠: 같은 와이파이의 누군가가 코드를 여러 번 틀려 잠겨도 이 휴대폰은 계속 채점
let code = QC || localStorage.getItem(JK) || '', jkey = QC ? '' : localStorage.getItem(KK) || '', jerr = '', TAB = 'score';
const keep = (c, k) => { if (!QC) { localStorage.setItem(JK, c); if (k) localStorage.setItem(KK, k); else localStorage.removeItem(KK); } };
const forget = () => { code = ''; jkey = ''; if (!QC) { localStorage.removeItem(JK); localStorage.removeItem(KK); } Net.extra = {}; };

/* 대회·저지별 전송 대기열. 입력 당시의 점수 버전을 재전송할 때도 그대로 쓴다. */
const PEND = new Map(), SENT = new Map();
let queueKey = '', generation = 0, sending = false;
const savePend = () => {
  if (!queueKey) return;
  try {
    if (PEND.size) localStorage.setItem(queueKey, JSON.stringify([...PEND]));
    else localStorage.removeItem(queueKey);
  } catch (_) {}
};
const switchQueue = key => {
  if (queueKey === key) return;
  generation++; queueKey = key; sending = false; PEND.clear(); SENT.clear();
  if (key) {
    try { for (const [id, edit] of JSON.parse(localStorage.getItem(key) || '[]')) PEND.set(id, edit); } catch (_) {}
  }
};
const displayValue = (j, id, value) => {
  if (value === null) delete j.scores[id]; else j.scores[id] = value;
};
const overlay = () => {
  if (S.ji == null) return;
  const j = S.judges[S.ji];
  SENT.forEach((edit, id) => {
    if ((j.revisions[id] || 0) >= edit.revision) SENT.delete(id);
    else { j.revisions[id] = edit.revision; displayValue(j, id, edit.value); }
  });
  PEND.forEach((edit, id) => displayValue(j, id, edit.value));
};
const flushScores = async () => {
  if (sending || !queueKey || S.phase !== 1 || S.judges[S.ji].submitted) return;
  const epoch = generation, eventId = S.eventId;
  sending = true;
  try {
    while (epoch === generation) {
      const edits = [...PEND].filter(([, edit]) => !edit.conflict);
      if (!edits.length) break;
      const list = edits.map(([id, e]) => [id, e.value, e.revision]);
      let x;
      do {
        x = await post('scores', { eventId, list });
        if (epoch !== generation) return;
        if (x.net || x.status === 503) {
          if (x.err) toast(x.err);
          await sleepMs(2000);
          if (epoch !== generation) return;
        }
      } while (x.net || x.status === 503);
      if (x.conflict) {
        const edit = PEND.get(x.conflict.id);
        if (edit) edit.conflict = x.conflict;
      } else if (x.err) {
        toast(x.err);
        for (const [id, edit] of edits) if (PEND.get(id) === edit) PEND.delete(id);
        reconnect();
      } else {
        for (const [id, edit] of edits) {
          const revision = x.j.revisions[id], next = PEND.get(id);
          SENT.set(id, { value: edit.value, revision });
          if (next === edit) PEND.delete(id);
          else if (next) next.revision = revision;
        }
        overlay();
      }
      savePend(); render();
    }
  } finally { if (epoch === generation) sending = false; }
};

const start = () => {
  Net.extra = code ? { c: code, ...(jkey ? { k: jkey } : {}) } : {};
  connect('role=j&c=' + encodeURIComponent(code) + (jkey ? '&k=' + jkey : ''), s => {
    setS(s);
    switchQueue(s.ji == null ? '' : `gsx_scores_${s.eventId}_${s.ji}_${QC ? 'paper' : 'phone'}`);
    if (PEND.size) flushScores();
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
  // paint가 입력 중인 숫자를 보존할 때 그 숫자를 편집하기 시작한 버전도 보존한다.
  const active = document.activeElement;
  const revision = active?.id === 'sc' + p.id && active.dataset.event === S.eventId
    ? Number(active.dataset.revision) : J().revisions[p.id] || 0;
  return `<div class="srow${v != null ? ' done' : ''}">${face(p.ch)}<div>${who(p)}<div class="meta">${p.lb ? esc(p.lb) : `${heat(p)}그룹 ${pad(p.no)}번`}</div></div>
  <div class="stp"><button type="button" data-act="sc" data-id="${p.id}" data-d="-1" aria-label="${esc(p.dn)} 점수 내리기">−</button><input id="sc${p.id}" data-live data-id="${p.id}" data-event="${esc(S.eventId)}" data-revision="${revision}" class="${v != null ? 'set' : ''}" type="number" inputmode="decimal" step="${st().scoreStep}" min="${st().scoreMin}" max="${st().scoreMax}" value="${v != null ? v : ''}" placeholder="—" aria-label="${esc(p.dn)} 점수"><button type="button" data-act="sc" data-id="${p.id}" data-d="1" aria-label="${esc(p.dn)} 점수 올리기">+</button></div></div>`;
};

const rankList = (live) => {
  const j = J(); const sorted = live ? Rr.judgeSorted(j.scores, j.order) : j.ranks;
  const scored = sorted.filter(id => j.scores[id] != null).length;
  let h = sorted.map((id, k) => {
    const p = P(id), v = j.scores[id];
    const ti = S.phase >= 2 ? teamOf(id) : -1;
    return `<div class="rrow"><span class="rk">${v != null ? k + 1 : '·'}</span>${face(p.ch)}<span>${who(p)}</span><span class="sc">${fmtScore(v)}</span>${ti >= 0 ? tagFor(roleOf(S.teams[ti], id)) : ''}</div>`;
  }).join('');
  if (live && scored < sorted.length) h = `<p class="small">채점한 ${scored}명 기준 순위입니다. 점수 없는 참가자는 맨 아래에 있습니다.</p>` + h;
  return h;
};

const render = () => {
  if (!S) return;
  const active = document.activeElement;
  if (active?.dataset.editing && active.dataset.event === S.eventId &&
      S.ji != null && S.phase === 1 && !J().submitted) return;
  const pb = $('pb');
  if (S.ji == null) { paint(pb, login()); return; }
  const j = J(), list = myList(), N = list.length;
  let h = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div><div class="small">${esc(j.name)} 심사 · 배정 ${N}명</div><b style="font-size:20px">${esc(j.name)} 저지</b></div><button class="btn" data-act="jout">나가기</button></div>`;
  if (S.phase === 0) { paint(pb, h + `<div class="box">참가 등록 중입니다. 등록이 마감되면 채점이 열립니다. 지금 배정된 참가자를 미리 볼 수 있습니다.</div><div style="margin-top:10px">${byHeat(list, p => `<div class="jrow">${'<span class="rk">·</span>'}${face(p.ch)}<span>${who(p)}</span><span class="small">${p.lb ? esc(p.lb) : `${heat(p)}그룹<br>${pad(p.no)}번`}</span></div>`)}</div>`); return; }
  if (!j.submitted && S.phase === 1) {
    const done = list.filter(p => j.scores[p.id] != null).length;
    h += `<div class="box">점수 ${st().scoreMin}~${st().scoreMax}점 (${st().scoreStep}점 단위) · 채점 <b>${done}/${N}</b><br><span class="small">두 저지의 점수를 합쳐 전체 순위로 A·B·C조를 정합니다.</span></div>`;
    h += `<div class="jtabs"><button class="${TAB === 'score' ? 'on' : ''}" data-act="tab" data-t="score">채점</button><button class="${TAB === 'rank' ? 'on' : ''}" data-act="tab" data-t="rank">내 담당 순위</button></div>`;
    h += TAB === 'score' ? byHeat(list, scoreRow) : rankList(true);
    for (const [id, edit] of PEND) {
      if (!edit.conflict) continue;
      h += `<div class="box or"><b>${who(P(id))} · 점수 충돌</b><p>다른 화면에서 점수를 바꿨습니다. 적용할 점수를 선택하세요.</p><button class="btn" data-act="useSaved" data-id="${id}">저장된 점수 ${fmtScore(edit.conflict.value)}</button> <button class="btn" data-act="useMine" data-id="${id}">내 입력 ${fmtScore(edit.value)}</button></div>`;
    }
    const block = [...PEND.values()].some(edit => edit.conflict) ? '충돌한 점수를 먼저 확인하세요' : PEND.size ? `점수 전송 중 ${PEND.size}건 · 연결되면 자동으로 보냅니다` : Rr.submitBlock(S, S.ji, j);
    h += `<div class="sticky-sub">${block ? `<div class="small" style="margin-bottom:6px;color:var(--or2)">${esc(block)}</div>` : ''}<button class="btn or full" data-act="jsubmit"${block ? ' disabled' : ''}>순위 제출</button></div>`;
    paint(pb, h); return;
  }
  const lst = j.ranks ? rankList(false) : '';
  if (S.phase === 1) h += `<div class="box or">제출 완료 · 전체 점수 순위에 따라 팀을 편성합니다</div><div style="margin-top:10px">${lst}</div>`;
  else if (S.phase === 2) h += `<div class="box or">조 편성이 공개되었습니다</div><div style="margin-top:10px">${lst}</div>`;
  else if (S.phase === 3) h += `<h3>대진 추첨 진행</h3>${bracket('view', null, true)}<details id="dl"><summary class="small">내 순위 제출 내역</summary>${lst}</details>`;
  else if (S.phase === 4) h += `<div class="pvs" style="margin-top:12px">${vsCard(false)}</div>${bracket('view')}<details id="dl"><summary class="small">내 순위 제출 내역</summary>${lst}</details>`;
  paint(pb, h); FL = null;
};

const setScore = (id, v, revision = J().revisions[id] || 0) => {
  const j = J(); if (v == null) delete j.scores[id]; else j.scores[id] = v;
  const old = PEND.get(id);
  PEND.set(id, { value: v, revision: old?.revision ?? revision, conflict: old?.conflict }); savePend(); render(); flushScores();
};

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const a = b.dataset.act, d = b.dataset;
  if (a === 'useSaved' || a === 'useMine') {
    const id = +d.id, edit = PEND.get(id);
    if (!edit?.conflict) return;
    const { value, revision } = edit.conflict;
    if (a === 'useMine') { edit.revision = revision; delete edit.conflict; }
    else {
      PEND.delete(id); SENT.delete(id);
      if ((J().revisions[id] || 0) <= revision) { J().revisions[id] = revision; displayValue(J(), id, value); }
      reconnect();
    }
    savePend(); render(); flushScores(); return;
  }
  if (a === 'jout') { if (PEND.size && !confirm(`아직 서버에 못 보낸 점수 ${PEND.size}건이 있습니다. 나가면 사라집니다. 나갈까요?`)) return; PEND.clear(); SENT.clear(); savePend(); switchQueue(''); if (QC) { window.close(); return; } forget(); jerr = ''; start(); return; }
  if (a === 'tab') { TAB = d.t; render(); window.scrollTo(0, 0); return; }
  if (a === 'sc') { const id = +d.id, cur = J().scores[id]; setScore(id, cur == null ? mid() : snap(cur + (+d.d) * st().scoreStep)); return; }
  if (a === 'jsubmit') { if (confirm('제출하면 고칠 수 없습니다. 순위를 제출할까요?')) { if (await send('submit', { eventId: S.eventId })) toast('제출했습니다', true); } }
});
document.addEventListener('input', e => {
  if (e.target.matches('input[data-live]')) e.target.dataset.editing = '1';
});
document.addEventListener('focusout', e => {
  if (e.target.dataset.editing) {
    delete e.target.dataset.editing;
    setTimeout(render, 0);
  }
});
document.addEventListener('change', e => {
  const n = e.target; if (!n.id || !n.id.startsWith('sc')) return;
  delete n.dataset.editing;
  const id = +n.dataset.id, raw = n.value.trim(), revision = Number(n.dataset.revision);
  if (n.dataset.event !== S.eventId) return;
  if (raw === '') return setScore(id, null, revision);
  const v = +raw; if (!isFinite(v) || v < st().scoreMin || v > st().scoreMax) { toast(`${st().scoreMin}~${st().scoreMax}점 사이로 입력하세요`); n.value = J().scores[id] != null ? J().scores[id] : ''; return; }
  const sv = snap(v); if (Math.abs(sv - v) > 1e-9) toast(`${st().scoreStep}점 단위라서 ${fmtScore(sv)}점으로 맞췄습니다`);
  n.blur(); setScore(id, sv, revision);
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
