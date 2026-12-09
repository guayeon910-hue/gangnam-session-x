/* 배포용 exe 만들기 (Windows): npm run build:exe → dist/강남세션X.exe
   Node 자체 기능(Single Executable Application)으로 node.exe + 서버 코드 + 화면 파일·글꼴을 한 파일에 묶음.
   받는 사람은 Node를 설치할 필요 없이 exe만 더블클릭하면 됨 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(DIST, '강남세션X.exe');
const rel = p => path.relative(ROOT, p).split(path.sep).join('/');

(async () => {
  if (process.platform !== 'win32') throw new Error('Windows에서 실행하세요');
  fs.rmSync(BUILD, { recursive: true, force: true }); fs.mkdirSync(BUILD, { recursive: true }); fs.mkdirSync(DIST, { recursive: true });

  // 1. 서버 코드와 라이브러리(express, exceljs, qrcode)를 파일 하나로
  console.log('1/4 서버 코드 묶기');
  const r = await esbuild.build({ entryPoints: [path.join(ROOT, 'server.js')], bundle: true, platform: 'node', target: 'node24', format: 'cjs', outfile: path.join(BUILD, 'server.cjs'), logLevel: 'warning', legalComments: 'none' });
  if (r.errors.length) process.exit(1);

  // 2. 화면 파일 + 실제로 쓰는 글꼴만 (Noto Sans KR 전체는 55MB라 쓰는 굵기·woff2만)
  console.log('2/4 화면 파일·글꼴 모으기');
  const assets = {};
  const add = (key, file) => { assets[key] = file; };
  for (const f of fs.readdirSync(path.join(ROOT, 'public'))) add('public/' + f, path.join(ROOT, 'public', f));
  add('lib/rules.js', path.join(ROOT, 'lib', 'rules.js'));
  // 인터넷 주소용 Cloudflare 터널 프로그램 (vendor/cloudflared.exe, 없으면 공식 배포에서 받고 서명 확인)
  const CF = path.join(ROOT, 'vendor', 'cloudflared.exe');
  if (!fs.existsSync(CF)) {
    console.log('    cloudflared 받는 중 (github.com/cloudflare/cloudflared 공식 배포)');
    fs.mkdirSync(path.dirname(CF), { recursive: true });
    const r = await fetch('https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe');
    if (!r.ok) throw new Error('cloudflared를 받지 못했습니다: HTTP ' + r.status);
    fs.writeFileSync(CF + '.tmp', Buffer.from(await r.arrayBuffer()));
    const sig = execFileSync('powershell', ['-NoProfile', '-Command', `$s = Get-AuthenticodeSignature '${CF}.tmp'; $s.Status.ToString() + '|' + $s.SignerCertificate.Subject`]).toString().trim();
    if (!(sig.startsWith('Valid|') && /^CN="?Cloudflare, Inc\./.test(sig.split('|')[1]))) { fs.rmSync(CF + '.tmp'); throw new Error('cloudflared 서명이 Cloudflare가 아닙니다: ' + sig); }
    fs.renameSync(CF + '.tmp', CF);
  }
  add('bin/cloudflared.exe', CF);
  const css = new Set();
  for (const f of fs.readdirSync(path.join(ROOT, 'public')).filter(f => f.endsWith('.html')))
    for (const m of fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').matchAll(/\/fonts\/([^"']+\.css)/g)) css.add(m[1]);
  let fontBytes = 0;
  for (const c of css) {
    const file = path.join(ROOT, 'node_modules', '@fontsource', c);
    add('fonts/' + c, file);
    const dir = path.posix.dirname(c);
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/url\(\.\/(files\/[^)]+\.woff2)\)/g)) {
      const k = `fonts/${dir}/${m[1]}`; const src = path.join(ROOT, 'node_modules', '@fontsource', dir, m[1]);
      if (!assets[k]) { add(k, src); fontBytes += fs.statSync(src).size; }
    }
  }
  console.log(`    파일 ${Object.keys(assets).length}개 (글꼴 ${(fontBytes / 1048576).toFixed(1)}MB)`);

  // 3. Node 실행 파일에 넣을 묶음 만들기
  console.log('3/4 실행 묶음 만들기');
  const cfg = { main: path.join(BUILD, 'server.cjs'), output: path.join(BUILD, 'sea-prep.blob'), disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false, assets };
  fs.writeFileSync(path.join(BUILD, 'sea-config.json'), JSON.stringify(cfg, null, 2));
  execFileSync(process.execPath, ['--experimental-sea-config', path.join(BUILD, 'sea-config.json')], { stdio: 'inherit' });

  // 4. node.exe 복사 → 묶음 주입
  console.log('4/4 exe 만들기');
  fs.rmSync(OUT, { force: true });
  fs.copyFileSync(process.execPath, OUT);
  const kits = 'C:\\Program Files (x86)\\Windows Kits\\10\\bin';
  const signtool = fs.existsSync(kits) && fs.readdirSync(kits).filter(v => /^10\./.test(v)).sort().reverse().map(v => path.join(kits, v, 'x64', 'signtool.exe')).find(f => fs.existsSync(f));
  if (signtool) { try { execFileSync(signtool, ['remove', '/s', OUT], { stdio: 'ignore' }); } catch (_) {} } // 원래 node.exe 서명은 주입 뒤 깨지므로 미리 제거
  execFileSync(process.execPath, [require.resolve('postject/dist/cli.js'), OUT, 'NODE_SEA_BLOB', cfg.output, '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'], { stdio: 'inherit' });
  fs.rmSync(BUILD, { recursive: true, force: true });
  fs.copyFileSync(path.join(ROOT, 'dist-guide.txt'), path.join(DIST, '사용법.txt'));
  console.log(`\n완료: ${rel(OUT)} (${(fs.statSync(OUT).size / 1048576).toFixed(0)}MB)`);
})().catch(e => { console.error('실패:', e.message); process.exit(1); });
