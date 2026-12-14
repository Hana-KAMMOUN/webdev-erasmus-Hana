const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const session = require('express-session');
const bcrypt = require('bcrypt');
const { createTestPool } = require('../src/data/db');
const { runMigrations } = require('../src/data/migrate');
const { createApp } = require('../src/app');
const { registerForEvent } = require('../src/services/events');
const organizer = require('../src/services/organizer');

test('AC-6 and AC-7: organizer creation, ownership, attendees and capacity through service and HTTP', async () => {
  const pool = createTestPool();
  const users = [];
  let server;
  let createdClubId;
  try {
    await runMigrations(pool);
    const club = await pool.query("INSERT INTO clubs (name, seed_key) VALUES ('Campus Club', 'club-main') ON CONFLICT (seed_key) DO NOTHING RETURNING id");
    createdClubId = club.rows[0]?.id;
    const hash = await bcrypt.hash(randomUUID(), 4);
    for (const role of ['organizer', 'organizer', 'member']) {
      const result = await pool.query(
        'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id, role',
        [`${randomUUID()}@example.test`, hash, role]
      );
      users.push(result.rows[0]);
    }
    const [owner, other, member] = users;
    const details = {
      title: 'Workshop', description: 'A practical workshop', location: 'Room B',
      start_time: new Date(Date.now() + 86400000).toISOString(), capacity: 2
    };
    await assert.rejects(() => organizer.createEvent(pool, member.id, details), { name: 'OrganizerForbiddenError' });
    for (const invalid of [undefined, { ...details, title: 'a'.repeat(256) }, { ...details, location: null }, { ...details, location: 'x'.repeat(256) },
      { ...details, start_time: 'invalid' }, { ...details, start_time: '2000-01-01' }, { ...details, capacity: '2' },
      { ...details, capacity: 0 }, { ...details, capacity: 2147483648 }, { ...details, description: null },
      { ...details, start_time: 42 }, { ...details, title: ' ', location: '' }]) {
      await assert.rejects(() => organizer.createEvent(pool, owner.id, invalid), { name: 'InvalidEventError' });
    }
    await assert.rejects(() => organizer.listEvents(pool, 0), { name: 'OrganizerForbiddenError' });
    await assert.rejects(() => organizer.listAttendees(pool, owner.id, -1), { name: 'EventNotFoundError' });
    const unconfigured = { query: async sql => ({ rows: sql.includes('FROM users') ? [owner] : [] }) };
    await assert.rejects(() => organizer.createEvent(unconfigured, owner.id, { ...details, description: undefined }), { name: 'ClubUnavailableError' });
    const primaryError = new Error('write failed');
    const rollbackError = new Error('rollback failed');
    const brokenDb = {
      query: unconfigured.query,
      connect: async () => ({
        query: async sql => {
          if (sql === 'ROLLBACK') throw rollbackError;
          throw primaryError;
        },
        release: error => assert.equal(error, rollbackError)
      })
    };
    await assert.rejects(() => organizer.editEvent(brokenDb, owner.id, 1, details), primaryError);
    const event = await organizer.createEvent(pool, owner.id, details);
    await registerForEvent(pool, member.id, event.id);
    await registerForEvent(pool, other.id, event.id);
    await assert.rejects(() => organizer.editEvent(pool, owner.id, event.id, { ...details, capacity: 1 }), { name: 'EventCapacityError' });

    const store = new session.MemoryStore();
    const secret = 'organizer integration test secret';
    const app = createApp({ pool, sessionStore: store, secret });
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    async function request(path, method = 'GET', user, body) {
      const headers = { 'Content-Type': 'application/json' };
      if (user) {
        const sid = randomUUID();
        const signature = require('node:crypto').createHmac('sha256', secret).update(sid).digest('base64').replace(/=+$/, '');
        headers.Cookie = `connect.sid=${encodeURIComponent(`s:${sid}.${signature}`)}`;
        headers['x-csrf-token'] = 'fixture-token';
        await new Promise(resolve => store.set(sid, { cookie: {}, userId: user.id, role: user.role, csrfToken: 'fixture-token' }, resolve));
      }
      return fetch(url + path, { method, headers, body: body && JSON.stringify(body) });
    }
    const path = '/api/organizer/events';
    assert.equal((await request(path, 'POST', undefined, details)).status, 401);
    assert.equal((await request(path, 'POST', member, details)).status, 403);
    assert.equal((await request(path, 'POST', owner, { ...details, location: ' ' })).status, 422);
    const created = await request(path, 'POST', owner, details);
    assert.equal(created.status, 201);
    const createdEvent = await created.json();
    const list = await request(path, 'GET', owner);
    assert.deepEqual((await list.json()).map(item => item.id).sort(), [event.id, createdEvent.id].sort());
    assert.equal((await request('/organizer', 'GET', owner)).status, 200);
    assert.equal((await request('/organizer', 'GET', member)).status, 403);
    for (const page of ['/events', '/my-registrations']) {
      const organizerPage = await request(page, 'GET', { ...owner, role: 'member' });
      assert.equal(organizerPage.status, 200);
      assert.equal(organizerPage.headers.get('cache-control'), 'no-store');
      assert.match(await organizerPage.text(), /href="\/organizer">Organizer<\/a>/);

      const memberPage = await request(page, 'GET', { ...member, role: 'organizer' });
      assert.equal(memberPage.status, 200);
      assert.doesNotMatch(await memberPage.text(), /href="\/organizer"/);
    }
    assert.equal((await request(`${path}/${event.id}`, 'PATCH', other, details)).status, 403);
    assert.equal((await request(`${path}/${event.id}/attendees`, 'GET', other)).status, 403);
    assert.equal((await request(`${path}/${event.id}`, 'PATCH', owner, { ...details, capacity: 1 })).status, 409);
    const attendees = await request(`${path}/${event.id}/attendees`, 'GET', owner);
    assert.equal(attendees.status, 200);
    assert.deepEqual((await attendees.json()).map(item => item.id).sort(), [member.id, other.id].sort());
    const edited = await request(`${path}/${event.id}`, 'PATCH', owner, { ...details, title: 'Updated', capacity: 3 });
    assert.equal(edited.status, 200);
    assert.equal((await edited.json()).title, 'Updated');
    const saved = await pool.query('SELECT organizer_id, title, capacity FROM events WHERE organizer_id = ANY($1::int[]) ORDER BY id', [users.map(user => user.id)]);
    assert.deepEqual(saved.rows, [
      { organizer_id: owner.id, title: 'Updated', capacity: 3 },
      { organizer_id: owner.id, title: 'Workshop', capacity: 2 }
    ]);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    try {
      await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [users.map(user => user.id)]);
      if (createdClubId) await pool.query('DELETE FROM clubs WHERE id = $1', [createdClubId]);
    } finally {
      await pool.end();
    }
  }
});
