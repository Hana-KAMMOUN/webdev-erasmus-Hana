const data = require('../data/organizer');
const { findUserById } = require('../data/users');
const { lockEventForUpdate, countEventRegistrations } = require('../data/events');

function fail(name, message) {
  const error = new Error(message);
  error.name = name;
  throw error;
}

async function requireOrganizer(pool, userId) {
  const user = await findUserById(userId, pool);
  if (user?.role !== 'organizer') {
    fail('OrganizerForbiddenError', 'Organizer access required');
  }
}

async function requireOwner(db, userId, eventId) {
  const ownerId = await data.getOwner(db, eventId);
  if (ownerId === undefined) fail('EventNotFoundError', 'Event not found');
  if (ownerId !== userId) fail('OrganizerForbiddenError', 'You can only manage your own events');
}

function eventValues(input) {
  const { title, description = '', start_time, location, capacity } = input ?? {};
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 255 ||
      typeof location !== 'string' || !location.trim() || location.trim().length > 255 ||
      typeof description !== 'string' || typeof start_time !== 'string' ||
      !Number.isFinite(Date.parse(start_time)) || Date.parse(start_time) <= Date.now() ||
      !Number.isInteger(capacity) || capacity < 1 || capacity > 2147483647) {
    fail('InvalidEventError', 'Enter a title, a location, a future start time and a positive whole capacity');
  }
  return [title.trim(), description.trim(), new Date(start_time), location.trim(), capacity];
}

async function listEvents(pool, userId) {
  await requireOrganizer(pool, userId);
  return data.listEvents(pool, userId);
}

async function createEvent(pool, userId, input) {
  await requireOrganizer(pool, userId);
  const event = await data.createEvent(pool, userId, eventValues(input));
  if (!event) fail('ClubUnavailableError', 'The club has not been configured');
  return event;
}

async function editEvent(pool, userId, eventId, input) {
  await requireOrganizer(pool, userId);
  const client = await pool.connect();
  let releaseError;
  let event;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await lockEventForUpdate(client, eventId);
    await requireOwner(client, userId, eventId);
    const values = eventValues(input);
    if (await countEventRegistrations(client, eventId) > values[4]) {
      fail('EventCapacityError', 'Capacity cannot be lower than the number of registrations');
    }
    event = await data.editEvent(client, eventId, values);
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
  return event;
}

async function listAttendees(pool, userId, eventId) {
  await requireOrganizer(pool, userId);
  await requireOwner(pool, userId, eventId);
  return data.listAttendees(pool, eventId);
}

module.exports = { requireOrganizer, listEvents, createEvent, editEvent, listAttendees };
