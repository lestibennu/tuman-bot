const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Fakes = require('./fakes.js');

const SRC = fs.readFileSync(path.join(__dirname, '../apps_script/Code.gs'), 'utf8');
const TOKEN = '123:test-token';
const CONTENT = {
  version: 7,
  chapters: [{ id: 'one', title: 'Первая' }],
  screens: [{ id: 'cover', title: 'Обложка' }, { id: 'a', chapter: 'one', blocks: [{ h: 'Экран А' }] }, { id: 'b', chapter: 'one' }],
};
const EXPOSE = ['setup', 'sync', 'doPost', 'report', 'funnel'];

function boot(content) {
  const f = Fakes.create({ crypto });
  const src = (content === null ? '' : 'var CONTENT = ' + JSON.stringify(content || CONTENT) + ';\n') + SRC;
  const gs = Fakes.load(src, f.globals, EXPOSE);
  f.props.BOT_TOKEN = TOKEN;
  f.props.PAGE_URL = 'https://example.github.io/tuman/';
  f.props.API_URL = 'https://script.google.com/macros/s/x/exec';
  let uid = 1;
  const push = (u) => f.tg.updates.push(Object.assign({ update_id: 1000 + uid++ }, u));
  return { f, gs, push };
}

function initData(user, authDate, token) {
  const params = { auth_date: String(authDate || Math.floor(Date.now() / 1000)), query_id: 'AAH', user: JSON.stringify(user) };
  const check = Object.keys(params).sort().map((k) => k + '=' + params[k]).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token || TOKEN).digest();
  const hash = crypto.createHmac('sha256', secret).update(check).digest('hex');
  return Object.entries(Object.assign(params, { hash })).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
}

const post = (gs, body) => JSON.parse(gs.doPost({ postData: { contents: JSON.stringify(body) } }).text);
const OWNER = { id: 777, first_name: 'Костя' };
const MASHA = { id: 55, first_name: 'Маша', username: 'Masha_K' };
const table = (f, name) => {
  const [head, ...rest] = f.sheets[name].data;
  return rest.filter((r) => r.some((v) => v !== '')).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
};
const start = (push, from, text) => push({ message: { text: text || '/start', date: 1766200000, chat: { id: from.id, type: 'private' }, from } });

function ready() {
  const b = boot();
  b.gs.setup();
  start(b.push, OWNER);
  b.gs.sync();
  return b;
}

test('setup: листы, триггер раз в минуту, кнопка меню с адресом сервера', () => {
  const { f, gs } = boot();
  gs.setup();
  assert.deepEqual(Object.keys(f.sheets).sort(), ['access', 'events']);
  assert.deepEqual(f.triggers, [{ fn: 'sync', n: 1 }]);
  const menu = f.tg.calls.find((c) => c.method === 'setChatMenuButton').payload.menu_button;
  assert.equal(menu.web_app.url, 'https://example.github.io/tuman/?api=' + encodeURIComponent('https://script.google.com/macros/s/x/exec'));
});

test('setup без файла с текстом гайда говорит, чего не хватает', () => {
  const { gs } = boot(null);
  assert.throws(() => gs.setup(), /content\.gs/);
});

test('первый /start становится владельцем, чужой не получает кнопку, «Старт» пишется в воронку', () => {
  const { f, gs, push } = ready();
  assert.equal(f.props.ADMIN_ID, '777');
  const toOwner = f.tg.calls.filter((c) => c.method === 'sendMessage').pop().payload;
  assert.match(toOwner.text, /владелец/);
  assert.equal(toOwner.reply_markup.inline_keyboard[0][0].web_app.url, 'https://example.github.io/tuman/?api=' + encodeURIComponent('https://script.google.com/macros/s/x/exec'));
  start(push, { id: 9, first_name: 'Чужой' }, '/start channel');
  gs.sync();
  const toStranger = f.tg.calls.filter((c) => c.method === 'sendMessage').pop().payload;
  assert.match(toStranger.text, /только тем, кого пригласил автор/);
  assert.equal(toStranger.reply_markup, undefined);
  assert.equal(f.props.ADMIN_ID, '777');
  const starts = table(f, 'events').filter((e) => e.event === 'start');
  assert.deepEqual(starts.map((e) => [e.tg_id, e.detail]), [['777', ''], ['9', 'channel']]);
});

test('открыть: подпись, срок, список доступа по @нику с привязкой id', () => {
  const { f, gs } = ready();
  assert.equal(post(gs, { action: 'open', initData: initData(OWNER) }).content.version, 7);
  assert.match(post(gs, { action: 'open', initData: initData(OWNER, null, '999:other') }).error, /Подпись/);
  assert.match(post(gs, { action: 'open', initData: initData(OWNER, 1000) }).error, /устарела/);
  assert.match(post(gs, { action: 'open' }).error, /кнопкой в боте/);
  assert.match(post(gs, { action: 'open', initData: initData(MASHA) }).error, /Нет доступа/);
  assert.ok(table(f, 'events').some((e) => e.event === 'denied' && e.tg_id === '55'));

  f.sheets.access.data.push(['@masha_k', '', '']);
  assert.equal(post(gs, { action: 'open', initData: initData(MASHA) }).content.version, 7);
  assert.deepEqual(table(f, 'access')[0], { username: '@masha_k', tg_id: '55', name: 'Маша' });
  assert.ok(post(gs, { action: 'open', initData: initData(Object.assign({}, MASHA, { username: 'new_nick' })) }).content, 'сменила ник: пускаем по привязанному id');
});

test('журнал: id человека берётся из подписи, лишние события отбрасываются, повтор пачки не задваивает', () => {
  const { f, gs } = ready();
  const ev = (id, event, extra) => Object.assign({ id, session: 's1', event, screen: 'cover', at: '2026-12-20T10:00:00.000Z', tg_id: '1' }, extra);
  const body = { action: 'log', initData: initData(OWNER), batch: 's1.1_s1.3', events: [ev('s1.1', 'open'), ev('s1.2', 'screen'), ev('s1.3', 'hack')] };
  assert.deepEqual(post(gs, body), { ok: true });
  assert.deepEqual(post(gs, body), { ok: true });
  const page = table(f, 'events').filter((e) => e.session === 's1');
  assert.deepEqual(page.map((e) => [e.id, e.event, e.tg_id]), [['s1.1', 'open', '777'], ['s1.2', 'screen', '777']]);
  assert.match(post(gs, { action: 'log', initData: initData(OWNER), events: [] }).error, /пачки/);
  f.lock.busy = true;
  assert.equal(post(gs, Object.assign({}, body, { batch: 'other' })).busy, true);
});

test('воронка: дошли, остановились, закрыли заход, время на экране и до конца', () => {
  const { gs } = boot();
  const t = (s) => '2026-12-20T10:' + s + '.000Z';
  const e = [];
  const add = (tg, session, event, screen, at) => e.push({ id: tg + session + e.length, tg_id: tg, session, event, screen, at });
  add('1', '', 'start', '', t('00:00'));
  add('1', 'x', 'open', '', t('00:01'));
  add('1', 'x', 'screen', 'cover', t('00:02'));
  add('1', 'x', 'screen', 'a', t('00:12'));
  add('1', 'x', 'hide', 'a', t('01:12'));
  add('1', 'y', 'open', '', t('05:00'));
  add('1', 'y', 'screen', 'a', t('05:00'));
  add('1', 'y', 'screen', 'b', t('05:30'));
  add('2', 'z', 'open', '', t('00:00'));
  add('2', 'z', 'screen', 'cover', t('00:00'));
  add('2', 'z', 'screen', 'a', t('00:20'));
  e.push(Object.assign({}, e[e.length - 1]));
  add('3', '', 'denied', '', t('00:00'));
  const out = gs.funnel(e, CONTENT, new Date('2026-12-20T12:00:00Z'));
  const row = (label) => out.find((r) => r[0] === label)[1];
  assert.equal(row('Нажали «Старт» в боте'), 1);
  assert.equal(row('Открыли гайд'), 2);
  assert.equal(row('Не пустило, нет в списке'), 1);
  assert.equal(row('Дошли до конца'), 1);
  assert.equal(row('Дошли до конца, % от открывших'), 50);
  assert.equal(row('Заходов на человека, в среднем'), 1.5);
  assert.equal(row('Заходили больше одного раза'), 1);
  assert.equal(row('Время до конца, медиана, мин'), 1.7, '10 с на обложке, 60 с на А до сворачивания, 30 с на А во втором заходе');
  const screens = out.slice(out.findIndex((r) => r[0] === '№') + 1);
  assert.deepEqual(screens, [
    [1, 'Обложка', '', 2, 100, 100, 0, 0, 15],
    [2, 'Экран А', 'Первая', 2, 100, 100, 1, 2, 45],
    [3, 'Первая', 'Первая', 1, 50, 50, '', 1, ''],
  ]);
});

test('report пишет воронку в лист funnel и стирает старый хвост', () => {
  const { f, gs } = ready();
  f.sheets.funnel = undefined;
  gs.report();
  const n = f.sheets.funnel.getLastRow();
  assert.equal(f.sheets.funnel.data[1][0], 'Нажали «Старт» в боте');
  f.sheets.funnel.data.push(['старый хвост']);
  gs.report();
  assert.equal(f.sheets.funnel.getLastRow(), n);
});
