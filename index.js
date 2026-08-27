// YKS Kamp - Senkron Sunucusu (apikeysiz, loginsiz)
// 6 haneli rastgele kodu -> veri eşlemesi. Veri dosyada saklanır, 7 gün geçerli.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'sync_data.json');
const TTL_DAYS = 7;

// Veriyi yükle (sunucu yeniden başlasa da kaybolmasın)
let store = {};
try {
  store = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
} catch (_) {
  store = {};
}

function save() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(store));
}

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(obj));
}

function genCode() {
  let c;
  do {
    c = String(Math.floor(100000 + Math.random() * 900000));
  } while (store[c] && Date.now() < store[c].expires_at);
  return c;
}

function cleanExpired() {
  const now = Date.now();
  let changed = false;
  for (const k of Object.keys(store)) {
    if (now > store[k].expires_at) {
      delete store[k];
      changed = true;
    }
  }
  if (changed) save();
}

const server = http.createServer((req, res) => {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  const url = new URL(req.url, `http://${req.headers.host}`);
  cleanExpired();

  // POST /api/sync  -> { code?, data }  (code verilmezse yeni üretilir)
  if (req.method === 'POST' && url.pathname === '/api/sync') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        const code = (payload.code && /^\d{6}$/.test(payload.code)) ? payload.code : genCode();
        store[code] = {
          code,
          data: payload.data,
          updated_at: Date.now(),
          expires_at: Date.now() + TTL_DAYS * 86400000,
        };
        save();
        send(res, 200, { code, ok: true });
      } catch (e) {
        send(res, 400, { ok: false, error: 'bad request' });
      }
    });
    return;
  }

  // GET /api/sync/:code  -> { code, data }  veya 404
  if (req.method === 'GET' && url.pathname.startsWith('/api/sync/')) {
    const code = url.pathname.split('/').pop();
    const row = store[code];
    if (!row || Date.now() > row.expires_at) {
      return send(res, 404, { ok: false, error: 'not found' });
    }
    return send(res, 200, { code: row.code, data: row.data, updated_at: row.updated_at });
  }

  send(res, 404, { ok: false, error: 'not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[YKS Sync] Sunucu çalışıyor: http://localhost:${PORT}`);
});
