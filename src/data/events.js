async function getUpcomingEvents(pool) {
  const query = `
    SELECT
      e.id,
      e.title,
      e.description,
      e.start_time,
      e.location,
      e.capacity,
      (e.capacity - COUNT(r.id))::int AS available_places
    FROM events e
    LEFT JOIN registrations r ON r.event_id = e.id
    WHERE e.start_time > NOW()
    GROUP BY e.id
    ORDER BY e.start_time ASC, e.id ASC
  `;
  const result = await pool.query(query);
  return result.rows;
}

async function lockEventForUpdate(db, eventId) {
  const query = `
    SELECT id, capacity, start_time
    FROM events
    WHERE id = $1
    FOR UPDATE
  `;
  const result = await db.query(query, [eventId]);
  return result.rows[0];
}

async function countEventRegistrations(db, eventId) {
  const query = `
    SELECT COUNT(*)::int AS count
    FROM registrations
    WHERE event_id = $1
  `;
  const result = await db.query(query, [eventId]);
  return result.rows[0].count;
}

module.exports = {
  getUpcomingEvents,
  lockEventForUpdate,
  countEventRegistrations
};
