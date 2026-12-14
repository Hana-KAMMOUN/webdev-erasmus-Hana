const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const path = require('node:path');
const { readFileSync } = require('node:fs');
const crypto = require('node:crypto');
const { authenticateUser } = require('./services/auth');
const { getUpcomingEvents, registerForEvent, cancelRegistration } = require('./services/events');

const { beginGoogleSignIn, finishGoogleSignIn } = require('./services/google-auth');
const { suggestEventText } = require('./services/event-suggestion');
const organizer = require('./services/organizer');
const { checkDatabase } = require('./data/db');

function loadListPages() {
  const stylesheet = readFileSync(path.join(__dirname, '../public/assets/style.css'), 'utf8');
  return Object.fromEntries(['events', 'my-registrations', 'organizer'].map(name => {
    const html = readFileSync(path.join(__dirname, 'views', name + '.html'), 'utf8');
    return [name, html.replace('<link rel="stylesheet" href="/assets/style.css">', () => `<style>${stylesheet}</style>`)];
  }));
}

function createApp(options = {}) {
  const {
    pool,
    sessionStore,
    secret,
    secureCookies = false,
    trustProxy = false,
    googleClient = null,
    eventModel = null,
    logError = console.error
  } = options;

  if (!pool || typeof pool.query !== 'function') {
    throw new Error('A valid database pool is required.');
  }
  if (!secret || typeof secret !== 'string') {
    throw new Error('A session secret is required.');
  }

  const app = express();
  const listPages = loadListPages();

  function sendListPage(res, name, organizerLink = '') {
    res.set('Cache-Control', 'no-store').send(listPages[name].replace('<!-- organizer-link -->', organizerLink));
  }

  async function sendMemberPage(req, res, name) {
    let organizerLink = '';
    try {
      await organizer.requireOrganizer(pool, req.session.userId);
      organizerLink = '<a id="organizer-link" href="/organizer">Organizer</a>';
    } catch (error) {
      if (error.name !== 'OrganizerForbiddenError') throw error;
    }
    sendListPage(res, name, organizerLink);
  }

  if (trustProxy) {
    app.set('trust proxy', 1);
  }

  app.get('/health', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await checkDatabase(pool);
      return res.json({ status: 'ok', db: 'ok' });
    } catch {
      return res.status(503).json({ status: 'error', db: 'down' });
    }
  });

  app.get('/', (req, res) => res.redirect('/login'));

  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));

  // Serve static assets from public/assets only
  app.use('/assets', express.static(path.join(__dirname, '../public/assets')));

  const store = sessionStore || new pgSession({
    pool,
    tableName: 'session',
    createTableIfMissing: false
  });

  app.use(session({
    store,
    secret,
    resave: false,
    saveUninitialized: false,
    proxy: trustProxy,
    cookie: {
      httpOnly: true,
      secure: secureCookies,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000
    }
  }));

  function initializeCsrf(req, res, next) {
    if (!req.session.csrfToken) {
      req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    }
    next();
  }

  function requireCsrf(req, res, next) {
    const clientToken = req.headers['x-csrf-token'] || (req.body && req.body._csrf);
    if (!clientToken || clientToken !== req.session.csrfToken) {
      return res.status(403).json({ error: 'Invalid or missing CSRF token' });
    }
    next();
  }

  // Auth middleware
  function requireAuth(req, res, next) {
    if (req.session && req.session.userId) {
      return next();
    }
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    return res.redirect('/login');
  }

  // Routes
  app.get('/login', initializeCsrf, (req, res, next) => {
    if (req.session && req.session.userId) {
      return res.redirect('/events');
    }
    res.sendFile(path.join(__dirname, 'views/login.html'), (err) => {
      if (err) next(err);
    });
  });

  app.get('/events', requireAuth, initializeCsrf, (req, res) => sendMemberPage(req, res, 'events'));

  app.get('/my-registrations', requireAuth, initializeCsrf, (req, res) => sendMemberPage(req, res, 'my-registrations'));

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.set('Cache-Control', 'no-store').json({ role: req.session.role });
  });

  app.get('/api/csrf-token', (req, res) => {
    if (!req.session.csrfToken) {
      req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    }
    res.json({ csrfToken: req.session.csrfToken });
  });

  app.post('/api/auth/login', requireCsrf, async (req, res, next) => {
    try {
      const { email, password } = req.body || {};
      const user = await authenticateUser(email, password, pool);
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      await startUserSession(req, user);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  function saveSession(req) {
    return new Promise((resolve, reject) => {
      req.session.save(error => error ? reject(error) : resolve());
    });
  }

  async function startUserSession(req, user) {
    await new Promise((resolve, reject) => {
      req.session.regenerate(error => error ? reject(error) : resolve());
    });
    req.session.userId = user.id;
    req.session.email = user.email;
    req.session.role = user.role;
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    await saveSession(req);
  }

  app.get('/api/auth/google', async (req, res) => {
    if (!googleClient) return res.redirect('/login?google=unavailable');
    const { attempt, url } = beginGoogleSignIn(googleClient);
    req.session.googleAttempt = attempt;
    await saveSession(req);
    res.redirect(url);
  });

  app.get('/api/auth/google/callback', async (req, res) => {
    const attempt = req.session.googleAttempt;
    if (!googleClient || !attempt) return res.redirect('/login?google=failed');
    // Consume an attempt only after the returned state matches this browser session.
    if (req.query.state !== attempt.state) return res.redirect('/login?google=failed');
    delete req.session.googleAttempt;
    await saveSession(req);
    const user = await finishGoogleSignIn(pool, googleClient, attempt, req.query);
    if (!user) return res.redirect('/login?google=failed');
    await startUserSession(req, user);
    res.redirect('/events');
  });

  app.post('/api/auth/logout', requireCsrf, (req, res, next) => {
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie('connect.sid');
      res.json({ success: true });
    });
  });

  app.get('/api/events', requireAuth, async (req, res, next) => {
    try {
      const scope = req.query.scope;
      const userId = scope === 'mine' ? req.session.userId : null;
      const events = await getUpcomingEvents(pool, userId);
      res.json(events);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/events/:eventId/registrations', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const eventIdStr = req.params.eventId;
      if (!/^\d+$/.test(eventIdStr)) {
        return res.status(400).json({ error: 'Invalid event ID' });
      }
      const eventId = Number(eventIdStr);
      if (eventId < 1 || eventId > 2147483647) {
        return res.status(400).json({ error: 'Invalid event ID' });
      }

      const userId = req.session.userId;
      const registration = await registerForEvent(pool, userId, eventId);
      res.status(201).json(registration);
    } catch (err) {
      if (err.name === 'EventNotFoundError') {
        return res.status(404).json({ error: err.message || 'Event not found' });
      }
      if (
        err.name === 'EventFullError' ||
        err.name === 'AlreadyRegisteredError' ||
        err.name === 'RegistrationClosedError'
      ) {
        return res.status(409).json({ error: err.message });
      }
      next(err);
    }
  });

  app.delete('/api/registrations/:registrationId', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const regIdStr = req.params.registrationId;
      if (!/^\d+$/.test(regIdStr)) {
        return res.status(400).json({ error: 'Invalid registration ID' });
      }
      const registrationId = Number(regIdStr);
      if (registrationId < 1 || registrationId > 2147483647) {
        return res.status(400).json({ error: 'Invalid registration ID' });
      }

      const userId = req.session.userId;
      await cancelRegistration(pool, userId, registrationId);
      res.status(204).end();
    } catch (err) {
      if (err.name === 'RegistrationNotFoundError') {
        return res.status(404).json({ error: 'Registration not found' });
      }
      if (err.name === 'RegistrationForbiddenError') {
        return res.status(403).json({ error: err.message });
      }
      next(err);
    }
  });

  const organizerStatuses = new Map([
    ['OrganizerForbiddenError', 403],
    ['EventNotFoundError', 404],
    ['EventCapacityError', 409],
    ['InvalidEventError', 422],
    ['ClubUnavailableError', 503]
  ]);

  function organizerRoute(handler) {
    return async (req, res, next) => {
      const eventId = Number(req.params.eventId);
      if (req.params.eventId !== undefined &&
          (!/^\d+$/.test(req.params.eventId) || eventId < 1 || eventId > 2147483647)) {
        return res.status(400).json({ error: 'Invalid event ID' });
      }
      try {
        await handler(req, res, req.session.userId, eventId);
      } catch (error) {
        const status = organizerStatuses.get(error.name);
        if (!status) return next(error);
        res.status(status).json({ error: error.message });
      }
    };
  }

  app.get('/organizer', requireAuth, organizerRoute(async (req, res, userId) => {
    await organizer.requireOrganizer(pool, userId);
    sendListPage(res, 'organizer');
  }));
  app.get('/api/organizer/events', requireAuth, organizerRoute(async (req, res, userId) => {
    res.json(await organizer.listEvents(pool, userId));
  }));
  app.post('/api/organizer/events', requireAuth, requireCsrf, organizerRoute(async (req, res, userId) => {
    res.status(201).json(await organizer.createEvent(pool, userId, req.body));
  }));
  app.patch('/api/organizer/events/:eventId', requireAuth, requireCsrf, organizerRoute(async (req, res, userId, eventId) => {
    res.json(await organizer.editEvent(pool, userId, eventId, req.body));
  }));
  app.get('/api/organizer/events/:eventId/attendees', requireAuth, organizerRoute(async (req, res, userId, eventId) => {
    res.json(await organizer.listAttendees(pool, userId, eventId));
  }));

  app.post('/api/organizer/suggestion', requireAuth, requireCsrf, organizerRoute(async (req, res, userId) => {
    res.json(await suggestEventText(pool, userId, eventModel, req.body?.description));
  }));

  app.use((req, res) => res.status(404).json({ error: 'Page not found' }));

  app.use((err, req, res, _next) => {
    if (res.headersSent) {
      logError('HTTP response interrupted after headers were sent.');
      return res.destroy();
    }
    if (err.type === 'entity.parse.failed') {
      logHttpError('Invalid JSON payload', err, logError);
      return res.status(400).json({ error: 'Invalid JSON payload' });
    }
    if (err.code === 'ENOENT' || (err.message && err.message.includes('ENOENT'))) {
      return res.status(404).json({ error: 'Page not found' });
    }
    const reportedStatus = err.status ?? err.statusCode;
    const status = Number.isInteger(reportedStatus) && reportedStatus >= 400 && reportedStatus < 500
      ? reportedStatus : 500;
    const message = {
      404: 'Page not found',
      413: 'Request too large',
      415: 'Unsupported content type',
      500: 'Internal server error'
    }[status] ?? 'Invalid request';
    logHttpError(message, err, logError);
    res.status(status).json({ error: message });
  });

  return app;
}

function logHttpError(message, error, logError) {
  // Error messages and request data can include payloads, credentials or OAuth codes.
  const frames = (error.stack ?? '').split('\n')
    .filter(line => line.startsWith('    at '))
    .flatMap(line => line.match(/(?:node:internal\/[\w/.-]+|\/(?:src|node_modules)\/[\w/.-]+):\d+:\d+(?=\)?$)/) ?? []);
  logError([message, ...frames].join('\n'));
}

module.exports = { createApp };
