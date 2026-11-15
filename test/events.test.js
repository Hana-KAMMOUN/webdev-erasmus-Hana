const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const bcrypt = require('bcrypt');
const { createTestPool } = require('../src/data/db');
const { runMigrations } = require('../src/data/migrate');
const { createApp } = require('../src/app');

function extractCookie(res, name) {
  const setCookieHeaders = res.headers.getSetCookie();
  if (!setCookieHeaders) return null;
  for (const cookieStr of setCookieHeaders) {
    const parts = cookieStr.split(';');
    const mainPart = parts[0].trim();
    const [cookieName, ...valParts] = mainPart.split('=');
    if (cookieName.trim() === name) {
      return valParts.join('=').trim();
    }
  }
  return null;
}

async function loginMember(baseUrl, email, password) {
  const tokenRes = await fetch(`${baseUrl}/api/csrf-token`);
  const tokenData = await tokenRes.json();
  const cookie = extractCookie(tokenRes, 'connect.sid');

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-csrf-token': tokenData.csrfToken,
      'Cookie': `connect.sid=${cookie}`
    },
    body: JSON.stringify({ email, password })
  });
  assert.strictEqual(loginRes.status, 200);
  const sessionCookie = extractCookie(loginRes, 'connect.sid');

  const csrfRes = await fetch(`${baseUrl}/api/csrf-token`, {
    headers: { 'Cookie': `connect.sid=${sessionCookie}` }
  });
  assert.strictEqual(csrfRes.status, 200);
  const csrfData = await csrfRes.json();

  return { sessionCookie, csrfToken: csrfData.csrfToken };
}

async function expireSession(testPool, sessionCookie) {
  const unescaped = decodeURIComponent(sessionCookie);
  const sid = unescaped.startsWith('s:') ? unescaped.slice(2).split('.')[0] : unescaped.split('.')[0];
  const updateRes = await testPool.query(
    'UPDATE session SET expire = NOW() - INTERVAL \'1 hour\' WHERE sid = $1',
    [sid]
  );
  assert.strictEqual(updateRes.rowCount, 1);
}

test('Events integration tests: AC-1, AC-11, AC-12, AC-14', async (t) => {
  let testPool;
  let server;

  const cleanup = async () => {
    try {
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  };

  try {
    testPool = createTestPool();

    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    // Clean test tables (events, registrations, users, clubs)
    await testPool.query('DELETE FROM registrations');
    await testPool.query('DELETE FROM events');
    await testPool.query('DELETE FROM clubs');
    await testPool.query('DELETE FROM users');

    // Create test user
    const testEmail = 'member@club.test';
    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      [testEmail, passwordHash, 'member']
    );
    const userId = userRes.rows[0].id;

    // Create test organizer
    const organizerRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['organizer@club.test', passwordHash, 'organizer']
    );
    const organizerId = organizerRes.rows[0].id;

    // Create club
    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, description, seed_key) VALUES ($1, $2, $3) RETURNING id',
      ['Test Club', 'Test Club Description', 'club-test']
    );
    const clubId = clubRes.rows[0].id;

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-events-12345',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // 1. Unauthenticated request to GET /api/events returns 401 (AC-11)
    const resUnauth = await fetch(`${baseUrl}/api/events`);
    assert.strictEqual(resUnauth.status, 401);

    // Login user
    const tokenRes = await fetch(`${baseUrl}/api/csrf-token`);
    const tokenData = await tokenRes.json();
    const cookie = extractCookie(tokenRes, 'connect.sid');

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': tokenData.csrfToken,
        'Cookie': `connect.sid=${cookie}`
      },
      body: JSON.stringify({ email: testEmail, password: 'Password123!' })
    });
    assert.strictEqual(loginRes.status, 200);
    const sessionCookie = extractCookie(loginRes, 'connect.sid');

    // 2. Empty events list returns 200 and empty array
    const resEmpty = await fetch(`${baseUrl}/api/events`, {
      headers: { 'Cookie': `connect.sid=${sessionCookie}` }
    });
    assert.strictEqual(resEmpty.status, 200);
    const emptyJson = await resEmpty.json();
    assert.deepStrictEqual(emptyJson, []);

    // 3. Insert past event, future event 2, future event 1 (same time, different id), and check filtering and ordering (AC-1)
    await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, description, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, $4, NOW() - INTERVAL '1 day', $5, $6, $7)`,
      [clubId, organizerId, 'Past Event', 'Desc', 'Loc', 30, 'past-1']
    );

    const ev2Res = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, description, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '5 days', $5, $6, $7) RETURNING id`,
      [clubId, organizerId, 'Future Later', 'Desc', 'Loc 2', 20, 'future-2']
    );
    const ev2Id = ev2Res.rows[0].id;

    const ev1Res = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, description, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, $4, NOW() + INTERVAL '2 days', $5, $6, $7) RETURNING id`,
      [clubId, organizerId, 'Future Sooner', 'Desc', 'Loc 1', 25, 'future-1']
    );
    const ev1Id = ev1Res.rows[0].id;

    const resFuture = await fetch(`${baseUrl}/api/events`, {
      headers: { 'Cookie': `connect.sid=${sessionCookie}` }
    });
    assert.strictEqual(resFuture.status, 200);
    const events = await resFuture.json();
    assert.strictEqual(events.length, 2);
    // Ordered by start_time ASC: Future Sooner first, then Future Later
    assert.strictEqual(events[0].id, ev1Id);
    assert.strictEqual(events[1].id, ev2Id);
    assert.strictEqual(events[0].available_places, 25);

    // Add a registration to Future Sooner and check available places decreases
    await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2)',
      [userId, ev1Id]
    );

    const resReg = await fetch(`${baseUrl}/api/events`, {
      headers: { 'Cookie': `connect.sid=${sessionCookie}` }
    });
    const eventsReg = await resReg.json();
    assert.strictEqual(eventsReg[0].available_places, 24);

    // AC-17: a signed-in member registers through the API and uses one available place.
    await t.test('AC-17: registering through the API creates a registration and uses one place', async () => {
      const cookieHeader = `connect.sid=${sessionCookie}`;

      // Get a CSRF token for the authenticated session.
      const csrfRes = await fetch(`${baseUrl}/api/csrf-token`, {
        headers: { Cookie: cookieHeader }
      });
      assert.strictEqual(csrfRes.status, 200);
      const { csrfToken } = await csrfRes.json();
      assert.ok(csrfToken, 'Expected a CSRF token for the signed-in member');

      const signupRes = await fetch(`${baseUrl}/api/events/${ev2Id}/registrations`, {
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'x-csrf-token': csrfToken
        }
      });
      assert.strictEqual(signupRes.status, 201);

      const saved = await testPool.query(
        'SELECT user_id FROM registrations WHERE event_id = $1',
        [ev2Id]
      );
      assert.deepStrictEqual(saved.rows, [{ user_id: userId }]);

      const listRes = await fetch(`${baseUrl}/api/events`, {
        headers: { Cookie: cookieHeader }
      });
      assert.strictEqual(listRes.status, 200);
      const updatedEvents = await listRes.json();
      const registeredEvent = updatedEvents.find(event => event.id === ev2Id);
      assert.ok(registeredEvent, 'Expected the registered event in the upcoming list');
      assert.strictEqual(registeredEvent.available_places, 19);
    });

    // AC-20: a signed-in member cancels their own registration.
    await t.test('AC-20: cancelling your own registration releases the place and returns 204', async () => {
      const cookieHeader = `connect.sid=${sessionCookie}`;

      const regQuery = await testPool.query(
        'SELECT id FROM registrations WHERE user_id = $1 AND event_id = $2',
        [userId, ev2Id]
      );
      assert.strictEqual(regQuery.rows.length, 1);
      const registrationId = regQuery.rows[0].id;

      const csrfRes2 = await fetch(`${baseUrl}/api/csrf-token`, {
        headers: { Cookie: cookieHeader }
      });
      assert.strictEqual(csrfRes2.status, 200);
      const { csrfToken: csrfToken2 } = await csrfRes2.json();

      const cancelRes = await fetch(`${baseUrl}/api/registrations/${registrationId}`, {
        method: 'DELETE',
        headers: {
          Cookie: cookieHeader,
          'x-csrf-token': csrfToken2
        }
      });
      assert.strictEqual(cancelRes.status, 204);
      const cancelText = await cancelRes.text();
      assert.strictEqual(cancelText, '');

      const regCheck = await testPool.query(
        'SELECT id FROM registrations WHERE id = $1',
        [registrationId]
      );
      assert.strictEqual(regCheck.rows.length, 0);

      const listRes2 = await fetch(`${baseUrl}/api/events`, {
        headers: { Cookie: cookieHeader }
      });
      assert.strictEqual(listRes2.status, 200);
      const eventsAfterCancel = await listRes2.json();
      const eventAfterCancel = eventsAfterCancel.find(event => event.id === ev2Id);
      assert.ok(eventAfterCancel);
      assert.strictEqual(eventAfterCancel.available_places, 20);
    });

    // 4. Deleting one event directly from DB removes it from GET /api/events (AC-14)
    await testPool.query('DELETE FROM events WHERE id = $1', [ev2Id]);
    const resDeleted = await fetch(`${baseUrl}/api/events`, {
      headers: { 'Cookie': `connect.sid=${sessionCookie}` }
    });
    const eventsDeleted = await resDeleted.json();
    assert.strictEqual(eventsDeleted.length, 1);
    assert.strictEqual(eventsDeleted[0].id, ev1Id);

  } finally {
    await cleanup();
  }
});

test('AC-3: the service refuses a second member when a future event is full', async () => {
  let testPool;
  let userAId, userBId, organizerId, clubId, eventId;
  const cleanup = async () => {
    try {
      if (testPool) {
        if (eventId) {
          await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]).catch(() => {});
          await testPool.query('DELETE FROM events WHERE id = $1', [eventId]).catch(() => {});
        }
        if (clubId) {
          await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]).catch(() => {});
        }
        const userIds = [userAId, userBId, organizerId].filter(Boolean);
        if (userIds.length > 0) {
          await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]).catch(() => {});
        }
      }
    } finally {
      if (testPool) {
        await testPool.end().catch(() => {});
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userARes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac3_userA@club.test', passwordHash, 'member']
    );
    userAId = userARes.rows[0].id;

    const userBRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac3_userB@club.test', passwordHash, 'member']
    );
    userBId = userBRes.rows[0].id;

    const organizerRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac3_org@club.test', passwordHash, 'organizer']
    );
    organizerId = organizerRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name) VALUES ($1) RETURNING id',
      ['AC3 Test Club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5) RETURNING id`,
      [clubId, organizerId, 'Single Spot Event', 'Room A', 1]
    );
    eventId = eventRes.rows[0].id;

    // Member A takes the only spot directly
    await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2)',
      [userAId, eventId]
    );

    const { registerForEvent } = require('../src/services/events');

    // Member B attempts to register for the full event, expecting EventFullError
    await assert.rejects(
      async () => {
        await registerForEvent(testPool, userBId, eventId);
      },
      (err) => {
        return err && err.name === 'EventFullError';
      }
    );

    // Verify member B has no registration and member A still owns the only one
    const regCheckTotal = await testPool.query(
      'SELECT user_id FROM registrations WHERE event_id = $1',
      [eventId]
    );
    assert.strictEqual(regCheckTotal.rows.length, 1);
    assert.strictEqual(regCheckTotal.rows[0].user_id, userAId);

  } finally {
    await cleanup();
  }
});

test('AC-4, AC-19: the service refuses duplicate registration when a member is already registered', async () => {
  let testPool;
  let userAId, organizerId, clubId, eventId;
  const cleanup = async () => {
    try {
      if (testPool) {
        if (eventId) {
          await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]).catch(() => {});
          await testPool.query('DELETE FROM events WHERE id = $1', [eventId]).catch(() => {});
        }
        if (clubId) {
          await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]).catch(() => {});
        }
        const userIds = [userAId, organizerId].filter(Boolean);
        if (userIds.length > 0) {
          await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]).catch(() => {});
        }
      }
    } finally {
      if (testPool) {
        await testPool.end().catch(() => {});
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userARes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac4_userA@club.test', passwordHash, 'member']
    );
    userAId = userARes.rows[0].id;

    const organizerRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac4_org@club.test', passwordHash, 'organizer']
    );
    organizerId = organizerRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name) VALUES ($1) RETURNING id',
      ['AC4 Test Club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5) RETURNING id`,
      [clubId, organizerId, 'Duplicate Test Event', 'Room B', 2]
    );
    eventId = eventRes.rows[0].id;

    // Give member A one registration as fixture setup
    await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2)',
      [userAId, eventId]
    );

    const { registerForEvent } = require('../src/services/events');

    // Call registerForEvent for that same member and event. Expect a domain error named AlreadyRegisteredError
    await assert.rejects(
      async () => {
        await registerForEvent(testPool, userAId, eventId);
      },
      (err) => {
        return err && err.name === 'AlreadyRegisteredError';
      }
    );

    // Verify that exactly one registration remains and one place is still available
    const regCheck = await testPool.query(
      'SELECT user_id FROM registrations WHERE event_id = $1',
      [eventId]
    );
    assert.strictEqual(regCheck.rows.length, 1);
    assert.strictEqual(regCheck.rows[0].user_id, userAId);

    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    const availablePlaces = capacity - regCount;
    assert.strictEqual(availablePlaces, 1);

  } finally {
    await cleanup();
  }
});

test('AC-23: the service refuses registration when an event has already started', async () => {
  let testPool;
  let userId, organizerId, clubId, eventId;
  const cleanup = async () => {
    try {
      if (testPool) {
        if (eventId) {
          await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]).catch(() => {});
          await testPool.query('DELETE FROM events WHERE id = $1', [eventId]).catch(() => {});
        }
        if (clubId) {
          await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]).catch(() => {});
        }
        const userIds = [userId, organizerId].filter(Boolean);
        if (userIds.length > 0) {
          await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]).catch(() => {});
        }
      }
    } finally {
      if (testPool) {
        await testPool.end().catch(() => {});
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac23_user@club.test', passwordHash, 'member']
    );
    userId = userRes.rows[0].id;

    const organizerRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac23_org@club.test', passwordHash, 'organizer']
    );
    organizerId = organizerRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name) VALUES ($1) RETURNING id',
      ['AC23 Test Club']
    );
    clubId = clubRes.rows[0].id;

    // Create an event that started one minute ago according to PostgreSQL, with one available place and no registrations
    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity)
       VALUES ($1, $2, $3, NOW() - INTERVAL '1 minute', $4, $5) RETURNING id`,
      [clubId, organizerId, 'Started Event', 'Room C', 1]
    );
    eventId = eventRes.rows[0].id;

    const { registerForEvent } = require('../src/services/events');

    // Call registerForEvent and assert that it rejects with a domain error named RegistrationClosedError and exact message 'Registration is closed because this event has already started.'
    await assert.rejects(
      async () => {
        await registerForEvent(testPool, userId, eventId);
      },
      (err) => {
        return err && err.name === 'RegistrationClosedError' && err.message === 'Registration is closed because this event has already started.';
      }
    );

    // Verify that zero registrations were created and one place remains available
    const regCheck = await testPool.query(
      'SELECT user_id FROM registrations WHERE event_id = $1',
      [eventId]
    );
    assert.strictEqual(regCheck.rows.length, 0);

    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    const availablePlaces = capacity - regCount;
    assert.strictEqual(availablePlaces, 1);

  } finally {
    await cleanup();
  }
});

test('AC-2, AC-17: the service successfully registers a member for an available future event', async () => {
  let testPool;
  let userId, organizerId, clubId, eventId;
  const cleanup = async () => {
    try {
      if (testPool) {
        if (eventId) {
          await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]).catch(() => {});
          await testPool.query('DELETE FROM events WHERE id = $1', [eventId]).catch(() => {});
        }
        if (clubId) {
          await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]).catch(() => {});
        }
        const userIds = [userId, organizerId].filter(Boolean);
        if (userIds.length > 0) {
          await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]).catch(() => {});
        }
      }
    } finally {
      if (testPool) {
        await testPool.end().catch(() => {});
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac2_user@club.test', passwordHash, 'member']
    );
    userId = userRes.rows[0].id;

    const organizerRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac2_org@club.test', passwordHash, 'organizer']
    );
    organizerId = organizerRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name) VALUES ($1) RETURNING id',
      ['AC2 Test Club']
    );
    clubId = clubRes.rows[0].id;

    // Create a future event with capacity 1
    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5) RETURNING id`,
      [clubId, organizerId, 'Future Available Event', 'Room D', 1]
    );
    eventId = eventRes.rows[0].id;

    const { registerForEvent } = require('../src/services/events');

    // Call registerForEvent
    const registration = await registerForEvent(testPool, userId, eventId);
    assert.ok(registration);
    assert.strictEqual(registration.user_id, userId);
    assert.strictEqual(registration.event_id, eventId);

    // Verify that the returned registration ID, user ID, and event ID match the row visible through the pool after the call
    const dbRegRes = await testPool.query(
      'SELECT id, user_id, event_id FROM registrations WHERE id = $1',
      [registration.id]
    );
    assert.strictEqual(dbRegRes.rows.length, 1);
    assert.strictEqual(dbRegRes.rows[0].id, registration.id);
    assert.strictEqual(dbRegRes.rows[0].user_id, userId);
    assert.strictEqual(dbRegRes.rows[0].event_id, eventId);

    // Assert that exactly one registration exists and zero places remain
    const regCountRes = await testPool.query(
      'SELECT COUNT(*)::int AS count FROM registrations WHERE event_id = $1',
      [eventId]
    );
    assert.strictEqual(regCountRes.rows[0].count, 1);

    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    const availablePlaces = capacity - regCount;
    assert.strictEqual(availablePlaces, 0);

  } finally {
    await cleanup();
  }
});

test('AC-5, AC-20: cancelling your own registration releases exactly one place', async () => {
  let testPool;
  let userAId, userBId, organizerId, clubId, eventId;
  const cleanup = async () => {
    try {
      if (testPool) {
        if (eventId) {
          await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]).catch(() => {});
          await testPool.query('DELETE FROM events WHERE id = $1', [eventId]).catch(() => {});
        }
        if (clubId) {
          await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]).catch(() => {});
        }
        const userIds = [userAId, userBId, organizerId].filter(Boolean);
        if (userIds.length > 0) {
          await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]).catch(() => {});
        }
      }
    } finally {
      if (testPool) {
        await testPool.end().catch(() => {});
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userARes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac5_userA@club.test', passwordHash, 'member']
    );
    userAId = userARes.rows[0].id;

    const userBRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac5_userB@club.test', passwordHash, 'member']
    );
    userBId = userBRes.rows[0].id;

    const organizerRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac5_org@club.test', passwordHash, 'organizer']
    );
    organizerId = organizerRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name) VALUES ($1) RETURNING id',
      ['AC5 Test Club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5) RETURNING id`,
      [clubId, organizerId, 'Capacity Test Event', 'Room E', 2]
    );
    eventId = eventRes.rows[0].id;

    const regARes = await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING id',
      [userAId, eventId]
    );
    const regAId = regARes.rows[0].id;

    const regBRes = await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING id',
      [userBId, eventId]
    );
    const regBId = regBRes.rows[0].id;

    const { cancelRegistration } = require('../src/services/events');

    // Act: member A cancels their registration
    await cancelRegistration(testPool, userAId, regAId);

    // Assert: member A registration is gone
    const regAInDb = await testPool.query('SELECT * FROM registrations WHERE id = $1', [regAId]);
    assert.strictEqual(regAInDb.rows.length, 0);

    // Assert: member B registration still exists
    const regBInDb = await testPool.query('SELECT * FROM registrations WHERE id = $1', [regBId]);
    assert.strictEqual(regBInDb.rows.length, 1);

    // Assert: exactly one place is available
    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    const availablePlaces = capacity - regCount;
    assert.strictEqual(availablePlaces, 1);

  } finally {
    await cleanup();
  }
});

test('AC-21: a member cannot cancel another member\'s registration', async () => {
  let testPool;
  let userAId, userBId, organizerId, clubId, eventId;
  const cleanup = async () => {
    try {
      if (testPool) {
        if (eventId) {
          await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]).catch(() => {});
          await testPool.query('DELETE FROM events WHERE id = $1', [eventId]).catch(() => {});
        }
        if (clubId) {
          await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]).catch(() => {});
        }
        const userIds = [userAId, userBId, organizerId].filter(Boolean);
        if (userIds.length > 0) {
          await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]).catch(() => {});
        }
      }
    } finally {
      if (testPool) {
        await testPool.end().catch(() => {});
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userARes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac21_userA@club.test', passwordHash, 'member']
    );
    userAId = userARes.rows[0].id;

    const userBRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac21_userB@club.test', passwordHash, 'member']
    );
    userBId = userBRes.rows[0].id;

    const organizerRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac21_org@club.test', passwordHash, 'organizer']
    );
    organizerId = organizerRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name) VALUES ($1) RETURNING id',
      ['AC21 Test Club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5) RETURNING id`,
      [clubId, organizerId, 'One Spot Event', 'Room F', 1]
    );
    eventId = eventRes.rows[0].id;

    // Member B occupies the only spot
    const regBRes = await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING id',
      [userBId, eventId]
    );
    const regBId = regBRes.rows[0].id;

    const { cancelRegistration } = require('../src/services/events');

    // Act & Assert: Member A attempts to cancel Member B's registration
    await assert.rejects(
      async () => {
        await cancelRegistration(testPool, userAId, regBId);
      },
      (err) => {
        return err && err.name === 'RegistrationForbiddenError';
      }
    );

    // Verify Member B still owns the registration
    const regBInDb = await testPool.query('SELECT user_id FROM registrations WHERE id = $1', [regBId]);
    assert.strictEqual(regBInDb.rows.length, 1);
    assert.strictEqual(regBInDb.rows[0].user_id, userBId);

    // Verify zero places are available
    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    assert.strictEqual(capacity - regCount, 0);

  } finally {
    await cleanup();
  }
});

test('AC-25: cancelling the same registration twice releases only one place', async () => {
  let testPool;
  let userId, organizerId, clubId, eventId;
  const cleanup = async () => {
    try {
      if (testPool) {
        if (eventId) {
          await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]).catch(() => {});
          await testPool.query('DELETE FROM events WHERE id = $1', [eventId]).catch(() => {});
        }
        if (clubId) {
          await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]).catch(() => {});
        }
        const userIds = [userId, organizerId].filter(Boolean);
        if (userIds.length > 0) {
          await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]).catch(() => {});
        }
      }
    } finally {
      if (testPool) {
        await testPool.end().catch(() => {});
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac25_user@club.test', passwordHash, 'member']
    );
    userId = userRes.rows[0].id;

    const organizerRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['ac25_org@club.test', passwordHash, 'organizer']
    );
    organizerId = organizerRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name) VALUES ($1) RETURNING id',
      ['AC25 Test Club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5) RETURNING id`,
      [clubId, organizerId, 'Double Cancel Event', 'Room G', 1]
    );
    eventId = eventRes.rows[0].id;

    const regRes = await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING id',
      [userId, eventId]
    );
    const regId = regRes.rows[0].id;

    const { cancelRegistration } = require('../src/services/events');

    // First cancellation: success
    await cancelRegistration(testPool, userId, regId);

    // Second cancellation: expect RegistrationNotFoundError
    await assert.rejects(
      async () => {
        await cancelRegistration(testPool, userId, regId);
      },
      (err) => {
        return err && err.name === 'RegistrationNotFoundError' && err.message === 'Registration not found';
      }
    );

    // Verify event has zero registrations and exactly one available place
    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    assert.strictEqual(regCount, 0);
    assert.strictEqual(capacity - regCount, 1);

  } finally {
    await cleanup();
  }
});

test('AC-18: two members compete for the last available place', async () => {
  let testPool;
  let server;
  let userAId, userBId, organizerId, clubId, eventId;

  const cleanup = async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (testPool) {
      if (eventId) {
        await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]);
        await testPool.query('DELETE FROM events WHERE id = $1', [eventId]);
      }
      if (clubId) {
        await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]);
      }
      const userIds = [userAId, userBId, organizerId].filter(Boolean);
      if (userIds.length > 0) {
        await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]);
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userARes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['membera_ac18@club.test', passwordHash, 'member']
    );
    userAId = userARes.rows[0].id;

    const userBRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['memberb_ac18@club.test', passwordHash, 'member']
    );
    userBId = userBRes.rows[0].id;

    const orgRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['org_ac18@club.test', passwordHash, 'organizer']
    );
    organizerId = orgRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, seed_key) VALUES ($1, $2) RETURNING id',
      ['AC18 Club', 'ac18-club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'Last Place Event', 'Room 18', 1, 'ac18-event']
    );
    eventId = eventRes.rows[0].id;

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-ac18-12345',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const memberA = await loginMember(baseUrl, 'membera_ac18@club.test', 'Password123!');
    const memberB = await loginMember(baseUrl, 'memberb_ac18@club.test', 'Password123!');

    assert.ok(memberA.sessionCookie);
    assert.ok(memberB.sessionCookie);
    assert.notStrictEqual(memberA.sessionCookie, memberB.sessionCookie);

    const [resA, resB] = await Promise.all([
      fetch(`${baseUrl}/api/events/${eventId}/registrations`, {
        method: 'POST',
        headers: {
          'Cookie': `connect.sid=${memberA.sessionCookie}`,
          'x-csrf-token': memberA.csrfToken
        }
      }).then(async res => ({ member: 'A', userId: userAId, res, json: await res.json().catch(() => ({})) })),
      fetch(`${baseUrl}/api/events/${eventId}/registrations`, {
        method: 'POST',
        headers: {
          'Cookie': `connect.sid=${memberB.sessionCookie}`,
          'x-csrf-token': memberB.csrfToken
        }
      }).then(async res => ({ member: 'B', userId: userBId, res, json: await res.json().catch(() => ({})) }))
    ]);

    const statuses = [resA.res.status, resB.res.status].sort();
    assert.deepStrictEqual(statuses, [201, 409]);

    const conflictRes = resA.res.status === 409 ? resA : resB;
    const successRes = resA.res.status === 201 ? resA : resB;

    assert.deepStrictEqual(conflictRes.json, { error: 'This event is full' });

    const regCheck = await testPool.query(
      'SELECT user_id FROM registrations WHERE event_id = $1',
      [eventId]
    );
    assert.strictEqual(regCheck.rows.length, 1);
    assert.strictEqual(regCheck.rows[0].user_id, successRes.userId);

    const eventsRes = await fetch(`${baseUrl}/api/events`, {
      headers: { 'Cookie': `connect.sid=${memberA.sessionCookie}` }
    });
    assert.strictEqual(eventsRes.status, 200);
    const eventsList = await eventsRes.json();
    const targetEvent = eventsList.find(e => e.id === eventId);
    assert.ok(targetEvent);
    assert.strictEqual(targetEvent.available_places, 0);

  } finally {
    try {
      await cleanup();
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  }
});

test('AC-21 HTTP: a member cannot cancel another member\'s registration', async () => {
  let testPool;
  let server;
  let userAId, userBId, organizerId, clubId, eventId, regId;

  const cleanup = async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (testPool) {
      if (eventId) {
        await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]);
        await testPool.query('DELETE FROM events WHERE id = $1', [eventId]);
      }
      if (clubId) {
        await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]);
      }
      const userIds = [userAId, userBId, organizerId].filter(Boolean);
      if (userIds.length > 0) {
        await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]);
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userARes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['membera_ac21@club.test', passwordHash, 'member']
    );
    userAId = userARes.rows[0].id;

    const userBRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['memberb_ac21@club.test', passwordHash, 'member']
    );
    userBId = userBRes.rows[0].id;

    const orgRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['org_ac21@club.test', passwordHash, 'organizer']
    );
    organizerId = orgRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, seed_key) VALUES ($1, $2) RETURNING id',
      ['AC21 Club', 'ac21-club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'Member B Event', 'Room 21', 1, 'ac21-event']
    );
    eventId = eventRes.rows[0].id;

    const regRes = await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING id',
      [userBId, eventId]
    );
    regId = regRes.rows[0].id;

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-ac21-12345',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const memberA = await loginMember(baseUrl, 'membera_ac21@club.test', 'Password123!');

    const delRes = await fetch(`${baseUrl}/api/registrations/${regId}`, {
      method: 'DELETE',
      headers: {
        'Cookie': `connect.sid=${memberA.sessionCookie}`,
        'x-csrf-token': memberA.csrfToken
      }
    });
    assert.strictEqual(delRes.status, 403);
    const delJson = await delRes.json();
    assert.deepStrictEqual(delJson, { error: 'You cannot cancel another member\'s registration' });

    const checkReg = await testPool.query(
      'SELECT user_id FROM registrations WHERE id = $1',
      [regId]
    );
    assert.strictEqual(checkReg.rows.length, 1);
    assert.strictEqual(checkReg.rows[0].user_id, userBId);

    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    assert.strictEqual(capacity - regCount, 0);

  } finally {
    try {
      await cleanup();
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  }
});

test('AC-25 HTTP: repeating an owner cancellation returns 404', async () => {
  let testPool;
  let server;
  let userId, organizerId, clubId, eventId, regId;

  const cleanup = async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (testPool) {
      if (eventId) {
        await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]);
        await testPool.query('DELETE FROM events WHERE id = $1', [eventId]);
      }
      if (clubId) {
        await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]);
      }
      if (userId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [userId]);
      }
      if (organizerId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [organizerId]);
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['member_ac25@club.test', passwordHash, 'member']
    );
    userId = userRes.rows[0].id;

    const orgRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['org_ac25@club.test', passwordHash, 'organizer']
    );
    organizerId = orgRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, seed_key) VALUES ($1, $2) RETURNING id',
      ['AC25 Club', 'ac25-club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'Double Delete Event', 'Room 25', 1, 'ac25-event']
    );
    eventId = eventRes.rows[0].id;

    const regRes = await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING id',
      [userId, eventId]
    );
    regId = regRes.rows[0].id;

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-ac25-12345',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const member = await loginMember(baseUrl, 'member_ac25@club.test', 'Password123!');

    const del1Res = await fetch(`${baseUrl}/api/registrations/${regId}`, {
      method: 'DELETE',
      headers: {
        'Cookie': `connect.sid=${member.sessionCookie}`,
        'x-csrf-token': member.csrfToken
      }
    });
    assert.strictEqual(del1Res.status, 204);
    const del1Text = await del1Res.text();
    assert.strictEqual(del1Text, '');

    const del2Res = await fetch(`${baseUrl}/api/registrations/${regId}`, {
      method: 'DELETE',
      headers: {
        'Cookie': `connect.sid=${member.sessionCookie}`,
        'x-csrf-token': member.csrfToken
      }
    });
    assert.strictEqual(del2Res.status, 404);
    const del2Json = await del2Res.json();
    assert.deepStrictEqual(del2Json, { error: 'Registration not found' });

    const regCheck = await testPool.query(
      'SELECT id FROM registrations WHERE event_id = $1',
      [eventId]
    );
    assert.strictEqual(regCheck.rows.length, 0);

    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    assert.strictEqual(regCount, 0);
    assert.strictEqual(capacity - regCount, 1);

  } finally {
    try {
      await cleanup();
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  }
});

test('AC-21 HTTP security: POST /api/events/:eventId/registrations authentication and CSRF', async () => {
  let testPool;
  let server;
  let userId, organizerId, clubId, eventId;

  const cleanup = async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (testPool) {
      if (eventId) {
        await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]);
        await testPool.query('DELETE FROM events WHERE id = $1', [eventId]);
      }
      if (clubId) {
        await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]);
      }
      if (userId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [userId]);
      }
      if (organizerId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [organizerId]);
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['member_post_sec@club.test', passwordHash, 'member']
    );
    userId = userRes.rows[0].id;

    const orgRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['org_post_sec@club.test', passwordHash, 'organizer']
    );
    organizerId = orgRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, seed_key) VALUES ($1, $2) RETURNING id',
      ['Security POST Club', 'sec-post-club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'Security POST Event', 'Room A', 10, 'sec-post-event']
    );
    eventId = eventRes.rows[0].id;

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-post-sec',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // Case 1: No session cookie and no CSRF token
    const resNoAuth = await fetch(`${baseUrl}/api/events/${eventId}/registrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
    assert.strictEqual(resNoAuth.status, 401);
    assert.deepStrictEqual(await resNoAuth.json(), { error: 'Authentication required' });

    // Case 2: Previously valid session cookie whose session has expired in the test session store
    const memberForExpiry = await loginMember(baseUrl, 'member_post_sec@club.test', 'Password123!');
    await expireSession(testPool, memberForExpiry.sessionCookie);

    const resExpired = await fetch(`${baseUrl}/api/events/${eventId}/registrations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': `connect.sid=${memberForExpiry.sessionCookie}`
      }
    });
    assert.strictEqual(resExpired.status, 401);
    assert.deepStrictEqual(await resExpired.json(), { error: 'Authentication required' });

    // Case 3: Valid session with an invalid CSRF token
    const memberValid = await loginMember(baseUrl, 'member_post_sec@club.test', 'Password123!');
    const resInvalidCsrf = await fetch(`${baseUrl}/api/events/${eventId}/registrations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': `connect.sid=${memberValid.sessionCookie}`,
        'x-csrf-token': 'invalid-csrf-token-123'
      }
    });
    assert.strictEqual(resInvalidCsrf.status, 403);
    assert.deepStrictEqual(await resInvalidCsrf.json(), { error: 'Invalid or missing CSRF token' });

    // Verify that the POST event still has no registrations
    const regCheck = await testPool.query(
      'SELECT count(*) FROM registrations WHERE event_id = $1',
      [eventId]
    );
    assert.strictEqual(Number(regCheck.rows[0].count), 0);

  } finally {
    try {
      await cleanup();
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  }
});

test('AC-21 HTTP security: DELETE /api/registrations/:registrationId authentication and CSRF', async () => {
  let testPool;
  let server;
  let userId, organizerId, clubId, eventId, regId;

  const cleanup = async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (testPool) {
      if (eventId) {
        await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]);
        await testPool.query('DELETE FROM events WHERE id = $1', [eventId]);
      }
      if (clubId) {
        await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]);
      }
      if (userId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [userId]);
      }
      if (organizerId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [organizerId]);
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['member_del_sec@club.test', passwordHash, 'member']
    );
    userId = userRes.rows[0].id;

    const orgRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['org_del_sec@club.test', passwordHash, 'organizer']
    );
    organizerId = orgRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, seed_key) VALUES ($1, $2) RETURNING id',
      ['Security DELETE Club', 'sec-del-club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'Security DELETE Event', 'Room B', 10, 'sec-del-event']
    );
    eventId = eventRes.rows[0].id;

    const regRes = await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING id',
      [userId, eventId]
    );
    regId = regRes.rows[0].id;

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-del-sec',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    // Case 1: No session cookie and no CSRF token
    const resNoAuth = await fetch(`${baseUrl}/api/registrations/${regId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' }
    });
    assert.strictEqual(resNoAuth.status, 401);
    assert.deepStrictEqual(await resNoAuth.json(), { error: 'Authentication required' });

    // Case 2: Previously valid session cookie whose session has expired in the test session store
    const memberForExpiry = await loginMember(baseUrl, 'member_del_sec@club.test', 'Password123!');
    await expireSession(testPool, memberForExpiry.sessionCookie);

    const resExpired = await fetch(`${baseUrl}/api/registrations/${regId}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': `connect.sid=${memberForExpiry.sessionCookie}`
      }
    });
    assert.strictEqual(resExpired.status, 401);
    assert.deepStrictEqual(await resExpired.json(), { error: 'Authentication required' });

    // Case 3: Valid session with an invalid CSRF token
    const memberValid = await loginMember(baseUrl, 'member_del_sec@club.test', 'Password123!');
    const resInvalidCsrf = await fetch(`${baseUrl}/api/registrations/${regId}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': `connect.sid=${memberValid.sessionCookie}`,
        'x-csrf-token': 'invalid-csrf-token-123'
      }
    });
    assert.strictEqual(resInvalidCsrf.status, 403);
    assert.deepStrictEqual(await resInvalidCsrf.json(), { error: 'Invalid or missing CSRF token' });

    // Verify that the original DELETE registration still belongs to the member
    const checkReg = await testPool.query(
      'SELECT user_id FROM registrations WHERE id = $1',
      [regId]
    );
    assert.strictEqual(checkReg.rows.length, 1);
    assert.strictEqual(checkReg.rows[0].user_id, userId);

  } finally {
    try {
      await cleanup();
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  }
});

test('AC-19 HTTP: duplicate registration for the same member returns 409', async () => {
  let testPool;
  let server;
  let userId, organizerId, clubId, eventId;

  const cleanup = async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (testPool) {
      if (eventId) {
        await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]);
        await testPool.query('DELETE FROM events WHERE id = $1', [eventId]);
      }
      if (clubId) {
        await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]);
      }
      if (userId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [userId]);
      }
      if (organizerId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [organizerId]);
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['member_ac19_http@club.test', passwordHash, 'member']
    );
    userId = userRes.rows[0].id;

    const orgRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['org_ac19_http@club.test', passwordHash, 'organizer']
    );
    organizerId = orgRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, seed_key) VALUES ($1, $2) RETURNING id',
      ['AC19 HTTP Club', 'ac19-http-club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'AC19 HTTP Event', 'Room 19', 2, 'ac19-http-event']
    );
    eventId = eventRes.rows[0].id;

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-ac19-http',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const member = await loginMember(baseUrl, 'member_ac19_http@club.test', 'Password123!');

    // First registration attempt
    const res1 = await fetch(`${baseUrl}/api/events/${eventId}/registrations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': `connect.sid=${member.sessionCookie}`,
        'x-csrf-token': member.csrfToken
      }
    });
    assert.strictEqual(res1.status, 201);

    // Second registration attempt (duplicate)
    const res2 = await fetch(`${baseUrl}/api/events/${eventId}/registrations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': `connect.sid=${member.sessionCookie}`,
        'x-csrf-token': member.csrfToken
      }
    });
    assert.strictEqual(res2.status, 409);
    assert.deepStrictEqual(await res2.json(), { error: 'You are already registered' });

    // Verify database: exactly one registration exists, belongs to member, leaves one place available
    const regCheck = await testPool.query(
      'SELECT user_id FROM registrations WHERE event_id = $1',
      [eventId]
    );
    assert.strictEqual(regCheck.rows.length, 1);
    assert.strictEqual(regCheck.rows[0].user_id, userId);

    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    assert.strictEqual(capacity - regCount, 1);

  } finally {
    try {
      await cleanup();
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  }
});

test('AC-23 HTTP: registering for an event that has already started returns 409', async () => {
  let testPool;
  let server;
  let userId, organizerId, clubId, eventId;

  const cleanup = async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (testPool) {
      if (eventId) {
        await testPool.query('DELETE FROM registrations WHERE event_id = $1', [eventId]);
        await testPool.query('DELETE FROM events WHERE id = $1', [eventId]);
      }
      if (clubId) {
        await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]);
      }
      if (userId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [userId]);
      }
      if (organizerId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [organizerId]);
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['member_ac23_http@club.test', passwordHash, 'member']
    );
    userId = userRes.rows[0].id;

    const orgRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['org_ac23_http@club.test', passwordHash, 'organizer']
    );
    organizerId = orgRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, seed_key) VALUES ($1, $2) RETURNING id',
      ['AC23 HTTP Club', 'ac23-http-club']
    );
    clubId = clubRes.rows[0].id;

    const eventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() - INTERVAL '1 minute', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'AC23 HTTP Event', 'Room 23', 1, 'ac23-http-event']
    );
    eventId = eventRes.rows[0].id;

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-ac23-http',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const member = await loginMember(baseUrl, 'member_ac23_http@club.test', 'Password123!');

    const res = await fetch(`${baseUrl}/api/events/${eventId}/registrations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': `connect.sid=${member.sessionCookie}`,
        'x-csrf-token': member.csrfToken
      }
    });
    assert.strictEqual(res.status, 409);
    assert.deepStrictEqual(await res.json(), { error: 'Registration is closed because this event has already started.' });

    // Verify database: zero registrations exist and one place remains available
    const regCheck = await testPool.query(
      'SELECT count(*) FROM registrations WHERE event_id = $1',
      [eventId]
    );
    assert.strictEqual(Number(regCheck.rows[0].count), 0);

    const eventCheck = await testPool.query(
      'SELECT capacity, (SELECT count(*) FROM registrations WHERE event_id = events.id) as reg_count FROM events WHERE id = $1',
      [eventId]
    );
    const capacity = eventCheck.rows[0].capacity;
    const regCount = parseInt(eventCheck.rows[0].reg_count, 10);
    assert.strictEqual(capacity - regCount, 1);

  } finally {
    try {
      await cleanup();
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  }
});

test('AC-24 HTTP: registering for a non-existent event returns 404', async () => {
  let testPool;
  let server;
  let userId, organizerId, clubId, absentEventId;

  const cleanup = async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (testPool) {
      if (clubId) {
        await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]);
      }
      if (userId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [userId]);
      }
      if (organizerId) {
        await testPool.query('DELETE FROM users WHERE id = $1', [organizerId]);
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['member_ac24_http@club.test', passwordHash, 'member']
    );
    userId = userRes.rows[0].id;

    const orgRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['org_ac24_http@club.test', passwordHash, 'organizer']
    );
    organizerId = orgRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, seed_key) VALUES ($1, $2) RETURNING id',
      ['AC24 HTTP Club', 'ac24-http-club']
    );
    clubId = clubRes.rows[0].id;

    // Create and delete a fixture event to obtain a valid positive absent event ID
    const tempEventRes = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'Temp Absent Event', 'Room 24', 1, 'ac24-temp-event']
    );
    absentEventId = tempEventRes.rows[0].id;
    await testPool.query('DELETE FROM events WHERE id = $1', [absentEventId]);

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-ac24-http',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const member = await loginMember(baseUrl, 'member_ac24_http@club.test', 'Password123!');

    const res = await fetch(`${baseUrl}/api/events/${absentEventId}/registrations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': `connect.sid=${member.sessionCookie}`,
        'x-csrf-token': member.csrfToken
      }
    });
    assert.strictEqual(res.status, 404);
    assert.deepStrictEqual(await res.json(), { error: 'Event not found' });

    // Verify that no registration was created for that ID
    const regCheck = await testPool.query(
      'SELECT count(*) FROM registrations WHERE event_id = $1',
      [absentEventId]
    );
    assert.strictEqual(Number(regCheck.rows[0].count), 0);

  } finally {
    try {
      await cleanup();
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  }
});

test('AC-22 HTTP: scope=mine returns only the signed-in member\'s registrations', async () => {
  let testPool;
  let server;
  let userAId, userBId, organizerId, clubId, event1Id, event2Id, reg1Id, reg2Id;

  const cleanup = async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (testPool) {
      if (reg1Id || reg2Id) {
        await testPool.query('DELETE FROM registrations WHERE id = ANY($1::int[])', [[reg1Id, reg2Id].filter(Boolean)]);
      }
      if (event1Id || event2Id) {
        await testPool.query('DELETE FROM events WHERE id = ANY($1::int[])', [[event1Id, event2Id].filter(Boolean)]);
      }
      if (clubId) {
        await testPool.query('DELETE FROM clubs WHERE id = $1', [clubId]);
      }
      const userIds = [userAId, userBId, organizerId].filter(Boolean);
      if (userIds.length > 0) {
        await testPool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]);
      }
    }
  };

  try {
    testPool = createTestPool();
    const dbRes = await testPool.query('SELECT current_database()');
    assert.strictEqual(dbRes.rows[0].current_database, 'clubevents_test');

    await runMigrations(testPool);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    const userARes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['membera_ac22@club.test', passwordHash, 'member']
    );
    userAId = userARes.rows[0].id;

    const userBRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['memberb_ac22@club.test', passwordHash, 'member']
    );
    userBId = userBRes.rows[0].id;

    const orgRes = await testPool.query(
      'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3) RETURNING id',
      ['org_ac22@club.test', passwordHash, 'organizer']
    );
    organizerId = orgRes.rows[0].id;

    const clubRes = await testPool.query(
      'INSERT INTO clubs (name, seed_key) VALUES ($1, $2) RETURNING id',
      ['AC22 Club', 'ac22-club']
    );
    clubId = clubRes.rows[0].id;

    const event1Res = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() + INTERVAL '1 day', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'Event A', 'Room A', 10, 'ac22-event-1']
    );
    event1Id = event1Res.rows[0].id;

    const event2Res = await testPool.query(
      `INSERT INTO events (club_id, organizer_id, title, start_time, location, capacity, seed_key)
       VALUES ($1, $2, $3, NOW() + INTERVAL '2 days', $4, $5, $6) RETURNING id`,
      [clubId, organizerId, 'Event B', 'Room B', 10, 'ac22-event-2']
    );
    event2Id = event2Res.rows[0].id;

    const reg1Res = await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING id',
      [userAId, event1Id]
    );
    reg1Id = reg1Res.rows[0].id;

    const reg2Res = await testPool.query(
      'INSERT INTO registrations (user_id, event_id) VALUES ($1, $2) RETURNING id',
      [userBId, event2Id]
    );
    reg2Id = reg2Res.rows[0].id;

    const app = createApp({
      pool: testPool,
      secret: 'test-session-secret-ac22',
      secureCookies: false,
      trustProxy: false
    });

    server = http.createServer(app);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, resolve);
    });

    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const memberA = await loginMember(baseUrl, 'membera_ac22@club.test', 'Password123!');
    const memberB = await loginMember(baseUrl, 'memberb_ac22@club.test', 'Password123!');

    // Call GET /api/events?scope=mine as A
    const resA = await fetch(`${baseUrl}/api/events?scope=mine`, {
      headers: { 'Cookie': `connect.sid=${memberA.sessionCookie}` }
    });
    assert.strictEqual(resA.status, 200);
    const dataA = await resA.json();
    assert.strictEqual(dataA.length, 1);
    assert.strictEqual(dataA[0].id, event1Id);
    assert.strictEqual(dataA[0].registration_id, reg1Id);

    // Call GET /api/events?scope=mine as B
    const resB = await fetch(`${baseUrl}/api/events?scope=mine`, {
      headers: { 'Cookie': `connect.sid=${memberB.sessionCookie}` }
    });
    assert.strictEqual(resB.status, 200);
    const dataB = await resB.json();
    assert.strictEqual(dataB.length, 1);
    assert.strictEqual(dataB[0].id, event2Id);
    assert.strictEqual(dataB[0].registration_id, reg2Id);

    // Call GET /api/events?scope=mine without a cookie -> 401
    const resNoAuth = await fetch(`${baseUrl}/api/events?scope=mine`);
    assert.strictEqual(resNoAuth.status, 401);
    assert.deepStrictEqual(await resNoAuth.json(), { error: 'Authentication required' });

  } finally {
    try {
      await cleanup();
    } finally {
      if (testPool) {
        await testPool.end();
      }
    }
  }
});
