const { getPool } = require('./data/db');
const { createGoogleClient } = require('./clients/google');
const { createConfiguredEventModel } = require('./clients/event-model');
const { createApp } = require('./app');

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret?.trim()) {
  console.error('Missing SESSION_SECRET: see .env.example.');
  process.exit(1);
}

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Invalid PORT: expected an integer from 1 to 65535.');
  process.exit(1);
}

let pool;
try {
  pool = getPool();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const secureCookies = process.env.NODE_ENV === 'production' || process.env.CODESPACES === 'true';
const trustProxy = process.env.CODESPACES === 'true' || process.env.NODE_ENV === 'production';

const app = createApp({
  pool,
  secret: sessionSecret,
  secureCookies,
  trustProxy,
  eventModel: createConfiguredEventModel(),
  googleClient: createGoogleClient({
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    redirectUri: process.env.GOOGLE_REDIRECT_URI
  })
});

app.listen(port, () => {
  console.log(`ClubEvents server running on port ${port}`);
});
