const fields = 'id, title, description, start_time, location, capacity';

async function listEvents(db, userId) {
  const result = await db.query(
    `SELECT ${fields} FROM events WHERE organizer_id = $1 ORDER BY start_time, id`,
    [userId]
  );
  return result.rows;
}

async function createEvent(db, userId, values) {
  const result = await db.query(
    `INSERT INTO events (organizer_id, title, description, start_time, location, capacity, club_id)
     SELECT $1, $2, $3, $4, $5, $6, id FROM clubs WHERE seed_key = 'club-main'
     RETURNING ${fields}`,
    [userId, ...values]
  );
  return result.rows[0];
}

async function editEvent(db, eventId, values) {
  const result = await db.query(
    `UPDATE events SET title = $2, description = $3, start_time = $4, location = $5, capacity = $6
     WHERE id = $1 RETURNING ${fields}`,
    [eventId, ...values]
  );
  return result.rows[0];
}

async function getOwner(db, eventId) {
  const result = await db.query('SELECT organizer_id FROM events WHERE id = $1', [eventId]);
  return result.rows[0]?.organizer_id;
}

async function listAttendees(db, eventId) {
  const result = await db.query(
    `SELECT u.id, u.email FROM registrations r JOIN users u ON u.id = r.user_id
     WHERE r.event_id = $1 ORDER BY u.email, u.id`,
    [eventId]
  );
  return result.rows;
}

module.exports = { listEvents, createEvent, editEvent, getOwner, listAttendees };
