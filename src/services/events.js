const { getUpcomingEvents: getEventsFromDb, getUpcomingEventsForUser, lockEventForUpdate, countEventRegistrations } = require('../data/events');
const { insertRegistration, deleteRegistration } = require('../data/registrations');

async function getUpcomingEvents(pool, userId = null) {
  if (userId !== null && userId !== undefined) {
    return await getUpcomingEventsForUser(pool, userId);
  }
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

class RegistrationClosedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RegistrationClosedError';
  }
}

class RegistrationNotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RegistrationNotFoundError';
  }
}

class RegistrationForbiddenError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RegistrationForbiddenError';
  }
}

async function registerForEvent(pool, userId, eventId) {
  const client = await pool.connect();
  let txStarted = false;
  let rollbackError = null;
  let registration;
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

    registration = await insertRegistration(client, userId, eventId);

    await client.query('COMMIT');
    txStarted = false;
  } catch (err) {
    if (err.code === '23505' && err.constraint === 'unique_user_event') {
      err = new AlreadyRegisteredError('You are already registered');
    }
    if (err.code === 'P0001' && err.message === 'Registration is closed because this event has already started.') {
      err = new RegistrationClosedError('Registration is closed because this event has already started.');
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
  return registration;
}

async function cancelRegistration(pool, userId, registrationId) {
  const { getRegistrationById } = require('../data/registrations');
  
  // 1. Check existence and ownership to determine specific error
  const registration = await getRegistrationById(pool, registrationId);
  if (!registration) {
    throw new RegistrationNotFoundError('Registration not found');
  }
  if (registration.user_id !== userId) {
    throw new RegistrationForbiddenError('You cannot cancel another member\'s registration');
  }

  // 2. Perform parameterized DELETE to handle concurrency
  const result = await deleteRegistration(pool, userId, registrationId);
  if (!result) {
    // This happens if another process deleted it between our check and delete
    throw new RegistrationNotFoundError('Registration not found');
  }
}

module.exports = { 
  getUpcomingEvents, 
  registerForEvent, 
  cancelRegistration, 
  EventFullError, 
  AlreadyRegisteredError, 
  RegistrationClosedError,
  RegistrationNotFoundError,
  RegistrationForbiddenError
};
