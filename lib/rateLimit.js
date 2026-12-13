const buckets = new Map();

/**
 * Extracts a client IP key from forwarded headers or socket address.
 * @param {import('http').IncomingMessage} req
 * @returns {string}
 */
function getClientKey(req) {
  const fwd = req && req.headers ? req.headers['x-forwarded-for'] : '';
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return (req && req.socket && req.socket.remoteAddress) || 'local';
}

/**
 * Checks and records one request inside a sliding time window.
 * @param {string} bucket
 * @param {string} clientKey
 * @param {number} maxRequests
 * @param {number} windowMs
 * @returns {{ allowed: boolean, retryAfterSec: number }}
 */
function checkRateLimit(bucket, clientKey, maxRequests, windowMs) {
  const now = Date.now();
  const compositeKey = `${bucket}:${clientKey}`;
  const recent = (buckets.get(compositeKey) || []).filter((ts) => now - ts < windowMs);

  if (recent.length >= maxRequests) {
    buckets.set(compositeKey, recent);
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  buckets.set(compositeKey, recent);
  return { allowed: true, retryAfterSec: 0 };
}

function peekRateLimit(bucket, clientKey, maxRequests, windowMs) {
  const now = Date.now();
  const compositeKey = `${bucket}:${clientKey}`;
  const recent = (buckets.get(compositeKey) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function resetRateLimits() {
  buckets.clear();
}

module.exports = {
  getClientKey,
  checkRateLimit,
  peekRateLimit,
  resetRateLimits
};
