const { createHmac, timingSafeEqual } = require('node:crypto');
const { findActiveSessionUser } = require('../data/sessions');
const { findUserById } = require('../data/users');

async function authenticateMcp(pool, secret, token) {
  if (!secret || typeof token !== 'string') return null;
  let decoded;
  try {
    decoded = decodeURIComponent(token);
  } catch {
    return null;
  }
  const match = /^s:([A-Za-z0-9_-]+)\.([A-Za-z0-9+/]{43})$/.exec(decoded);
  if (!match) return null;
  const [, sid, signature] = match;
  const expected = createHmac('sha256', secret).update(sid).digest('base64').replace(/=+$/, '');
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;

  const userId = await findActiveSessionUser(pool, sid);
  if (!Number.isSafeInteger(userId) || userId <= 0) return null;
  return findUserById(userId, pool);
}

module.exports = { authenticateMcp };
