async function insertRegistration(db, userId, eventId) {
  const query = `
    INSERT INTO registrations (user_id, event_id)
    VALUES ($1, $2)
    RETURNING id, user_id, event_id, created_at
  `;
  const result = await db.query(query, [userId, eventId]);
  return result.rows[0];
}

async function deleteRegistration(db, userId, registrationId) {
  const query = `
    DELETE FROM registrations
    WHERE id = $1 AND user_id = $2
    RETURNING id
  `;
  const result = await db.query(query, [registrationId, userId]);
  return result.rows[0];
}

async function getRegistrationById(db, registrationId) {
  const query = 'SELECT id, user_id, event_id FROM registrations WHERE id = $1';
  const result = await db.query(query, [registrationId]);
  return result.rows[0];
}

module.exports = { insertRegistration, deleteRegistration, getRegistrationById };
