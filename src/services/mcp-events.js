const { pool } = require('../data/db');
const { authenticateMcp } = require('./mcp-auth');
const { getUpcomingEvents, registerForEvent, cancelRegistration } = require('./events');

function createMcpEvents({
  db = pool,
  secret = process.env.SESSION_SECRET,
  token = process.env.CLUBEVENTS_MCP_SESSION
} = {}) {
  return async function call(name, args) {
    const user = await authenticateMcp(db, secret, token);
    if (!user) return { error: 'Authentication required' };

    if (name === 'upcoming_events') return { value: await getUpcomingEvents(db) };
    if (name === 'my_registrations') return { value: await getUpcomingEvents(db, user.id) };

    const id = name === 'register' ? args.eventId : args.registrationId;
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) return { error: 'Invalid ID' };
    if (name === 'register') return { value: await registerForEvent(db, user.id, id) };
    await cancelRegistration(db, user.id, id);
    return { value: { cancelled: true } };
  };
}

module.exports = { createMcpEvents };
