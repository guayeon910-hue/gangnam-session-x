/* 인터넷 주소: Cloudflare 무료 터널(계정 없음)로 노트북 서버를 https 주소로 엶.
   노트북이 밖으로 연결하는 방식이라 방화벽·와이파이 기기 간 차단과 상관없고, 데이터(LTE·5G) 휴대폰도 들어옴.
   터널 프로그램은 서버와 따로 돌게 둬서, 서버(검은 창)를 껐다 켜도 같은 주소를 그대로 씀
   (주소가 바뀌면 참가자 휴대폰에 저장된 「내 화면」이 새 주소에서는 안 보이므로) */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const https = require('https');
const dns = require('dns');
/* 새 주소는 노트북 DNS가 "없는 주소"로 몇 분 기억해 버릴 수 있어서, 확인할 때는 공용 DNS(1.1.1.1 · 8.8.8.8)로 찾음 */
const R = new dns.Resolver({ timeout: 3000, tries: 1 }); R.setServers(['1.1.1.1', '8.8.8.8']);
const lookup = (host, opts, cb) => R.resolve4(host, (e, a) => {
  if (e || !a || !a.length) return dns.lookup(host, opts, cb); // 공용 DNS가 막힌 망이면 원래 방식
  return opts && opts.all ? cb(null, a.map(address => ({ address, family: 4 }))) : cb(null, a[0], 4);
});

/* 터널 프로그램 출력에서 받은 주소 찾기.
   발급에 실패하면 오류 문구에 발급 서버 주소(https://api.trycloudflare.com/tunnel)가 찍히는데,
   이것을 받은 주소로 잘못 읽으면 QR이 엉뚱한 주소가 되고 5분 동안 「확인 중」에 머묾 → api는 빼고, 실패 문구가 있으면 없는 것으로 */
const pickUrl = txt => {
  if (/failed to request quick tunnel/i.test(txt) && !/your quick tunnel has been created/i.test(txt)) return '';
  const m = String(txt).match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/); return m ? m[0] : '';
};

/* 고정 주소(이름 붙은 터널): PUBLIC_URL에 산 도메인 주소, CF_TUNNEL_NAME에 터널 이름(또는 TUNNEL_TOKEN)을 넣으면
   임시 주소 대신 이 주소로 엶. 발급 제한(429)이 없고 껐다 켜도 주소가 같음 */
const FIXED = String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
const NAMED = String(process.env.CF_TUNNEL_NAME || '').trim();

module.exports = ({ dataDir, port, rawAsset, onChange }) => {
  const NONCE = crypto.randomBytes(8).toString('hex'); // 터널이 정말 이 서버로 오는지 확인용
  const T = { st: 'off', url: '', err: '', since: Date.now() };
  const info = path.join(dataDir, 'tunnel.json');
  const logf = path.join(dataDir, 'cloudflared.log');
  let pid = null, pidMine = false, timer = null, fails = 0, gen = 0; // pidMine: 이번 실행에서 직접 띄운 터널

  const set = (o) => { Object.assign(T, o, { since: Date.now() }); onChange(); };
  /* 그 번호의 프로세스가 정말 터널 프로그램인지: true · false · null(확인 불가)
     재부팅하면 Windows가 같은 번호를 다른 프로그램(크롬 등)에 줄 수 있어서, 이름을 보고서만 끔 */
  const isCf = p => {
    if (!p) return false;
    if (process.platform !== 'win32') { try { process.kill(p, 0); return null; } catch (_) { return false; } }
    try {
      const out = execFileSync('tasklist', ['/FI', `PID eq ${+p}`, '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 5000 }).toString();
      return /^"cloudflared/im.test(out);
    } catch (_) { try { process.kill(p, 0); return null; } catch (__) { return false; } }
  };
  const alive = p => isCf(p) !== false;
  const kill = (p, mine) => { const k = isCf(p); if (k === true || (k === null && mine)) try { process.kill(p); } catch (_) {} }; // mine: 이번에 직접 띄운 것
  const probe = url => new Promise(done => {
    const req = https.get(url + '/api/hello', { lookup, timeout: 8000, headers: { 'cache-control': 'no-cache' } }, r => {
      let b = ''; r.setEncoding('utf8'); r.on('data', d => { b += d; });
      r.on('end', () => { try { const j = JSON.parse(b); done(j.app === 'gangnam-session-x' && j.nonce === NONCE); } catch (_) { done(false); } });
    });
    req.on('timeout', () => req.destroy()); req.on('error', () => done(false));
  });
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* 터널 프로그램 위치: exe 안에 묶여 있으면 데이터 폴더로 꺼내 씀 */
  const bin = () => {
    if (process.env.CLOUDFLARED) return process.env.CLOUDFLARED;
    let raw = null; try { raw = rawAsset('bin/cloudflared.exe'); } catch (_) {}
    if (raw) {
      const out = path.join(dataDir, 'bin', 'cloudflared.exe');
      try { if (fs.statSync(out).size === raw.byteLength) return out; } catch (_) {}
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const tmp = out + '.tmp'; fs.writeFileSync(tmp, Buffer.from(raw)); fs.renameSync(tmp, out);
      return out;
    }
    const dev = path.join(__dirname, '..', 'vendor', 'cloudflared.exe');
    return fs.existsSync(dev) ? dev : 'cloudflared';
  };

  const blockf = path.join(dataDir, 'tunnel-block.json'); // 막힌 시각은 프로그램을 껐다 켜도 기억
  let blocks = 0, blockedUntil = 0; try { ({ blocks, until: blockedUntil } = JSON.parse(fs.readFileSync(blockf, 'utf8'))); } catch (_) { blocks = 0; blockedUntil = 0; }
  const spawnNew = async (my) => {
    if (pid) kill(pid, pidMine);
    let fd = 'ignore'; try { fd = fs.openSync(logf, 'w'); } catch (_) {} // 터널 프로그램의 출력(주소·오류)을 파일로 받음
    let file;
    try { file = bin(); } catch (e) { if (typeof fd === 'number') try { fs.closeSync(fd); } catch (_) {} return set({ st: 'error', err: '터널 프로그램을 꺼내지 못했습니다: ' + e.message }); }
    let ch;
    try {
      const args = !FIXED ? ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`]
        : NAMED ? ['tunnel', '--no-autoupdate', 'run', '--url', `http://127.0.0.1:${port}`, NAMED]
        : ['tunnel', '--no-autoupdate', 'run']; // TUNNEL_TOKEN 방식: 연결 대상은 Cloudflare 화면에서 지정
      ch = spawn(file, args, { detached: true, stdio: ['ignore', fd, fd], windowsHide: true });
      ch.on('exit', () => { ch.done = true; });
      ch.on('error', e => { ch.done = true; if (my === gen) set({ st: 'error', err: '터널 프로그램을 실행하지 못했습니다: ' + e.message }); });
      ch.unref();
    } catch (e) { return set({ st: 'error', err: '터널 프로그램을 실행하지 못했습니다: ' + e.message }); }
    finally { if (typeof fd === 'number') try { fs.closeSync(fd); } catch (_) {} }
    pid = ch.pid; pidMine = true;
    // 주소가 로그에 찍힐 때까지 (보통 5~15초)
    let url = '';
    if (FIXED) { // 고정 주소는 발급을 기다릴 필요 없음. 곧바로 꺼지면(인증 파일 없음 등) 실패
      for (let k = 0; k < 6 && my === gen && !ch.done; k++) await sleep(1000);
      if (my !== gen) return;
      if (ch.done) { pid = null; let txt = ''; try { txt = fs.readFileSync(logf, 'utf8'); } catch (_) {} T.wait = 90000;
        return set({ st: 'error', err: '고정 주소 터널이 시작되지 않았습니다 (' + (txt.trim().split('\n').pop() || '원인 불명').slice(0, 160) + '). 1~2분 뒤 자동으로 다시 시도합니다' }); }
      url = FIXED;
    }
    for (let k = 0; k < 60 && my === gen && !url; k++) {
      await sleep(1000);
      let txt = ''; try { txt = fs.readFileSync(logf, 'utf8'); } catch (_) {}
      url = pickUrl(txt);
      if (ch.done) break;
    }
    if (my !== gen) return;
    if (!url) {
      kill(pid, pidMine); pid = null;
      let txt = ''; try { txt = fs.readFileSync(logf, 'utf8'); } catch (_) {}
      const limited = /status 429/.test(txt); blocks = limited ? blocks + 1 : 0; // 막혔을 때 자주 다시 요청하면 더 오래 막히므로 10분·20분·30분 쉼
      const mins = limited ? Math.min(30, 10 * blocks) : 0; T.wait = limited ? mins * 60000 : 90000; if (limited) { blockedUntil = Date.now() + T.wait; try { fs.writeFileSync(blockf, JSON.stringify({ blocks, until: blockedUntil })); } catch (_) {} }
      const why = limited ? 'Cloudflare가 잠시 새 주소 발급을 막았습니다 (짧은 시간에 여러 번 요청).'
        : /failed to request quick tunnel[^\n]*(deadline|timeout|i\/o timeout)/i.test(txt) ? 'Cloudflare 주소 발급 서버에 닿지 않습니다 (회사·학교 망이 막았거나 인터넷이 느림). 안 되면 노트북을 휴대폰 핫스팟에 연결해 보세요.'
        : /no such host|dial tcp|i.o timeout|network is unreachable|connection refused|context deadline/i.test(txt) ? '노트북이 인터넷에 연결되어 있지 않은 것 같습니다.'
        : '인터넷 주소를 받지 못했습니다.';
      return set({ st: 'error', err: why + (limited ? ` ${mins}분 뒤` : ' 1~2분 뒤') + ' 자동으로 다시 시도합니다' });
    }
    try { fs.writeFileSync(info, JSON.stringify({ pid, url, port })); } catch (_) {}
    blocks = 0; blockedUntil = 0; try { fs.unlinkSync(blockf); } catch (_) {}
    // 새 주소가 인터넷에 퍼질 때까지 확인 (보통 1~2분). 그동안에도 QR은 이미 새 주소
    set({ st: 'check', url, err: '' });
    for (let k = 0; k < 60 && my === gen; k++) { if (await probe(url)) { fails = 0; return set({ st: 'on', url, err: '' }); } await sleep(k < 15 ? 2000 : 5000); }
    if (my === gen) set({ st: 'down', url, err: '5분이 지나도 바깥에서 접속이 확인되지 않습니다. 휴대폰 데이터로 QR을 찍어 보고, 안 되면 「새 주소로 다시 열기」를 누르세요' });
  };

  /* 1분마다 바깥에서 들어와지는지 확인. 인터넷이 끊기면 터널 프로그램이 스스로 다시 붙음.
     프로그램이 죽었을 때만 새로 엶 (이때는 주소가 바뀜) */
  const watch = async () => {
    const my = gen;
    if (T.st === 'error') { if (Date.now() - T.since >= (T.wait || 90000)) { set({ st: 'starting', err: '다시 시도하는 중' }); spawnNew(my); } return; } // 실패하면 1~2분마다 다시
    if (T.st === 'starting' || T.st === 'check' || !T.url) return;
    if (pid && !alive(pid)) { set({ st: 'starting', err: FIXED ? '터널이 꺼져서 같은 주소로 다시 여는 중' : '터널이 꺼져서 새 주소로 다시 여는 중 (주소가 바뀝니다)' }); return spawnNew(my); }
    const ok = await probe(T.url); if (my !== gen) return;
    if (ok) { fails = 0; if (T.st !== 'on') set({ st: 'on', err: '' }); return; }
    if (++fails >= 2 && T.st !== 'down') set({ st: 'down', err: '노트북 인터넷이 끊겼거나 느립니다. 다시 연결되면 같은 주소로 돌아옵니다' });
  };

  const start = async () => {
    const my = ++gen; clearInterval(timer); timer = setInterval(watch, 60000);
    if (!FIXED && Date.now() < blockedUntil) { // 막힌 동안 버튼을 다시 눌러도 요청하지 않음 (더 오래 막힘)
      const left = blockedUntil - Date.now(); T.wait = left;
      return set({ st: 'error', err: `Cloudflare가 새 주소 발급을 막은 상태입니다. ${Math.ceil(left / 60000)}분 뒤 자동으로 다시 시도합니다 (그 전에 누르면 더 오래 막힙니다)` });
    }
    set({ st: 'starting', err: '' });
    // 서버를 껐다 켠 경우: 돌고 있던 터널을 그대로 씀 (주소 유지)
    let old = null; try { old = JSON.parse(fs.readFileSync(info, 'utf8')); } catch (_) {}
    if (old && old.port === port && (!FIXED || old.url === FIXED) && alive(old.pid) && (await probe(old.url))) { if (my !== gen) return; pid = old.pid; pidMine = false; fails = 0; return set({ st: 'on', url: old.url, err: '' }); }
    if (old && alive(old.pid)) kill(old.pid);
    if (my === gen) await spawnNew(my);
  };
  const stop = () => {
    gen++; clearInterval(timer); timer = null;
    if (pid) kill(pid, pidMine); pid = null;
    try { const o = JSON.parse(fs.readFileSync(info, 'utf8')); if (alive(o.pid)) kill(o.pid); } catch (_) {}
    try { fs.unlinkSync(info); } catch (_) {}
    set({ st: 'off', url: '', err: '' });
  };
  const restart = () => { stop(); return start(); };
  return { T, NONCE, start, stop, restart };
};
module.exports.pickUrl = pickUrl;
