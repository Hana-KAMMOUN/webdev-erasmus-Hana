const test = require('node:test');
const assert = require('node:assert');
const { validatePostgresUrl, createTestPool } = require('../src/data/db');
const { findUserById, findUserByEmail } = require('../src/data/users');
const { runMigrations } = require('../src/data/migrate');

test('validatePostgresUrl unit tests: URL validation and security checks', () => {
  const expectedError = { message: 'Database connection configuration is missing or invalid.' };

  // 1. Invalid protocol
  assert.throws(() => {
    validatePostgresUrl('http://localhost/clubevents_test', 'clubevents_test');
  }, expectedError);

  // 2. Wrong database name
  assert.throws(() => {
    validatePostgresUrl('postgres://localhost/wrongdb', 'clubevents_test');
  }, expectedError);

  // 3. Malformed percent encoding
  assert.throws(() => {
    validatePostgresUrl('postgres://localhost/club%ZZevents_test', 'clubevents_test');
  }, expectedError);

  // 4. Forbidden query parameter: database
  assert.throws(() => {
    validatePostgresUrl('postgres://localhost/clubevents_test?database=other', 'clubevents_test');
  }, expectedError);

  // 5. Forbidden query parameter: dbname
  assert.throws(() => {
    validatePostgresUrl('postgres://localhost/clubevents_test?dbname=other', 'clubevents_test');
  }, expectedError);
});

test('User data access unit tests with numeric IDs and fake pool', async () => {
  const mockPool = {
    query: async (text, params) => {
      if (text.includes('WHERE id = $1')) {
        const id = params[0];
        if (id === 1) {
          return { rows: [{ id: 1, email: 'user@club.test', role: 'member', created_at: new Date() }] };
        }
        return { rows: [] };
      }
      if (text.includes('WHERE email = $1')) {
        const email = params[0];
        if (email === 'user@club.test') {
          return { rows: [{ id: 1, email: 'user@club.test', password_hash: 'hash', role: 'member', created_at: new Date() }] };
        }
        return { rows: [] };
      }
      return { rows: [] };
    }
  };

  // findUserById: matching numeric ID
  const user1 = await findUserById(1, mockPool);
  assert.ok(user1);
  assert.strictEqual(user1.id, 2);
  assert.strictEqual(user1.email, 'user@club.test');

  // findUserById: missing numeric ID returns null
  const userMissing = await findUserById(999, mockPool);
  assert.strictEqual(userMissing, null);

  // findUserByEmail: matching email
  const userByEmail = await findUserByEmail('user@club.test', mockPool);
  assert.ok(userByEmail);
  assert.strictEqual(userByEmail.id, 1);

  // findUserByEmail: missing email returns null
  const userByEmailMissing = await findUserByEmail('missing@club.test', mockPool);
  assert.strictEqual(userByEmailMissing, null);
});

test('createTestPool throws when DATABASE_URL_TEST is missing', () => {
  const original = process.env.DATABASE_URL_TEST;
  const hasOriginal = Object.prototype.hasOwnProperty.call(process.env, 'DATABASE_URL_TEST');
  delete process.env.DATABASE_URL_TEST;
  try {
    assert.throws(() => createTestPool(), /Test database configuration.*missing/);
  } finally {
    if (hasOriginal) {
      process.env.DATABASE_URL_TEST = original;
    } else {
      delete process.env.DATABASE_URL_TEST;
    }
  }
});

test('createTestPool throws when DATABASE_URL has invalid db name', () => {
  const origTest = process.env.DATABASE_URL_TEST;
  const origDev = process.env.DATABASE_URL;
  process.env.DATABASE_URL_TEST = 'postgres://localhost/clubevents_test';
  process.env.DATABASE_URL = 'postgres://localhost/wrongdb';
  try {
    assert.throws(() => createTestPool(), { message: 'Database connection configuration is missing or invalid.' });
  } finally {
    if (origTest !== undefined) process.env.DATABASE_URL_TEST = origTest;
    else delete process.env.DATABASE_URL_TEST;
    if (origDev !== undefined) process.env.DATABASE_URL = origDev;
    else delete process.env.DATABASE_URL;
  }
});

test('runMigrations handles failure by rolling back, skipping commit, and releasing client', async () => {
  const queries = [];
  let failNext = false;
  let committed = false;
  let rolledBack = false;
  let released = false;
  let failedQueryIndex = -1;

  const mockClient = {
    query: async (text, params) => {
      const qText = typeof text === 'string' ? text.trim() : text;
      const sql = typeof text === 'string' ? text.trim() : '';
      queries.push({ text: qText, params });
      const currentIndex = queries.length - 1;

      if (sql === 'BEGIN') {
        failNext = true;
        return { rows: [] };
      }

      if (failNext) {
        failNext = false;
        failedQueryIndex = currentIndex;
        throw new Error('Simulated migration failure');
      }

      if (sql === 'ROLLBACK') {
        rolledBack = true;
        return { rows: [] };
      }

      if (sql === 'COMMIT') {
        committed = true;
        return { rows: [] };
      }

      return { rows: [] };
    },
    release: () => {
      released = true;
    }
  };

  const mockPool = {
    query: async (text, params) => {
      return mockClient.query(text, params);
    },
    connect: async () => {
      return mockClient;
    }
  };

  await assert.rejects(
    async () => await runMigrations(mockPool),
    /Migration failed at 001_initial\.sql/
  );

  assert.strictEqual(committed, false);
  assert.strictEqual(rolledBack, true);
  assert.strictEqual(released, true);
  assert.ok(failedQueryIndex >= 0);
  assert.strictEqual(queries[failedQueryIndex + 1].text, 'ROLLBACK');
});

test('runMigrations handles rollback failure while preserving original migration error', async () => {
  let failNext = false;
  let rollbackAttempted = false;
  let released = false;

  const mockClient = {
    query: async (text) => {
      const sql = typeof text === 'string' ? text.trim() : '';
      if (sql === 'BEGIN') {
        failNext = true;
        return { rows: [] };
      }
      if (failNext) {
        failNext = false;
        const err = new Error('Simulated migration failure');
        err.code = '23505';
        throw err;
      }
      if (sql === 'ROLLBACK') {
        rollbackAttempted = true;
        throw new Error('Rollback failed');
      }
      return { rows: [] };
    },
    release: () => {
      released = true;
    }
  };

  const mockPool = {
    query: async (text, params) => mockClient.query(text, params),
    connect: async () => mockClient
  };

  await assert.rejects(
    async () => await runMigrations(mockPool),
    (err) => {
      assert.match(err.message, /Migration failed at 001_initial\.sql \(code: 23505\)/);
      return true;
    }
  );

  assert.strictEqual(rollbackAttempted, true);
  assert.strictEqual(released, true);
});

test('getPool creates and reuses development pool with fake Pool', async () => {
  const dbPath = require.resolve('../src/data/db');
  const pgPath = require.resolve('pg');

  const origDbCache = require.cache[dbPath];
  const origPgCache = require.cache[pgPath];
  const origDatabaseUrl = process.env.DATABASE_URL;
  const origPostgresPassword = process.env.POSTGRES_PASSWORD;

  delete process.env.DATABASE_URL;
  process.env.POSTGRES_PASSWORD = 'dummy_password';

  let poolInstancesCount = 0;
  const queriesReceived = [];
  const registeredEvents = [];

  class FakePool {
    constructor(config) {
      poolInstancesCount++;
      this.config = config;
    }
    on(event, listener) {
      registeredEvents.push({ event, listener });
    }
    async query(text, params) {
      queriesReceived.push({ text, params });
      return { rows: [{ result: 1 }] };
    }
  }

  require.cache[pgPath] = {
    id: pgPath,
    filename: pgPath,
    loaded: true,
    exports: { Pool: FakePool }
  };

  delete require.cache[dbPath];

  try {
    const db = require('../src/data/db');

    assert.strictEqual(poolInstancesCount, 0);

    const res1 = await db.query('SELECT 1', [123]);
    assert.strictEqual(poolInstancesCount, 1);
    assert.strictEqual(registeredEvents[0].event, 'error');
    assert.strictEqual(typeof registeredEvents[0].listener, 'function');
    assert.deepStrictEqual(queriesReceived[0], { text: 'SELECT 1', params: [123] });

    const res2 = await db.query('SELECT 2');
    assert.strictEqual(poolInstancesCount, 1);
    assert.strictEqual(queriesReceived.length, 2);
    assert.deepStrictEqual(queriesReceived[1], { text: 'SELECT 2', params: undefined });
  } finally {
    if (origDatabaseUrl !== undefined) process.env.DATABASE_URL = origDatabaseUrl;
    else delete process.env.DATABASE_URL;

    if (origPostgresPassword !== undefined) process.env.POSTGRES_PASSWORD = origPostgresPassword;
    else delete process.env.POSTGRES_PASSWORD;

    if (origPgCache) require.cache[pgPath] = origPgCache;
    else delete require.cache[pgPath];

    if (origDbCache) require.cache[dbPath] = origDbCache;
    else delete require.cache[dbPath];
  }
});

test('registerForEvent unit tests: error handling, rollback, translation, and release edge cases', async () => {
  const { registerForEvent } = require('../src/services/events');

  // 1. EventNotFoundError
  {
    const mockClient = {
      query: async (text) => {
        if (text.includes('BEGIN')) return;
        if (text.includes('FOR UPDATE')) return { rows: [] };
      },
      release: () => {}
    };
    const mockPool = { connect: async () => mockClient };

    await assert.rejects(
      async () => await registerForEvent(mockPool, 1, 999),
      (err) => err.name === 'EventNotFoundError'
    );
  }

  // 2. EventFullError
  {
    const mockClient = {
      query: async (text) => {
        if (text.includes('BEGIN')) return;
        if (text.includes('FOR UPDATE')) return { rows: [{ id: 1, capacity: 1, start_time: new Date(Date.now() + 86400000) }] };
        if (text.includes('COUNT')) return { rows: [{ count: 1 }] };
      },
      release: () => {}
    };
    const mockPool = { connect: async () => mockClient };

    await assert.rejects(
      async () => await registerForEvent(mockPool, 1, 1),
      (err) => err.name === 'EventFullError'
    );
  }

  // 3. AlreadyRegisteredError translation
  {
    const mockClient = {
      query: async (text) => {
        if (text.includes('BEGIN')) return;
        if (text.includes('FOR UPDATE')) return { rows: [{ id: 1, capacity: 5, start_time: new Date(Date.now() + 86400000) }] };
        if (text.includes('COUNT')) return { rows: [{ count: 0 }] };
        if (text.includes('INSERT')) {
          const err = new Error('Unique violation');
          err.code = '23505';
          err.constraint = 'unique_user_event';
          throw err;
        }
        if (text === 'ROLLBACK') return;
      },
      release: () => {}
    };
    const mockPool = { connect: async () => mockClient };

    await assert.rejects(
      async () => await registerForEvent(mockPool, 1, 1),
      (err) => err.name === 'AlreadyRegisteredError' && err.message === 'You are already registered'
    );
  }

  // 3b. Other unique violation (different constraint) propagates original error
  {
    const pgError = new Error('Other violation');
    pgError.code = '23505';
    pgError.constraint = 'other_constraint';

    const mockClient = {
      query: async (text) => {
        if (text.includes('BEGIN')) return;
        if (text.includes('FOR UPDATE')) return { rows: [{ id: 1, capacity: 5, start_time: new Date(Date.now() + 86400000) }] };
        if (text.includes('COUNT')) return { rows: [{ count: 0 }] };
        if (text.includes('INSERT')) throw pgError;
        if (text === 'ROLLBACK') return;
      },
      release: () => {}
    };
    const mockPool = { connect: async () => mockClient };

    await assert.rejects(
      async () => await registerForEvent(mockPool, 1, 1),
      (err) => err === pgError
    );
  }

  // 4. RegistrationClosedError translation
  {
    const mockClient = {
      query: async (text) => {
        if (text.includes('BEGIN')) return;
        if (text.includes('FOR UPDATE')) return { rows: [{ id: 1, capacity: 5, start_time: new Date(Date.now() - 60000) }] };
        if (text.includes('COUNT')) return { rows: [{ count: 0 }] };
        if (text.includes('INSERT')) {
          const err = new Error('Registration closed');
          err.code = 'P0001';
          err.message = 'Registration is closed because this event has already started.';
          throw err;
        }
        if (text === 'ROLLBACK') return;
      },
      release: () => {}
    };
    const mockPool = { connect: async () => mockClient };

    await assert.rejects(
      async () => await registerForEvent(mockPool, 1, 1),
      (err) => err.name === 'RegistrationClosedError' && err.message === 'Registration is closed because this event has already started.'
    );
  }

  // 4b. Other P0001 error (different message) propagates original error
  {
    const pgError = new Error('Some other message');
    pgError.code = 'P0001';

    const mockClient = {
      query: async (text) => {
        if (text.includes('BEGIN')) return;
        if (text.includes('FOR UPDATE')) return { rows: [{ id: 1, capacity: 5, start_time: new Date(Date.now() - 60000) }] };
        if (text.includes('COUNT')) return { rows: [{ count: 0 }] };
        if (text.includes('INSERT')) throw pgError;
        if (text === 'ROLLBACK') return;
      },
      release: () => {}
    };
    const mockPool = { connect: async () => mockClient };

    await assert.rejects(
      async () => await registerForEvent(mockPool, 1, 1),
      (err) => err === pgError
    );
  }

  // 5. Successful rollback (ROLLBACK succeeds without error)
  {
    let rolledBack = false;
    const mockClient = {
      query: async (text) => {
        if (text.includes('BEGIN')) return;
        if (text.includes('FOR UPDATE')) return { rows: [{ id: 1, capacity: 5, start_time: new Date(Date.now() + 86400000) }] };
        if (text.includes('COUNT')) return { rows: [{ count: 0 }] };
        if (text.includes('INSERT')) throw new Error('Generic error');
        if (text === 'ROLLBACK') {
          rolledBack = true;
          return;
        }
      },
      release: () => {}
    };
    const mockPool = { connect: async () => mockClient };

    await assert.rejects(
      async () => await registerForEvent(mockPool, 1, 1),
      (err) => err.message === 'Generic error'
    );
    assert.strictEqual(rolledBack, true);
  }

  // 6. Rollback failure and release error handling (succeeding release and throwing release)
  for (const shouldThrowRelease of [false, true]) {
    const insertError = new Error('Original insert error');
    const rollbackError = new Error('Rollback failed error');
    const releaseCalls = [];
    let rolledBack = false;
    const mockClient = {
      query: async (text) => {
        if (text.includes('BEGIN')) return;
        if (text.includes('FOR UPDATE')) return { rows: [{ id: 1, capacity: 5, start_time: new Date(Date.now() + 86400000) }] };
        if (text.includes('COUNT')) return { rows: [{ count: 0 }] };
        if (text.includes('INSERT')) throw insertError;
        if (text === 'ROLLBACK') {
          rolledBack = true;
          throw rollbackError;
        }
      },
      release: (err) => {
        releaseCalls.push(err);
        if (shouldThrowRelease) {
          throw new Error('Release call error');
        }
      }
    };
    const mockPool = { connect: async () => mockClient };

    let caughtErr;
    try {
      await registerForEvent(mockPool, 1, 1);
    } catch (err) {
      caughtErr = err;
    }

    assert.strictEqual(caughtErr, insertError);
    assert.strictEqual(rolledBack, true);
    assert.strictEqual(releaseCalls.length, 1);
    assert.strictEqual(releaseCalls[0], rollbackError);
  }

  // 7. Error during BEGIN (txStarted is false)
  {
    const beginError = new Error('Begin failed');
    const queries = [];
    let releaseCount = 0;
    const mockClient = {
      query: async (text) => {
        queries.push(text);
        if (text.includes('BEGIN')) {
          throw beginError;
        }
      },
      release: () => {
        releaseCount++;
      }
    };
    const mockPool = { connect: async () => mockClient };

    let caughtErr;
    try {
      await registerForEvent(mockPool, 1, 1);
    } catch (err) {
      caughtErr = err;
    }

    assert.strictEqual(caughtErr, beginError);
    assert.deepStrictEqual(queries, ['BEGIN ISOLATION LEVEL READ COMMITTED']);
    assert.strictEqual(releaseCount, 1);
  }
});

test('AC-25: cancellation reports a registration removed between lookup and delete', async () => {
  const { cancelRegistration } = require('../src/services/events');
  const userId = 7;
  const registrationId = 42;
  const calls = [];

  const pool = {
    async query(sql, params) {
      const operation = sql.trim().split(/\s+/)[0].toUpperCase();
      calls.push({ operation, params });

      if (operation === 'SELECT') {
        return { rows: [{ id: registrationId, user_id: userId, event_id: 12 }] };
      }
      if (operation === 'DELETE') {
        return { rows: [] };
      }
      throw new Error(`Unexpected query: ${operation}`);
    }
  };

  await assert.rejects(
    () => cancelRegistration(pool, userId, registrationId),
    { name: 'RegistrationNotFoundError', message: 'Registration not found' }
  );

  assert.deepStrictEqual(calls, [
    { operation: 'SELECT', params: [registrationId] },
    { operation: 'DELETE', params: [registrationId, userId] }
  ]);
});
