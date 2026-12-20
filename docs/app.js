{
const E = window.Engine, esc = E.esc;
const tg = window.Telegram && window.Telegram.WebApp;
const inTg = !!(tg && tg.initData);
const API = new URLSearchParams(location.search).get('api') || '';
const root = document.documentElement;
const $ = s => document.querySelector(s);
const view = $('#view'), sheetEl = $('#sheet'), panel = $('#panel');

function load() { try { return localStorage.getItem(E.KEY); } catch (e) { return null; } }
function save() { try { localStorage.setItem(E.KEY, JSON.stringify(S)); } catch (e) {} }

let C, S, welcome;
let editFrom = null;              // экран, куда вернуться после смены спутника из настроек
let sheetOpen = false;

const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const scr = id => C.screens.find(s => s.id === id);
const chap = id => C.chapters.find(c => c.id === id);
const masc = id => C.mascots.find(m => m.id === id) || C.mascots[0];
const MOOD = { neutral: 'спокойное лицо', sad: 'грустное лицо', anxious: 'тревожное лицо', surprised: 'удивлённое лицо', happy: 'радостное лицо' };

function haptic(ok) {
  if (!inTg || !tg.isVersionAtLeast('6.1')) return;
  try { ok ? tg.HapticFeedback.notificationOccurred('success') : tg.HapticFeedback.selectionChanged(); } catch (e) {}
}

/* ---------- Рисунки ---------- */
const OUT = '#2E4337';
const BODY = {
  mo: { y: 60, svg: '<path d="M24 78C11 78 8 62 19 57C15 44 28 35 38 41C42 28 60 25 67 38C80 34 92 45 87 57C97 61 94 78 81 78Z" fill="#F6EFDF"/>' },
  lumi: { y: 64, svg: '<ellipse cx="39" cy="28" rx="7.5" ry="19" transform="rotate(-12 39 28)" fill="#A8BEA5"/><ellipse cx="61" cy="28" rx="7.5" ry="19" transform="rotate(12 61 28)" fill="#A8BEA5"/><ellipse cx="50" cy="63" rx="28" ry="24" fill="#A8BEA5"/>' },
  pip: { y: 60, svg: '<path d="' + fluff(50, 58, 29, 37, 10) + '" fill="#CFC2E2"/>' },
  moh: { y: 60, svg: '<path d="M21 54L25 20L42 37Q50 34 58 37L75 20L79 54Q81 82 50 82Q19 82 21 54Z" fill="#D9A773"/><path d="M33 66Q50 86 67 66Q50 72 33 66Z" fill="#F1DDC2" stroke="none"/>' },
};
function fluff(cx, cy, r, R, n) { // пушистый круг из n дуг
  let d = '';
  for (let i = 0; i <= n; i++) {
    const a = i / n * 2 * Math.PI, m = a - Math.PI / n;
    const p = (rad, ang) => (cx + rad * Math.cos(ang)).toFixed(1) + ' ' + (cy + rad * Math.sin(ang)).toFixed(1);
    d += i ? ' Q' + p(R, m) + ' ' + p(r, a) : 'M' + p(r, a);
  }
  return d + 'Z';
}
function face(mood, y) {
  const c = 50, L = c - 9, R = c + 9;
  const eyes = r => `<circle cx="${L}" cy="${y}" r="${r}" stroke="none"/><circle cx="${R}" cy="${y}" r="${r}" stroke="none"/>`;
  const line = d => `<path d="${d}" fill="none"/>`;
  const worried = k => line(`M${L - 5} ${y - 6} L${L + 3} ${y - 8 - k}`) + line(`M${R + 5} ${y - 6} L${R - 3} ${y - 8 - k}`);
  const f = {
    happy: eyes(2.8) + line(`M${c - 6} ${y + 5}Q${c} ${y + 11} ${c + 6} ${y + 5}`),
    neutral: eyes(2.8) + line(`M${c - 4} ${y + 7}Q${c} ${y + 9} ${c + 4} ${y + 7}`),
    sad: eyes(2.6) + worried(1) + line(`M${c - 6} ${y + 10}Q${c} ${y + 4} ${c + 6} ${y + 10}`),
    anxious: eyes(2.6) + worried(3) + line(`M${c - 7} ${y + 8}q1.75 -2.5 3.5 0t3.5 0t3.5 0t3.5 0`) +
      `<path d="M${c + 25} ${y - 15}q4.5 6.5 0 9q-4.5 -2.5 0 -9z" fill="#BFD6DE" stroke="none"/>`,
    surprised: eyes(3.6) + line(`M${L - 4} ${y - 10}L${L + 4} ${y - 11}`) + line(`M${R - 4} ${y - 11}L${R + 4} ${y - 10}`) +
      `<ellipse cx="${c}" cy="${y + 9}" rx="3" ry="4" stroke="none"/>`,
  }[mood] || '';
  const blush = x => `<ellipse cx="${x}" cy="${y + 5}" rx="5" ry="3" fill="#E8A9A1" opacity=".8" stroke="none"/>`;
  return `${blush(c - 18)}${blush(c + 18)}<g fill="${OUT}" stroke="${OUT}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${f}</g>`;
}
function mascot(id, mood, label, cls) {
  const b = BODY[id] || BODY.mo;
  return `<svg viewBox="0 0 100 100" role="img" aria-label="${esc(label)}"${cls ? ` class="${cls}"` : ''}><g stroke="${OUT}" stroke-width="3" stroke-linejoin="round">${b.svg}</g>${face(mood, b.y)}</svg>`;
}
const CAT = `<svg viewBox="0 0 100 100" role="img" aria-label="Кошка"><g stroke="${OUT}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path d="M76 72Q95 72 90 90" fill="none"/><path d="M20 56L24 24L40 39Q50 36 60 39L76 24L80 56Q82 82 50 82Q18 82 20 56Z" fill="#D8BC90"/><path d="M45 64Q47.5 67 50 64Q52.5 67 55 64" fill="none" stroke-width="2"/></g><circle cx="41" cy="57" r="2.4" fill="${OUT}"/><circle cx="59" cy="57" r="2.4" fill="${OUT}"/><ellipse cx="32" cy="64" rx="4.5" ry="2.6" fill="#E8A9A1" opacity=".7"/><ellipse cx="68" cy="64" rx="4.5" ry="2.6" fill="#E8A9A1" opacity=".7"/></svg>`;
const STAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6l-5.4 2.9 1.1-6.1L3.2 9.2l6.1-.8z" fill="#B88A4E" stroke="${OUT}" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const trees = (xs, base) => xs.map(x => `<path d="M${x} ${base - 60}L${x + 17} ${base - 14}H${x - 17}Z"/><rect x="${x - 3}" y="${base - 16}" width="6" height="24"/>`).join('');
const LAND = `<svg class="land" viewBox="0 0 400 240" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <rect width="400" height="240" fill="var(--fog)"/>
  <circle cx="330" cy="58" r="30" fill="var(--sun)"/>
  <path class="fog" d="M-60 92C40 76 120 104 200 92S340 74 460 90V104C340 92 280 112 200 106S40 94 -60 110Z" fill="var(--mist)" opacity=".5"/>
  <path d="M0 150C80 92 150 118 220 124S330 82 400 100V240H0Z" fill="var(--h1)"/>
  <path d="M0 178C60 146 120 150 180 166S320 122 400 142V240H0Z" fill="var(--h2)"/>
  <g fill="var(--tree)" opacity=".8">${trees([42, 84, 126], 214)}${trees([296, 338, 380], 208)}</g>
  <path class="fog f2" d="M-60 150C60 138 140 160 220 150S340 136 460 148V160C340 152 260 170 200 164S60 152 -60 168Z" fill="var(--mist)" opacity=".35"/>
  <path d="M0 206C70 188 140 196 200 200S330 186 400 194V240H0Z" fill="var(--h3)"/>
  <path d="M168 240C186 206 206 178 232 128C228 168 236 206 252 240Z" fill="var(--path)"/>
</svg>`;

function scene(o) {
  return `<div class="scene">${LAND}
    ${o.say ? `<p class="say">${esc(o.say)}</p>` : ''}
    <div class="hero">${mascot(o.id, o.mood, o.label, 'breathe')}${o.tag ? `<span class="tag">${esc(o.tag)}</span>` : ''}</div>
    ${o.cat ? `<div class="cat">${CAT}</div>` : ''}
  </div>`;
}
const companion = mood => { const m = masc(S.mascot); return { id: m.id, mood, label: `${S.name}, ${MOOD[mood]}`, tag: S.name }; };

/* ---------- Блоки экрана ---------- */
function blocks(list) {
  return list.map(b => {
    if (b.h) return `<h1>${esc(b.h)}</h1>`;
    if (b.p) return `<p class="txt">${rich(b.p)}</p>`;
    if (b.ul) return `<ul class="list">${b.ul.map(i => `<li>${rich(i)}</li>`).join('')}</ul>`;
    if (b.tip) return `<p class="tip">${rich(b.tip)}</p>`;
    if (b.scheme) return scheme(b.scheme);
    if (b.exercise) return exercise(C.exercises[b.exercise]);
    if (b.reward) return reward(C.skills[b.reward]);
    if (b.final) return `<p class="final"><b>${esc(b.final[0])}</b><br>${esc(b.final[1])}</p>`;
    return '';
  }).join('');
}
function scheme(s) {
  const pos = ['tl', 'bl', 'br', 'tr']; // «отношения» длинное: наверх, к короткому «ИИ»
  return `<div class="scheme">
    <figure class="sc sc-cat"><figcaption>${esc(s.cat.title)}</figcaption><div class="cat-pic">${CAT}</div><p>${esc(s.cat.text)}</p></figure>
    <figure class="sc sc-mind"><figcaption>${esc(s.mind.title)}</figcaption>
      <div class="cloud"><svg viewBox="0 0 150 110" preserveAspectRatio="none" aria-hidden="true"><path d="M75 55L18 11M75 55L18 99M75 55L132 99M75 55L132 11"/></svg>
        <b>${esc(s.mind.center)}</b>${s.mind.topics.map((t, i) => `<span class="${pos[i % 4]}">${esc(t)}</span>`).join('')}</div>
      <p>${esc(s.mind.text)}</p></figure>
  </div>`;
}
function exercise(ex) {
  return ex.questions.map(q => `<div class="q">
    <label for="a-${q.id}">${esc(q.q)}</label>
    <p class="why">${q.label ? `<small>${esc(q.label)}</small>` : ''}${esc(q.why)}</p>
    <textarea id="a-${q.id}" data-q="${q.id}" rows="4" maxlength="${ex.max}" placeholder="${esc(ex.placeholder)}">${esc(S.answers[q.id] || '')}</textarea>
    <span class="saved" id="s-${q.id}" aria-live="polite"></span>
  </div>`).join('');
}
const reward = k => `<div class="reward"><div class="badge">${STAR}</div><h1>${esc(k.title)}</h1><blockquote>${esc(k.quote)}</blockquote><p>${esc(k.note)}</p></div>`;
const actions = list => `<div class="actions">${list.map((b, i) => `<button class="btn${i ? ' ghost' : ''}" data-act="${b.act}"${b.arg ? ` data-arg="${b.arg}"` : ''}>${esc(b.label)}</button>`).join('')}</div>`;
const kick = parts => `<p class="kick">${parts.filter(Boolean).map(p => `<span>${esc(p)}</span>`).join('')}</p>`;

/* ---------- Экраны ---------- */
function coverView(sc) {
  return scene({ id: 'mo', mood: 'sad', label: 'Мо, грустное лицо' }) + `<div class="body">
    ${kick([sc.kicker])}<h1 class="big">${esc(sc.title)}</h1>${sc.text.map(t => `<p class="lead">${esc(t)}</p>`).join('')}
    ${actions([{ label: sc.button, act: 'start' }])}<p class="fine">${esc(C.disclaimer)}</p></div>`;
}
function companionView(sc) {
  const cards = C.mascots.map(m => `<button class="pick" data-act="pick" data-arg="${m.id}" aria-pressed="${m.id === S.mascot}">
    ${mascot(m.id, 'happy', m.name, m.id === S.mascot ? 'breathe' : '')}<b>${esc(m.name)}</b><small>${esc(m.type)}</small></button>`).join('');
  return `<div class="body">${kick([sc.kicker])}<h1>${esc(sc.title)}</h1><div class="picks">${cards}</div>
    <label class="lbl" for="cname">${esc(sc.nameLabel)}</label><input id="cname" maxlength="20" autocomplete="off" enterkeyhint="done" value="${esc(S.name)}">
    ${actions([{ label: editFrom ? 'Сохранить' : sc.button, act: 'chosen' }, { label: 'Назад', act: 'back' }])}</div>`;
}
function chapterView(sc) {
  const ch = chap(sc.chapter);
  return scene(Object.assign(companion(sc.mood), { say: sc.say, cat: sc.cat })) + `<div class="body">
    ${kick(['Глава ' + (C.chapters.indexOf(ch) + 1), sc.kicker || ch.place])}${blocks(sc.blocks)}${actions(sc.buttons)}</div>`;
}
function welcomeView() {
  return scene(companion('happy')) + `<div class="body"><h1>С возвращением</h1><p class="lead">Продолжим с того места, где остановились?</p>
    ${actions([{ label: 'Продолжить', act: 'resume' }, { label: 'Открыть карту', act: 'resume-map' }, { label: 'Начать сначала', act: 'restart' }])}
    <p class="fine">${esc(C.disclaimer)}</p></div>`;
}

function render() {
  const sc = scr(S.at);
  const p = E.progress(C, sc.id), intro = welcome || sc.type === 'cover';
  view.innerHTML = welcome ? welcomeView() : sc.type === 'cover' ? coverView(sc) : sc.type === 'companion' ? companionView(sc) : chapterView(sc);
  $('#count').textContent = intro ? 'Путешествие' : `${p.n} / ${p.total}`;
  $('#bar').style.width = intro ? '0' : (p.n / p.total * 100) + '%';
  $('#tabs').hidden = !!(welcome || !sc.chapter);
  const rw = !welcome && sc.blocks && sc.blocks.find(b => b.reward);
  if (rw && !S.skills[rw.reward]) { S.skills[rw.reward] = { got: Date.now() }; save(); haptic(true); }
  const id = welcome ? 'welcome' : sc.id;
  if (id !== shown) { shown = id; track('screen'); }
  syncBack();
}
function go(id) { S.at = id; welcome = false; save(); render(); window.scrollTo(0, 0); }

/* ---------- Нижнее окно ---------- */
const head = t => `<div class="sh-head"><h2>${esc(t)}</h2><button class="x" data-act="close" aria-label="Закрыть">×</button></div>`;
function openSheet(html) { panel.innerHTML = html; sheetEl.hidden = false; sheetOpen = true; panel.scrollTop = 0; panel.focus(); syncBack(); }
function closeSheet() { sheetEl.hidden = true; sheetOpen = false; syncBack(); }

function openMap() {
  const here = !welcome && scr(S.at).chapter;
  const rows = C.chapters.map((c, i) => {
    const st = E.chapterStatus(C, S, c.id), sk = c.skill && C.skills[c.skill];
    const label = { done: 'Пройдено, можно ещё раз', started: here === c.id ? 'Ты здесь' : 'Начато', available: 'Можно начать', locked: 'Откроется после предыдущей главы' }[st];
    return `<button class="row r-${st}" data-act="chapter" data-arg="${c.id}"${st === 'locked' ? ' disabled' : ''}>
      <span class="dot">${st === 'done' ? CHECK : i + 1}</span>
      <span><b>${esc(c.title)}</b><small>${esc(c.place)}, около ${c.minutes} мин</small>
      <small class="st">${label}${sk && S.skills[c.skill] ? `. Навык «${esc(sk.title)}»` : ''}</small></span></button>`;
  }).join('');
  openSheet(head('Карта') + rows + `<div class="row r-locked"><span class="dot">…</span><span><b>${esc(C.more.title)}</b><small>${esc(C.more.note)}</small></span></div>`);
}
function openBackpack() {
  const rows = Object.keys(C.skills).filter(id => S.skills[id]).map(id => `<button class="row" data-act="skill" data-arg="${id}">
    <span class="ico">${STAR}</span><span><b>${esc(C.skills[id].title)}</b><small>${esc(C.skills[id].short)}</small></span></button>`).join('');
  openSheet(head('Рюкзак') + (rows || '<p class="empty">Пока пусто. Навыки появятся здесь, когда найдёшь их в пути.</p>'));
}
function openSkill(id) {
  const k = C.skills[id], ex = C.exercises[k.exercise], last = S.skills[id].open;
  S.skills[id].open = Date.now(); save();
  const any = ex.questions.some(q => S.answers[q.id]);
  openSheet(`<div class="sh-head"><button class="link" data-act="backpack">‹ Рюкзак</button><button class="x" data-act="close" aria-label="Закрыть">×</button></div>
    <div class="skill"><div class="badge">${STAR}</div><h2>${esc(k.title)}</h2><p class="note">${esc(k.short)}${last ? `<br>Последнее обращение: ${E.shortDate(last)}` : ''}</p></div>
    ${ex.questions.map(q => `<div class="ans"><b>${esc(q.q)}</b><p>${S.answers[q.id] ? esc(S.answers[q.id]) : '<i>Пока без ответа</i>'}</p></div>`).join('')}
    ${actions([{ label: 'Пройти практику ещё раз', act: 'redo', arg: k.exercise }].concat(any ? [{ label: 'Удалить ответы', act: 'ask-del' }] : []))}`);
}
function openSettings() {
  const m = masc(S.mascot);
  openSheet(head('Настройки') + `<div class="row"><span class="ava">${mascot(m.id, 'happy', S.name)}</span>
      <span><b>${esc(S.name)}</b><small>${esc(m.type)}</small></span><button class="btn ghost sm" data-act="change">Сменить</button></div>
    <p class="note">Ответы хранятся только на этом устройстве и никуда не отправляются.</p>
    <p class="note">${esc(C.disclaimer)}</p>
    <div class="actions"><button class="btn ghost" data-act="ask-del">Удалить мои ответы</button><button class="btn ghost" data-act="restart">Начать сначала</button></div>`);
}
function ask(title, text, btns) { openSheet(head(title) + `<p class="note">${esc(text)}</p>` + actions(btns)); }

/* ---------- Действия ---------- */
const exerciseScreen = ex => C.screens.find(s => s.blocks && s.blocks.some(b => b.exercise === ex)).id;
function reset(keepAnswers) {
  const answers = S.answers;
  S = E.fresh(C);
  if (keepAnswers) S.answers = answers;
  editFrom = null; closeSheet(); go(C.screens[0].id);
}
const ACT = {
  start() { S.done[S.at] = 1; go(E.step(C, S.at, 1)); },
  pick(id) {
    const inp = $('#cname'), typed = inp.value.trim();
    S.name = !typed || typed === masc(S.mascot).name ? masc(id).name : typed.slice(0, 20);
    S.mascot = id; save(); haptic(false); render();
  },
  chosen() {
    S.name = $('#cname').value.trim().slice(0, 20) || masc(S.mascot).name;
    S.done[S.at] = 1;
    const to = editFrom || E.step(C, S.at, 1);
    editFrom = null; go(to);
  },
  next() { S.done[S.at] = 1; save(); const n = E.step(C, S.at, 1); n ? go(n) : (render(), openMap()); },
  tomap() { S.done[S.at] = 1; save(); render(); openMap(); },
  back,
  map: openMap,
  backpack: openBackpack,
  settings: openSettings,
  skill: openSkill,
  close: closeSheet,
  resume() { welcome = false; render(); },
  'resume-map'() { welcome = false; render(); openMap(); },
  chapter(id) { closeSheet(); go(E.resumeIn(C, S, id)); },
  redo(ex) { closeSheet(); go(exerciseScreen(ex)); },
  change() {
    closeSheet();
    if (S.at === 'companion') return;
    editFrom = welcome ? null : S.at;
    go('companion');
  },
  'ask-del'() { ask('Удалить ответы?', 'Все ответы в практиках удалятся с этого устройства. Вернуть их будет нельзя.', [{ label: 'Удалить', act: 'del' }, { label: 'Отмена', act: 'close' }]); },
  del() { S.answers = {}; save(); closeSheet(); render(); },
  restart() {
    ask('Начать сначала?', 'Прогресс и навыки в рюкзаке сбросятся. Ответы в практиках можно оставить или удалить.',
      [{ label: 'Начать, ответы оставить', act: 'reset', arg: 'keep' }, { label: 'Начать и удалить ответы', act: 'reset', arg: 'drop' }, { label: 'Отмена', act: 'close' }]);
  },
  reset(mode) { reset(mode === 'keep'); },
};

function backTo() {
  if (welcome) return null;
  if (S.at === 'companion' && editFrom) return editFrom;
  return E.step(C, S.at, -1);
}
function back() {
  if (sheetOpen) return closeSheet();
  const to = backTo();
  if (!to) return;
  editFrom = null; go(to);
}
function syncBack() {
  const can = sheetOpen || !!backTo();
  if (inTg && tg.isVersionAtLeast('6.1')) can ? tg.BackButton.show() : tg.BackButton.hide();
  $('#back').hidden = inTg || !can || sheetOpen; // вне Telegram своя кнопка в шапке
}

document.addEventListener('click', e => {
  if (e.target === sheetEl) return closeSheet();
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled || !ACT[t.dataset.act]) return;
  track('tap', t.dataset.act + (t.dataset.arg ? ':' + t.dataset.arg : ''));
  ACT[t.dataset.act](t.dataset.arg);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOpen) closeSheet(); });
let timer;
document.addEventListener('input', e => {
  const q = e.target.dataset.q;
  if (!q) return;
  if (e.target.value && !answered[q]) { answered[q] = 1; track('answer', q); }
  S.answers[q] = e.target.value; save();
  const s = $('#s-' + q);
  s.textContent = ''; clearTimeout(timer);
  timer = setTimeout(() => { s.textContent = e.target.value ? 'Сохранено' : ''; }, 700);
});
// Клавиатура на телефоне: прячем вкладки, чтобы не съедали место
document.addEventListener('focusin', e => document.body.classList.toggle('typing', /TEXTAREA|INPUT/.test(e.target.tagName)));
document.addEventListener('focusout', () => document.body.classList.remove('typing'));

/* ---------- Тема и Telegram ---------- */
function theme() {
  if (inTg) root.dataset.theme = tg.colorScheme === 'dark' ? 'dark' : 'light';
  else if (!root.dataset.theme) root.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  if (!inTg) return;
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  try { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); if (tg.isVersionAtLeast('7.10')) tg.setBottomBarColor(bg); } catch (e) {}
}
theme();
if (inTg) {
  try {
    tg.ready(); tg.expand();
    if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes();
    if (tg.isVersionAtLeast('6.1')) tg.BackButton.onClick(() => { if (!C) return; track('tap', 'back'); back(); });
    if (tg.isVersionAtLeast('6.10')) { tg.SettingsButton.show(); tg.SettingsButton.onClick(() => C && openSettings()); }
    tg.onEvent('themeChanged', theme);
  } catch (e) {}
}

/* ---------- Сервер и воронка ---------- */
const SID = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const QK = 'tuman.queue', CK = 'tuman.content.' + (inTg && tg.initDataUnsafe.user ? tg.initDataUnsafe.user.id : '');
const answered = {};
let shown = '', seq = 0, flushTimer = 0, sending = false;
const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const body = (action, data) => JSON.stringify(Object.assign({ action, initData: inTg ? tg.initData : '' }, data));

async function call(action, data) {
  const ctl = new AbortController(), stop = setTimeout(() => ctl.abort(), 30000);
  let j;
  try {
    j = await (await fetch(API, { method: 'POST', body: body(action, data), signal: ctl.signal })).json();
  } catch (e) {
    throw new Error('Сервер Google не ответил, проверь связь');
  } finally {
    clearTimeout(stop);
  }
  if (j.error) throw Object.assign(new Error(j.error), { server: !j.busy });
  return j;
}

function track(event, detail) {
  if (!API) return;
  const q = ls.get(QK) || [];
  q.push({ id: SID + '.' + ++seq, session: SID, event, screen: shown, detail: detail || '', at: new Date().toISOString(), platform: inTg ? tg.platform : 'web', content: C ? C.version : '' });
  ls.set(QK, q.slice(-500));
  if (!flushTimer) flushTimer = setTimeout(flush, 5000);
}
const batch = part => part[0].id + '_' + part[part.length - 1].id;
function drop(part) {
  const ids = new Set(part.map(x => x.id));
  ls.set(QK, (ls.get(QK) || []).filter(x => !ids.has(x.id)));
}
async function flush() {
  flushTimer = 0;
  const part = (ls.get(QK) || []).slice(0, 100);
  if (!part.length || sending) return;
  let ok = false;
  sending = true;
  try { await call('log', { batch: batch(part), events: part }); drop(part); ok = true; } catch (e) {}
  sending = false;
  if ((ls.get(QK) || []).length && !flushTimer) flushTimer = setTimeout(flush, ok ? 5000 : 30000);
}
function beacon() {
  const part = (ls.get(QK) || []).slice(0, 100);
  if (part.length && navigator.sendBeacon && navigator.sendBeacon(API, body('log', { batch: batch(part), events: part }))) drop(part);
}
document.addEventListener('visibilitychange', () => {
  if (!C) return;
  if (document.visibilityState === 'hidden') { track('hide'); beacon(); } else track('show');
});

function message(text, retry) {
  if (sheetOpen) closeSheet();
  C = null;
  $('#tabs').hidden = true;
  if (inTg && tg.isVersionAtLeast('6.1')) tg.BackButton.hide();
  view.innerHTML = `<div class="body"><h1>Туман</h1><p class="lead">${esc(text)}</p>${retry ? actions([{ label: 'Повторить', act: 'reload' }]) : ''}</div>`;
}
ACT.reload = () => location.reload();

function boot(content) {
  C = content; S = E.parse(C, load()); welcome = E.started(C, S);
  track('open', inTg ? tg.initDataUnsafe.start_param || '' : '');
  render();
}
async function start() {
  if (!API) {
    await new Promise(ok => { const s = document.createElement('script'); s.src = 'content.js?' + Date.now(); s.onload = s.onerror = ok; document.head.append(s); });
    return window.CONTENT ? boot(window.CONTENT) : message('Открой «Туман» кнопкой в боте');
  }
  const cached = ls.get(CK), fresh = call('open');
  if (cached) boot(cached);
  try {
    const r = await fresh;
    ls.set(CK, r.content);
    if (!cached) boot(r.content);
  } catch (e) {
    if (cached && !e.server) return;
    ls.del(CK);
    message(e.message, !e.server);
  }
}
start();
}
