async function insertRegistration(db, userId, eventId) {
  const query = `
    INSERT INTO registrations (user_id, event_id)
    VALUES ($1, $2)
    RETURNING id, user_id, event_id, created_at
  `;
  const result = await db.query(query, [userId, eventId]);
  return result.rows[0];
}

module.exports = { insertRegistration };
