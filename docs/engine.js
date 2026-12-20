// Чистая логика без DOM: состояние, прогресс, статусы глав. Тест: test/engine.test.js
var Engine = (function () {
  var KEY = 'tuman.v1';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fresh(C) {
    var m = C.mascots[0];
    return { v: 1, content: C.version, mascot: m.id, name: m.name, at: C.screens[0].id, done: {}, answers: {}, skills: {} };
  }

  // Испорченное хранилище не должно ломать запуск: начинаем с чистого листа.
  function parse(C, raw) {
    try {
      var s = JSON.parse(raw);
      if (s && s.v === 1) {
        var f = fresh(C);
        for (var k in s) f[k] = s[k];
        if (!C.screens.some(function (x) { return x.id === f.at; })) f.at = C.screens[0].id;
        return f;
      }
    } catch (e) {}
    return fresh(C);
  }

  function idx(C, id) { return C.screens.findIndex(function (s) { return s.id === id; }); }

  function step(C, id, d) {
    var i = idx(C, id);
    var s = i < 0 ? null : C.screens[i + d];
    return s ? s.id : null;
  }

  // Обложка не считается: «1 / 9» начинается с выбора спутника.
  function progress(C, id) { return { n: Math.max(idx(C, id), 0), total: C.screens.length - 1 }; }

  function chapterScreens(C, ch) {
    return C.screens.filter(function (s) { return s.chapter === ch; }).map(function (s) { return s.id; });
  }

  // Пролог (обложка и выбор спутника) пройден.
  function started(C, S) {
    return C.screens.filter(function (s) { return !s.chapter; }).every(function (s) { return S.done[s.id]; });
  }

  // done | started | available | locked
  function chapterStatus(C, S, ch) {
    var ids = chapterScreens(C, ch);
    if (ids.every(function (id) { return S.done[id]; })) return 'done';
    if (ids.some(function (id) { return S.done[id] || S.at === id; })) return 'started';
    var i = C.chapters.findIndex(function (c) { return c.id === ch; });
    var open = i === 0 ? started(C, S) : chapterStatus(C, S, C.chapters[i - 1].id) === 'done';
    return open ? 'available' : 'locked';
  }

  // Куда вести из карты: текущий экран, если он в этой главе, иначе первый непройденный, иначе начало главы.
  function resumeIn(C, S, ch) {
    var ids = chapterScreens(C, ch);
    if (ids.indexOf(S.at) >= 0) return S.at;
    return ids.find(function (id) { return !S.done[id]; }) || ids[0];
  }

  function shortDate(ts) {
    return new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');
  }

  return { KEY: KEY, esc: esc, fresh: fresh, parse: parse, step: step, progress: progress,
    started: started, chapterStatus: chapterStatus, resumeIn: resumeIn, shortDate: shortDate };
})();
if (typeof module !== 'undefined') module.exports = Engine;
