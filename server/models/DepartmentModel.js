const { query } = require('../config/db');

async function list() {
  const result = await query('SELECT id, name FROM departments ORDER BY LOWER(name), name');
  return result.rows;
}

async function findByName(name) {
  const result = await query('SELECT id, name FROM departments WHERE LOWER(name) = LOWER($1)', [name]);
  return result.rows[0] || null;
}

async function create(name) {
  const result = await query('INSERT INTO departments (name) VALUES ($1) RETURNING id, name', [name]);
  return result.rows[0];
}

async function remove(id) {
  const client = await require('../config/db').pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT id, name FROM departments WHERE id = $1 FOR UPDATE', [id]);
    if (!existing.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    await client.query('UPDATE users SET department = \'\' WHERE LOWER(department) = LOWER($1)', [existing.rows[0].name]);
    await client.query('UPDATE courses SET department = \'\' WHERE LOWER(department) = LOWER($1)', [existing.rows[0].name]);
    await client.query('DELETE FROM departments WHERE id = $1', [id]);
    await client.query('COMMIT');
    return existing.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { list, findByName, create, remove };
