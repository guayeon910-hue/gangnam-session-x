/* 공통: 도트 캐릭터, 상태 도우미, 대진표 그리기, 서버 연결 (관제·참가자·저지가 같이 씀) */
const Rr = window.Rules;
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const $ = id => document.getElementById(id);
const norm = v => String(v).replace(/\s/g, '').toLowerCase();

/* ---------- 도트 캐릭터 (목업 그대로) ---------- */
const hx=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const mix=(a,b,t)=>'#'+hx(a).map((v,i)=>Math.round(v+(hx(b)[i]-v)*t).toString(16).padStart(2,'0')).join('');

/* ---------- 도트 캐릭터 50종 ---------- */
const SK=[['#f7d7b8','#dcae8c'],['#efc39c','#c9956d'],['#d9a577','#b07a50'],['#b97f52','#8e5a35'],['#8a5a3a','#653f27'],['#f3dccb','#d1aa94']];
const HC=['#1b1410','#3b2416','#7a4a22','#c98a3a','#e8d36b','#d9d9d9','#ff4b14','#3c6cff','#a050ff','#2fd38a'];
const CL=[['#ff4b14','#b8320b'],['#2a2a2a','#151515'],['#2f6bff','#1d43a8'],['#ffcf1a','#c29a00'],['#ececec','#b0b0b0'],['#2fbf71','#1d7d4a'],['#a94dff','#6d2bb0'],['#e2365f','#9e1f3e'],['#19c3d6','#0f7f8c']];
const OL='#0b0604',MO='#6e2a1c';
const CN='불꽃 번개 바위 회오리 송곳 바람 비상 강철 폭풍 독수리 늑대 호랑이 표범 송골매 코브라 전갈 해골 유령 도깨비 망치 톱니 용수철 팽이 화산 빙하 천둥 태풍 모래폭풍 그림자 달빛 태양 혜성 은하 네온 철가면 고무줄 문어 원숭이 고양이 개구리 불곰 여우 까마귀 상어 황소 코뿔소 두더지 박쥐 메아리 지진 독사 올빼미 펭귄 판다 사자 하이에나 고릴라 해파리 가오리 매머드 불사조 백호 흑룡 낙뢰'.split(' ');
const STY=['톱록','풋워크','파워무브','프리즈','블로우업','뮤지컬리티','트릭','플로우'];
const CHARS=CN.map((n,i)=>{const hs=i%13;let ac=(i*7+2)%9;const cl=(i*4+1)%9;if(ac===cl)ac=(ac+3)%9;
 let bd=i%7===3?1:i%11===5?2:i%9===4?3:0;if(hs===3||hs===11||hs===1&&i%2)bd=0;
 return {n,s:STY[(i*3)%8],hs,sk:(i*5+(i>>2))%6,hc:(i*3+(i>>2))%10,cl,ac,ey:(i*2+(i>>3))%5,mo:(i+(i>>1))%4,bd,ax:(i*5+1)%6,of:(i*3+1)%5,st:[0,1,2,3].map(k=>2+((i*(k+3)+k*7+(i>>2))%4))}});
const sprite=i=>{const D=CHARS[i];const g=Array.from({length:24},()=>Array(24).fill(null));
 const set=(x,y,c)=>{if(x>=0&&x<24&&y>=0&&y<24)g[y][x]=c};const hl=(y,a,b,c)=>{for(let x=a;x<=b;x++)set(x,y,c)};
 const [sk,sd]=SK[D.sk],[c1,c2]=CL[D.cl],h=HC[D.hc],acc=CL[D.ac][0],acd=CL[D.ac][1],hb=mix(h,'#000000',.35);
 for(let y=15;y<19;y++)hl(y,10,13,sd);
 hl(19,5,18,c1);hl(20,3,20,c1);for(let y=21;y<24;y++)hl(y,1,22,c1);
 for(let y=19;y<24;y++)for(let x=16;x<24;x++)if(g[y][x])set(x,y,c2);
 if(D.of===0){hl(16,7,9,c1);hl(16,14,16,c2);hl(17,7,9,c1);hl(17,14,16,c2);hl(18,6,9,c1);hl(18,14,17,c2);[19,20,21].forEach(y=>{set(10,y,'#ffffff');set(13,y,'#ffffff')});hl(22,8,15,c2)}
 if(D.of===1){hl(19,10,13,sk);hl(20,11,12,sk);hl(22,9,14,acc);hl(23,10,13,acc)}
 if(D.of===2){hl(18,9,14,c1);for(let y=19;y<24;y++){set(11,y,c2);set(3,y+1,'#ffffff');set(20,y+1,'#ffffff')}hl(19,4,5,'#ffffff');hl(19,18,19,'#ffffff')}
 if(D.of===3){for(let y=21;y<24;y++){hl(y,1,4,sk);hl(y,19,22,sd)}hl(20,3,5,sk);hl(20,18,20,sd);hl(19,5,6,sk);hl(19,17,18,sd);hl(21,10,13,'#ffffff');hl(22,11,12,'#ffffff')}
 if(D.of===4){for(let y=19;y<24;y++)hl(y,10,13,'#f2f2f2');[19,20,21].forEach(y=>{set(9,y,c2);set(14,y,c2)})}
 const HEAD={5:[9,14],6:[8,15],7:[7,16],8:[7,16],9:[7,16],10:[7,16],11:[7,16],12:[7,16],13:[8,15],14:[9,14],15:[10,13]};
 for(const y in HEAD){const [a,b]=HEAD[y];hl(+y,a,b,sk)}
 for(let y=7;y<=14;y++)set(HEAD[y][1],y,sd);
 for(let y=9;y<=11;y++){set(6,y,sk);set(17,y,sd)}
 set(12,11,sd);set(12,12,sd);
 const E=OL;
 if(D.ey===0){set(9,10,'#ffffff');set(10,10,E);set(13,10,E);set(14,10,'#ffffff');hl(8,8,10,hb);hl(8,13,15,hb)}
 if(D.ey===1){set(8,8,hb);hl(9,9,10,hb);set(15,8,hb);hl(9,13,14,hb);set(9,10,'#ffffff');set(10,10,E);set(13,10,E);set(14,10,'#ffffff')}
 if(D.ey===2){hl(9,7,16,E);hl(10,8,10,E);hl(10,13,15,E);set(9,9,'#6a6a6a');set(13,9,'#6a6a6a')}
 if(D.ey===3){hl(9,7,16,E);hl(10,7,16,E);hl(10,8,10,acc);hl(10,13,15,acc);hl(9,8,10,acc);hl(9,13,15,acc);set(8,9,'#ffffff');set(13,9,'#ffffff')}
 if(D.ey===4){hl(10,9,10,E);hl(10,13,14,E);hl(8,9,10,hb);hl(8,13,14,hb)}
 if(D.mo===0)hl(13,10,13,MO);
 if(D.mo===1){set(10,13,MO);hl(14,11,12,MO);set(13,13,MO)}
 if(D.mo===2){hl(13,10,13,'#ffffff');set(9,13,MO);set(14,13,MO)}
 if(D.mo===3){hl(13,11,12,E);hl(14,11,12,'#c0392b')}
 if(D.bd===1){set(8,12,h);set(15,12,h);set(8,13,h);set(9,13,h);set(14,13,h);set(15,13,h);hl(14,9,10,h);hl(14,13,14,h);hl(15,10,13,h);hl(12,10,11,h);set(13,12,h)}
 if(D.bd===2){hl(12,10,11,h);set(13,12,h)}
 if(D.bd===3)hl(15,11,12,h);
 const H=(y,a,b)=>hl(y,a,b,h);
 switch(D.hs){
  case 0:H(4,9,14);H(5,8,15);H(6,7,16);set(7,7,h);set(16,7,h);break;
  case 1:for(let y=0;y<=11;y++)for(let x=2;x<=21;x++){const dx=(x-11.5)/9,dy=(y-5)/6;if(dx*dx+dy*dy<=1&&!(y>=7&&x>=7&&x<=16))set(x,y,h)}break;
  case 2:for(let y=0;y<=6;y++)hl(y,10,13,h);hl(6,8,9,sd);hl(6,14,15,sd);set(11,0,mix(h,'#ffffff',.4));break;
  case 3:H(3,9,14);H(4,8,15);H(5,7,16);H(6,7,16);H(7,7,9);H(7,15,16);for(let y=6;y<=18;y++){set(6,y,h);set(17,y,h);if(y>7&&y<17){set(5,y,h);set(18,y,h)}}break;
  case 4:[8,11,14].forEach(x=>{set(x,1,h);set(x,2,h);set(x+1,2,h)});H(3,7,16);H(4,6,17);H(5,6,17);H(6,7,16);set(7,7,h);set(16,7,h);break;
  case 5:set(10,6,mix(sk,'#ffffff',.6));set(11,6,mix(sk,'#ffffff',.6));set(10,7,mix(sk,'#ffffff',.3));break;
  case 6:hl(3,9,14,acc);hl(4,8,15,acc);hl(5,7,16,acc);hl(6,7,16,acc);hl(7,4,16,acd);set(11,4,'#ffffff');set(12,4,'#ffffff');break;
  case 7:hl(3,9,14,acc);hl(4,8,15,acc);hl(5,7,16,acc);hl(6,7,16,acc);hl(4,15,19,acd);hl(5,17,19,acd);H(7,7,8);H(7,15,16);hl(6,11,12,acd);break;
  case 8:set(11,1,'#ffffff');set(12,1,'#ffffff');hl(2,9,14,acc);hl(3,8,15,acc);hl(4,7,16,'#ffffff');hl(5,7,16,acc);hl(6,7,16,acd);hl(7,7,16,acd);break;
  case 9:H(4,9,14);H(5,8,15);hl(6,7,16,acc);hl(7,7,16,acd);set(17,6,acc);set(18,5,acc);set(17,8,acc);set(18,9,acc);break;
  case 10:H(3,8,15);H(4,7,16);H(5,6,17);H(6,6,17);[5,7,16,18].forEach(x=>{for(let y=7;y<=17-(x%3);y++)set(x,y,y%3?h:hb)});H(7,8,9);H(7,14,14);break;
  case 11:hl(1,10,13,h);hl(2,9,14,h);hl(3,10,13,acc);H(4,8,15);H(5,7,16);H(6,7,16);set(7,7,h);set(16,7,h);set(7,8,h);set(16,8,h);break;
  case 12:H(3,10,16);H(4,8,17);H(5,7,17);H(6,7,16);H(7,7,10);set(16,7,h);set(17,6,h);set(11,4,mix(h,'#ffffff',.35));break;
 }
 if(D.ax===1)set(6,12,'#ffd21a');
 if(D.ax===2){hl(17,7,9,'#333333');hl(17,14,16,'#333333');hl(18,6,8,'#333333');hl(18,15,17,'#333333');set(7,17,acc);set(16,17,acc)}
 if(D.ax===3)[8,10,12,14].forEach(x=>set(x+1,19,'#ffd21a'));
 if(D.ax===4&&D.ey<2){set(8,11,acc);set(15,11,acc)}
 if(D.ax===5&&D.ey!==3){hl(12,14,15,'#f2e3c6')}
 const o=g.map(r=>r.slice());
 for(let y=0;y<24;y++)for(let x=0;x<24;x++)if(!g[y][x]&&[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>g[y+b]&&g[y+b][x+a]))o[y][x]=OL;
 const b1=mix(acc,'#000000',.8),b2=mix(acc,'#000000',.62);
 for(let y=0;y<24;y++)for(let x=0;x<24;x++)if(!o[y][x])o[y][x]=(x+2*y)%7===0||y<2&&x%2?b2:b1;
 const by={};for(let y=0;y<24;y++){let x=0;while(x<24){const c=o[y][x];let e=x;while(e+1<24&&o[y][e+1]===c)e++;(by[c]=by[c]||[]).push(`M${x} ${y}h${e-x+1}v1h-${e-x+1}z`);x=e+1}}
 return `<svg class="pt" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">${Object.entries(by).map(([c,d])=>`<path fill="${c}" d="${d.join('')}"/>`).join('')}</svg>`};
const SPR = [];
const face = ci => SPR[ci] || (SPR[ci] = sprite(ci));

/* ---------- 상태 ---------- */
let S = null, BY = {}, FL = null;
const setS = s => { S = s; BY = {}; s.people.forEach(p => { BY[p.id] = p; }); FL = s.flash && s.flash.v === s.v ? s.flash.m : null; };
const P = id => BY[id];
const ROLE = { lead: '리더', mid: '메인', van: '서브' };
const TIER = { lead: 'A', mid: 'B', van: 'C' };
const jName = g => (S.judges[g] ? S.judges[g].name : '');
const gsize = g => S.people.filter(p => p.grp === g).length;
const heat = p => p.ht || (p.no <= Math.ceil(gsize(p.grp) / 2) ? 1 : 2); // 전날 배정이면 인쇄한 그룹 그대로
const byNo = list => list.slice().sort((a, b) => a.no - b.no);
const numL = p => p.lb || pad(p.no); // 엑셀에서 정한 번호(B-2 등)가 있으면 그대로
const grpL = p => p.lb ? String(p.lb).split('-')[0] : String(heat(p));
const where = p => p.lb ? `${esc(jName(p.grp))} 심사 ${esc(p.lb)}` : `${esc(jName(p.grp))} 심사 ${heat(p)}그룹 ${pad(p.no)}번`;
const shortNo = p => p.lb ? esc(p.lb) : `${p.grp + 1}-${heat(p)}·${pad(p.no)}`;
const who = p => `<span class="dn">${esc(p.dn)}</span> <span class="rn">${esc(p.name)}</span>`;
const ghd = (h, L) => L[0].lb ? `<div class="ghd">${esc(grpL(L[0]))}그룹 · ${L.length}명</div>` : `<div class="ghd">${h}그룹 · ${pad(L[0].no)}~${pad(L[L.length - 1].no)}번 · ${L.length}명</div>`;
const byHeat = (list, fn) => [1, 2, 3].map(h => { const L = byNo(list.filter(p => heat(p) === h)); return L.length ? ghd(h, L) + L.map(fn).join('') : ''; }).join('');
/* 저지쇼·마지막 화면용 */
const jTitle = j => j.title || `${j.name} 저지`;
const jPic = (j, ji) => (j.img ? `<img class="jimg" src="/api/judgeImg/${ji}?v=${j.img}" alt="${esc(jTitle(j))}">` : `<div class="jimg none px8">?</div>`);
const castRows = () => {
  const rows = String(S.end.cast || '').split(/\r?\n/).map(l => { const k = l.indexOf(':'); return k < 0 ? { r: '', n: l.trim() } : { r: l.slice(0, k).trim(), n: l.slice(k + 1).trim() }; }).filter(x => x.n);
  if (!rows.some(x => /저지|judge/i.test(x.r))) rows.splice(rows.length ? 1 : 0, 0, { r: '저지', n: S.judges.map(jTitle).join(', ') });
  return rows;
};
const partyBox = big => { const p = S.end.party; if (!p || !p.on) return '';
  return `<div class="party${big ? ' big' : ''}"><div class="k px8">AFTER PARTY</div><b>${esc(p.name || '뒤풀이')}</b>${p.time ? `<div>${esc(p.time)}</div>` : ''}${p.addr ? `<div class="small">${esc(p.addr)}</div>` : ''}${p.link ? (big ? `<div class="pqr"><div class="qrbox"><img src="/api/qr.svg?text=${encodeURIComponent(p.link)}" alt="뒤풀이 지도 QR"></div><span class="small">지도 QR</span></div>` : `<a class="btn or full" href="${esc(p.link)}" target="_blank" rel="noopener">지도 열기</a>`) : ''}</div>`; };
const teamOf = id => S.teams.findIndex(t => t.m.includes(id));
const roleOf = (T, id) => Rr.roleAt(T.m.indexOf(id));
const memNames = T => T.m.map(id => esc(P(id).dn)).join(' · ');
const tagFor = role => `<span class="tag ${role === 'lead' ? 'L' : role === 'mid' ? 'M' : ''}">${TIER[role]} ${ROLE[role]}</span>`;
const fmtScore = v => (v == null ? '—' : String(+v.toFixed(2)));
const planText = (N, mode) => {
  const { T, two, four } = Rr.teamPlan(N, mode); if (T < 2) return `${N}명 · 팀을 만들려면 최소 ${Rr.MIN_PEOPLE}명`;
  const B = Rr.bracketSize(T);
  const parts = [`3명 ${T - two - four}팀`]; if (four) parts.push(`4명 ${four}팀`); if (two) parts.push(`2명 ${two}팀`);
  return `${N}명 → <b>${parts.join(' + ')}</b> = ${T}팀 · ${Rr.roundNames(B)[0]}${B - T ? ` · 부전승 ${B - T}자리` : ''}`;
};
const teamLabel = t => `${esc(jName(t.lj))}픽 ${t.lk + 1}위`;

/* ---------- 대진 ---------- */
const M = () => Rr.matches(S);
const curPicker = () => Rr.curPicker(S);
const placed = t => Rr.placed(S, t);
const nextMatch = () => Rr.nextMatch(S);
const champ = () => Rr.champ(S);
const RN = () => Rr.roundNames(S.slots.length);
const mtitle = m => { const n = RN(); return m.r === n.length - 1 ? '결승' : `${n[m.r]} ${m.i + 1}경기`; };
const lead = T => P(T.m[0]);

const trow = (m, side, mode, mine) => {
  const t = side ? m.b : m.a;
  if (t === -1) return `<div class="tr tbd"><span></span><span class="nm bye">부전승</span><span></span></div>`;
  if (t == null) return `<div class="tr tbd"><span></span><span class="nm">미정</span><span></span></div>`;
  const T = S.teams[t]; const win = m.w === t, lose = m.w != null && !win;
  const fl = m.r === 0 && FL === m.i ? ' flash' : ''; const ms = mine === t ? ' style="outline:1px solid var(--or)"' : '';
  const inner = `${face(lead(T).ch)}<span class="nm">${esc(T.name)}<small class="mm">${memNames(T)}</small></span><span class="w">${win ? '승' : lose ? '패' : ''}</span>`;
  if (mode === 'win' && Rr.real(m.a) && Rr.real(m.b)) return `<button class="tr can${win ? ' win' : ''}${lose ? ' lose' : ''}" data-act="win" data-r="${m.r}" data-i="${m.i}" data-t="${t}"${ms}>${inner}</button>`;
  return `<div class="tr${win ? ' win' : ''}${lose ? ' lose' : ''}${fl}"${ms}>${inner}</div>`;
};
const mbox = (m, mode, mine) => {
  if (S.phase === 3 && m.r === 0 && m.a == null) {
    const c = curPicker();
    if (S.dm === m.i && c >= 0) { const T = S.teams[c]; return `<div class="mb hot"><div class="mt">${mtitle(m)} · 선택됨</div><div class="tr">${face(lead(T).ch)}<span class="nm">${esc(T.name)}<small class="mm">${memNames(T)}</small></span><span></span></div><div class="tr pick"><span class="w">?</span><span class="nm">상대 팀 고르는 중</span><span></span></div></div>`; }
    if (mode === 'slot' && c >= 0) return `<button class="mb pickm" data-act="pm" data-m="${m.i}"><div class="mt">${mtitle(m)}</div><div class="tr pick"><span class="w">+</span><span class="nm">${Rr.byesLeft(S) > 0 ? '부전승으로 여기' : '여기 들어가기'}</span><span></span></div></button>`;
  }
  const nm = nextMatch(); const hot = S.phase === 4 && nm && nm.r === m.r && nm.i === m.i ? ' hot' : '';
  return `<div class="mb${hot}"><div class="mt">${mtitle(m)}</div>${trow(m, 0, mode, mine)}${trow(m, 1, mode, mine)}</div>`;
};
const bracket = (mode, mine, first) => {
  if (!S.slots.length) return '';
  const all = M(), names = RN(), rows = first ? all.slice(0, 1) : all, n = rows.length;
  const col = (t, a, link) => `<div class="bcol${link ? ' link' : ''}"><div class="bt">${t}</div><div class="bms">${a.map(m => mbox(m, mode, mine)).join('')}</div></div>`;
  const c = champ() != null ? S.teams[champ()] : null;
  const style = first ? '' : ` style="grid-template-columns:repeat(${n},minmax(140px,1fr)) minmax(110px,.8fr);min-width:${n * 160 + 130}px"`;
  return `<div class="scroll"><div class="bracket"${style}>${rows.map((a, r) => col(names[r], a, !first && r < n - 1)).join('')}${first ? '' : `<div class="bcol"><div class="bt">우승</div><div class="bms"><div class="champ${c ? ' on' : ''}">${c ? face(lead(c).ch) + esc(c.name) : '?'}</div></div></div>`}</div></div>`;
};
const mem = (id, role) => { const p = P(id); return `<div class="mem">${face(p.ch)}<span>${who(p)}<br><span class="small">${where(p)}</span></span>${tagFor(role)}</div>`; };
const mems = T => T.m.map((id, k) => mem(id, Rr.roleAt(k))).join('');
const trio = t => { const T = S.teams[t]; return `<div class="trio">${T.m.slice(1).reverse().map(id => face(P(id).ch)).join('')}${face(lead(T).ch).replace('class="pt"', 'class="pt cap0"')}</div>`; };
const oppCards = c => `<div class="ocs">${S.teams.map((t, i) => (i === c || placed(i) ? '' : `<button class="oc" data-act="po" data-t="${i}">${face(lead(t).ch)}<div><b>${esc(t.name)}</b>${t.m.map((id, k) => `<span><em>${ROLE[Rr.roleAt(k)]}</em>${esc(P(id).dn)}</span>`).join('')}</div></button>`)).join('')}</div>`;
const vsCard = (btn, mine) => {
  if (champ() != null) { const T = S.teams[champ()]; return `<div class="champbig"><div class="k">WINNER</div>${face(lead(T).ch)}<div class="cbn">${esc(T.name)}</div><div class="small">${memNames(T)}</div></div>`; }
  const m = nextMatch(); if (!m) return '';
  const side = (t, r) => { const T = S.teams[t]; return `<div class="vside ${r}${mine === t ? ' mine' : ''}">${trio(t)}<div class="plate"><span>${esc(T.name)}</span></div><div class="small">${T.m.map((id, k) => `${ROLE[Rr.roleAt(k)]} ${esc(P(id).dn)}`).join(' · ')}</div>${btn ? `<button class="btn or" data-act="win" data-r="${m.r}" data-i="${m.i}" data-t="${t}">${esc(T.name)} 승리</button>` : ''}</div>`; };
  return `<div class="rlab">지금 경기 · ${mtitle(m)}${mine === m.a || mine === m.b ? ' · 우리 팀 차례' : ''}</div><div class="vs">${side(m.a, 'l')}<div class="vsx">VS</div>${side(m.b, 'r')}</div>`;
};

/* ---------- 서버 연결 ---------- */
const Net = { es: null, extra: {} };
let offT = null;
const offline = on => {
  clearTimeout(offT);
  if (on) offT = setTimeout(() => { if (!$('offline')) { const d = document.createElement('div'); d.id = 'offline'; d.className = 'offline'; d.textContent = '연결이 끊겼습니다 · 다시 연결하는 중…'; document.body.appendChild(d); } }, 1500);
  else { const d = $('offline'); if (d) d.remove(); }
};
/* 인터넷 주소(Cloudflare 무료 터널)는 실시간 연결이 막혀서, 바뀐 게 생길 때까지 기다렸다 받기를 되풀이함 */
Net.poll = (() => { try { return /\.trycloudflare\.com$/.test(new URL(location.href).hostname); } catch (_) { return false; } })();
Net.pid = Math.random().toString(36).slice(2) + Date.now().toString(36);
Net.gen = 0;
const pollLoop = async gen => {
  let got = '';
  while (Net.gen === gen) {
    try {
      const r = await fetch('/api/poll?' + Net.qs + '&id=' + Net.pid + '&got=' + got, { cache: 'no-store' });
      if (Net.gen !== gen) return;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(); if (Net.gen !== gen) return;
      Net.last = Date.now(); Net.pollOk = true; offline(false);
      if (j.d) { got = j.seq; Net.on(JSON.parse(j.d)); }
    } catch (e) {
      if (Net.gen !== gen) return;
      Net.pollOk = false; offline(true); await new Promise(f => setTimeout(f, 2000));
    }
  }
};
const connect = (qs, onState) => {
  if (Net.es) { Net.es.close(); Net.es = null; }
  Net.qs = qs; Net.on = onState; Net.last = Date.now();
  const gen = ++Net.gen;
  if (Net.poll) return pollLoop(gen);
  const es = new EventSource('/api/stream?' + qs); Net.es = es;
  const alive = () => { Net.last = Date.now(); offline(false); };
  // 다른 중계 장치가 실시간 연결을 막는 경우: 8초 안에 아무것도 안 오면 주기 확인으로 바꿈
  setTimeout(() => { if (Net.gen === gen && !es.got) { es.close(); Net.es = null; Net.poll = true; connect(Net.qs, Net.on); } }, 8000);
  es.onmessage = e => { es.got = true; alive(); onState(JSON.parse(e.data)); };
  es.addEventListener('ping', alive);
  es.onerror = () => { offline(true); if (es.readyState === 2) setTimeout(() => { if (Net.es === es) reconnect(); }, 3000); }; // 브라우저가 재연결을 포기한 경우
};
/* 휴대폰 화면이 꺼지거나 앱을 오가면 연결이 조용히 죽기도 함: 서버 신호(15초)가 끊기면 직접 다시 연결 */
const reconnect = () => { if (Net.on) connect(Net.qs, Net.on); };
setInterval(() => { if (Net.on && Date.now() - Net.last > 40000) reconnect(); }, 5000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reconnect(); });
window.addEventListener('pageshow', e => { if (e.persisted) reconnect(); });
window.addEventListener('online', reconnect);
const toast = (msg, ok) => {
  let t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.className = 'toast' + (ok ? ' ok' : ''); t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, 2800);
};
/* 서버 요청. 결과: { j } 성공 · { err } 서버가 거절 · { net: true } 연결 실패(응답이 끊긴 경우 포함, 15초 제한)
   데이터(LTE) 접속에서는 요청이 서버에 들어갔는데 응답만 끊기는 일이 있어서, 다시 보내도 안전한 요청만 자동으로 다시 보냄 */
const post = async (type, data = {}) => {
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 15000);
  try {
    const r = await fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, ...Net.extra, ...data }), signal: ac.signal });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { j } : { err: j.error || '오류가 났습니다', status: r.status, conflict: j.conflict };
  } catch (e) { return { net: true }; }
  finally { clearTimeout(tm); }
};
const send = async (type, data = {}) => {
  const x = await post(type, data); if (x.j) return x.j;
  toast(x.net ? '서버에 연결할 수 없습니다' : x.err); return null;
};
const sleepMs = ms => new Promise(f => setTimeout(f, ms));

/* 다시 그려도 입력 중인 값·포커스·펼친 상태를 유지 (data-live 칸은 서버 값으로 갱신) */
const paint = (el, html) => {
  const keep = {}, open = {};
  el.querySelectorAll('input[id],textarea[id],select[id]').forEach(n => { if (n.type !== 'file' && n.type !== 'checkbox' && n.type !== 'radio' && (n.dataset.live === undefined || n === document.activeElement)) keep[n.id] = n.value; });
  el.querySelectorAll('details[id]').forEach(n => { open[n.id] = n.open; });
  const a = document.activeElement; const fid = a && a.id && el.contains(a) ? a.id : null;
  let ss = null, se = null; try { ss = a.selectionStart; se = a.selectionEnd; } catch (_) {}
  el.innerHTML = html;
  for (const id in keep) { const n = document.getElementById(id); if (n) n.value = keep[id]; }
  for (const id in open) { const n = document.getElementById(id); if (n) n.open = open[id]; }
  if (fid) { const n = document.getElementById(fid); if (n) { n.focus({ preventScroll: true }); try { if (ss != null) n.setSelectionRange(ss, se); } catch (_) {} } }
};
