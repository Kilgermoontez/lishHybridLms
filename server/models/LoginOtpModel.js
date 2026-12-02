const { pool, query } = require('../config/db');

async function create(userId, codeHash, purpose = 'login') {
  await query(
    `UPDATE login_otps SET consumed_at = NOW()
     WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL`,
    [userId, purpose]
  );
  const result = await query(
    `INSERT INTO login_otps (user_id, code_hash, expires_at, purpose)
     VALUES ($1, $2, NOW() + INTERVAL '10 minutes', $3)
     RETURNING id`,
    [userId, codeHash, purpose]
  );
  return result.rows[0].id;
}

async function verifyAndConsume(challengeId, code, bcrypt, purpose = 'login', userId = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id, user_id, code_hash, expires_at, attempts, consumed_at
       FROM login_otps WHERE id = $1 AND purpose = $2 AND ($3::uuid IS NULL OR user_id = $3) FOR UPDATE`,
      [challengeId, purpose, userId]
    );
    const otp = result.rows[0];
    if (!otp || otp.consumed_at) {
      await client.query('ROLLBACK');
      return { status: 'invalid' };
    }
    if (new Date(otp.expires_at) <= new Date()) {
      await client.query('UPDATE login_otps SET consumed_at = NOW() WHERE id = $1', [otp.id]);
      await client.query('COMMIT');
      return { status: 'expired' };
    }
    if (otp.attempts >= 5) {
      await client.query('ROLLBACK');
      return { status: 'locked' };
    }

    const matches = await bcrypt.compare(code, otp.code_hash);
    if (!matches) {
      const attempts = otp.attempts + 1;
      await client.query(
        `UPDATE login_otps
         SET attempts = $2, consumed_at = CASE WHEN $2 >= 5 THEN NOW() ELSE consumed_at END
         WHERE id = $1`,
        [otp.id, attempts]
      );
      await client.query('COMMIT');
      return { status: attempts >= 5 ? 'locked' : 'mismatch' };
    }

    await client.query('UPDATE login_otps SET consumed_at = NOW() WHERE id = $1', [otp.id]);
    await client.query('COMMIT');
    return { status: 'verified', userId: otp.user_id };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { create, verifyAndConsume };
