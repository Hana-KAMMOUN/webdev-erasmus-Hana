const test = require('node:test');
const assert = require('node:assert');
const { authenticateUser } = require('../src/services/auth');

test('authenticateUser service unit tests: edge cases and validation', async () => {
  // 1. Invalid pool: null
  await assert.rejects(
    async () => await authenticateUser('test@club.test', 'password', null),
    /A valid database pool is required/
  );

  // 2. Invalid pool: object without query method
  await assert.rejects(
    async () => await authenticateUser('test@club.test', 'password', {}),
    /A valid database pool is required/
  );

  const failingPool = {
    query: async () => {
      throw new Error('Database query should not be called');
    }
  };

  // 3. Non-string email or password returns null without querying DB
  assert.strictEqual(await authenticateUser(null, 'password', failingPool), null);
  assert.strictEqual(await authenticateUser('test@club.test', null, failingPool), null);
  assert.strictEqual(await authenticateUser(123, 'password', failingPool), null);
  assert.strictEqual(await authenticateUser('test@club.test', 123, failingPool), null);

  // 4. Empty trimmed email or zero-length password returns null without querying DB
  assert.strictEqual(await authenticateUser('   ', 'password', failingPool), null);
  assert.strictEqual(await authenticateUser('test@club.test', '', failingPool), null);

  // 5. Unknown user returns null when query returns no rows
  const emptyPool = {
    query: async (text, params) => {
      return { rows: [] };
    }
  };
  assert.strictEqual(await authenticateUser('unknown@club.test', 'Password123!', emptyPool), null);
});
