const { pool } = require('./data/db');
const { createGoogleClient } = require('./clients/google');
const { createConfiguredEventModel } = require('./clients/event-model');
const { createApp } = require('./app');

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
  console.error('Error: SESSION_SECRET environment variable is missing.');
  process.exit(1);
}

const port = process.env.PORT || 3000;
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
