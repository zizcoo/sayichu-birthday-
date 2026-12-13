const fs = require('fs');
const fsp = require('fs/promises');
const http = require('http');
const path = require('path');
const { URL } = require('url');
const { applyHeaders, sendJson } = require('./lib/http');

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

async function servePublicFile(relPath, res) {
  const cleanRel = relPath === '/' ? 'index.html' : relPath.replace(/^\/+/, '');
  const fullPath = path.resolve(PUBLIC_DIR, cleanRel);
  if (!fullPath.startsWith(PUBLIC_DIR + path.sep) && fullPath !== path.join(PUBLIC_DIR, 'index.html')) {
    sendJson(res, 403, { error: 'Forbidden' });
    return true;
  }
  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    return false;
  }
  const ext = path.extname(fullPath).toLowerCase();
  const data = await fsp.readFile(fullPath);
  applyHeaders(res, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  res.statusCode = 200;
  res.end(data);
  return true;
}

async function handleRequest(req, res) {
  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    const pathname = parsed.pathname;

    if (pathname === '/api/upload') return await require('./api/upload')(req, res);
    if (pathname === '/api/cards') return await require('./api/cards')(req, res);
    if (pathname === '/api/media') return await require('./api/media')(req, res);
    if (pathname === '/api/card') return await require('./api/card')(req, res);
    if (pathname === '/api/manage') return await require('./api/manage')(req, res);
    if (pathname === '/manage' || pathname === '/manage/') return await servePublicFile('manage.html', res);

    const cardMatch = /^\/card\/([a-zA-Z0-9_-]+)$/.exec(pathname);
    if (cardMatch) {
      req.query = { id: cardMatch[1] };
      return await require('./api/card')(req, res);
    }

    const served = await servePublicFile(pathname, res);
    if (!served) {
      sendJson(res, 404, { error: 'Not found' });
    }
  } catch {
    sendJson(res, 500, { error: 'Internal server error' });
  }
}

function createAppServer() {
  return http.createServer(handleRequest);
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const server = createAppServer();
  server.listen(port, () => {
    console.log(`Birthday Card Studio running at http://localhost:${port}`);
  });
}

handleRequest.createAppServer = createAppServer;
module.exports = handleRequest;
