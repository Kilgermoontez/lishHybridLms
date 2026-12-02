const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const auth = require('../middlewares/authMiddleware');
const courses = require('../models/CourseModel');

test('only admins approve the reviewed version, separately from tutor course submission', async t => {
  t.mock.method(auth, 'authenticateToken', (req, _res, next) => {
    req.user = { id: 'user', role: req.get('x-role') };
    next();
  });
  let created;
  t.mock.method(courses, 'create', async (_id, data) => {
    created = data;
    return { id: 'course', review_status: 'pending', status: 'draft' };
  });
  let approved = false;
  t.mock.method(courses, 'approve', async (_id, version) => {
    if (version !== 2 || approved) return null;
    approved = true;
    return { id: 'course', review_status: 'approved', status: 'draft' };
  });
  const app = express();
  app.use(express.json());
  app.use('/admin', require('../routes/adminRoutes'));
  app.use('/tutor', require('../routes/tutorRoutes'));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (path, role, body) => fetch(base + path, {
    method: 'POST', headers: { 'x-role': role, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const suggestion = { title: 'Digital skills', publiclyListed: true, adminCreated: true };
  assert.equal((await send('/tutor/courses', 'tutor', { ...suggestion, status: 'published' })).status, 403);
  assert.equal((await send('/tutor/courses', 'tutor', suggestion)).status, 201);
  assert.equal(created.publiclyListed, false);
  assert.equal(created.adminCreated, false);
  assert.equal((await send('/admin/courses/course/approve', 'tutor', { reviewVersion: 2 })).status, 403);
  assert.equal((await send('/admin/courses/course/approve', 'admin', { reviewVersion: '2' })).status, 400);
  assert.equal((await send('/admin/courses/course/approve', 'admin', { reviewVersion: 1 })).status, 409);
  const response = await send('/admin/courses/course/approve', 'admin', { reviewVersion: 2 });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).course.status, 'draft');
  assert.equal((await send('/admin/courses/course/approve', 'admin', { reviewVersion: 2 })).status, 409);
});
