// js/*.js는 브라우저에서 classic 스크립트로 전역 스코프를 공유한다(file:// 직접 실행).
// 같은 이름의 최상위 함수/상수가 두 파일에 있으면 나중 것이 앞 것을 덮어써 브라우저에서만
// 깨진다(node 모듈은 격리돼 통과). 이를 회귀로 막는다. (실제로 dates.js toISO ↔ xlsx toISO 충돌이 있었다.)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('js 모듈 간 최상위 선언 이름이 충돌하지 않는다', () => {
  const dir = path.join(__dirname, '..', 'js');
  // 파일 간 공유가 의도된 dates.js 함수는 var로 주입돼 충돌이 아니므로 제외한다.
  const SHARED_DEPS = new Set(['parseDate', 'toISO', 'addMonths', 'diffDays', 'maxISO', 'minISO']);
  const seen = new Map(); // name → file
  const collisions = [];
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf-8');
    const names = new Set();
    for (const m of src.matchAll(/^(?:async function|function|const|let) ([A-Za-z0-9_]+)/gm)) {
      names.add(m[1]);
    }
    for (const name of names) {
      if (SHARED_DEPS.has(name)) continue;
      if (seen.has(name)) collisions.push(`${name}: ${seen.get(name)} ↔ ${f}`);
      else seen.set(name, f);
    }
  }
  assert.deepEqual(collisions, [], '전역 이름 충돌:\n' + collisions.join('\n'));
});
