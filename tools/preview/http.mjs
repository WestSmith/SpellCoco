import { createServer } from 'node:http';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, extname } from 'node:path';

const ip = '127.0.0.1';
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wav': 'audio/wav'
};
const assets = /^\/(?:(?:index|backup)\.html|manifest\.json|coco-purr\.wav|(?:custom_words|dictionary)\.txt|[\w-][\w.-]*\.(?:js|css|png|svg)|fonts\/[\w-][\w.-]*\.(?:css|woff2))$/;
const privatePage = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; " +
  "connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function gameHtml(html, host) {
  // Apply the same isolation to clean git archives of earlier versions. The
  // response CSP below independently limits all connections to the local host.
  let page = html
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/gi, '')
    .replace(/<link\b[^>]*href="https?:[^>]*>/gi, '')
    .replace(/<script\b[^>]*src="https?:[^>]*><\/script>/gi, '')
    .replace(/wss:\/\/spellcoco-(?:async|relay)\.spellcoco\.workers\.dev/g, 'ws://' + host)
    .replace(/https:\/\/(?:en\.wiktionary\.org|api\.dictionaryapi\.dev)/g, '/__offline__')
    .replace('function fetchJson(url,ms){', "function fetchJson(url,ms){if(url.startsWith('/__offline__/'))return Promise.reject(new Error('Local preview'));")
    .replace('Couldn’t reach the dictionary — try again in a moment', 'Online definitions are disabled in this local preview')
    .replace(/function pushSupported\(\)\{[^}]*\}/, 'function pushSupported(){return false}')
    .replace('await Notification.requestPermission()', '"denied"')
    .replace(/await reg\.pushManager\.subscribe\(\{[^\n]+\}\)/, 'null')
    .replace('<title>SpellCoco</title>', '<title>SpellCoco · Local preview</title>')
    .replace('</head>', '<style>#push-row{display:none!important}#game-tools .room-tools{background:none!important}</style></head>');
  if (!page.includes('fonts/fonts.css')) page = page.replace('</head>', '<link rel="stylesheet" href="fonts/fonts.css"></head>');
  if (/\.workers\.dev|Notification\.requestPermission\(|\.pushManager\.subscribe\(/.test(page))
    throw new Error('Unknown online configuration. Update the preview isolation rules.');
  return page;
}

export async function listen({ root, port, project, WebSocketServer, relay, sample = '' }) {
  const wsServer = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 1024 * 1024 });
  let host, origin;
  const server = createServer((req, res) => {
    const fail = status => { res.writeHead(status); res.end(); };
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin)) return fail(403);
    if (!['GET', 'HEAD'].includes(req.method)) return fail(405);
    const raw = req.url.split('?')[0];
    const path = raw === '/' ? '/index.html' : raw;
    if (path.startsWith('/__offline__/')) return fail(503);
    if (!assets.test(path)) return fail(404);
    try {
      const base = path.startsWith('/fonts/') && !existsSync(join(root, 'fonts/fonts.css')) ? project : root;
      const file = join(base, path);
      if (realpathSync(file) !== file) return fail(404);
      let bytes = readFileSync(file);
      if (path === '/index.html') {
        const html = gameHtml(bytes.toString(), host);
        bytes = Buffer.from(sample ? html.replace('</body>', () => sample + '</body>') : html);
      }
      if (path === '/sw.js') {
        // Keep the actual cache and lifecycle code, omit push listeners.
        const source = bytes.toString().replace(/^self\.addEventListener\(['"](?:push|notificationclick)['"],[\s\S]*?^\}\);/gm, '');
        if (source.includes('showNotification(')) throw new Error('Unknown notification handler');
        bytes = Buffer.from(source);
      }
      res.writeHead(200, {
        'Content-Type': mime[extname(path)], 'Content-Length': bytes.length,
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy': path === '/backup.html' ? privatePage :
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
          "img-src 'self' data:; connect-src 'self' ws://" + host + "; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'"
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      if (error.code === 'ENOENT') return fail(404);
      console.error('Local preview failed:', error.message);
      fail(500);
    }
  });
  server.on('upgrade', (req, socket, head) => {
    const code = /^\/r\/([A-Za-z0-9]{4,64})$/.exec(req.url)?.[1];
    if (!code || req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin))
      return socket.destroy();
    wsServer.handleUpgrade(req, socket, head, ws => relay(ws, code.toUpperCase()));
  });
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, ip, ok); });
  host = ip + ':' + server.address().port;
  origin = 'http://' + host;
  return {
    origin,
    stop() {
      for (const ws of wsServer.clients) ws.terminate();
      wsServer.close();
      server.close();
      server.closeAllConnections();
    }
  };
}
