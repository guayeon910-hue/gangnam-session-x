const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');

async function event(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsx-operations-'));
  const socket = net.createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const base = 'http://127.0.0.1:' + port;
  let child;
  const stop = async () => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exit = once(child, 'exit');
    child.kill('SIGKILL');
    await exit;
  };
  t.after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const start = async () => {
    child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, DATA_DIR: dir, PORT: String(port), NO_TUNNEL: '1', NO_OPEN: '1' },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    for await (const chunk of child.stdout) {
      if (chunk.toString().includes('서버 실행 중')) return;
    }
    throw new Error('서버 시작 실패');
  };
  const state = async () => {
    const r = await fetch(base + '/api/poll?role=admin&id=' + randomUUID());
    assert.equal(r.status, 200);
    return JSON.parse((await r.json()).d);
  };
  const post = async (type, data = {}, status = 200) => {
    const r = await fetch(base + '/api/action', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type, ...data }),
    });
    const body = await r.json();
    assert.equal(r.status, status, JSON.stringify(body));
    return body;
  };
  await start();
  return { dir, state, post, stop, start };
}
const person = n => ({ ch: n, name: '참가' + n, dn: '댄서' + n });
const six = async e => {
  for (let i = 0; i < 6; i++) await e.post('register', person(i));
  await e.post('next', { admin: true });
  return e.state();
};

test('성공 직후 강제 종료, 저장 실패 롤백, 원본 누락과 필수 항목 손상 복구', async t => {
  const e = await event(t);
  await e.post('register', person(0));
  await e.stop(); await e.start();
  assert.equal((await e.state()).people.length, 1);

  const file = path.join(e.dir, 'state.json');
  fs.mkdirSync(file + '.writing');
  await e.post('register', person(1), 503);
  const failed = await e.state();
  assert.equal(failed.people.length, 1);
  assert.match(failed.storageError, /저장 실패/);
  fs.rmdirSync(file + '.writing');
  await e.post('register', person(1));
  assert.equal((await e.state()).storageError, '');
  await e.stop();
  fs.copyFileSync(file, path.join(e.dir, 'state.bak.json'));
  fs.unlinkSync(file);
  await e.start();
  const restored = await e.state();
  assert.equal(restored.people.length, 2);
  assert.match(restored.recovered, /state.bak/);
  await e.stop();
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  const broken = { ...old }; delete broken.roster;
  fs.writeFileSync(file, JSON.stringify(broken));
  await e.start();
  assert.equal((await e.state()).people.length, 2);
  await e.stop();
  delete old.eventId;
  for (const j of old.judges) delete j.revisions;
  fs.writeFileSync(file, JSON.stringify(old));
  await e.start();
  const upgraded = await e.state();
  assert.ok(upgraded.eventId); assert.equal(upgraded.people.length, 2);
  await e.stop(); await e.start();
  assert.equal((await e.state()).eventId, upgraded.eventId);
});

test('점수 내구성, 재전송, 충돌 선택, 묶음 롤백, 대회 간 격리', async t => {
  const e = await event(t);
  const first = await six(e);
  const auth = { c: first.judges[0].code, eventId: first.eventId };
  const edit = (list, status) => e.post('scores', { ...auth, list }, status);
  await edit([[0, 99, 0]]);
  await e.stop(); await e.start();
  assert.equal((await e.state()).judges[0].scores[0], 99);
  assert.deepEqual((await edit([[0, 99, 0]])).revisions, { 0: 1 });
  const conflict = await edit([[2, 14, 0], [0, 50, 0]], 409);
  assert.deepEqual(conflict.conflict, { id: 0, value: 99, revision: 1 });
  assert.deepEqual((await e.state()).judges[0].scores, { 0: 99 });
  await edit([[0, 50, 1]]);
  await edit([[0, null, 2]]);
  assert.deepEqual((await edit([[0, 51, 2]], 409)).conflict, { id: 0, value: null, revision: 3 });

  await e.post('reset', { admin: true });
  const second = await six(e);
  assert.notEqual(second.eventId, first.eventId);
  await edit([[0, 51, 0]], 400);
  await e.post('scores', { c: auth.c, list: [[0, 51]] }, 400);
  await e.post('submit', auth, 400);
  assert.deepEqual((await e.state()).judges[0].scores, {});
});
