const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const users = require('../models/UserModel');
const departments = require('../models/DepartmentModel');
const otp = require('../models/LoginOtpModel');
const mailer = require('../config/mailer');
const controller = require('../controllers/admin/adminController');

function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
}

test('member creation requires the admin OTP for the exact account details and emails a forced-reset account', async t => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-for-member-creation-only';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  const admin = { id: '22222222-2222-4222-8222-222222222222', email: 'admin@example.test', full_name: 'Admin' };
  const challengeId = '11111111-1111-4111-8111-111111111111';
  const details = { fullName: 'New Tutor', email: 'new@example.test', password: 'temporary-password', role: 'tutor', department: 'Engineering' };
  const queries = [];
  let challenge;
  let sentCode;
  let created;
  let emailed;
  let failEmail = false;
  const client = { async query(sql) { queries.push(sql); }, release() {} };
  t.mock.method(db.pool, 'connect', async () => client);
  t.mock.method(users, 'findById', async () => admin);
  t.mock.method(users, 'findByEmail', async () => null);
  t.mock.method(departments, 'findByName', async name => name === 'Engineering' ? { name } : null);
  t.mock.method(bcrypt, 'hash', async value => `hash:${value}`);
  t.mock.method(mailer, 'isConfigured', () => true);
  t.mock.method(mailer, 'sendOtp', async (_admin, code) => { sentCode = code; });
  t.mock.method(otp, 'create', async (userId, codeHash, purpose, intent) => {
    challenge = { userId, codeHash, purpose, intent, used: false };
    return challengeId;
  });
  t.mock.method(otp, 'verifyAndConsume', async (id, code, _bcrypt, purpose, userId, intent) => {
    if (id !== challengeId || code !== sentCode || purpose !== challenge.purpose || userId !== challenge.userId || intent !== challenge.intent || challenge.used) return { status: 'invalid' };
    challenge.used = true;
    return { status: 'verified' };
  });
  t.mock.method(users, 'create', async data => {
    created = data;
    return { id: 'new-id', full_name: data.fullName, email: data.email, must_reset_password: data.mustResetPassword };
  });
  t.mock.method(mailer, 'sendNewMemberCredentials', async (user, password) => {
    if (failEmail) throw new Error('SMTP failed');
    emailed = { user, password };
  });

  let res = response();
  await controller.requestUserAuthorization({ user: admin, body: details }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(created, undefined);
  assert.equal(challenge.purpose, 'admin_create_user');
  assert.notEqual(challenge.intent.includes(details.password), true);

  res = response();
  await controller.createUser({ user: admin, body: { ...details, role: 'student', challengeId, code: sentCode } }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(created, undefined);
  res = response();
  await controller.createUser({ user: { ...admin, id: 'other' }, body: { ...details, challengeId, code: sentCode } }, res);
  assert.equal(res.statusCode, 401);

  res = response();
  await controller.createUser({ user: admin, body: { ...details, challengeId, code: sentCode } }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(created.mustResetPassword, true);
  assert.equal(created.passwordHash, `hash:${details.password}`);
  assert.equal(emailed.password, details.password);
  assert.deepEqual(queries, ['BEGIN', 'COMMIT']);

  res = response();
  await controller.createUser({ user: admin, body: { ...details, challengeId, code: sentCode } }, res);
  assert.equal(res.statusCode, 401);

  await controller.requestUserAuthorization({ user: admin, body: details }, response());
  failEmail = true;
  res = response();
  await controller.createUser({ user: admin, body: { ...details, challengeId, code: sentCode } }, res);
  assert.equal(res.statusCode, 502);
  assert.deepEqual(queries.slice(-2), ['BEGIN', 'ROLLBACK']);
});

test('member department must already exist', async t => {
  t.mock.method(departments, 'findByName', async () => null);
  const res = response();
  await controller.requestUserAuthorization({ body: { fullName: 'New Tutor', email: 'new@example.test', password: 'temporary-password', role: 'tutor', department: 'Unknown' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /existing department/);
});
