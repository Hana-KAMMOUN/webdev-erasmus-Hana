const { createHash, createPublicKey, verify } = require('node:crypto');

function createGoogleClient({ clientId, clientSecret, redirectUri, fetchImpl = fetch }) {
  if (!clientId || !clientSecret || !redirectUri) return null;

  function authorizationUrl({ state, nonce, verifier }) {
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code',
      scope: 'openid email', state, nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256'
    });
    return url.href;
  }

  async function identityForCode({ code, nonce, verifier }) {
    const signal = AbortSignal.timeout(10000);
    const exchange = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST', signal, redirect: 'error',
      body: new URLSearchParams({
        client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri,
        grant_type: 'authorization_code', code, code_verifier: verifier
      })
    });
    if (!exchange.ok) throw new Error('Google code exchange failed');
    const { id_token: token } = await exchange.json();
    if (typeof token !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
      throw new Error('Invalid Google identity token');
    }
    const [header, payload, signature] = token.split('.');
    const { alg, kid } = JSON.parse(Buffer.from(header, 'base64url'));
    if (alg !== 'RS256' || typeof kid !== 'string') throw new Error('Invalid Google signing algorithm');

    const keyResponse = await fetchImpl('https://www.googleapis.com/oauth2/v3/certs', { signal, redirect: 'error' });
    if (!keyResponse.ok) throw new Error('Google signing keys unavailable');
    const { keys } = await keyResponse.json();
    const jwk = keys.find(key => key.kid === kid && key.kty === 'RSA' && key.alg === 'RS256' && key.use === 'sig');
    if (!jwk || !verify('RSA-SHA256', Buffer.from(`${header}.${payload}`),
      createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(signature, 'base64url'))) {
      throw new Error('Invalid Google identity signature');
    }
    const claims = JSON.parse(Buffer.from(payload, 'base64url'));
    const now = Math.floor(Date.now() / 1000);
    if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) ||
        claims.aud !== clientId || (claims.azp !== undefined && claims.azp !== clientId) ||
        !Number.isInteger(claims.exp) || claims.exp <= now ||
        !Number.isInteger(claims.iat) || claims.iat > now + 60 || claims.nonce !== nonce) {
      throw new Error('Invalid Google identity claims');
    }
    return claims;
  }

  return { authorizationUrl, identityForCode };
}

module.exports = { createGoogleClient };
