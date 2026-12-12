const fs = require('node:fs');
const path = require('node:path');

const { CHAR_NAMES, bracketSize } = require('./rules');

function readState(file) {
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  const object = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!object(s) || !object(s.settings) || !Number.isInteger(s.v) ||
      !Number.isInteger(s.phase) || s.phase < 0 || s.phase > 4 ||
      !Number.isInteger(s.nextId) || !['roster', 'people', 'judges', 'teams', 'slots', 'res'].every(k => Array.isArray(s[k])) ||
      s.judges.length !== 2 || !s.judges.every(j => object(j) && typeof j.code === 'string' && object(j.scores) &&
        Object.values(j.scores).every(Number.isFinite) && Array.isArray(j.order) &&
        (j.revisions == null || object(j.revisions) && Object.values(j.revisions).every(v => Number.isSafeInteger(v) && v >= 0))) ||
      !s.roster.every(r => object(r) && typeof r.n === 'string') ||
      !s.people.every(p => object(p) && Number.isInteger(p.id) && p.id >= 0 && p.id < s.nextId && [0, 1].includes(p.grp) && Number.isInteger(p.ch) && p.ch >= 0 && p.ch < CHAR_NAMES.length &&
        typeof p.name === 'string' && typeof p.dn === 'string' && typeof p.token === 'string'))
    throw new Error('대회 기록의 필수 항목이 잘못되었습니다');
  if ((s.eventId != null && (typeof s.eventId !== 'string' || !s.eventId)) ||
      (s.tieOrder != null && (!Array.isArray(s.tieOrder) || !s.tieOrder.every(Number.isSafeInteger) ||
        new Set(s.tieOrder).size !== s.tieOrder.length)) ||
      (s.recover != null && (!Array.isArray(s.recover) || !s.recover.every(object))) ||
      (s.end != null && (!object(s.end) || ('party' in s.end && !object(s.end.party)))) ||
      s.judges.some(j => j.keys != null && (!Array.isArray(j.keys) || !j.keys.every(k => typeof k === 'string'))))
    throw new Error('대회 설정 또는 심사 기록이 잘못되었습니다');
  const ids = new Set(s.people.map(p => p.id));
  if (ids.size !== s.people.length || (s.phase >= 1 && !s.judges.every((j, i) => {
    const group = s.people.filter(p => p.grp === i);
    const validOrder = order => Array.isArray(order) && order.length === group.length &&
      new Set(order).size === group.length && group.every(p => order.includes(p.id));
    return validOrder(j.order) && (!j.submitted || validOrder(j.ranks));
  }))) throw new Error('참가자 또는 심사 순위가 잘못되었습니다');
  if (s.phase >= 2) {
    const members = s.teams.flatMap(t => t.m);
    if (!s.teams.length || !s.teams.every(t => Array.isArray(t.m) && t.m.length >= 2) ||
        members.length !== ids.size || new Set(members).size !== ids.size || !members.every(id => ids.has(id)))
      throw new Error('팀 구성 기록이 잘못되었습니다');
  }
  if (s.phase >= 3 && (s.slots.length !== bracketSize(s.teams.length) || !s.slots.every(t => t === null || Number.isInteger(t) && t >= -1 && t < s.teams.length)))
    throw new Error('대진표 기록이 잘못되었습니다');
  if (s.phase === 4 && (s.res.length !== Math.log2(s.slots.length) ||
      s.slots.includes(null) || !s.res.every((round, i) => Array.isArray(round) && round.length === s.slots.length / 2 ** (i + 1) &&
        round.every((winner, k) => {
          if (winner === null) return true;
          const entrants = i === 0 ? s.slots : s.res[i - 1];
          return Number.isInteger(winner) && winner >= 0 && (winner === entrants[2 * k] || winner === entrants[2 * k + 1]);
        }))))
    throw new Error('본선 결과 기록이 잘못되었습니다');
  return s;
}

function loadState(dir) {
  const primary = path.join(dir, 'state.json');
  if (!fs.existsSync(dir)) return { state: null };
  const files = fs.readdirSync(dir);
  if (files.includes('state.json')) {
    try { return { state: readState(primary) }; } catch (err) {
      console.error('원본 기록을 읽지 못했습니다:', err.message);
      fs.copyFileSync(primary, path.join(dir, 'state-깨짐-' + Date.now() + '.json'));
    }
  }
  const candidates = files.filter(n => n === 'state.bak.json' || n === 'state.json.tmp' || /^backup-.*\.json$/.test(n))
    .map(name => ({ name, time: fs.statSync(path.join(dir, name)).mtimeMs })).sort((a, b) => b.time - a.time);
  for (const { name, time } of candidates) {
    try { return { state: readState(path.join(dir, name)), recovered: name + ' (' + new Date(time).toLocaleString('ko-KR') + ')' }; }
    catch (err) { console.error('복구 후보 제외:', name, err.message); }
  }
  if (candidates.length || files.includes('state.json')) throw new Error('복구 가능한 대회 기록이 없습니다. 데이터 폴더를 확인하세요.');
  return { state: null };
}

function writeAtomic(file, data) {
  const tmp = file + '.writing';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}
module.exports = { loadState, writeAtomic };
