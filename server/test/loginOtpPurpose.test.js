const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../config/db');
const otp = require('../models/LoginOtpModel');

test('password change OTPs cannot be used for login or another user', async t => {
  const records = [];
  const row = { id: 'challenge', user_id: 'user-one', code_hash: 'hash', intent_hash: null, attempts: 0, consumed_at: null, expires_at: new Date(Date.now() + 60000) };
  const client = {
    async query(sql, params = []) {
      records.push({ sql, params });
      if (sql.includes('FROM login_otps')) {
        const matches = params[1] === 'password_change' && (!params[2] || params[2] === row.user_id) && params[3] === row.intent_hash;
        return { rows: matches ? [row] : [] };
      }
      return { rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const bcrypt = { compare: async () => true };
  assert.equal((await otp.verifyAndConsume('challenge', '123456', bcrypt, 'login')).status, 'invalid');
  assert.equal((await otp.verifyAndConsume('challenge', '123456', bcrypt, 'password_change', 'user-two')).status, 'invalid');
  assert.equal((await otp.verifyAndConsume('challenge', '123456', bcrypt, 'password_change', 'user-one', 'other-intent')).status, 'invalid');
  assert.equal((await otp.verifyAndConsume('challenge', '123456', bcrypt, 'password_change', 'user-one')).status, 'verified');
  assert.ok(records.some(record => record.sql.includes('user_id = $3')));
});
