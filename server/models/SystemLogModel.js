const { query } = require('../config/db');

async function create(level, message, metadata = {}) {
  await query(
    `INSERT INTO system_logs (level, message, metadata)
     VALUES ($1, $2, $3::jsonb || jsonb_build_object('registrationNumbers',
       COALESCE((SELECT jsonb_agg(registration_number ORDER BY registration_number)
         FROM enrollments WHERE student_id = $4::uuid AND registration_number IS NOT NULL), '[]'::jsonb)))`,
    [level, message, JSON.stringify(metadata), metadata.userId || null]
  );
}

async function list(limit = 100) {
  const result = await query(
    'SELECT id, level, message, metadata, created_at FROM system_logs ORDER BY created_at DESC LIMIT $1',
    [limit]
  );
  return result.rows;
}

module.exports = { create, list };
