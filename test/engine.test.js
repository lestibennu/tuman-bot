const test = require('node:test');
const assert = require('node:assert');
const C = require('../docs/content.js');
const E = require('../docs/engine.js');

test('счётчик «N / всего» берётся из контента, обложка не считается', () => {
  assert.deepStrictEqual(E.progress(C, 'companion'), { n: 1, total: C.screens.length - 1 });
  assert.deepStrictEqual(E.progress(C, C.screens.at(-1).id), { n: C.screens.length - 1, total: C.screens.length - 1 });
});

test('статусы глав идут по порядку', () => {
  const S = E.fresh(C);
  assert.strictEqual(E.chapterStatus(C, S, 'intro'), 'locked');
  S.done.cover = S.done.companion = 1; S.at = 'intro';
  assert.strictEqual(E.chapterStatus(C, S, 'intro'), 'started');
  assert.strictEqual(E.chapterStatus(C, S, 'why'), 'locked');
  S.done.intro = S.done.plan = 1; S.at = 'anxiety';
  assert.strictEqual(E.chapterStatus(C, S, 'intro'), 'done');
  assert.strictEqual(E.chapterStatus(C, S, 'why'), 'started');
  assert.strictEqual(E.chapterStatus(C, S, 'tolerance'), 'locked');
  assert.strictEqual(E.resumeIn(C, S, 'why'), 'anxiety');
  assert.strictEqual(E.resumeIn(C, S, 'intro'), 'intro'); // пройденную главу открываем с начала
});

test('испорченное хранилище не ломает запуск, ответы переживают перезагрузку', () => {
  assert.strictEqual(E.parse(C, '{oops').at, 'cover');
  assert.strictEqual(E.parse(C, null).at, 'cover');
  const s = E.parse(C, JSON.stringify({ v: 1, at: 'gone-screen', answers: { fear: 'x' } }));
  assert.strictEqual(s.at, 'cover');
  assert.strictEqual(s.answers.fear, 'x');
});

test('имя спутника экранируется', () => {
  assert.strictEqual(E.esc('<b>"Мо"</b>'), '&lt;b&gt;&quot;Мо&quot;&lt;/b&gt;');
});

test('контент целый: ссылки на главы, практики и навыки существуют', () => {
  const ids = C.screens.map(s => s.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  for (const s of C.screens) {
    if (s.chapter) assert.ok(C.chapters.some(c => c.id === s.chapter), s.id);
    for (const b of s.blocks || []) {
      if (b.exercise) assert.ok(C.exercises[b.exercise], s.id);
      if (b.reward) assert.ok(C.skills[b.reward], s.id);
    }
  }
  for (const k of Object.values(C.skills)) assert.ok(C.exercises[k.exercise]);
  for (const c of C.chapters) if (c.skill) assert.ok(C.skills[c.skill]);
});
