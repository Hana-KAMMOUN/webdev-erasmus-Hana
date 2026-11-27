async function findActiveSessionUser(db, sid) {
  const result = await db.query(
    'SELECT sess FROM session WHERE sid = $1 AND expire > CURRENT_TIMESTAMP',
    [sid]
  );
  return result.rows[0]?.sess?.userId;
}

module.exports = { findActiveSessionUser };
