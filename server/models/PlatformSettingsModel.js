const { query } = require('../config/db');

async function get() {
  const result = await query(
    "SELECT setting_value, updated_at FROM platform_settings WHERE setting_key = 'platform'"
  );
  return result.rows[0] || { setting_value: {}, updated_at: null };
}

async function save(settings, userId) {
  const result = await query(`
    INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at)
    VALUES ('platform', $1::jsonb, $2, NOW())
    ON CONFLICT (setting_key) DO UPDATE SET
      setting_value = EXCLUDED.setting_value,
      updated_by = EXCLUDED.updated_by,
      updated_at = NOW()
    RETURNING setting_value, updated_at
  `, [JSON.stringify(settings), userId]);
  return result.rows[0];
}

async function getHomepage() {
  const result = await query(
    "SELECT setting_value, updated_at FROM platform_settings WHERE setting_key = 'homepage'"
  );
  return result.rows[0] || { setting_value: {}, updated_at: null };
}

async function saveHomepage(settings, userId) {
  const result = await query(`
    INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at)
    VALUES ('homepage', $1::jsonb, $2, NOW())
    ON CONFLICT (setting_key) DO UPDATE SET
      setting_value = EXCLUDED.setting_value, updated_by = EXCLUDED.updated_by, updated_at = NOW()
    RETURNING setting_value, updated_at
  `, [JSON.stringify(settings), userId]);
  return result.rows[0];
}

module.exports = { get, save, getHomepage, saveHomepage };
