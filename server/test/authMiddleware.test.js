const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const UserModel = require('../models/UserModel');
const { authenticateToken } = require('../middlewares/authMiddleware');

function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
}

test('reset tokens cannot access the portal and forced resets cannot bypass password change', async t => {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-with-more-than-32-characters';
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  });
  const user = { id: 'user-id', role: 'student', email: 'student@example.test', is_active: true, must_reset_password: true };
  t.mock.method(UserModel, 'findById', async () => user);
  const accessToken = jwt.sign({}, process.env.JWT_SECRET, { subject: user.id });
  const resetToken = jwt.sign({ resetAuth: true }, process.env.JWT_SECRET, { subject: user.id });
  async function check(token, method, path) {
    const res = response();
    let continued = false;
    await authenticateToken({ get: () => `Bearer ${token}`, method, originalUrl: path }, res, () => { continued = true; });
    return { res, continued };
  }
  assert.equal((await check(resetToken, 'GET', '/api/auth/me')).res.statusCode, 401);
  assert.equal((await check(accessToken, 'GET', '/api/student/learning')).res.statusCode, 403);
  assert.equal((await check(accessToken, 'POST', '/api/auth/password/otp')).continued, true);
  assert.equal((await check(accessToken, 'PATCH', '/api/auth/password')).continued, true);
  user.must_reset_password = false;
  assert.equal((await check(accessToken, 'GET', '/api/student/learning')).continued, true);
});
