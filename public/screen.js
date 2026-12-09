/* 프로젝터 송출 화면: 보기 전용, 화면 크기에 맞춰 자동 확대·축소 */
const fit = () => {
  const r = $('root');
  let z = Math.max(0.5, Math.min(2.6, window.innerWidth / 1500));
  r.style.zoom = z;
  for (let k = 0; k < 3; k++) { // 아래로 넘치면 한 화면에 들어올 때까지 줄임
    const h = r.getBoundingClientRect().height;
    if (h <= window.innerHeight) break;
    z = Math.max(0.4, z * window.innerHeight / h * 0.98); r.style.zoom = z;
  }
};
let lastHtml = '';
const render = () => { if (!S) return; $('steps').innerHTML = stepsHtml(); const html = S.show ? showScr() : scr[S.phase](); if (html !== lastHtml) { lastHtml = html; $('screen').innerHTML = html; } /* 같은 화면이면 다시 그리지 않음 (등장 효과가 되풀이되지 않게) */ $('hqr').innerHTML = S.phase === 0 && !S.show ? '' : hqr(); FL = null; fit(); };
window.addEventListener('resize', fit);
let curT = null;
window.addEventListener('mousemove', () => { document.body.classList.remove('nocur'); clearTimeout(curT); curT = setTimeout(() => document.body.classList.add('nocur'), 2500); });
window.addEventListener('dblclick', () => { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (_) {} });
document.addEventListener('fullscreenchange', () => { $('fshint').hidden = !!document.fullscreenElement; });
setTimeout(() => { $('fshint').classList.add('fade'); }, 6000);
document.fonts && document.fonts.ready.then(fit);
connect('role=screen', s => { setS(s); render(); });
