/* 와이파이 접속 점검 (Windows): 네트워크가 「공용」인지, 방화벽이 이 프로그램을 막는지.
   관리자 권한 없이 읽을 수 있는 것만 씀 (netsh, Get-NetConnectionProfile). 아무것도 바꾸지 않음 */
const { execFile } = require('child_process');

const run = (cmd, args) => new Promise(res => execFile(cmd, args, { encoding: 'buffer', timeout: 25000, windowsHide: true, maxBuffer: 64 << 20 }, (e, out) => res(out || Buffer.alloc(0))));
// 한국어 Windows의 netsh는 CP949로 출력
const dec = b => { const u = b.toString('utf8'); return u.includes('�') ? new TextDecoder('euc-kr').decode(b) : u; };

const CAT = { 0: 'public', 1: 'private', 2: 'domain', Public: 'public', Private: 'private', DomainAuthenticated: 'domain' };
const PROF = { domain: 'domain', private: 'private', public: 'public', any: 'any', '도메인': 'domain', '개인': 'private', '공용': 'public', '모두': 'any' };
const ACT = { allow: 'allow', block: 'block', '허용': 'allow', '차단': 'block' };

module.exports = async () => {
  if (process.platform !== 'win32') return { ok: false, err: 'Windows에서만 점검할 수 있습니다' };
  const prog = process.execPath.toLowerCase();
  const [p1, p2] = await Promise.all([
    run('powershell', ['-NoProfile', '-NonInteractive', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-NetConnectionProfile | ForEach-Object { $_.InterfaceAlias + '|' + $_.NetworkCategory }"]),
    run('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=all', 'dir=in', 'status=enabled', 'verbose']),
  ]);
  const profiles = p1.toString('utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const k = l.lastIndexOf('|'); return { alias: l.slice(0, k), cat: CAT[l.slice(k + 1)] || 'public' }; });
  const rules = [];
  for (const blk of dec(p2).split(/\r?\n\s*\r?\n/)) {
    if (!blk.toLowerCase().includes(prog)) continue;
    let action = null, prof = null;
    for (const line of blk.split(/\r?\n/)) {
      const m = line.match(/^([^:]+):\s*(.*)$/); if (!m) continue;
      const v = m[2].trim(), vl = v.toLowerCase();
      if (ACT[vl]) action = ACT[vl];
      const parts = vl.split(',').map(x => x.trim());
      if (!prof && parts.length && parts.every(x => PROF[x])) prof = parts.map(x => PROF[x]); // 첫 번째가 프로필 줄 (뒤의 LocalIP: Any 등은 무시)
    }
    if (action && prof) rules.push({ action, prof });
  }
  return { ok: true, prog: process.execPath, profiles, rules, fwRead: p2.length > 0 };
};
