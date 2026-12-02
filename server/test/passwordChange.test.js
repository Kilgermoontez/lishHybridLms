const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const controller = require('../controllers/authController');
const otp = require('../models/LoginOtpModel');
const users = require('../models/UserModel');

function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
}

test('password changes require an OTP for the current account and purpose', async t => {
  const challengeId = '11111111-1111-4111-8111-111111111111';
  const user = { id: '22222222-2222-4222-8222-222222222222', email: 'test@example.test' };
  let allowed = false;
  t.mock.method(otp, 'verifyAndConsume', async (id, code, _bcrypt, purpose, userId) => {
    assert.equal(id, challengeId);
    assert.equal(code, '123456');
    assert.equal(purpose, 'password_change');
    assert.equal(userId, user.id);
    return { status: allowed ? 'verified' : 'invalid' };
  });
  let changed = false;
  t.mock.method(users, 'updatePassword', async () => { changed = true; return user; });
  t.mock.method(users, 'findProfileById', async () => user);
  t.mock.method(bcrypt, 'hash', async () => 'hash');
  const req = { user, body: { password: 'a-strong-password', challengeId, code: '123456' } };
  let res = response();
  await controller.changePassword(req, res);
  assert.equal(res.statusCode, 401);
  assert.equal(changed, false);
  allowed = true;
  res = response();
  await controller.changePassword(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(changed, true);
});
