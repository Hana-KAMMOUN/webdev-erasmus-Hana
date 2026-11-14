const { getUpcomingEvents: getEventsFromDb, lockEventForUpdate, countEventRegistrations } = require('../data/events');
const { insertRegistration } = require('../data/registrations');

async function getUpcomingEvents(pool) {
  return await getEventsFromDb(pool);
}

class EventFullError extends Error {
  constructor(message) {
    super(message);
    this.name = 'EventFullError';
  }
}

class AlreadyRegisteredError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AlreadyRegisteredError';
  }
}

async function registerForEvent(pool, userId, eventId) {
  const client = await pool.connect();
  let txStarted = false;
  let rollbackError = null;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    txStarted = true;

    const event = await lockEventForUpdate(client, eventId);
    if (!event) {
      const err = new Error('Event not found');
      err.name = 'EventNotFoundError';
      throw err;
    }

    const regCount = await countEventRegistrations(client, eventId);
    if (regCount >= event.capacity) {
      throw new EventFullError('This event is full');
    }

    const registration = await insertRegistration(client, userId, eventId);

    await client.query('COMMIT');
    txStarted = false;
    return registration;
  } catch (err) {
    if (err.code === '23505' && err.constraint === 'unique_user_event') {
      err = new AlreadyRegisteredError('You are already registered');
    }
    if (txStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rbErr) {
        rollbackError = rbErr;
      }
    }
    throw err;
  } finally {
    try {
      client.release(rollbackError);
    } catch {
      // ignore release error if client already released
    }
  }
}

module.exports = { getUpcomingEvents, registerForEvent, EventFullError, AlreadyRegisteredError };
