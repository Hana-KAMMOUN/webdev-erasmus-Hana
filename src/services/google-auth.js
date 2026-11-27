const { randomBytes } = require('node:crypto');
const { findBySubject, linkVerifiedEmail } = require('../data/google-identity');

function beginGoogleSignIn(client) {
  const attempt = {
    state: randomBytes(32).toString('base64url'),
    verifier: randomBytes(32).toString('base64url'),
    nonce: randomBytes(32).toString('base64url'),
    expiresAt: Date.now() + 5 * 60 * 1000
  };
  return { attempt, url: client.authorizationUrl(attempt) };
}

async function finishGoogleSignIn(pool, client, attempt, { state, code }) {
  if (!attempt || attempt.expiresAt <= Date.now() || state !== attempt.state ||
      typeof code !== 'string' || !code) return null;

  let claims;
  try {
    claims = await client.identityForCode({ code, nonce: attempt.nonce, verifier: attempt.verifier });
  } catch {
    return null;
  }
  const { sub, email, email_verified: verified } = claims ?? {};
  if (typeof sub !== 'string' || !/^[\x21-\x7e]{1,255}$/.test(sub)) return null;

  const linked = await findBySubject(pool, sub);
  if (linked) return linked;
  if (verified !== true || typeof email !== 'string' || email.length > 255 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;

  try {
    return (await linkVerifiedEmail(pool, sub, email)) ?? null;
  } catch (error) {
    if (error.code !== '23505' || error.constraint !== 'users_google_subject_key') throw error;
    return (await findBySubject(pool, sub)) ?? null;
  }
}

module.exports = { beginGoogleSignIn, finishGoogleSignIn };
