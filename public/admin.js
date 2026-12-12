/* 관제 (노트북) */
ADMIN = true; Net.extra = { admin: true };
let XL = null, MODAL = null; // 엑셀 매핑 중 상태, 열린 모달

/* ---------- 오른쪽 도구 ---------- */
const COLS = { n: /본명|이름|성명|name/i, d: /댄서|dancer|닉네임|활동명|crew/i, g: /장르|genre/i };
const detect = rows => {
  const hdr = rows[0] || []; const find = re => hdr.findIndex(h => re.test(h));
  let n = hdr.findIndex(h => COLS.n.test(h) && !COLS.d.test(h)); const d = find(COLS.d), g = find(COLS.g);
  const has = n >= 0 || d >= 0;
  if (n < 0) n = 0;
  return { has, n, d: has ? d : (hdr.length > 1 ? 1 : -1), g: has ? g : (hdr.length > 2 ? 2 : -1) };
};
const xlRows = () => { if (!XL) return []; const rows = XL.sheets[XL.si].rows; return (XL.has ? rows.slice(1) : rows).map(r => ({ n: r[XL.n] || '', d: XL.d >= 0 ? r[XL.d] || '' : '', g: XL.g >= 0 ? r[XL.g] || '' : '' })).filter(r => r.n.trim()); };
const colSel = (id, val, opt) => { const hdr = XL.sheets[XL.si].rows[0] || []; return `<select id="${id}" data-live>${opt ? `<option value="-1"${val < 0 ? ' selected' : ''}>(없음)</option>` : ''}${hdr.map((h, k) => `<option value="${k}"${k === val ? ' selected' : ''}>${String.fromCharCode(65 + k)}열${XL.has && h ? ' · ' + esc(h) : ''}</option>`).join('')}</select>`; };

const tools = () => {
  const s = S.settings; const lock = S.phase > 1;
  const url = S.url + '/';
  const rq = (S.recover || []).filter(r => P(r.pid));
  let h = rq.length ? `<div class="tool recq"><b>내 화면 되찾기 요청 ${rq.length}건</b><p class="small" style="margin:2px 0 8px">다른 브라우저·휴대폰에서 요청했습니다. 앞에 온 사람이 본인인지 확인한 뒤 승인하세요. 승인하면 그 휴대폰이 바로 내 화면이 됩니다.</p>${rq.length > 1 ? `<button class="btn" data-act="recAll" style="margin-bottom:8px">${rq.length}건 모두 승인</button>` : ''}${rq.map(r => { const p = P(r.pid); const ti = S.phase >= 2 ? teamOf(p.id) : -1; return `<div class="prow">${face(p.ch)}<span>${who(p)} <span class="small">${shortNo(p)}${ti >= 0 ? ' · ' + esc(S.teams[ti].name) : ''} · ${Math.max(0, Math.round((Date.now() - r.at) / 60000))}분 전</span></span><span class="acts"><button class="ok" data-act="recOk" data-rid="${r.rid}">승인</button><button data-act="recNo" data-rid="${r.rid}">거절</button></span></div>`; }).join('')}</div>` : '';
  h += urlTool(url);
  h += `<details class="tool" id="tSet"${S.phase === 0 ? ' open' : ''}><summary>설정</summary>
    <div class="row2"><div><label for="sCap">정원 (최대 ${Rr.CHAR_NAMES.length})</label><input type="number" id="sCap" min="${Rr.MIN_PEOPLE}" max="${Rr.CHAR_NAMES.length}" value="${s.cap}"></div><div></div></div>
    <label>3으로 안 나눠질 때 (남는 1~2명)</label>
    <div class="radio"><label><input type="radio" name="sExtra" value="four"${s.extra === 'four' ? ' checked' : ''}${lock ? ' disabled' : ''}> 4명 팀 만들기 <span class="small">(남는 사람을 서브로 추가)</span></label><label><input type="radio" name="sExtra" value="two"${s.extra === 'two' ? ' checked' : ''}${lock ? ' disabled' : ''}> 2명 팀 만들기 <span class="small">(서브 없는 팀)</span></label></div>
    <p class="plan">지금 ${planText(S.people.length, s.extra)}<br>정원 기준 ${planText(s.cap, s.extra)}</p>
    <label>점수 (최소 · 최대 · 단위)</label><div class="row3"><input type="number" id="sMin" value="${s.scoreMin}" step="any"${lock ? ' disabled' : ''}><input type="number" id="sMax" value="${s.scoreMax}" step="any"${lock ? ' disabled' : ''}><input type="number" id="sStep" value="${s.scoreStep}" step="any"${lock ? ' disabled' : ''}></div>
    ${S.judges.map((j, k) => `<label>저지 ${k + 1} (이름 · 코드 4자리)</label><div class="row2"><input type="text" id="jn${k}" value="${esc(j.name)}" maxlength="10"><input type="text" id="jc${k}" value="${esc(j.code)}" maxlength="4" inputmode="numeric"></div>`).join('')}
    <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="sReh"${s.rehearsal ? ' checked' : ''}> 리허설 모드 <span class="small">(자동 채우기 버튼 표시)</span></label>
    <div style="margin-top:10px"><button class="btn or" data-act="saveSet">설정 저장</button></div></details>`;
  h += `<details class="tool" id="tRos"${S.phase === 0 && !S.roster.length ? ' open' : ''}><summary>참가자 명단 · ${S.roster.length}명</summary>
    ${S.phase > 0 ? '<p class="small">등록 단계에서만 바꿀 수 있습니다.</p>' : `<label for="xlFile">엑셀 파일 (.xlsx)</label><input type="file" id="xlFile" accept=".xlsx">
    <label for="xlPaste">또는 엑셀에서 복사해 붙여넣기</label><textarea id="xlPaste" placeholder="본명 · 댄서네임 · 장르 열을 복사해 붙여넣으세요"></textarea><button class="btn" data-act="xlPaste" style="margin-top:6px">붙여넣은 내용 읽기</button>
    ${XL ? `<div class="box or">${XL.sheets.length > 1 ? `<label>시트</label><select id="xlSheet" data-live>${XL.sheets.map((x, k) => `<option value="${k}"${k === XL.si ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}
      <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="xlHas"${XL.has ? ' checked' : ''}> 첫 줄은 제목 줄</label>
      <div class="row3"><div><label>본명</label>${colSel('xlN', XL.n)}</div><div><label>댄서네임</label>${colSel('xlD', XL.d, 1)}</div><div><label>장르</label>${colSel('xlG', XL.g, 1)}</div></div>
      <p class="small">미리보기 (${xlRows().length}명)</p><div class="plist" style="max-height:160px">${xlRows().slice(0, 8).map(r => `<div class="prow"><span></span><span><b>${esc(r.n)}</b> · ${esc(r.d || '댄서네임 없음')} ${r.g ? '· ' + esc(r.g) : ''}</span><span></span></div>`).join('')}</div>
      <div style="display:flex;gap:6px;margin-top:8px"><button class="btn or" data-act="xlApply">이 명단으로 적용</button><button class="btn" data-act="xlCancel">취소</button></div></div>` : ''}
    ${S.roster.length ? `<p class="small" style="margin-top:8px">지금 명단 예: ${S.roster.slice(0, 4).map(r => esc(r.n) + (r.d ? `(${esc(r.d)})` : '')).join(', ')}</p>` : ''}`}</details>`;
  if (S.phase === 0 && S.roster.length) h += preTool();
  if (S.phase === 0 && S.pre) h += attendTool();
  h += `<details class="tool" id="tPpl"><summary>참가자 관리 · ${S.people.length}명</summary><div class="plist">${S.people.slice().reverse().map(p => `<div class="prow">${face(p.ch)}<span>${who(p)} <span class="small">${shortNo(p)}${p.manual ? ' · 명단 미확인' : ''}</span></span><span class="acts"><button data-act="pEdit" data-id="${p.id}">수정</button><button data-act="pQr" data-id="${p.id}">복구 QR</button>${S.phase === 0 ? `<button data-act="pDel" data-id="${p.id}">삭제</button>` : ''}</span></div>`).join('') || '<p class="small">아직 등록한 사람이 없습니다</p>'}</div>
    <p class="small">복구 QR: 참가자가 휴대폰을 바꿨거나 화면을 잃었을 때, 그 사람 휴대폰으로 찍게 하면 내 화면이 다시 열립니다. 참가자가 자기 휴대폰에서 「내 화면 되찾기」를 누르면 맨 위에 요청이 뜹니다.</p></details>`;
  h += showTool();
  return h;
};

/* ---------- 접속 주소 · 접속 점검 ---------- */
let NC = null, ncBusy = false; // 와이파이 접속 점검 결과
const TST = { off: '꺼짐', starting: '여는 중…', check: '확인 중…', on: '켜짐', down: '바깥에서 접속 안 됨', error: '실패' };
const netState = () => {
  if (S.settings.net !== 'internet') return { cls: '', txt: '와이파이 주소만' };
  const t = S.tun || { st: 'off' };
  return { cls: t.st === 'on' ? 'L' : t.st === 'starting' || t.st === 'check' ? '' : 'warn', txt: `인터넷 주소 ${TST[t.st] || ''}` };
};
const ncView = () => {
  if (ncBusy) return '<p class="small">점검 중… (10초쯤 걸립니다)</p>';
  if (!NC) return '';
  if (!NC.ok) return `<p class="small">${esc(NC.err || '점검하지 못했습니다')}</p>`;
  const host = S.hosts.find(x => S.lan.includes(x.address + ':')) || S.hosts[0];
  const pf = host && NC.profiles.find(p => p.alias === host.name);
  const cat = pf ? pf.cat : null; const CN = { public: '공용', private: '개인', domain: '도메인' };
  const covers = r => r.prof.includes('any') || (cat && r.prof.includes(cat));
  const block = NC.rules.some(r => r.action === 'block' && covers(r)), allow = NC.rules.some(r => r.action === 'allow' && covers(r));
  const out = [];
  if (!host) out.push('<div class="ncl bad">노트북이 Wi-Fi에 연결되어 있지 않습니다.</div>');
  else out.push(`<div class="ncl">네트워크: ${esc(host.name)} · <b>${cat ? CN[cat] : '알 수 없음'} 네트워크</b></div>`);
  if (block) out.push('<div class="ncl bad"><b>방화벽이 이 프로그램을 막고 있습니다.</b> 처음 실행할 때 뜬 방화벽 창을 닫거나 「취소」를 누르면 이렇게 됩니다. Windows 보안 → 방화벽 및 네트워크 보호 → 「방화벽에서 앱 허용」 → 이 프로그램의 「개인」「공용」을 모두 체크하세요.</div>');
  else if (!allow && NC.fwRead) out.push(`<div class="ncl bad"><b>방화벽 허용이 없습니다${cat ? ` (${CN[cat]} 네트워크)` : ''}.</b> Windows 보안 → 방화벽 및 네트워크 보호 → 「방화벽에서 앱 허용」 → 「다른 앱 허용」으로 이 프로그램을 추가하고 「개인」「공용」을 모두 체크하세요.</div>`);
  else if (allow) out.push('<div class="ncl ok">방화벽: 허용되어 있습니다.</div>');
  const rc = host && (NC.reach || []).find(x => x.address === host.address);
  if (rc && !rc.ok) out.push(`<div class="ncl bad"><b>이 노트북에서도 와이파이 주소(${esc(host.address)})로 들어와지지 않습니다.</b> ${allow && !block ? 'Windows 방화벽은 허용인데 막혀 있으니, 백신 프로그램(V3·알약 등)의 방화벽이 막는 경우가 많습니다. 백신의 방화벽(네트워크 보호)에서 이 프로그램을 허용하거나, 인터넷 주소 방식을 쓰세요.' : '위의 방화벽 설정을 먼저 고치세요.'}</div>`);
  else if (rc && rc.ok) out.push('<div class="ncl ok">이 노트북에서 와이파이 주소로 접속: 됩니다.</div>');
  if (!block && allow && (!rc || rc.ok)) out.push('<div class="ncl">그래도 휴대폰이 와이파이로 안 붙으면 와이파이가 기기끼리 통신을 막는 경우입니다 (카페·게스트 와이파이). 인터넷 주소 방식을 쓰세요.</div>');
  out.push(`<p class="small" style="margin-top:6px">프로그램: ${esc(NC.prog)}</p>`);
  return out.join('');
};
const urlTool = url => {
  const s = S.settings, t = S.tun || { st: 'off' }, ns = netState(), c = S.conn || { net: 0, lan: 0 };
  const inet = s.net === 'internet';
  let st = '';
  if (inet) st = t.st === 'on' ? '<div class="ncl ok">인터넷 주소가 열려 있습니다. 데이터(LTE·5G)든 아무 와이파이든 이 QR로 들어옵니다.</div>'
    : t.st === 'check' ? '<div class="ncl">인터넷 주소를 받았습니다. 바깥에서 들어와지는지 확인하는 중입니다 (보통 1~2분). QR은 이미 새 주소라서 휴대폰으로 먼저 들어가 봐도 됩니다.</div>'
    : t.st === 'starting' ? `<div class="ncl">인터넷 주소를 여는 중입니다 (10~30초). 그동안 QR은 와이파이 주소입니다.${t.err ? ' ' + esc(t.err) : ''}</div>`
    : `<div class="ncl bad">${esc(t.err || '인터넷 주소가 꺼져 있습니다')}</div><p class="small">${t.url ? '' : '지금 QR은 와이파이 주소입니다 (같은 와이파이만 접속). '}노트북 인터넷을 확인하세요. 행사장 와이파이가 없으면 운영진 휴대폰 핫스팟에 노트북만 연결해도 됩니다.</p>`;
  return `<details class="tool" id="tUrl" open><summary>접속 주소 <span class="tag ${ns.cls}">${ns.txt}</span></summary>
    <div class="radio"><label><input type="radio" name="sNet" value="internet"${inet ? ' checked' : ''}> 인터넷 주소 <span class="small">(데이터·아무 와이파이 OK · 노트북 인터넷 필요)</span></label><label><input type="radio" name="sNet" value="wifi"${inet ? '' : ' checked'}> 와이파이 주소만 <span class="small">(인터넷 없을 때 · 같은 와이파이 필수)</span></label></div>
    ${st}
    <label>참가자 (QR)</label><div class="url">${esc(url)}</div>
    <label>저지</label><div class="url">${esc(S.url)}/judge</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><button class="btn" data-act="jqr">저지 접속 QR 보기</button>${inet && t.st !== 'starting' && t.st !== 'check' ? '<button class="btn" data-act="tunRe">새 주소로 다시 열기</button>' : ''}</div>
    <div class="box" style="margin-top:10px"><b>지금 연결된 휴대폰 ${c.net + c.lan}대</b> <span class="small">인터넷 ${c.net} · 와이파이 ${c.lan}</span>${c.net + c.lan ? '' : '<div class="small">휴대폰으로 QR을 찍어 들어오면 여기 숫자가 올라갑니다.</div>'}</div>
    <details id="tLan"${inet ? '' : ' open'}><summary class="small" style="margin-top:8px;cursor:pointer">와이파이 주소 · 접속 점검</summary>
      ${S.hosts.length > 1 ? `<label>사용할 네트워크</label><select id="hostSel" data-live>${S.hosts.map(x => `<option value="${x.address}"${S.lan.includes(x.address + ':') ? ' selected' : ''}>${esc(x.name)} · ${x.address}</option>`).join('')}</select>` : ''}
      ${S.hosts.length ? '' : '<div class="tag warn">Wi-Fi 연결이 없습니다</div>'}
      <div class="url">${esc(S.lan)}/</div>
      <p class="small">와이파이 주소는 노트북과 같은 와이파이에 붙은 휴대폰만 들어옵니다. Windows 핫스팟은 8대까지만 연결됩니다.</p>
      <button class="btn" data-act="netchk"${ncBusy ? ' disabled' : ''}>와이파이 접속 점검</button>${ncView()}
    </details></details>`;
};

/* ---------- 전날 배정 · 심사표 인쇄 ---------- */
const preSize = () => [0, 1].map(g => S.roster.filter(r => r.grp === g).length);
const preTool = () => {
  const hasG = S.roster.some(r => r.g);
  const dist = g => { const c = {}; S.roster.filter(r => r.grp === g).forEach(r => { const k = r.g || '장르 없음'; c[k] = (c[k] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${esc(k)} ${n}`).join(' · '); };
  const body = S.pre
    ? `<p class="small">명단 ${S.roster.length}명을 두 저지에 나눠 번호를 매겼습니다. 참가자는 QR로 등록하면 이 번호를 받습니다 (무작위로 배정된 것처럼 보입니다).</p>${[0, 1].map(g => `<div class="box" style="margin-top:6px"><b>${esc(jName(g))} 저지 · ${preSize()[g]}명</b>${hasG ? `<div class="small">${dist(g)}</div>` : ''}</div>`).join('')}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><button class="btn or" data-act="print">심사표 인쇄</button>${S.people.length ? '' : '<button class="btn" data-act="preRun">다시 돌리기</button><button class="btn" data-act="preClear">배정 취소</button>'}</div>
      ${S.people.length ? '<p class="small">등록이 시작되어 다시 돌릴 수 없습니다. (「처음부터」로 등록을 지우면 배정은 그대로 남고 다시 돌릴 수도 있습니다)</p>' : ''}`
    : `<p class="small">대회 전날 명단으로 저지와 순서 번호를 무작위로 정하고 심사표를 인쇄합니다. 점수·조·팀은 모두 당일 예선 점수로 정해집니다.</p>
      ${hasG ? '<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="preBal" checked> 장르마다 두 저지에 고르게 나누기</label>' : ''}
      <button class="btn or" data-act="preRun" style="margin-top:8px"${S.people.length ? ' disabled' : ''}>무작위 배정하기</button>${S.people.length ? '<p class="small">이미 등록한 사람이 있으면 배정할 수 없습니다. 「처음부터」로 지운 뒤 하세요.</p>' : ''}`;
  return `<details class="tool" id="tPre"${!S.people.length ? ' open' : ''}><summary>전날 배정 · 심사표 인쇄${S.pre ? ' · 배정됨' : ''}</summary>${body}</details>`;
};
const attendTool = () => {
  const used = new Set(S.people.map(p => p.sv)); const L = S.roster.slice().sort((a, b) => a.grp - b.grp || a.no - b.no);
  const rest = L.filter(r => !used.has(r.i) && !r.ab).length, ab = L.filter(r => r.ab).length;
  return `<details class="tool" id="tAtt" open><summary>출석 · 불참 · 등록 ${L.length - rest - ab}/${L.length}${ab ? ` · 불참 ${ab}` : ''}</summary>
    <p class="small">QR을 못 찍는 사람은 「대신 등록」(캐릭터는 무작위). 안 온 사람은 「불참」으로 빼면 등록할 수 없고 예선에서 빠집니다. 심사표 번호는 그대로 둡니다.</p>
    <div class="plist" style="max-height:300px">${L.map(r => { const st = used.has(r.i) ? '<span class="tag L">등록</span>' : r.ab ? '<span class="tag warn">불참</span>' : '';
      return `<div class="prow${r.ab ? ' off' : ''}"><span class="small">${r.lb ? esc(r.lb) : `${r.grp + 1}-${r.ht}·${pad(r.no)}`}</span><span><b>${esc(r.d || r.n)}</b> <span class="small">${esc(r.n)}</span> ${st}</span><span class="acts">${used.has(r.i) ? '' : r.ab ? `<button data-act="abOff" data-i="${r.i}">되살리기</button>` : `<button data-act="aReg" data-i="${r.i}">대신 등록</button><button data-act="abOn" data-i="${r.i}">불참</button>`}</span></div>`; }).join('')}</div>
    ${rest ? `<button class="btn" data-act="abAll" style="margin-top:8px">아직 등록 안 한 ${rest}명 모두 불참</button>` : ''}</details>`;
};
const printSheets = () => {
  const O = location.origin;
  const row = r => `<tr><td class="n">${r.lb ? esc(r.lb) : pad(r.no)}</td><td><b>${esc(r.d || r.n)}</b></td><td>${esc(r.n)}</td><td>${esc(r.g)}</td><td class="sc"></td><td class="memo"></td></tr>`;
  const sheet = g => { const L = S.roster.filter(r => r.grp === g).sort((a, b) => a.no - b.no);
    return `<section><h1>강남세션 X · 예선 심사표</h1><h2>${esc(jName(g))} 저지 · ${L.length}명</h2><p class="info">점수 ${S.settings.scoreMin}~${S.settings.scoreMax}점 · 두 저지의 점수를 전체 점수순으로 정렬해 A조(리더), B조(메인), C조(서브)를 정합니다.</p>
      ${[1, 2, 3].map(h => { const H = L.filter(r => r.ht === h); return H.length ? `<h3>${H[0].lb ? esc(String(H[0].lb).split('-')[0]) + '그룹 · ' + H.length + '명' : `${h}그룹 · ${pad(H[0].no)}~${pad(H[H.length - 1].no)}번`}</h3><table><thead><tr><th>번호</th><th>댄서네임</th><th>본명</th><th>장르</th><th>점수</th><th>메모</th></tr></thead><tbody>${H.map(row).join('')}</tbody></table>` : ''; }).join('')}</section>`; };
  const order = `<section><h1>강남세션 X · 예선 순서 (운영진·MC용)</h1><div class="two">${[0, 1].map(g => `<div><h2>${esc(jName(g))} 저지</h2>${[1, 2, 3].filter(h => S.roster.some(r => r.grp === g && r.ht === h)).map(h => { const H0 = S.roster.find(r => r.grp === g && r.ht === h); return `<h3>${H0 && H0.lb ? esc(String(H0.lb).split('-')[0]) : h}그룹</h3><ol>${S.roster.filter(r => r.grp === g && r.ht === h).sort((a, b) => a.no - b.no).map(r => `<li><span>${r.lb ? esc(r.lb) : pad(r.no)}</span> ${esc(r.d || r.n)} <small>${esc(r.n)}</small></li>`).join('')}</ol>`; }).join('')}</div>`).join('')}</div></section>`;
  const w = window.open('', 'gsx-print'); if (!w) return toast('팝업이 막혔습니다. 주소창 오른쪽에서 팝업을 허용하세요');
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>강남세션 X 예선 심사표</title><link rel="stylesheet" href="${O}/fonts/noto-sans-kr/400.css"><link rel="stylesheet" href="${O}/fonts/noto-sans-kr/700.css">
  <style>body{font:12px/1.4 'Noto Sans KR',sans-serif;color:#000;margin:0}section{padding:12mm 12mm 0;page-break-after:always}section:last-child{page-break-after:auto}h1{font-size:13px;margin:0;color:#555}h2{font-size:22px;margin:2px 0 6px}h3{font-size:14px;margin:12px 0 4px}.info{margin:0 0 6px;font-size:11px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #000;padding:5px 6px;text-align:left}th{background:#eee;font-size:11px}td.n{width:34px;text-align:center;font-weight:700}td.sc{width:70px}td.memo{width:30%}tr{page-break-inside:avoid}.two{display:grid;grid-template-columns:1fr 1fr;gap:10mm}ol{list-style:none;padding:0;margin:0}li{padding:3px 0;border-bottom:1px solid #ccc}li span{display:inline-block;width:40px;font-weight:700}small{color:#666}@page{size:A4;margin:8mm}@media screen{body{background:#888}section{background:#fff;max-width:210mm;margin:10px auto;padding-bottom:12mm}}</style></head>
  <body>${sheet(0)}${sheet(1)}${order}<script>(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(() => print(), 300));<\/script></body></html>`);
  w.document.close();
};

/* ---------- 무대 화면: 저지쇼 · 마지막 화면 ---------- */
const showTool = () => {
  const E = S.end, p = E.party; const on = m => (S.show === m ? ' or' : '');
  return `<details class="tool" id="tShow"${S.phase >= 3 || S.show ? ' open' : ''}><summary>무대 화면 · 저지쇼 · 마지막 화면${S.show ? ' · 송출 중' : ''}</summary>
    <div class="row2"><button class="btn${on('judge')}" data-act="showSet" data-m="judge">저지쇼 띄우기</button><button class="btn${on('end')}" data-act="showSet" data-m="end">마지막 화면 띄우기</button></div>
    ${S.show ? '<button class="btn full" data-act="showSet" data-m="" style="margin-top:6px">원래 진행 화면으로</button>' : ''}
    <label>저지쇼 (이름은 현장에서 입력해도 됩니다)</label>
    ${S.judges.map((j, k) => `<div class="jset"><div class="jthumb">${jPic(j, k)}</div><div><input type="text" id="jt${k}" maxlength="16" placeholder="${esc(j.name)} 저지 (화면에 뜰 이름)" value="${esc(j.title)}"><input type="text" id="jl${k}" maxlength="40" placeholder="한 줄 소개 (안 써도 됨)" value="${esc(j.line)}">
      <div style="display:flex;gap:6px;flex-wrap:wrap"><label class="btn filebtn">도트 그림 올리기<input type="file" class="jimgf" data-j="${k}" accept="image/png,image/gif,image/jpeg,image/webp"></label>${j.img ? `<button class="btn" data-act="jimgDel" data-j="${k}">그림 지우기</button>` : ''}</div></div></div>`).join('')}
    <p class="small">PNG·GIF(움직이는 그림 가능). 도트가 뭉개지지 않게 크게 늘려서 보여 줍니다.</p>
    <label for="eCast">캐스트 (한 줄에 「역할: 이름, 이름」)</label><textarea id="eCast" rows="5" placeholder="호스트: 이름, 이름&#10;DJ: 이름&#10;사진: 이름">${esc(E.cast)}</textarea>
    <p class="small">저지 줄을 안 쓰면 저지쇼 이름으로 자동으로 들어갑니다.</p>
    <label for="ePhoto">단체사진 안내</label><input type="text" id="ePhoto" maxlength="80" value="${esc(E.photo)}">
    <label>뒤풀이 (확정되면 채우고 공개)</label><input type="text" id="pName" maxlength="40" placeholder="장소 이름" value="${esc(p.name)}"><input type="text" id="pTime" maxlength="40" placeholder="시간 (예: 밤 9시 30분부터)" value="${esc(p.time)}"><input type="text" id="pAddr" maxlength="80" placeholder="주소" value="${esc(p.addr)}"><input type="text" id="pLink" maxlength="300" placeholder="지도 링크 (네이버·카카오맵 공유 주소)" value="${esc(p.link)}">
    <label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="pOn"${p.on ? ' checked' : ''}> 뒤풀이 공개 <span class="small">(마지막 화면 · 참가자 휴대폰)</span></label>
    <div style="margin-top:10px"><button class="btn or" data-act="showSave">저장</button></div></details>`;
};
const showBody = () => ({ judges: S.judges.map((_, k) => ({ title: $('jt' + k).value, line: $('jl' + k).value })), cast: $('eCast').value, photo: $('ePhoto').value,
  party: { name: $('pName').value, time: $('pTime').value, addr: $('pAddr').value, link: $('pLink').value } });

const modal = () => {
  if (!MODAL) return '';
  return `<div class="modal" data-act="mClose"><div data-stop>${MODAL.title}<div class="qrbox" style="width:260px"><img src="/api/qr.svg?text=${encodeURIComponent(MODAL.url)}" alt="QR"></div><div class="url">${esc(MODAL.url)}</div><button class="btn or" data-act="mClose" style="margin-top:12px">닫기</button></div></div>`;
};

/* ---------- 상단 ---------- */
const NEXTL = ['예선 심사 시작 (등록 마감) ▶', '조 편성 공개 ▶', '대진 추첨 시작 ▶', '본선 시작 ▶', ''];
const AUTOL = ['남은 자리 등록 채우기', '남은 저지 점수 자동 입력·제출', '빈 팀 이름 채우기', '남은 추첨 자동 진행', '다음 경기 결과 자동 입력'];
const canNext = () => [S.people.length >= Rr.MIN_PEOPLE, S.judges.every(j => j.submitted), true, Rr.drawDone(S), false][S.phase];
const why = () => [`최소 ${Rr.MIN_PEOPLE}명이 등록해야 예선 심사를 시작할 수 있습니다`, '두 저지가 점수를 제출하면 전체 순위를 확정합니다', '', '모든 팀의 자리가 정해져야 본선을 시작할 수 있습니다', ''][S.phase];

const render = () => {
  if (!S) return;
  $('steps').innerHTML = stepsHtml();
  const ok = canNext();
  const notice = S.storageError || (S.recovered && '백업에서 복구했습니다 · ' + S.recovered);
  $('ctl').innerHTML = (notice ? `<div class="box or" role="status">${esc(notice)}</div>` : '') + `<button class="btn" data-act="prev"${S.phase ? '' : ' disabled'}>◀ 이전</button>${S.settings.rehearsal ? `<button class="btn" data-act="auto">${AUTOL[S.phase]}</button>` : ''}${S.phase < 4 ? `<button class="btn or" data-act="next"${ok ? '' : ' disabled'}>${NEXTL[S.phase]}</button>` : ''}<button class="btn" data-act="reset">처음부터</button>${!ok && S.phase < 4 ? `<div class="why">${why()}</div>` : ''}`;
  $('capR').innerHTML = `${S.phase + 1}단계 · ${Rr.PHASES[S.phase]} <button class="btn or" data-act="fs" style="min-height:0;padding:3px 10px;margin-left:8px">프로젝터 송출 화면 열기 ↗</button>`;
  $('screen').innerHTML = (S.show ? `<div class="showbar">프로젝터에 지금 <b>${S.show === 'judge' ? '저지쇼' : '마지막 화면'}</b>이 떠 있습니다 <button class="btn" data-act="showSet" data-m="">원래 진행 화면으로</button></div>` : '') + scr[S.phase]();
  paint($('tools'), tools());
  $('modal').innerHTML = modal();
  FL = null;
};

/* ---------- 이벤트 ---------- */
const readXlsx = async file => {
  const r = await fetch('/api/xlsx', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: await file.arrayBuffer() });
  const j = await r.json(); if (!r.ok) return toast(j.error || '엑셀을 읽지 못했습니다');
  if (!j.sheets.length) return toast('엑셀에 내용이 없습니다');
  XL = { sheets: j.sheets, si: 0, ...detect(j.sheets[0].rows) }; render();
};
document.addEventListener('change', e => {
  const n = e.target;
  if (n.id === 'xlFile' && n.files[0]) readXlsx(n.files[0]);
  if (n.id === 'xlSheet') { XL.si = +n.value; Object.assign(XL, detect(XL.sheets[XL.si].rows)); render(); }
  if (n.id === 'xlHas') { XL.has = n.checked; render(); }
  if (n.id === 'xlN') { XL.n = +n.value; render(); }
  if (n.id === 'xlD') { XL.d = +n.value; render(); }
  if (n.id === 'xlG') { XL.g = +n.value; render(); }
  if (n.id === 'hostSel') send('settings', { host: n.value });
  if (n.name === 'sNet') {
    if (n.value === 'wifi' && !confirm('와이파이 주소만 쓰면 데이터(LTE)로 접속한 휴대폰과 다른 와이파이의 휴대폰은 들어오지 못합니다. 인터넷 주소로 들어와 있던 휴대폰도 끊깁니다. 바꿀까요?')) return render();
    if (n.value === 'internet' && S.people.length && !confirm('인터넷 주소로 바꾸면 QR 주소가 바뀝니다. 와이파이 주소로 등록한 참가자는 새 QR로 들어오면 「내 화면 되찾기」가 필요할 수 있습니다. 바꿀까요?')) return render();
    send('settings', { net: n.value });
  }
  if (n.id === 'pOn') { const b = showBody(); b.party.on = n.checked; send('show', b).then(ok => { if (ok) toast(n.checked ? '뒤풀이를 공개했습니다' : '뒤풀이를 숨겼습니다', true); else render(); }); }
  if (n.classList.contains('jimgf') && n.files[0]) {
    const f = n.files[0]; if (f.size > 8e6) return toast('8MB보다 작은 그림을 올리세요');
    fetch('/api/judgeImg?j=' + n.dataset.j, { method: 'POST', headers: { 'Content-Type': f.type }, body: f }).then(r => r.json()).then(j => toast(j.error || '그림을 올렸습니다', !j.error), () => toast('서버에 연결할 수 없습니다'));
  }
});

document.addEventListener('click', async e => {
  if (e.target.closest('[data-stop]') && !e.target.closest('[data-act="mClose"]')) return;
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const a = b.dataset.act, d = b.dataset;
  if (a === 'next') {
    if (S.phase === 0 && !confirm(`${S.people.length}명으로 등록을 마감하고 예선 심사를 시작할까요?\n${planText(S.people.length, S.settings.extra).replace(/<[^>]+>/g, '')}`)) return;
    if (S.phase === 1) {
      const rows = Rr.overallRanks(S);
      if (Rr.cutoffTies(rows, S.settings.extra).length) {
        if (confirm('두 저지가 합의한 동점 순서로 조 편성을 확정하고 공개할까요?')) send('next', { confirmedOrder: rows.map(r => r.id) });
        return;
      }
    }
    send('next');
  }
  else if (a === 'prev') { if (confirm(S.phase === 2 ? '예선 심사 단계로 돌아갈까요?\n점수가 그대로면 다시 「조 편성 공개」를 눌렀을 때 지금과 같은 팀·팀 이름이 그대로 나옵니다.\n점수를 고치려면 돌아간 뒤 그 저지의 「제출 취소」를 누르세요 (점수가 바뀌면 B·C는 새로 무작위로 뽑힙니다).' : ['', '참가 등록 단계로 돌아갈까요?\n저지 점수는 그대로 남고, 두 저지의 제출만 취소됩니다 (다시 예선을 시작하면 이어서 채점).', '', '조 편성 단계로 돌아갈까요?\n지금까지의 대진 추첨이 모두 지워집니다. 팀과 팀 이름은 그대로입니다.', '대진 추첨 단계로 돌아갈까요?\n본선 경기 결과가 모두 지워집니다. 추첨한 대진은 그대로입니다.'][S.phase])) send('prev'); }
  else if (a === 'reset') { if (prompt('참가자·점수·팀·대진을 모두 지웁니다 (설정과 명단은 유지, 지우기 전 자동 백업).\n계속하려면 「초기화」를 입력하세요') === '초기화') send('reset'); }
  else if (a === 'auto') send('auto');
  else if (a === 'fs') window.open('/screen', 'gsx-screen', 'popup,width=1280,height=760');
  else if (a === 'globalMove') send('tieMove', { id: +d.id, other: +d.other });
  else if (a === 'uns') { if (confirm(`${S.judges[+d.j].name} 저지의 제출을 취소하고 다시 채점하게 할까요?`)) send('unsubmit', { j: +d.j }); }
  else if (a === 'tn') { const t = S.teams[+d.t]; const v = prompt(`${t.name} 팀 이름 (리더 대신 입력)`, t.named ? t.name : ''); if (v && v.trim()) send('teamName', { team: +d.t, name: v.trim() }); }
  else if (a === 'pm') send('pickMatch', { m: +d.m });
  else if (a === 'po') send('pickOpp', { team: +d.t });
  else if (a === 'pc') send('pickCancel');
  else if (a === 'win') send('win', { r: +d.r, i: +d.i, team: +d.t });
  else if (a === 'saveSet') {
    const ex = document.querySelector('input[name=sExtra]:checked');
    const body = { cap: +$('sCap').value, rehearsal: $('sReh').checked, judges: S.judges.map((_, k) => ({ name: $('jn' + k).value, code: $('jc' + k).value })) };
    if (S.phase <= 1) Object.assign(body, { extra: ex ? ex.value : S.settings.extra, scoreMin: +$('sMin').value, scoreMax: +$('sMax').value, scoreStep: +$('sStep').value });
    if (S.phase === 1 && body.extra !== S.settings.extra && !confirm('예선 중에 남는 인원 처리를 바꾸면 조 경계가 바뀌어 두 저지의 제출이 취소됩니다. 계속할까요?')) return;
    if (await send('settings', body)) toast('설정을 저장했습니다', true);
  }
  else if (a === 'xlPaste') {
    const txt = $('xlPaste').value; const rows = txt.split(/\r?\n/).map(l => l.split(l.includes('\t') ? '\t' : l.includes('|') ? '|' : ',').map(c => c.trim())).filter(r => r.some(Boolean));
    if (!rows.length) return toast('붙여넣은 내용이 없습니다');
    XL = { sheets: [{ name: '붙여넣기', rows }], si: 0, ...detect(rows) }; render();
  }
  else if (a === 'xlCancel') { XL = null; render(); }
  else if (a === 'xlApply') {
    const rows = xlRows(); if (!rows.length) return toast('명단이 비어 있습니다');
    if (S.roster.length && !confirm(`지금 명단 ${S.roster.length}명을 새 명단 ${rows.length}명으로 바꿀까요?`)) return;
    if (await send('roster', { rows })) { XL = null; toast(`명단 ${rows.length}명을 적용했습니다`, true); }
  }
  else if (a === 'pEdit') { const p = P(+d.id); const n = prompt('본명', p.name); if (n == null) return; const dn = prompt('댄서네임', p.dn); if (dn == null) return; send('editPerson', { id: p.id, name: n, dn }); }
  else if (a === 'pDel') { const p = P(+d.id); if (confirm(`${p.dn} (${p.name}) 등록을 삭제할까요? 번호가 다시 매겨집니다.`)) send('delPerson', { id: p.id }); }
  else if (a === 'pQr') { const p = P(+d.id); MODAL = { title: `<b>${esc(p.dn)}</b> <span class="rn">${esc(p.name)}</span><p class="small">이 사람의 휴대폰으로 찍게 하세요. 다른 사람에게 보여 주지 마세요.</p>`, url: `${S.url}/?t=${p.token}` }; render(); }
  else if (a === 'jqr') { MODAL = { title: '<b>저지 접속</b><p class="small">저지 휴대폰으로 찍은 뒤 코드 4자리를 입력합니다</p>', url: `${S.url}/judge` }; render(); }
  else if (a === 'recOk') { if (await send('recoverOk', { rid: d.rid })) toast('승인했습니다', true); }
  else if (a === 'recNo') send('recoverNo', { rid: d.rid });
  else if (a === 'recAll') { const rq = (S.recover || []).filter(r => P(r.pid)); if (confirm(`요청 ${rq.length}건을 모두 승인할까요? (인터넷 주소가 바뀌어 한꺼번에 다시 들어올 때 등)`)) { for (const r of rq) await send('recoverOk', { rid: r.rid }); toast('모두 승인했습니다', true); } }
  else if (a === 'mClose') { MODAL = null; render(); }
  else if (a === 'preRun') { const bal = $('preBal') ? $('preBal').checked : true; if (S.pre && !confirm('배정을 다시 돌리면 번호가 모두 바뀝니다. 이미 인쇄했다면 다시 인쇄해야 합니다. 계속할까요?')) return; if (await send('preAssign', { bal })) toast('저지와 번호를 무작위로 배정했습니다', true); }
  else if (a === 'preClear') { if (confirm('전날 배정을 취소하고 등록 순서대로 배정하는 방식으로 돌아갈까요?')) send('preClear'); }
  else if (a === 'print') printSheets();
  else if (a === 'tunRe') { if (confirm('인터넷 주소를 새로 엽니다. 주소가 바뀌어서, 이미 들어와 있는 휴대폰은 새 QR을 다시 찍어야 하고 「내 화면 되찾기」가 필요할 수 있습니다. 바깥에서 접속이 계속 안 될 때만 누르세요.')) send('tunnelRestart'); }
  else if (a === 'netchk') { ncBusy = true; render(); try { NC = await (await fetch('/api/netcheck')).json(); } catch (_) { NC = { ok: false, err: '점검하지 못했습니다' }; } ncBusy = false; render(); }
  else if (a === 'aReg') { const r = S.roster[+d.i]; if (confirm(`${r.d || r.n} (${r.n}) 님을 대신 등록할까요? 캐릭터는 남은 것 중 무작위로 정해집니다.`)) { if (await send('adminReg', { sv: r.i })) toast('대신 등록했습니다. 「참가자 관리」의 복구 QR로 나중에 휴대폰에 옮길 수 있습니다', true); } }
  else if (a === 'abOn') send('absent', { i: +d.i, on: true });
  else if (a === 'abOff') send('absent', { i: +d.i, on: false });
  else if (a === 'abAll') { if (confirm('아직 등록 안 한 사람을 모두 불참으로 처리할까요? (되살리기로 하나씩 되돌릴 수 있습니다)')) send('absent', { all: true }); }
  else if (a === 'paper') { const j = S.judges[+d.j]; window.open(`/judge?code=${encodeURIComponent(j.code)}`, 'gsx-j' + d.j, 'popup,width=520,height=900'); }
  else if (a === 'showSet') { const m = d.m || null; const b = m ? showBody() : {}; if (await send('show', { ...b, mode: m })) toast(m ? `프로젝터에 ${m === 'judge' ? '저지쇼' : '마지막 화면'}을 띄웠습니다` : '원래 진행 화면으로 돌아갔습니다', true); }
  else if (a === 'showSave') { if (await send('show', showBody())) toast('저장했습니다', true); }
  else if (a === 'jimgDel') { if (confirm('이 저지의 도트 그림을 지울까요?')) send('judgeImgDel', { j: +d.j }); }
});

connect('role=admin', s => { setS(s); render(); });
