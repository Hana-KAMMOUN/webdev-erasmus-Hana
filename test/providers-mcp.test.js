const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, createHmac, generateKeyPairSync, randomUUID, sign } = require('node:crypto');
const bcrypt = require('bcrypt');
const { createTestPool } = require('../src/data/db');
const { runMigrations } = require('../src/data/migrate');
const { createApp } = require('../src/app');
const { createGoogleClient } = require('../src/clients/google');
const { createEventModel } = require('../src/clients/event-model');
const { beginGoogleSignIn, finishGoogleSignIn } = require('../src/services/google-auth');
const { authenticateUser } = require('../src/services/auth');
const { suggestEventText } = require('../src/services/event-suggestion');
const { authenticateMcp } = require('../src/services/mcp-auth');
const { createMcpEvents } = require('../src/services/mcp-events');
const { handle } = require('../mcp-server/server');

test('AC-8: Google adapter verifies signature, issuer, audience, expiration and nonce using fake HTTPS responses', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'fixture', alg: 'RS256', use: 'sig' };
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://accounts.google.com', aud: 'fixture-client', sub: 'fixture-sub', exp: now + 60, iat: now, nonce: 'fixture-nonce' };
  const makeToken = (payload, badSignature = false) => {
    const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
    const signed = `${encode({ alg: 'RS256', kid: jwk.kid })}.${encode(payload)}`;
    return `${signed}.${badSignature ? 'invalid' : sign('RSA-SHA256', Buffer.from(signed), privateKey).toString('base64url')}`;
  };
  let token = makeToken(claims);
  const client = createGoogleClient({
    clientId: 'fixture-client', clientSecret: 'fixture-secret', redirectUri: 'https://example.test/callback',
    fetchImpl: async (url, options) => {
      if (url.endsWith('/token')) {
        assert.equal(options.body.get('code_verifier'), 'fixture-verifier');
        return Response.json({ id_token: token });
      }
      return Response.json({ keys: [jwk] });
    }
  });
  const attempt = { state: 'fixture-state', verifier: 'fixture-verifier', nonce: claims.nonce };
  const authUrl = new URL(client.authorizationUrl(attempt));
  assert.equal(authUrl.searchParams.get('state'), attempt.state);
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authUrl.searchParams.get('code_challenge'), createHash('sha256').update(attempt.verifier).digest('base64url'));
  const input = { ...attempt, code: 'fixture-code' };
  assert.deepEqual(await client.identityForCode(input), claims);
  for (const changes of [{ iss: 'other' }, { aud: 'other' }, { azp: 'other' }, { exp: now - 1 }, { nonce: 'other' }]) {
    token = makeToken({ ...claims, ...changes });
    await assert.rejects(() => client.identityForCode(input), /claims/);
  }
  token = makeToken(claims, true);
  await assert.rejects(() => client.identityForCode(input), /signature/);
});

test.skip('AC-8, AC-9 and AC-10: provider fakes, account continuity, suggestions without writes and MCP session ownership', async () => {
  const pool = createTestPool();
  const suffix = randomUUID();
  const ownerEmail = `owner-${suffix}@example.test`;
  const memberEmail = `member-${suffix}@example.test`;
  const newEmail = `new-${suffix}@example.test`;
  const secret = 'test-only-session-signing-secret';
  const sid = randomUUID();
  const sidOther = randomUUID();
  const tokenFor = id => encodeURIComponent(`s:${id}.${createHmac('sha256', secret).update(id).digest('base64').replace(/=+$/, '')}`);
  const sessionIds = [sid, sidOther];
  let server;
  try {
    await runMigrations(pool);
    const hash = await bcrypt.hash(randomUUID(), 4);
    const users = await pool.query(
      "INSERT INTO users (email, password_hash, role) VALUES ($1,$3,'organizer'), ($2,$3,'member') RETURNING id",
      [ownerEmail, memberEmail, hash]
    );
    const [owner, member] = users.rows.map(row => row.id);
    const club = await pool.query("INSERT INTO clubs(name) VALUES ($1) RETURNING id", [suffix]);
    const event = await pool.query(
      "INSERT INTO events(club_id, organizer_id, title, start_time, location, capacity) VALUES ($1,$2,'Workshop',NOW()+INTERVAL '1 day','Library',1) RETURNING id",
      [club.rows[0].id, owner]
    );
    const eventId = event.rows[0].id;
    for (const [sessionId, userId] of [[sid, owner], [sidOther, member]]) {
      await pool.query("INSERT INTO session(sid,sess,expire) VALUES ($1,$2,NOW()+INTERVAL '1 hour')",
        [sessionId, { userId, cookie: { originalMaxAge: 3600000 }, csrfToken: 'test-csrf' }]);
    }
    assert.equal(await authenticateMcp(pool, undefined, tokenFor(sid)), null);
    const anonymous = randomUUID();
    sessionIds.push(anonymous);
    await pool.query("INSERT INTO session(sid,sess,expire) VALUES ($1,$2,NOW()+INTERVAL '1 hour')", [anonymous, { userId: 0 }]);
    const call = (name, args, token) => handle({
      jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args }
    }, createMcpEvents({ db: pool, secret, token: token ?? null }));
    const body = result => result.result.content[0].text;
    const unrelatedSid = randomUUID();
    const forged = tokenFor(unrelatedSid).replace(unrelatedSid, sid);
    for (const bad of [null, '%', 'broken', tokenFor(unrelatedSid), tokenFor(anonymous), forged]) {
      assert.equal(body(await call('register', { eventId, userId: owner }, bad)), 'Authentication required');
    }
    const upcoming = JSON.parse(body(await call('upcoming_events', {}, tokenFor(sid))));
    assert.ok(upcoming.some(item => item.id === eventId));
    const registered = await call('register', { eventId, userId: member }, tokenFor(sid));
    const registration = JSON.parse(body(registered));
    assert.equal(registration.user_id, owner);
    assert.equal(body(await call('register', { eventId }, tokenFor(sidOther))), 'This event is full');
    assert.match(body(await call('cancel_registration', { registrationId: registration.id }, tokenFor(sidOther))), /another member/);
    assert.equal(body(await call('register', { eventId: 'bad' }, tokenFor(sid))), 'Invalid ID');
    assert.ok(JSON.parse(body(await call('my_registrations', {}, tokenFor(sid)))).some(item => item.registration_id === registration.id));

    let claims = { sub: suffix, email: ownerEmail, email_verified: false };
    let modelOutput = { title: ' Workshop ', summary: ' Learn together. ' };
    const fakeGoogle = {
      authorizationUrl: ({ state }) => `https://example.test/authorize?state=${state}`,
      identityForCode: async input => {
        assert.ok(input.nonce);
        assert.ok(input.verifier);
        if (input.code === 'error') throw new Error('Simulated provider error');
        return claims;
      }
    };
    const model = { suggest: async () => modelOutput };
    const app = createApp({ pool, secret, googleClient: fakeGoogle, eventModel: model });
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;

    async function googleLogin(before, code = 'fake') {
      const start = await fetch(url + '/api/auth/google', { redirect: 'manual' });
      const cookie = start.headers.getSetCookie()[0].split(';')[0];
      const rememberSession = value => sessionIds.push(decodeURIComponent(value.split('=')[1]).slice(2).split('.')[0]);
      rememberSession(cookie);
      const state = new URL(start.headers.get('location')).searchParams.get('state');
      if (before) await before(cookie);
      const callback = await fetch(url + `/api/auth/google/callback?state=${state}&code=${code}`, {
        headers: { Cookie: cookie }, redirect: 'manual'
      });
      for (const value of callback.headers.getSetCookie()) rememberSession(value);
      return callback;
    }
    assert.equal((await googleLogin()).headers.get('location'), '/login?google=failed');
    assert.equal((await pool.query('SELECT google_subject FROM users WHERE id=$1', [owner])).rows[0].google_subject, null);
    claims.email_verified = true;
    const success = await googleLogin(async cookie => {
      const bad = await fetch(url + '/api/auth/google/callback?state=wrong&code=fake', {
        headers: { Cookie: cookie }, redirect: 'manual'
      });
      assert.equal(bad.headers.get('location'), '/login?google=failed');
    });
    assert.equal(success.headers.get('location'), '/events');
    const sessionCookie = success.headers.getSetCookie()[0].split(';')[0];
    const myEvents = await fetch(url + '/api/events?scope=mine', { headers: { Cookie: sessionCookie } });
    assert.ok((await myEvents.json()).some(item => item.registration_id === registration.id));
    assert.equal((await pool.query('SELECT id FROM users WHERE google_subject=$1', [suffix])).rows[0].id, owner);
    claims = { sub: suffix, email: 'changed@example.test', email_verified: false };
    assert.equal((await googleLogin()).headers.get('location'), '/events');
    claims = { sub: suffix + '-new', email: ownerEmail, email_verified: true };
    assert.equal((await googleLogin()).headers.get('location'), '/login?google=failed');
    claims.email = newEmail;
    assert.equal((await googleLogin()).headers.get('location'), '/events');
    assert.equal((await pool.query('SELECT role FROM users WHERE email=$1', [newEmail])).rows[0].role, 'member');
    assert.equal(await authenticateUser(newEmail, 'any-value', pool), null);
    assert.equal((await googleLogin(null, 'error')).headers.get('location'), '/login?google=failed');

    const { attempt } = beginGoogleSignIn(fakeGoogle);
    const finish = input => finishGoogleSignIn(pool, fakeGoogle, attempt, input);
    assert.equal(await finishGoogleSignIn(pool, fakeGoogle, null, {}), null);
    assert.equal(await finishGoogleSignIn(pool, fakeGoogle, { ...attempt, expiresAt: 0 }, {}), null);
    assert.equal(await finish({ state: 'wrong', code: 'fake' }), null);
    assert.equal(await finish({ state: attempt.state, code: '' }), null);
    claims = { sub: '', email_verified: true };
    assert.equal(await finish({ state: attempt.state, code: 'fake' }), null);
    claims = { sub: 'other-fixture', email: 'bad-address', email_verified: true };
    assert.equal(await finish({ state: attempt.state, code: 'fake' }), null);

    claims = undefined;
    assert.equal(await finish({ state: attempt.state, code: 'fake' }), null);
    claims = { sub: 'race-fixture', email: newEmail, email_verified: true };
    const duplicateSubject = Object.assign(new Error('Unique violation'), { code: '23505', constraint: 'users_google_subject_key' });
    const readExisting = () => {
      let reads = 0;
      return {
        query: async sql => {
          if (sql.includes('INSERT')) throw duplicateSubject;
          return { rows: ++reads === 1 ? [] : [{ id: 123 }] };
        }
      };
    };
    assert.deepEqual(await finishGoogleSignIn(readExisting(), fakeGoogle, attempt, { state: attempt.state, code: 'fake' }), { id: 123 });
    for (const error of [new Error('Database unavailable'), Object.assign(new Error('Other constraint'), { code: '23505' })]) {
      const db = { query: async sql => {
        if (sql.includes('INSERT')) throw error;
        return { rows: [] };
      } };
      await assert.rejects(() => finishGoogleSignIn(db, fakeGoogle, attempt, { state: attempt.state, code: 'fake' }), error);
    }
    const racedAway = { query: async sql => {
      if (sql.includes('INSERT')) throw duplicateSubject;
      return { rows: [] };
    } };
    assert.equal(await finishGoogleSignIn(racedAway, fakeGoogle, attempt, { state: attempt.state, code: 'fake' }), null);

    const suggestion = id => fetch(url + '/api/organizer/suggestion', {
      method: 'POST',
      headers: { Cookie: `connect.sid=${tokenFor(id)}`, 'x-csrf-token': 'test-csrf', 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: 'A workshop about plants.' })
    });
    assert.equal((await suggestion(sidOther)).status, 403);
    assert.deepEqual(await (await suggestion(sid)).json(), { title: 'Workshop', summary: 'Learn together.' });
    modelOutput = { title: ' Workshop ', summary: 42 };
    assert.deepEqual(await (await suggestion(sid)).json(), { message: 'AI suggestions are unavailable. Please enter the title and summary manually.' });
    modelOutput = { title: ' ', summary: 42 };
    const fallback = { message: 'AI suggestions are unavailable. Please enter the title and summary manually.' };
    assert.deepEqual(await (await suggestion(sid)).json(), fallback);
    assert.deepEqual(await suggestEventText(pool, owner, null, 'Details'), fallback);
    assert.deepEqual(await suggestEventText(pool, owner, { suggest() { throw new Error('429'); } }, 'Details'), fallback);
    const timeoutClient = { suggest: (description, signal) => new Promise(resolve => {
      signal.addEventListener('abort', () => resolve(null));
    }) };
    assert.deepEqual(await suggestEventText(pool, owner, timeoutClient, 'Details', 5), fallback);
    assert.deepEqual(await suggestEventText(pool, owner, model, 'Details'), fallback);
    assert.deepEqual(await suggestEventText(pool, owner, { suggest: async () => null }, 'Details'), fallback);
    await assert.rejects(() => suggestEventText(pool, owner, model, ''), { name: 'InvalidEventError' });
    assert.equal((await pool.query('SELECT COUNT(*)::int AS count FROM events WHERE organizer_id=$1', [owner])).rows[0].count, 1);

    let responseText = '{"title":"T","summary":"S"}';
    const adapter = createEventModel({ apiKey: 'fake', fetchImpl: async (url, options) => {
      assert.ok(url.endsWith(':generateContent'));
      assert.equal(options.headers['x-goog-api-key'], 'fake');
      assert.deepEqual(JSON.parse(options.body).contents, [{ parts: [{ text: 'Details' }] }]);
      return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: responseText }] } }] });
    } });
    assert.deepEqual(await suggestEventText(pool, owner, adapter, 'Details'), { title: 'T', summary: 'S' });
    responseText = 'not JSON';
    assert.deepEqual(await suggestEventText(pool, owner, adapter, 'Details'), fallback);
    assert.equal(createEventModel({}), null);
    assert.deepEqual(JSON.parse(body(await call('cancel_registration', { registrationId: registration.id }, tokenFor(sid)))), { cancelled: true });
    await pool.query("UPDATE session SET expire = NOW() - INTERVAL '1 hour' WHERE sid=$1", [sid]);
    assert.equal(body(await call('upcoming_events', {}, tokenFor(sid))), 'Authentication required');
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    try {
      await pool.query('DELETE FROM session WHERE sid = ANY($1::text[])', [sessionIds]);
      await pool.query('DELETE FROM users WHERE email = ANY($1::text[])', [[ownerEmail, memberEmail, newEmail]]);
      await pool.query('DELETE FROM clubs WHERE name=$1', [suffix]);
    } finally {
      await pool.end();
    }
  }
});
