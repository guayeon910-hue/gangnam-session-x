/* 참가자 휴대폰 (QR 주소) */
const TK = 'gsx_token';
let token = localStorage.getItem(TK) || '';
{ const u = new URL(location.href); const t = u.searchParams.get('t'); if (t) { token = t; localStorage.setItem(TK, token); history.replaceState(null, '', u.pathname); } }
const RK = 'gsx_rk'; // 다른 브라우저에서 내 화면 되찾기 요청 중일 때의 요청 열쇠
let rk = localStorage.getItem(RK) || '';
const RIDK = 'gsx_rid'; // 등록 열쇠: 응답이 끊겨 다시 보내도 한 번만 등록되게 함 (등록이 끝나면 지움)
const rhex = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
const newReg = () => ({ step: 'name', name: '', cands: [], pick: null, dn: '', manual: false, ch: null, err: '', found: [] });
let REG = newReg(), busy = false, SPIN = 0; // SPIN: 등록 직후 배정 룰렛이 도는 동안

const start = () => {
  Net.extra = token ? { t: token } : {};
  connect('role=p&t=' + encodeURIComponent(token) + (rk ? '&rk=' + rk : ''), s => {
    setS(s);
    if (s.me == null && s.rec && s.rec.st === 'ok' && s.rec.token) { // 운영진이 승인: 이 휴대폰이 내 화면이 됨
      token = s.rec.token; localStorage.setItem(TK, token); rk = ''; localStorage.removeItem(RK); REG = newReg();
      toast('내 화면을 되찾았습니다', true); start(); return;
    }
    if (rk && !s.rec) { rk = ''; localStorage.removeItem(RK); } // 요청이 만료되었거나 초기화됨
    if (token && s.me == null) { token = ''; localStorage.removeItem(TK); Net.extra = {}; } // 초기화되었거나 삭제된 참가자
    render();
  });
};

const freeChars = () => Rr.CHAR_NAMES.map((_, i) => i).filter(i => !S.people.some(p => p.ch === i));
const takenBy = ci => S.people.find(p => p.ch === ci);

/* ---------- 다른 브라우저·휴대폰에서 내 화면 되찾기 ---------- */
const foundList = () => REG.found.length ? `<div class="box or" style="margin-top:10px"><b>이미 등록한 본인이라면</b><div class="small" style="margin:4px 0 8px">등록할 때 쓴 브라우저가 아니면(카톡 ↔ 사파리·크롬, 휴대폰 교체) 이렇게 됩니다. 아래를 누르면 운영진이 확인한 뒤 이 화면으로 옮겨 줍니다.</div>${REG.found.map(p => `<button class="btn full recb" data-act="recReq" data-id="${p.id}">${face(p.ch)}<span><b>${esc(p.dn)}</b> <span class="small">${esc(p.name)}</span><br>이 사람이 저예요 · 내 화면 되찾기</span></button>`).join('')}</div>` : '';
const phRec = () => {
  const p = P(S.rec.pid);
  if (S.rec.st === 'no') return `<div class="box or"><b>운영진이 요청을 거절했습니다.</b><br>본인이 맞다면 운영진에게 직접 말해 주세요.</div><button class="btn full" data-act="recBack">처음으로</button>`;
  return `<h3 style="margin-top:0">운영진 확인 기다리는 중</h3><div class="box or" style="display:flex;gap:12px;align-items:center">${p ? `<div style="width:72px;flex:none">${face(p.ch)}</div>` : ''}<div><b>${p ? esc(p.dn) : ''}</b> <span class="small">${p ? esc(p.name) : ''}</span><div class="small" style="margin-top:4px">운영진(관제 노트북)에게 가서 이름을 말해 주세요. 승인되면 이 화면이 바로 내 화면으로 바뀝니다.</div></div></div><button class="btn full" data-act="recCancel">요청 취소</button>`;
};

/* ---------- 등록 ---------- */
const phReg = () => {
  const R = REG;
  if (S.phase > 0 || S.people.length >= S.settings.cap)
    return `<div class="box or"><b>등록이 마감되었습니다.</b><br>이미 등록했다면 등록했던 휴대폰·브라우저에서 이 주소를 열면 내 화면이 바로 나옵니다.</div>
    <form id="regFind" style="margin-top:12px"><label class="small" for="rFind">다른 브라우저나 휴대폰이라면 본명 또는 댄서네임으로 찾기</label><input type="text" id="rFind" maxlength="16" placeholder="본명 또는 댄서네임" autocomplete="off" style="margin-top:6px">${R.err ? `<div class="err">${esc(R.err)}</div>` : ''}<button class="btn full" type="submit">내 등록 찾기</button></form>${foundList()}`;
  const si = { name: 1, dup: 1, confirm: 2, none: 2, char: 3 }[R.step];
  const bar = `<div class="stepbar">${[1, 2, 3].map(k => `<span class="${k <= si ? 'on' : ''}"></span>`).join('')}</div>`;
  const er = R.err ? `<div class="err">${esc(R.err)}</div>` : '';
  if (R.step === 'name') return bar + `<form id="regName"><h3 style="margin-top:0">1. 본명 입력</h3><div class="sugw"><input type="text" id="rName" maxlength="12" placeholder="본명 (예: 김도윤)" autocomplete="off" value="${esc(R.name)}" role="combobox" aria-controls="rSug"><div class="sug" id="rSug" role="listbox" hidden></div></div><p class="small">반드시 본명을 입력하세요.${S.roster.length ? ' 한 글자만 쳐도 참가자 명단이 아래에 펼쳐집니다.' : ''}</p>${er}<button class="btn or full" type="submit">${S.roster.length ? '댄서네임 찾기' : '다음'}</button></form>${foundList()}<p class="small" style="margin-top:14px">등록 ${S.people.length}/${S.settings.cap}명</p>`;
  if (R.step === 'dup') return bar + `<h3 style="margin-top:0">같은 이름이 ${R.cands.length}명 있습니다</h3><p class="small">본인 댄서네임을 고르세요.</p><div class="sug" style="border-top:2px solid var(--or)">${R.cands.map(s => `<button type="button" data-act="rsug" data-i="${s.i}"><b>${esc(s.n)}</b><span>${s.d ? '댄서네임 ' + esc(s.d) : '댄서네임 없음'}${s.g ? ' · ' + esc(s.g) : ''}</span></button>`).join('')}</div><button class="btn full" data-act="rback">이름 다시 입력</button>`;
  if (R.step === 'confirm') {
    const has = !!R.pick.d;
    return bar + `<h3 style="margin-top:0">2. 명단 정보 확인</h3><div class="box or"><dl class="kv"><dt>본명</dt><dd>${esc(R.pick.n)}</dd><dt>댄서네임</dt><dd>${has ? esc(R.pick.d) : '<span class="rn">명단에 없음</span>'}</dd>${R.pick.g ? `<dt>장르</dt><dd>${esc(R.pick.g)}</dd>` : ''}</dl><span class="small">참가자 명단에서 찾았습니다</span></div>` +
      (has ? `<button class="btn or full" data-act="rok">맞아요 · 캐릭터 고르기</button>` : `<form id="regDn"><p class="small" style="margin-top:12px">명단에 댄서네임이 없습니다. 대진표에 쓸 이름을 입력하세요.</p><input type="text" id="rDn2" maxlength="16" placeholder="댄서네임" autocomplete="off">${er}<button class="btn or full" type="submit">이 이름으로 · 캐릭터 고르기</button></form><button class="btn full" data-act="rokname">본명 그대로 쓰기</button>`) +
      `<button class="btn full" data-act="rno">제 정보가 아니에요</button>${has ? er : ''}`;
  }
  if (R.step === 'none') return bar + `<h3 style="margin-top:0">${S.roster.length ? '명단에서 찾지 못했습니다' : '댄서네임 입력'}</h3><div class="box">${S.roster.length ? `「${esc(R.name)}」 이름이 참가자 명단에 없습니다. 본명을 다시 확인하거나, 댄서네임을 직접 입력해 현장 등록하세요. 운영진 화면에 「명단 미확인」으로 표시됩니다.` : `본명 「${esc(R.name)}」 · 대진표에 쓸 댄서네임을 입력하세요.`}</div><form id="regMan"><input type="text" id="rDn" maxlength="16" placeholder="댄서네임" autocomplete="off" style="margin-top:10px">${er}<button class="btn or full" type="submit">${S.roster.length ? '현장 등록으로 계속' : '캐릭터 고르기'}</button></form>${foundList()}<button class="btn full" data-act="rback">이름 다시 입력</button>`;
  const F = freeChars(); if (R.ch == null || takenBy(R.ch)) R.ch = F[0];
  if (R.ch == null) return bar + `<div class="box or">남은 캐릭터가 없습니다. 운영진에게 말해 주세요.</div>`;
  return bar + `<div class="sel-h"><span class="px8">PLAYER SELECT</span><small>남은 캐릭터 ${F.length}/${Rr.CHAR_NAMES.length}</small></div>
  <div class="preview">${face(R.ch)}<div><div class="plate"><span>${esc(R.dn)}</span></div><p class="small" style="margin-top:10px">아래에서 고르고 등록하면 캐릭터가 확정되어 바꿀 수 없습니다.</p></div></div>
  <div class="sel">${Rr.CHAR_NAMES.map((n, i) => { const t = takenBy(i); return `<button type="button" class="${i === R.ch ? 'on' : ''}" data-act="ch" data-i="${i}" aria-label="${n}${t ? ' 선점됨' : ''}"${t ? ' disabled' : ''}>${face(i)}</button>`; }).join('')}</div>${er}
  <button class="btn or full" data-act="rdone"${busy ? ' disabled' : ''}>이 캐릭터로 등록 완료</button><button class="btn full" data-act="rback">처음으로</button>`;
};

/* ---------- 내 화면 ---------- */
const phMe = () => {
  const me = P(S.me); const ti = S.phase >= 2 ? teamOf(me.id) : -1; const T = ti >= 0 ? S.teams[ti] : null; const role = T ? roleOf(T, me.id) : null;
  let h = `<div class="hero${S.phase >= 2 ? ' compact' : ''}"><div class="stage"><span class="p1 px8">1P</span>${role ? `<span class="hrole">${tagFor(role)}</span>` : ''}${face(me.ch)}<div class="lock">캐릭터 확정</div></div>
  <div class="hbody"><div class="plate"><span>${esc(me.dn)}</span></div><div class="hrn">${esc(me.name)}${me.gn ? ' · ' + esc(me.gn) : ''}${me.manual ? ' <span class="tag warn">명단 미확인</span>' : ''}</div></div></div>`;
  if (S.phase <= 1) {
    if (SPIN) h += `<div class="box or spin"><div class="small">심사 배정 중…</div><div style="display:flex;gap:18px;align-items:end;margin-top:6px"><div><div class="small">그룹</div><div class="bignum" id="spG">1</div></div><div><div class="small">번호</div><div class="bignum" id="spN">01</div></div><div><div class="small">심사</div><b id="spJ">${esc(jName(0))} 저지</b></div></div></div>`;
    else h += `<div class="box or"><div class="small">등록 완료</div><div style="display:flex;gap:18px;align-items:end;margin-top:6px"><div><div class="small">그룹</div><div class="bignum">${esc(grpL(me))}</div></div><div><div class="small">번호</div><div class="bignum">${me.lb ? esc(String(me.lb).split('-').pop()) : pad(me.no)}</div></div><div><div class="small">심사</div><b>${esc(jName(me.grp))} 저지</b></div></div></div>`;
    h += `<div class="box">${S.phase === 0 ? '참가 등록이 끝나면 예선 심사가 시작됩니다. 이 화면을 열어 두면 진행에 따라 바로 바뀝니다.' : (S.judges.every(j => j.submitted) ? '채점이 끝났습니다. 운영진이 전체 순위를 확정하면 내 팀이 표시됩니다.' : S.judges[me.grp] && S.judges[me.grp].submitted ? `${esc(jName(me.grp))} 저지가 심사를 마쳤습니다. ${S.judges.filter(j => !j.submitted).map(j => esc(j.name)).join(' · ')} 저지 심사가 끝나면 이 화면에 내 팀이 표시됩니다.` : `${esc(jName(me.grp))} 저지가 심사 중입니다. 두 저지의 점수가 나오면 이 화면에 내 팀이 표시됩니다.`)}</div>`;
    return h;
  }
  h += `<h3>내 팀 · ${esc(T.name)}</h3>`;
  if (S.phase <= 3 && role === 'lead') h += `<div class="box or"><div class="small">${T.named ? '팀 이름 (리더만 바꿀 수 있습니다)' : '리더만 팀 이름을 정할 수 있습니다'}</div><input type="text" id="tIn" maxlength="12" value="${T.named ? esc(T.name) : ''}" placeholder="팀 이름 입력" style="margin-top:6px"><button class="btn or full" data-act="tname">팀 이름 저장</button></div>`;
  else if (S.phase === 2 && !T.named) h += `<div class="small">${esc(lead(T).dn)} 리더가 팀 이름을 정하는 중입니다</div>`;
  h += `<div class="box" style="padding:4px 0">${mems(T)}</div>`;
  if (S.phase === 2) h += `<p class="small">팀원과 만나 배틀 전까지 함께 준비하세요. 대진 추첨 순서: ${ti + 1}번째</p>`;
  if (S.phase === 3) {
    const s2 = S.slots.indexOf(ti); const c = curPicker(); const my = c === ti && role === 'lead'; const cur = c >= 0 ? S.teams[c] : null; const by = Rr.byesLeft(S); let body = '';
    if (s2 >= 0) {
      const op = S.slots[s2 ^ 1];
      if (op === -1) body = `<div class="box or">우리 자리 확정: ${RN()[0]} ${(s2 >> 1) + 1}경기 · <b>부전승</b><br>첫 경기 없이 다음 라운드로 올라갑니다</div>`;
      else { const O = S.teams[op]; body = `<div class="box or">우리 자리 확정: ${RN()[0]} ${(s2 >> 1) + 1}경기<br>${s2 % 2 ? `<b>${esc(O.name)}</b> 팀이 우리 팀을 상대로 지명했습니다` : `우리 리더가 <b>${esc(O.name)}</b> 팀을 상대로 골랐습니다`}<div class="small" style="margin-top:6px">상대: ${memNames(O)}</div></div>`; }
      body += `<div style="margin-top:10px">${bracket('view', ti, true)}</div>`;
    } else if (my) {
      if (by > 0) body = `<div class="box or"><b>우리 차례입니다.</b><br>추첨 순서가 빨라서 <b>부전승</b>을 받습니다. 들어갈 자리를 누르세요.</div><div style="margin-top:10px">${bracket('slot', ti, true)}</div>`;
      else if (S.dm == null) body = `<div class="box or"><b>우리 차례입니다.</b><br>① 들어갈 ${RN()[0]} 경기를 누르세요.</div><div style="margin-top:10px">${bracket('slot', ti, true)}</div>`;
      else body = `<div class="box or">② ${RN()[0]} ${S.dm + 1}경기 · 상대할 팀을 고르세요<br><button class="btn" data-act="pc" style="margin-top:6px">경기 다시 고르기</button></div><div style="margin-top:10px">${oppCards(ti)}</div>`;
    } else {
      const left = S.teams.map((_, i) => i).filter(i => !placed(i));
      body = `<div class="box">${c === ti ? `우리 리더 ${esc(lead(T).dn)} 님이 ${by > 0 ? '부전승 자리를' : '경기와 상대를'} 고르는 중입니다` : `지금 선택: <b>${esc(cur.name)}</b><br>우리 앞에 ${left.indexOf(ti)}팀 남음 · 다른 팀이 우리를 지명하면 바로 확정됩니다`}</div><div style="margin-top:10px">${bracket('view', ti, true)}</div>`;
    }
    h = `<h3 style="margin-top:0">대진 추첨</h3>${body}<div style="height:18px"></div>` + h; // 추첨 중에는 맨 위에
  }
  if (S.phase === 4) {
    h = `<div class="pvs">${vsCard(false, ti)}</div>` + h;
    const s2 = S.slots.indexOf(ti); let idx = s2 >> 1, reach = 0, out = false; const MM = M();
    for (let k = 0; k < MM.length; k++) { const w = MM[k][idx].w; if (w == null) break; if (w === ti) { reach++; idx >>= 1; } else { out = true; break; } }
    const nR = MM.length, st = [...RN(), '우승'], bye = S.slots[s2 ^ 1] === -1;
    h += `<h3>우리 팀 진행</h3><div class="ladder">${st.map((_, k) => nR - k).map(k => `<div class="lstep${k < reach || (k === nR && reach === nR) ? ' on' : k === reach ? (out ? ' out' : ' cur') : ''}"><span>${st[k]}</span><span>${k < reach ? (k === 0 && bye ? '부전승' : '승') : k === reach ? (reach === nR ? '우승' : out ? '마무리' : '진행 중') : ''}</span></div>`).join('')}</div>`;
    h += `<h3>전체 대진</h3>${bracket('view', ti)}`;
  }
  return h;
};

const render = () => {
  if (!S) return;
  const me = S.me != null ? P(S.me) : null;
  $('hdr').innerHTML = me ? `<span class="px8" style="font-size:9px;color:var(--or)">1P</span> ${esc(me.dn)}` : `${Rr.PHASES[S.phase]}`;
  const top = (S.show === 'end' && S.end.photo ? `<div class="box or photo-m"><div class="px8" style="font-size:10px;color:var(--or)">PHOTO TIME</div><b>${esc(S.end.photo)}</b></div>` : '') + partyBox(false);
  paint($('pb'), top + (me ? phMe() : rk && S.rec ? phRec() : phReg()));
  sugFill(); FL = null;
  // 우리 리더 차례가 되면 맨 위로 + 진동
  const ti = me && S.phase === 3 ? teamOf(me.id) : -1;
  const myTurn = ti >= 0 && curPicker() === ti && S.teams[ti].m[0] === me.id;
  if (myTurn && !wasMyTurn) { window.scrollTo({ top: 0, behavior: 'smooth' }); try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (_) {} }
  wasMyTurn = myTurn;
};
let wasMyTurn = false;
/* 등록 직후: 저지·번호가 무작위로 뽑히는 것처럼 잠깐 돌다가 실제 배정에서 멈춤 */
const spin = () => {
  SPIN = Date.now(); const J0 = [0, 1].map(g => jName(g) + ' 저지');
  const t = setInterval(() => {
    const g = $('spG'), n = $('spN'), j = $('spJ'); if (!SPIN) return clearInterval(t);
    if (g) g.textContent = 1 + Math.floor(Math.random() * 2); if (n) n.textContent = pad(1 + Math.floor(Math.random() * 24)); if (j) j.textContent = J0[Math.floor(Math.random() * 2)];
    if (Date.now() - SPIN > 2200) { SPIN = 0; clearInterval(t); render(); try { navigator.vibrate && navigator.vibrate(120); } catch (_) {} }
  }, 70);
};

/* ---------- 이벤트 ---------- */
const sugFill = () => {
  const el = $('rSug'), inp = $('rName'); if (!el || !inp) return; const q = norm(inp.value);
  if (!q || !S.roster.length) { el.innerHTML = ''; el.hidden = true; return; }
  const hit = S.roster.filter(s => norm(s.n).includes(q)).sort((a, b) => (norm(a.n).indexOf(q) - norm(b.n).indexOf(q)) || a.n.localeCompare(b.n, 'ko')).slice(0, 30);
  el.hidden = false;
  el.innerHTML = hit.length ? hit.map(s => `<button type="button" role="option" data-act="rsug" data-i="${s.i}"${s.used || s.ab ? ' disabled' : ''}><b>${esc(s.n)}</b><span>${s.d ? esc(s.d) : '댄서네임 없음'}${s.g ? ' · ' + esc(s.g) : ''}</span>${s.used ? '<em>등록 완료</em>' : s.ab ? '<em>불참 처리</em>' : ''}</button>`).join('') : `<div class="sug0">명단에 「${esc(inp.value.trim())}」 이름이 없습니다</div>`;
};
document.addEventListener('input', e => { if (e.target.id === 'rName') sugFill(); });

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const a = b.dataset.act, d = b.dataset, R = REG;
  if (a === 'ch') { R.ch = +d.i; R.err = ''; }
  else if (a === 'rback') REG = newReg();
  else if (a === 'rsug') { const s = S.roster[+d.i]; R.name = s.n; R.pick = s; R.step = 'confirm'; R.err = ''; }
  else if (a === 'rok') { R.dn = R.pick.d; R.manual = false; R.step = 'char'; R.err = ''; }
  else if (a === 'rokname') { R.dn = R.pick.n; R.manual = false; R.step = 'char'; R.err = ''; }
  else if (a === 'rno') { REG = newReg(); REG.err = '명단 정보가 다르면 현장 접수처에 문의하세요'; }
  else if (a === 'rdone') {
    busy = true; render();
    let rid = localStorage.getItem(RIDK); if (!rid) { rid = rhex(); localStorage.setItem(RIDK, rid); }
    let x;
    for (let k = 0; k < 3; k++) { // 연결이 끊기면 같은 등록 열쇠로 두 번 더 (이미 들어갔으면 서버가 그 등록을 돌려줌)
      x = await post('register', { sv: R.manual ? null : R.pick.i, name: R.name, dn: R.dn, ch: R.ch, rid });
      if (!x.net) break; await sleepMs(1500);
    }
    busy = false;
    if (x.j) { localStorage.removeItem(RIDK); token = x.j.token; localStorage.setItem(TK, token); REG = newReg(); spin(); start(); return; }
    toast(x.net ? '서버에 연결할 수 없습니다. 연결을 확인하고 다시 눌러 주세요' : x.err);
  }
  else if (a === 'recReq') {
    const key = rhex();
    if (await send('recoverReq', { id: +d.id, rk: key })) { rk = key; localStorage.setItem(RK, rk); REG = newReg(); start(); }
    return;
  }
  else if (a === 'recCancel') { await send('recoverCancel', { rk }); rk = ''; localStorage.removeItem(RK); REG = newReg(); start(); return; }
  else if (a === 'recBack') { rk = ''; localStorage.removeItem(RK); REG = newReg(); start(); return; }
  else if (a === 'tname') { const v = $('tIn').value.trim(); if (!v) return toast('팀 이름을 입력하세요'); if (await send('teamName', { name: v })) toast('팀 이름을 저장했습니다', true); return; }
  else if (a === 'pm') { send('pickMatch', { m: +d.m }); return; }
  else if (a === 'po') { send('pickOpp', { team: +d.t }); return; }
  else if (a === 'pc') { send('pickCancel'); return; }
  else return;
  render();
});
/* 팀 이름 칸에서 Enter(아이폰 키보드 「이동」)를 눌러도 저장 */
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || !e.target || e.target.id !== 'tIn') return;
  e.preventDefault(); const b = document.querySelector('[data-act="tname"]'); if (b) { e.target.blur(); b.click(); }
});
document.addEventListener('submit', e => {
  e.preventDefault(); const id = e.target.id, R = REG;
  if (id === 'regName') {
    const n = $('rName').value.trim(); R.name = n; R.err = ''; R.found = [];
    if (norm(n).length < 2) R.err = '본명을 입력하세요';
    else {
      const all = S.roster.filter(s => norm(s.n) === norm(n)), left = all.filter(s => !s.used && !s.ab);
      if (all.length && !left.length && !all.some(s => s.used)) R.err = '불참으로 처리된 이름입니다. 운영진에게 말해 주세요';
      else if (all.length && !left.length) { R.err = '이미 등록된 이름입니다'; R.found = S.people.filter(p => all.some(s => s.i === p.sv)); }
      else if (!left.length) { R.step = 'none'; R.found = S.people.filter(p => p.sv == null && norm(p.name) === norm(n)); /* 현장 등록했던 사람 */ }
      else if (left.length === 1) { R.pick = left[0]; R.step = 'confirm'; } else { R.cands = left; R.step = 'dup'; }
    }
  }
  if (id === 'regDn' || id === 'regMan') {
    const v = $(id === 'regDn' ? 'rDn2' : 'rDn').value.trim();
    if (!v) R.err = '댄서네임을 입력하세요';
    else if (S.people.some(p => p.dn === v)) { R.err = '이미 쓰는 댄서네임입니다'; R.found = S.people.filter(p => p.dn === v); }
    else if (id === 'regMan' && S.roster.some(r => r.d === v && !r.used && !r.ab)) R.err = '명단에 있는 다른 참가자의 댄서네임입니다. 다른 이름을 쓰세요';
    else { R.dn = v; R.manual = id === 'regMan'; R.step = 'char'; R.err = ''; }
  }
  if (id === 'regFind') {
    const q = norm($('rFind').value); R.err = '';
    R.found = q.length < 2 ? [] : S.people.filter(p => norm(p.name) === q || norm(p.dn) === q);
    if (!R.found.length) R.err = q.length < 2 ? '이름을 입력하세요' : '그 이름으로 등록한 사람이 없습니다. 철자를 확인하거나 운영진에게 말해 주세요';
  }
  render();
});

start();
/* 등록 응답을 못 받은 채 새로고침했다면: 그 등록이 서버에 들어갔는지 확인해서 내 화면으로 */
if (!token && localStorage.getItem(RIDK)) post('regResume', { rid: localStorage.getItem(RIDK) }).then(x => {
  if (x.j && x.j.token && !token) { token = x.j.token; localStorage.setItem(TK, token); localStorage.removeItem(RIDK); REG = newReg(); start(); }
});
