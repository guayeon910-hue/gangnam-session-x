/* 현장 송출 화면: 관제(ADMIN=true)와 프로젝터 /screen(ADMIN=false)이 같이 씀
   프로젝터에는 점수·저지 코드·조작 버튼을 절대 보이지 않음 */
let ADMIN = false;
const stepsHtml = () => Rr.PHASES.map((n, i) => `<li class="${i === S.phase ? 'on' : i < S.phase ? 'done' : ''}"><em>${i + 1}</em>${n}</li>`).join('');

const overallTable = () => {
  const rows = Rr.overallRanks(S), { T } = Rr.teamPlan(rows.length, S.settings.extra);
  const ready = S.judges.every(j => j.submitted);
  const runs = ready && S.phase === 1 ? Rr.cutoffTies(rows, S.settings.extra) : [];
  const body = rows.map(({ id, score }, i) => {
    const run = runs.find(r => r.s <= i && i <= r.e);
    const move = (next, label) => `<button data-act="globalMove" data-id="${id}" data-other="${rows[next].id}">${label}</button>`;
    const controls = run ? (i > run.s ? move(i - 1, '▲') : '') + (i < run.e ? move(i + 1, '▼') : '') : '';
    const cut = i === T ? 'B조' : i === 2 * T ? 'C조' : i === 0 ? 'A조' : '';
    return (cut ? `<div class="cut">${cut}</div>` : '') + `<div class="rrow"><span class="rk">${score == null ? '·' : i + 1}</span>${face(P(id).ch)}<span>${who(P(id))}</span><span class="sc">${fmtScore(score)}</span><span>${controls}</span></div>`;
  }).join('');
  return `<h3>전체 점수 순위${ready ? '' : ' · 채점 중'}</h3>${runs.length ? '<p class="box or">조 경계에 동점자가 있습니다. 두 저지가 협의한 순서대로 ▲▼를 눌러 정렬한 뒤 「조 편성 공개」를 눌러 확정하세요.</p>' : ''}<div class="rows">${body}</div>`;
};

const scr = [
  () => {
    const url = S.url + '/'; const last = S.lastNew != null ? P(S.lastNew) : null; const man = S.people.filter(p => p.manual).length;
    const board = Rr.CHAR_NAMES.map((n, i) => { const p = S.people.find(x => x.ch === i); return `<div class="bc${p ? ' taken' : ''}${p && p.id === S.lastNew ? ' new' : ''}" title="${n}">${face(i)}${p ? `<span class="gno">${shortNo(p)}</span><span class="own">${esc(p.dn)}</span>` : ''}</div>`; }).join('');
    const full = S.people.length >= S.settings.cap;
    return `<h2>${full ? '등록 마감' : '휴대폰으로 찍고 등록하세요'}</h2><p class="lead">${full ? '정원이 모두 찼습니다. 곧 예선 심사가 시작됩니다.' : 'QR을 찍고 본명을 입력한 뒤, 남은 캐릭터 중 하나를 고르면 등록이 끝납니다.'}</p>
    <div class="g2"><div class="poster"><div class="qrbox"><img src="/api/qr.svg?text=${encodeURIComponent(url)}" alt="참가 등록 QR"></div><div class="url">${esc(url)}</div><div class="counter">ENTRY <i>${S.people.length}</i>/${S.settings.cap}</div>
    ${last ? `<div class="newch">${face(last.ch)}<div><div class="k">NEW CHALLENGER</div>${who(last)}<div class="small">${where(last)}</div></div></div>` : ''}</div>
    <div><div class="bstat"><span>캐릭터 <b>${Rr.CHAR_NAMES.length - S.people.length}</b>/${Rr.CHAR_NAMES.length} 남음</span>${ADMIN ? (S.roster.length ? `<span>명단 <b>${S.roster.length}</b>명 중 등록 <b>${S.people.length - man}</b>명</span>` : '<span class="tag warn">참가자 명단 없음 · 오른쪽에서 엑셀을 불러오세요</span>') + (man ? `<span class="tag warn">명단 미확인 현장 등록 ${man}명</span>` : '') : ''}</div><div class="board">${board}</div>
    <p class="small" style="margin-top:8px">${[...S.roster, ...S.people].some(r => r.lb) ? `왼쪽 위 = 예선 순서 번호 (${S.judges.map((j, k) => `${esc(j.name)} ${[...new Set([...S.roster, ...S.people].filter(r => r.grp === k && r.lb).map(r => String(r.lb).split('-')[0]))].sort().join('·')}`).join(' / ')})` : `왼쪽 위 숫자 = 심사 저지-그룹·번호 (${S.judges.map((j, k) => `${k + 1} ${esc(j.name)}`).join(' · ')} 저지)`}</p>
    ${ADMIN ? `<p class="plan">${planText(S.people.length, S.settings.extra)}</p>` : ''}</div></div>`;
  },
  () => {
    const { T } = Rr.teamPlan(S.people.length, S.settings.extra);
    if (!ADMIN) return `<h2>예선 심사</h2><p class="lead">저지가 휴대폰으로 채점하고 있습니다. 점수 순으로 A조(리더) · B조(메인) · C조(서브)가 나뉘고, 전체 순위와 경계 동점 순서가 확정되면 팀을 공개합니다.</p>
      <div class="judges">${S.judges.map((j, ji) => { const list = S.people.filter(p => p.grp === ji); const pct = list.length ? Math.round(j.n / list.length * 100) : 0;
        return `<div class="jc"><header><h3>${esc(j.name)} 저지 · ${list.length}명</h3><span class="tag${j.submitted ? ' L' : ''}">${j.submitted ? '제출 완료' : j.n ? '채점 중' : '대기'}</span></header><div class="prog"><i style="width:${j.submitted ? 100 : pct}%"></i></div><div class="mini">${byHeat(list, p => `<div class="mrow">${face(p.ch)}<span>${who(p)}</span><span class="rn">${esc(numL(p))}</span></div>`)}</div></div>`; }).join('')}</div>`;
    return `<h2>예선 심사 진행 중</h2><p class="lead">운영진 전용 화면입니다. 점수와 저지 코드가 보이니 프로젝터에는 「송출 화면」을 띄우세요.</p>
    <p class="plan" style="margin:-8px 0 14px">${planText(S.people.length, S.settings.extra)} · A조 ${T}명 · B조 ${T}명 · C조 ${S.people.length - 2 * T}명</p>
    <div class="judges">${S.judges.map((j, ji) => {
      const list = S.people.filter(p => p.grp === ji);
      return `<div class="jc"><header><h3>${esc(j.name)} 저지 · ${list.length}명</h3><span class="code">CODE ${esc(j.code)}</span>${j.submitted ? '' : `<button class="btn" data-act="paper" data-j="${ji}" title="이 노트북에서 ${esc(j.name)} 저지 채점 화면을 엽니다">종이 점수 입력 ↗</button>`}<span class="tag${j.submitted ? ' L' : ''}">${j.submitted ? '제출 완료' : j.n ? `채점 중 ${j.n}/${list.length}` : '대기'}</span></header>${j.submitted ? `<div class="actions"><button class="btn" data-act="uns" data-j="${ji}">제출 취소 (다시 채점하게 열기)</button></div>` : ''}</div>`;
    }).join('')}</div>${overallTable()}`;
  },
  () => `<h2>팀 편성 공개</h2><p class="rule"><span><b>A 리더</b> 점수 상위</span><span><b>B 메인</b> 그다음</span><span><b>C 서브</b> 나머지</span><span>리더마다 B·C에서 한 명씩 무작위</span><span>리더는 휴대폰에서 팀 이름을 정하세요</span></p>
  <p class="plan" style="margin:-6px 0 14px">${S.teams.length}팀 · 이름 정한 팀 ${S.teams.filter(t => t.named).length}/${S.teams.length}</p>
  <div class="teams">${S.teams.map((t, i) => `<div class="tc"><div class="hd${t.named ? '' : ' wait'}"><span class="tno px8">${pad(i + 1)}</span><b>${t.named ? esc(t.name) : '이름 정하는 중…'}</b>${ADMIN ? `<button class="tedit" data-act="tn" data-t="${i}" aria-label="${i + 1}팀 이름 입력">✎</button>` : ''}</div>${mems(t)}</div>`).join('')}</div>${ADMIN && S.tieOrder?.length ? overallTable() : ''}`,
  () => {
    const c = curPicker(); const cur = c >= 0 ? S.teams[c] : null; const by = Rr.byesLeft(S); const B0 = RN()[0];
    const ord = S.teams.map((t, i) => { const s2 = S.slots.indexOf(i); const st = s2 < 0 ? (i === c ? '선택 중' : '') : S.slots[s2 ^ 1] === -1 ? `${(s2 >> 1) + 1}경기 · 부전승` : `${(s2 >> 1) + 1}경기 · ${s2 % 2 ? '지명됨' : '직접 선택'}`; return `<div class="ord${i === c ? ' now' : ''}${s2 >= 0 ? ' done' : ''}"><span class="n">${i + 1}</span>${face(lead(t).ch)}<span>${esc(t.name)}${st ? ` <span class="tag${s2 < 0 ? ' L' : ''}">${st}</span>` : ''}<small>${memNames(t)}</small></span><span></span></div>`; }).join('');
    const doing = !cur ? '' : by > 0 ? `${esc(cur.name)} 리더가 부전승 자리를 고르는 중 · 남은 부전승 ${by}` : S.dm == null ? `${esc(cur.name)} 리더가 들어갈 ${B0} 경기를 고르는 중` : `${B0} ${S.dm + 1}경기 · ${esc(cur.name)} 리더가 상대 팀을 고르는 중`;
    const right = !ADMIN ? `${cur ? `<p class="step">${doing}</p>` : ''}${bracket('view', null, true)}`
      : !cur ? bracket('view') : by > 0 ? `<p class="step">① ${doing}</p>${bracket('slot')}` : S.dm == null ? `<p class="step">① ${doing}</p>${bracket('slot')}` : `<p class="step">② ${doing} <button class="btn" data-act="pc">경기 다시 고르기</button></p>${oppCards(c)}${bracket('view')}`;
    return `<h2>대진 추첨</h2><p class="lead">추첨 순서대로 리더가 휴대폰으로 들어갈 경기와 상대 팀을 고릅니다${S.slots.length - S.teams.length ? ` (앞 순서 ${S.slots.length - S.teams.length}팀은 부전승)` : ''}. 지명된 팀은 그 자리로 확정됩니다.${ADMIN ? ' 관제에서 대신 눌러도 됩니다.' : ''}</p>
    ${cur ? `<div class="banner">${face(lead(cur).ch)}<div><div class="t">지금 선택 · 추첨 순서 ${c + 1}번 · 남은 팀 ${S.teams.filter((_, i) => !placed(i)).length}팀</div>${esc(cur.name)} — 리더 ${esc(lead(cur).dn)}<div class="t">${memNames(cur)}</div></div></div>` : `<div class="banner"><div>추첨 완료 · 곧 본선이 시작됩니다</div></div>`}
    <div class="draw"><div class="order">${ord}</div><div>${right}</div></div>`;
  },
  () => `<div class="p4head"><h2>${champ() != null ? '우승' : '본선 대진'}</h2></div>${ADMIN ? '<p class="lead">승리 버튼이나 대진표의 팀을 누르면 모든 화면이 바로 갱신됩니다. 잘못 누른 결과는 다시 눌러 고칠 수 있습니다.</p>' : ''}<div class="p4"><div class="p4vs">${vsCard(ADMIN)}</div><div class="p4br">${bracket(ADMIN ? 'win' : 'view')}</div></div>`,
];

/* 프로젝터 특별 화면: 저지쇼 · 마지막 화면 (관제가 켜고 끔) */
const showScr = () => {
  if (S.show === 'judge') return `<div class="jshow"><div class="k px8">TODAY'S JUDGES</div><div class="jcards">${S.judges.map((j, ji) => `<div class="jcard ${ji ? 'r' : 'l'}"><div class="jframe">${jPic(j, ji)}</div><div class="plate"><span>${esc(jTitle(j))}</span></div>${j.line ? `<div class="jline">${esc(j.line)}</div>` : ''}</div>`).join('<div class="jx px8">X</div>')}</div>${S.phase === 3 && Rr.drawDone(S) ? '<p class="jnext">곧 본선이 시작됩니다</p>' : ''}</div>`;
  const c = champ() != null ? S.teams[champ()] : null;
  return `<div class="ending"><div class="k px8">THANK YOU</div><h2>강남세션 X VOL.1</h2><div class="eg"><div class="credits">${c ? `<div class="cw">${face(lead(c).ch)}<div><div class="small">우승</div><b>${esc(c.name)}</b><div class="small">${memNames(c)}</div></div></div>` : ''}${castRows().map((x, k) => `<div class="crow" style="animation-delay:${(k * 0.25).toFixed(2)}s"><span class="cr">${esc(x.r)}</span><span class="cn">${esc(x.n)}</span></div>`).join('')}</div>
  <div class="eside">${S.end.photo ? `<div class="photo"><div class="k px8">PHOTO TIME</div><b>${esc(S.end.photo)}</b></div>` : ''}${partyBox(true)}</div></div></div>`;
};
/* 프로젝터 위쪽 상시 QR: 예선·본선 중에도 언제든 다시 접속 */
const hqr = () => `<div class="qrbox"><img src="/api/qr.svg?text=${encodeURIComponent(S.url + '/')}" alt="참가자 접속 QR"></div><div><b>참가자 접속</b><span>QR을 찍으면 내 화면이 다시 열립니다</span><small>${esc(S.url)}/</small></div>`;
