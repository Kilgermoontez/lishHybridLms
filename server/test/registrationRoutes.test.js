const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const express = require('express');
const users = require('../models/UserModel');

test('only administrators can create accounts and students cannot bypass acceptance', async t => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-secret-for-registration-routes';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  t.mock.method(users, 'findById', async id => ({
    id, role: id === 'admin-id' ? 'admin' : 'student', email: `${id}@example.test`, is_active: true,
  }));
  t.mock.method(users, 'findByEmail', async () => null);
  const created = [];
  t.mock.method(users, 'create', async data => {
    created.push(data);
    return { id: 'new-id', full_name: data.fullName, email: data.email, role: data.role };
  });
  t.mock.method(bcrypt, 'hash', async () => 'hashed-password');
  const app = express();
  app.use(express.json());
  app.use('/api/auth', require('../routes/authRoutes'));
  app.use('/api/admin', require('../routes/adminRoutes'));
  app.use('/api/student', require('../routes/studentRoutes'));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const token = id => jwt.sign({}, process.env.JWT_SECRET, { subject: id });
  const body = role => ({ fullName: 'New Member', email: 'new@example.test', password: 'strong-password', role });
  const post = (path, data, id) => fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(id ? { authorization: `Bearer ${token(id)}` } : {}) },
    body: JSON.stringify(data),
  });

  assert.equal((await post('/auth/register', body('student'))).status, 404);
  assert.equal((await post('/admin/users', body('student'))).status, 401);
  assert.equal((await post('/admin/users', body('student'), 'student-id')).status, 403);
  assert.equal((await post('/student/courses/11111111-1111-4111-8111-111111111111/enroll', {}, 'student-id')).status, 404);
  assert.equal(created.length, 0);
  for (const role of ['admin', 'tutor', 'student', 'accountant']) {
    assert.equal((await post('/admin/users', body(role), 'admin-id')).status, 201);
  }
  assert.deepEqual(created.map(user => user.role), ['admin', 'tutor', 'student', 'accountant']);
});
