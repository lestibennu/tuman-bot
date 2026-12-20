const PROPS = () => PropertiesService.getScriptProperties();
const prop = (k) => PROPS().getProperty(k) || '';
const setProp = (k, v) => PROPS().setProperty(k, String(v));

const SCHEMA = {
  access: ['username', 'tg_id', 'name'],
  events: ['id', 'session', 'tg_id', 'event', 'screen', 'detail', 'at', 'got', 'platform', 'content'],
};
const PAGE_EVENTS = ['open', 'screen', 'tap', 'answer', 'hide', 'show'];
const BUSY = new Error('busy');

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Открой редактор из таблицы: Расширения, Apps Script, и запусти setup оттуда');
  setProp('SHEET_ID', ss.getId());
  Object.keys(SCHEMA).forEach((name) => writeRow(sheet(name), 1, SCHEMA[name]));
  if (!prop('BOT_TOKEN')) throw new Error('Нет свойства BOT_TOKEN: Настройки проекта, Свойства скрипта');
  if (typeof CONTENT === 'undefined') throw new Error('Нет файла content.gs с текстом гайда');
  tg('deleteWebhook', {});
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(1).create();
  const url = appUrl();
  if (url) tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Туман', web_app: { url } } });
  const me = tg('getMe', {});
  setProp('BOT_USERNAME', me.username);
  Logger.log('Готово, бот @' + me.username + (url ? '. Кнопка «Туман» настроена. Адрес для BotFather: ' + url : '. Нет PAGE_URL или API_URL, кнопку не настроил'));
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Туман').addItem('Пересчитать воронку', 'report').addToUi();
}

const appUrl = () => (prop('PAGE_URL') && prop('API_URL') ? prop('PAGE_URL') + '?api=' + encodeURIComponent(prop('API_URL')) : '');
const sheetUrl = () => 'https://docs.google.com/spreadsheets/d/' + prop('SHEET_ID') + '/edit';

function sync() {
  BOOK = null;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    let offset = Number(prop('OFFSET') || 0), batch;
    do {
      batch = tg('getUpdates', { offset, timeout: 0, allowed_updates: ['message'] });
      batch.forEach((u) => {
        try {
          if (u.message) onMessage(u.message, u.update_id);
        } catch (err) {
          console.error('update ' + u.update_id + ': ' + err);
        }
        offset = u.update_id + 1;
        setProp('OFFSET', offset);
      });
    } while (batch.length === 100);
  } finally {
    lock.releaseLock();
  }
}

function onMessage(m, updateId) {
  const text = (m.text || '').trim(), from = m.from || {};
  if (m.chat.type !== 'private' || !/^\/start\b/.test(text)) return;
  if (!prop('ADMIN_ID')) setProp('ADMIN_ID', from.id);
  addEvents([{ id: 'u' + updateId, event: 'start', detail: text.split(/\s+/)[1] || '', at: new Date(m.date * 1000).toISOString() }], from.id);
  const owner = String(from.id) === prop('ADMIN_ID');
  if (!allowed(from, () => true)) return tg('sendMessage', { chat_id: m.chat.id, text: '«Туман» пока открыт только тем, кого пригласил автор' });
  const url = appUrl(), keys = [];
  if (url) keys.push([{ text: 'Открыть «Туман»', web_app: { url } }]);
  if (owner) keys.push([{ text: 'Таблица', url: sheetUrl() }]);
  tg('sendMessage', {
    chat_id: m.chat.id,
    text: owner ? 'Ты владелец «Тумана». Кого пускать, пиши в лист access таблицы. Воронка: меню «Туман» в таблице, «Пересчитать воронку»' : 'Привет! Это «Туман». Открывай кнопкой ниже',
    reply_markup: { inline_keyboard: keys },
  });
}

function doGet() {
  return ContentService.createTextOutput('Туман работает');
}

function doPost(e) {
  const t0 = Date.now();
  BOOK = null;
  const lock = LockService.getScriptLock();
  let out, action = '', locked = false;
  const write = (soft) => {
    if (locked) return true;
    if (!lock.tryLock(soft ? 0 : 10000)) {
      if (soft) return false;
      throw BUSY;
    }
    return (locked = true);
  };
  try {
    const req = JSON.parse(e.postData.contents);
    action = String(req.action);
    const user = checkInit(req.initData);
    if (action === 'open') out = open(user, write);
    else if (action === 'log') out = log(user, req, write);
    else throw new Error('Неизвестное действие ' + action);
  } catch (err) {
    out = err === BUSY ? { error: 'Сервер занят', busy: true } : { error: String((err && err.message) || err) };
  } finally {
    if (locked) lock.releaseLock();
    console.log(action + ': ' + (Date.now() - t0) + ' мс' + (out && out.error ? ', ошибка: ' + out.error : ''));
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function checkInit(initData) {
  if (!initData) throw new Error('Открой «Туман» кнопкой в боте');
  const params = {};
  initData.split('&').forEach((kv) => {
    const i = kv.indexOf('=');
    const dec = (s) => decodeURIComponent(s.replace(/\+/g, ' '));
    params[dec(kv.slice(0, i))] = dec(kv.slice(i + 1));
  });
  const hash = params.hash;
  delete params.hash;
  const check = Object.keys(params).sort().map((k) => k + '=' + params[k]).join('\n');
  const secret = Utilities.computeHmacSha256Signature(prop('BOT_TOKEN'), 'WebAppData');
  const sign = Utilities.computeHmacSha256Signature(Utilities.newBlob(check).getBytes(), secret);
  const hex = sign.map((b) => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  if (hex !== hash) throw new Error('Подпись Telegram не сошлась');
  if (Date.now() / 1000 - Number(params.auth_date) > 86400) throw new Error('Сессия устарела, открой «Туман» заново');
  return JSON.parse(params.user);
}

function open(user, write) {
  if (allowed(user, () => write(true))) return { content: CONTENT };
  if (write(true)) addEvents([{ id: 'd' + user.id + '.' + Date.now(), event: 'denied', at: new Date().toISOString() }], user.id);
  throw new Error('Нет доступа: «Туман» открыт только тем, кого пригласил автор');
}

function log(user, req, write) {
  if (!req.batch) throw new Error('Нет номера пачки');
  const list = (Array.isArray(req.events) ? req.events.slice(0, 200) : []).filter((x) => x && PAGE_EVENTS.indexOf(x.event) >= 0);
  const cache = CacheService.getScriptCache(), key = 'b' + String(req.batch).slice(0, 200);
  if (!list.length || cache.get(key)) return { ok: true };
  write();
  addEvents(list, user.id);
  cache.put(key, '1', 21600);
  return { ok: true };
}

const cleanNick = (s) => String(s || '').trim().replace(/^(https?:\/\/)?t\.me\//i, '').replace(/^@/, '').toLowerCase();

function allowed(user, write) {
  const id = String(user.id);
  if (id === prop('ADMIN_ID')) return true;
  const nick = cleanNick(user.username), list = rows('access');
  const i = list.findIndex((r) => r.tg_id.trim() === id || (!!nick && !r.tg_id.trim() && cleanNick(r.username) === nick));
  if (i < 0) return false;
  if (!list[i].tg_id.trim() && write()) {
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ');
    writeRow(sheet('access'), i + 2, toRow('access', Object.assign(list[i], { tg_id: id, name })));
  }
  return true;
}

function addEvents(list, tgId) {
  if (!list.length) return;
  const got = new Date().toISOString(), cols = SCHEMA.events, cut = (v) => String(v == null ? '' : v).slice(0, 100);
  const sh = sheet('events'), r = sh.getLastRow() + 1;
  if (r + list.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), list.length + 200);
  const values = list.map((x) => cols.map((c) => (c === 'tg_id' ? String(tgId) : c === 'got' ? got : cut(x[c]))));
  sh.getRange(r, 1, values.length, cols.length).setNumberFormat('@').setValues(values);
}

let BOOK = null;
function sheet(name) {
  const ss = BOOK || (BOOK = SpreadsheetApp.openById(prop('SHEET_ID')));
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    if (SCHEMA[name]) writeRow(sh, 1, SCHEMA[name]);
  }
  return sh;
}

function writeRow(sh, r, values) {
  if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 200);
  sh.getRange(r, 1, 1, values.length).setNumberFormat('@').setValues([values]);
}

function rows(name) {
  const sh = sheet(name), n = sh.getLastRow() - 1, cols = SCHEMA[name];
  if (n <= 0) return [];
  return sh.getRange(2, 1, n, cols.length).getValues().map((r) => {
    const o = {};
    cols.forEach((c, i) => (o[c] = String(r[i])));
    return o;
  });
}

function toRow(name, obj) {
  return SCHEMA[name].map((c) => (obj[c] == null ? '' : String(obj[c])));
}

function tg(method, payload) {
  const res = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + prop('BOT_TOKEN') + '/' + method, {
    method: 'post', muteHttpExceptions: true, contentType: 'application/json', payload: JSON.stringify(payload),
  }).getContentText());
  if (!res.ok) throw new Error('Telegram ' + method + ': ' + res.description);
  return res.result;
}

function report() {
  BOOK = null;
  const table = funnel(rows('events'), CONTENT, new Date());
  const w = Math.max.apply(null, table.map((r) => r.length));
  const sh = sheet('funnel'), old = sh.getLastRow();
  sh.getRange(1, 1, table.length, w).setValues(table.map((r) => r.concat(Array(w - r.length).fill(''))));
  if (old > table.length) sh.getRange(table.length + 1, 1, old - table.length, w).clearContent();
}

function funnel(events, C, now) {
  const order = C.screens.map((s) => s.id), last = order.length - 1, MAX = 1800;
  const seen = {}, users = {}, sessions = {};
  const user = (id) => users[id] || (users[id] = { start: false, open: false, denied: false, far: -1, sessions: 0, spans: [], doneAt: '' });
  events.forEach((x) => {
    if (seen[x.id]) return;
    seen[x.id] = true;
    const u = user(x.tg_id);
    if (x.event === 'start') u.start = true;
    if (x.event === 'denied') u.denied = true;
    if (x.event === 'open') u.open = true;
    if (x.session) (sessions[x.session] || (sessions[x.session] = { tg: x.tg_id, list: [] })).list.push(x);
  });
  const ended = {}, times = {};
  Object.keys(sessions).forEach((sid) => {
    const s = sessions[sid], u = user(s.tg), per = {};
    let cur = null, lastScreen = '';
    u.sessions++;
    s.list.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).forEach((x) => {
      const t = Date.parse(x.at);
      if (x.event === 'screen' || x.event === 'hide') {
        if (cur) {
          const d = (t - cur.t) / 1000;
          if (d >= 0 && d <= MAX) {
            per[cur.screen] = (per[cur.screen] || 0) + d;
            u.spans.push({ at: cur.at, d });
          }
        }
        cur = null;
      }
      if (x.event === 'screen' || x.event === 'show') cur = { screen: x.screen, t, at: x.at };
      if (x.event === 'screen') {
        lastScreen = x.screen;
        const i = order.indexOf(x.screen);
        if (i > u.far) u.far = i;
        if (i === last && (!u.doneAt || x.at < u.doneAt)) u.doneAt = x.at;
      }
    });
    if (lastScreen) ended[lastScreen] = (ended[lastScreen] || 0) + 1;
    Object.keys(per).forEach((k) => (times[k] || (times[k] = [])).push(per[k]));
  });

  const all = Object.keys(users).map((k) => users[k]);
  const opened = all.filter((u) => u.open || u.far >= 0), done = opened.filter((u) => u.doneAt);
  const toDone = done.map((u) => u.spans.filter((s) => s.at < u.doneAt).reduce((a, s) => a + s.d, 0) / 60);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const round = (v) => Math.round(v * 10) / 10;
  const mean = (a) => (a.length ? round(a.reduce((x, y) => x + y, 0) / a.length) : '');
  const median = (a) => {
    if (!a.length) return '';
    const s = a.slice().sort((x, y) => x - y), m = Math.floor(s.length / 2);
    return round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
  };
  const reached = order.map((_, i) => opened.filter((u) => u.far >= i).length);
  const chapter = (id) => (C.chapters.find((c) => c.id === id) || {}).title || '';
  const title = (s) => s.title || ((s.blocks || []).find((b) => b.h) || {}).h || s.kicker || chapter(s.chapter) || s.id;

  return [
    ['Пересчитано', now],
    ['Нажали «Старт» в боте', all.filter((u) => u.start).length],
    ['Открыли гайд', opened.length],
    ['Не пустило, нет в списке', all.filter((u) => u.denied && !u.open && u.far < 0).length],
    ['Дошли до конца', done.length],
    ['Дошли до конца, % от открывших', pct(done.length, opened.length)],
    ['Заходов на человека, в среднем', mean(opened.map((u) => u.sessions))],
    ['Заходили больше одного раза', opened.filter((u) => u.sessions > 1).length],
    ['Время до конца, медиана, мин', median(toDone)],
    ['Время до конца, среднее, мин', mean(toDone)],
    [],
    ['№', 'Экран', 'Глава', 'Дошли', '% от открывших', '% от прошлого экрана', 'Остановились здесь', 'Закрыли здесь заходов', 'Время на экране, медиана, с'],
  ].concat(C.screens.map((s, i) => [
    i + 1, title(s), chapter(s.chapter), reached[i], pct(reached[i], opened.length), i ? pct(reached[i], reached[i - 1]) : 100,
    i === last ? '' : opened.filter((u) => u.far === i).length, ended[s.id] || 0, median(times[s.id] || []),
  ]));
}
