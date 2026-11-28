const { Pool } = require('pg');

function validatePostgresUrl(urlStr, expectedDbName) {
  if (!urlStr || typeof urlStr !== 'string') {
    throw new Error('Database connection configuration is missing or invalid.');
  }
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
      throw new Error('Invalid database URL protocol.');
    }
    const pathname = parsed.pathname || '';
    const dbName = decodeURIComponent(pathname.replace(/^\//, ''));
    if (!dbName || dbName !== expectedDbName) {
      throw new Error('Invalid database name in connection string.');
    }
    if (parsed.searchParams.has('database') || parsed.searchParams.has('dbname')) {
      throw new Error('Database override query parameters are not allowed.');
    }
    return true;
  } catch {
    throw new Error('Database connection configuration is missing or invalid.');
  }
}

let cachedPool;

function getPool() {
  if (!cachedPool) {
    let devPoolConfig;
    if (process.env.DATABASE_URL) {
      try {
        validatePostgresUrl(process.env.DATABASE_URL, 'clubevents');
      } catch {
        throw new Error('Invalid DATABASE_URL: expected a PostgreSQL URL for clubevents.');
      }
      devPoolConfig = { connectionString: process.env.DATABASE_URL };
    } else {
      if (!process.env.POSTGRES_PASSWORD) {
        throw new Error('Database configuration requires POSTGRES_PASSWORD or DATABASE_URL.');
      }
      devPoolConfig = {
        host: '127.0.0.1',
        port: 5432,
        user: 'postgres',
        password: process.env.POSTGRES_PASSWORD,
        database: 'clubevents'
      };
    }
    cachedPool = new Pool({ ...devPoolConfig, connectionTimeoutMillis: 3000 });
    cachedPool.on('error', () => {
      console.error('An idle database connection was lost.');
    });
  }
  return cachedPool;
}

const pool = new Proxy({}, {
  get(target, prop) {
    const realPool = getPool();
    const value = realPool[prop];
    if (typeof value === 'function') {
      return value.bind(realPool);
    }
    return value;
  }
});

function createTestPool() {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error('Test database configuration (DATABASE_URL_TEST) is missing.');
  }
  validatePostgresUrl(testUrl, 'clubevents_test');

  if (process.env.DATABASE_URL) {
    validatePostgresUrl(process.env.DATABASE_URL, 'clubevents');
  }

  return new Pool({ connectionString: testUrl });
}

async function query(text, params) {
  return getPool().query(text, params);
}

async function checkDatabase(db) {
  await db.query({ text: 'SELECT 1', query_timeout: 2000 });
}

module.exports = {
  pool,
  getPool,
  query,
  createTestPool,
  validatePostgresUrl,
  checkDatabase
};
