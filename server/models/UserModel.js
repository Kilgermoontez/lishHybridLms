const { query } = require('../config/db');

const publicFields = 'id, full_name, email, role, is_active, is_super_admin, admin_permissions, must_reset_password, department, created_at';

async function findByEmail(email) {
  const result = await query(
    `SELECT ${publicFields}, password_hash FROM users WHERE email = $1`,
    [email.toLowerCase()]
  );
  return result.rows[0] || null;
}

async function findById(id) {
  const result = await query(`SELECT ${publicFields} FROM users WHERE id = $1`, [id]);
  return result.rows[0] || null;
}

async function findProfileById(id) {
  const result = await query(
    `SELECT ${publicFields},
       CASE WHEN profile_image IS NOT NULL THEN 'data:' || profile_image_type || ';base64,' || replace(encode(profile_image, 'base64'), E'\\n', '') ELSE NULL END AS profile_image_url
     FROM users WHERE id = $1`, [id]
  );
  return result.rows[0] || null;
}

async function updateProfile(id, fullName, image, imageType) {
  await query(
    `UPDATE users SET full_name = $2, profile_image = COALESCE($3, profile_image),
       profile_image_type = COALESCE($4, profile_image_type) WHERE id = $1`,
    [id, fullName, image, imageType]
  );
  return findProfileById(id);
}

async function create({ fullName, email, passwordHash, role = 'student', department = '', mustResetPassword = false }, execute = query) {
  const permissions = role === 'support' ? ['support'] : null;
  const result = await execute(
    `INSERT INTO users (full_name, email, password_hash, role, department, must_reset_password, admin_permissions)
     VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::jsonb, '["overview","courses","applications","payments","payroll","users","logs","settings","homepage","support"]'::jsonb))
     RETURNING ${publicFields}`,
    [fullName.trim(), email.toLowerCase(), passwordHash, role, department.trim(), mustResetPassword, permissions ? JSON.stringify(permissions) : null]
  );
  return result.rows[0];
}

async function list() {
  const result = await query(`SELECT ${publicFields} FROM users ORDER BY created_at DESC`);
  return result.rows;
}

async function changeRole(id, role) {
  const result = await query(
    `UPDATE users SET role = $2 WHERE id = $1 RETURNING ${publicFields}`,
    [id, role]
  );
  return result.rows[0] || null;
}

async function updateAdminPermissions(id, permissions) {
  const result = await query(
    `UPDATE users SET admin_permissions = $2::jsonb WHERE id = $1 AND role IN ('admin', 'support')
     RETURNING ${publicFields}`,
    [id, JSON.stringify(permissions)]
  );
  return result.rows[0] || null;
}

async function updateManagementFields(id, { isActive, mustResetPassword, department }) {
  const result = await query(
    `UPDATE users SET
       is_active = COALESCE($2, is_active),
       must_reset_password = COALESCE($3, must_reset_password),
       department = COALESCE($4, department)
     WHERE id = $1 RETURNING ${publicFields}`,
    [id, isActive ?? null, mustResetPassword ?? null, department ?? null]
  );
  return result.rows[0] || null;
}

async function updatePassword(id, passwordHash) {
  const result = await query(
    `UPDATE users SET password_hash = $2, must_reset_password = false
     WHERE id = $1 RETURNING ${publicFields}`,
    [id, passwordHash]
  );
  return result.rows[0] || null;
}

module.exports = {
  findByEmail, findById, findProfileById, updateProfile, create, list, changeRole, updateManagementFields, updatePassword, updateAdminPermissions,
};
