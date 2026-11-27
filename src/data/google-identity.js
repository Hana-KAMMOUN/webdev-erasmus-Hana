const profile = 'id, email, role, created_at';

async function findBySubject(db, subject) {
  const result = await db.query(`SELECT ${profile} FROM users WHERE google_subject = $1`, [subject]);
  return result.rows[0];
}

async function linkVerifiedEmail(db, subject, email) {
  const result = await db.query(
    `INSERT INTO users (email, google_subject) VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET google_subject = EXCLUDED.google_subject
     WHERE users.google_subject IS NULL OR users.google_subject = EXCLUDED.google_subject
     RETURNING ${profile}`,
    [email, subject]
  );
  return result.rows[0];
}

module.exports = { findBySubject, linkVerifiedEmail };
