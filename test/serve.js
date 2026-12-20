const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Fakes = require('./fakes.js');

const DOCS = path.join(__dirname, '../docs');
const TOKEN = '123:preview';
const f = Fakes.create({ crypto });
const src = fs.readFileSync(path.join(DOCS, 'content.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '../apps_script/Code.gs'), 'utf8');
const gs = Fakes.load(src, f.globals, ['setup', 'doPost', 'report']);
Object.assign(f.props, { BOT_TOKEN: TOKEN, ADMIN_ID: '1' });
gs.setup();

function signed(user) {
  const params = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user) };
  const check = Object.keys(params).sort().map((k) => k + '=' + params[k]).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  params.hash = crypto.createHmac('sha256', secret).update(check).digest('hex');
  return Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const r = JSON.parse(body);
      r.initData = signed(url.searchParams.has('deny') ? { id: 2, first_name: 'Чужой' } : { id: 1, first_name: 'Костя' });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(gs.doPost({ postData: { contents: JSON.stringify(r) } }).text);
    });
    return;
  }
  if (url.pathname === '/sheets') {
    gs.report();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ events: f.sheets.events.data, funnel: f.sheets.funnel.data }));
  }
  const file = path.join(DOCS, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!file.startsWith(DOCS) || !fs.existsSync(file)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(Number(process.argv[2]) || 8775, '127.0.0.1');
