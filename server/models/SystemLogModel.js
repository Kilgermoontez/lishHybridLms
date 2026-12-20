const { query } = require('../config/db');

async function create(level, message, metadata = {}) {
  await query(
    `INSERT INTO system_logs (level, message, metadata)
     VALUES ($1, $2, $3::jsonb)`,
    [level, message, JSON.stringify(metadata)]
  );
}

async function list(limit = 100, { userId, role, action, method, level } = {}) {
  const result = await query(
    `SELECT id, level, message, metadata, created_at
     FROM system_logs
     WHERE ($2::uuid IS NULL OR metadata->>'userId' = $2::text)
       AND ($3::text IS NULL OR metadata->>'role' = $3)
       AND ($4::text IS NULL OR metadata->>'action' ILIKE '%' || $4 || '%')
       AND ($5::text IS NULL OR metadata->>'method' = $5)
       AND ($6::text IS NULL OR level = $6)
     ORDER BY created_at DESC LIMIT $1`,
    [limit, userId || null, role || null, action || null, method || null, level || null]
  );
  return result.rows;
}

module.exports = { create, list };
