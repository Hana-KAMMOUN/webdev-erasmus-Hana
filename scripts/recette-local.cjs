const { createRequire } = require('node:module');
const { createInterface } = require('node:readline');
const req = createRequire(__dirname + '/../package.json');
const { Pool } = req('pg');
const pool = new Pool({
  host: '127.0.0.1', port: 5432, user: 'postgres',
  password: process.env.POSTGRES_PASSWORD, database: 'clubevents_tp4_organizer',
  connectionTimeoutMillis: 3000
});

async function fixtures() {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    for (const [alias, email] of [
      ['recette.member2@club.test', 'member@club.test'],
      ['recette.organizer2@club.test', 'organizer@club.test']
    ]) {
      await db.query(`INSERT INTO users (email, password_hash, role)
        SELECT $1, password_hash, role FROM users WHERE email = $2
        ON CONFLICT (email) DO NOTHING`, [alias, email]);
    }
    const accounts = await db.query(`SELECT email, role, password_hash FROM users
      WHERE email = ANY($1::text[]) ORDER BY email`, [[
        'member@club.test', 'organizer@club.test', 'recette.member2@club.test', 'recette.organizer2@club.test'
      ]]);
    if (accounts.rowCount !== 4) throw new Error('Comptes attendus absents');
    const bcrypt = req('bcrypt');
    for (const account of accounts.rows) {
      const organizer = account.email.includes('organizer');
      const role = organizer ? 'organizer' : 'member';
      const password = process.env[organizer ? 'DEMO_ORGANIZER_PASSWORD' : 'DEMO_MEMBER_PASSWORD'];
      if (account.role !== role || !password || !account.password_hash || !await bcrypt.compare(password, account.password_hash)) {
        throw new Error('Rôle ou mot de passe de démonstration non vérifié');
      }
    }
    for (const [key, title, capacity, days] of [
      ['normal', 'Atelier (3 places)', 3, 7],
      ['last', 'Dernière place', 1, 14],
      ['full', 'Complet', 1, 21],
      ['past', 'Passé', 2, -7]
    ]) {
      await db.query(`INSERT INTO events (club_id, organizer_id, seed_key, title, description, location, capacity, start_time)
        SELECT c.id, u.id, $1, $2, '[RECETTE-3001] Fixture temporaire', 'Salle de recette', $3,
          now() + make_interval(days => $4)
        FROM clubs c CROSS JOIN users u WHERE c.seed_key = 'club-main' AND u.email = 'organizer@club.test'
        ON CONFLICT (seed_key) DO UPDATE SET start_time = excluded.start_time
        WHERE events.start_time <= now() AND $4 > 0 AND events.description = excluded.description`,
      ['recette-3001-' + key, '[RECETTE-3001] ' + title, capacity, days]);
    }
    const rows = await db.query(`SELECT id, seed_key, title, start_time, capacity
      FROM events WHERE seed_key IN ('recette-3001-normal','recette-3001-last','recette-3001-full','recette-3001-past')
      AND description = '[RECETTE-3001] Fixture temporaire' ORDER BY start_time`);
    if (rows.rowCount !== 4) throw new Error('Jeu de recette incomplet');
    await db.query(`INSERT INTO registrations (user_id, event_id)
      SELECT u.id, e.id FROM users u CROSS JOIN events e
      WHERE u.email = 'recette.member2@club.test' AND e.seed_key = 'recette-3001-full'
        AND e.description = '[RECETTE-3001] Fixture temporaire'
        AND NOT EXISTS (SELECT 1 FROM registrations r WHERE r.event_id = e.id)
      ON CONFLICT (user_id, event_id) DO NOTHING`);
    await db.query('COMMIT');
    console.table(rows.rows);
    console.table((await db.query(`SELECT e.id, count(r.id)::int AS registered FROM events e
      LEFT JOIN registrations r ON r.event_id = e.id WHERE e.description = '[RECETTE-3001] Fixture temporaire'
      GROUP BY e.id ORDER BY e.id`)).rows);
    console.log('Les quatre comptes locaux ont un mot de passe de démonstration vérifié.');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

async function main() {
  const { rows } = await pool.query('SELECT current_database() AS name, inet_server_addr()::text AS address, inet_server_port() AS port');
  if (rows[0].name !== 'clubevents_tp4_organizer' || rows[0].port !== 5432) throw new Error('Base inattendue');
  const action = process.argv[2];
  if (action === 'fixtures') {
    await fixtures();
    await pool.end();
  } else if (action === 'serve' || action === 'serve-google') {
    const { createApp } = req('./src/app');
    const { createConfiguredEventModel } = req('./src/clients/event-model');
    const { createGoogleClient } = req('./src/clients/google');
    const { SESSION_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, CODESPACE_NAME, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN } = process.env;
    if (!CODESPACE_NAME || !GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN) throw new Error('Codespace requis');
    const port = action === 'serve-google' ? 3000 : 3001;
    const preview = `https://${CODESPACE_NAME}-${port}.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`;
    const googleClient = GOOGLE_REDIRECT_URI === preview + '/api/auth/google/callback'
      ? createGoogleClient({ clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, redirectUri: GOOGLE_REDIRECT_URI }) : null;
    if (action === 'serve-google' && !googleClient) throw new Error('Callback Google incompatible avec le port 3000');
    const eventModel = createConfiguredEventModel();
    createApp({ pool, secret: SESSION_SECRET, googleClient, eventModel, trustProxy: true, secureCookies: true })
      .listen(port, '127.0.0.1', () => {
        console.log(JSON.stringify({ preview, database: rows[0].name, gemini: Boolean(eventModel), google: Boolean(googleClient) }));
      });
  } else if (action === 'mcp') {
    const { handle } = req('./mcp-server/server');
    const { createMcpEvents } = req('./src/services/mcp-events');
    const callEvent = createMcpEvents({ db: pool });
    for await (const line of createInterface({ input: process.stdin })) {
      const result = await handle(JSON.parse(line), callEvent);
      if (result) console.log(JSON.stringify(result));
    }
    await pool.end();
  } else {
    throw new Error('Action inconnue');
  }
}
main().catch(error => {
  console.error(error.code || error.message);
  process.exit(1);
});
