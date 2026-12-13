const { checkRateLimit, getClientKey } = require('./rateLimit');

const SECURITY_HEADERS = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com; connect-src 'self' blob:; img-src 'self' blob: data:; media-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'"
};

function applyHeaders(res, extra = {}) {
  const merged = { ...SECURITY_HEADERS, ...extra };
  for (const [key, val] of Object.entries(merged)) {
    res.setHeader(key, val);
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  applyHeaders(res, { 'Content-Type': 'application/json; charset=utf-8' });
  res.statusCode = statusCode;
  res.end(body);
}

function sendHtml(res, statusCode, html) {
  applyHeaders(res, { 'Content-Type': 'text/html; charset=utf-8' });
  res.statusCode = statusCode;
  res.end(html);
}

/**
 * Enforces a per-IP sliding-window rate limit and sends 429 Retry-After if exceeded.
 * @returns {boolean} true when allowed
 */
function enforceRateLimit(req, res, bucket, maxRequests, windowMs = 60000) {
  const check = checkRateLimit(bucket, getClientKey(req), maxRequests, windowMs);
  if (!check.allowed) {
    applyHeaders(res, {
      'Content-Type': 'application/json; charset=utf-8',
      'Retry-After': String(check.retryAfterSec)
    });
    res.statusCode = 429;
    res.end(JSON.stringify({ error: `Too many requests. Please wait ${check.retryAfterSec}s and try again.` }));
    return false;
  }
  return true;
}

function assertPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    const err = new Error('JSON body must be an object');
    err.statusCode = 400;
    throw err;
  }
  return value;
}

async function readJsonBody(req, maxBytes = 65536) {
  if (req && req.body !== undefined && !Buffer.isBuffer(req.body)) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
        const err = new Error('Request body too large');
        err.statusCode = 413;
        throw err;
      }
      try {
        return assertPlainObject(JSON.parse(req.body));
      } catch (e) {
        if (e.statusCode) throw e;
        const err = new Error('Invalid JSON payload');
        err.statusCode = 400;
        throw err;
      }
    }
    const serialized = JSON.stringify(req.body);
    if (serialized && Buffer.byteLength(serialized, 'utf8') > maxBytes) {
      const err = new Error('Request body too large');
      err.statusCode = 413;
      throw err;
    }
    return assertPlainObject(req.body);
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error('Request body too large');
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(assertPlainObject(JSON.parse(raw)));
      } catch (e) {
        const err = new Error(e && e.statusCode ? e.message : 'Invalid JSON payload');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

module.exports = {
  SECURITY_HEADERS,
  applyHeaders,
  sendJson,
  sendHtml,
  enforceRateLimit,
  readJsonBody
};
