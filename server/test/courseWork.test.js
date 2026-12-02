const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const db = require('../config/db');
const auth = require('../middlewares/authMiddleware');

const courseId = '11111111-1111-4111-8111-111111111111';
const tutorId = '22222222-2222-4222-8222-222222222222';
const studentId = '33333333-3333-4333-8333-333333333333';
const otherId = '44444444-4444-4444-8444-444444444444';
const assignmentId = '55555555-5555-4555-8555-555555555555';
const stepId = '66666666-6666-4666-8666-666666666666';

test('course work is restricted to the tutor and enrolled students', async t => {
  const writes = [];
  t.mock.method(auth, 'authenticateToken', (req, _res, next) => {
    req.user = { id: req.get('x-id'), role: req.get('x-role') };
    next();
  });
  t.mock.method(db, 'query', async (sql, params) => {
    if (sql.includes('FROM courses c')) return { rows: [{ id: courseId, tutor_id: tutorId, enrolled: params[1] === studentId }], rowCount: 1 };
    if (sql.includes('SELECT id FROM course_steps')) return { rows: [{ id: stepId }], rowCount: 1 };
    if (sql.includes('SELECT due_at, submission_types')) return { rows: [{ due_at: new Date('2099-01-01'), submission_types: ['document', 'image', 'video'], video_max_minutes: 10 }], rowCount: 1 };
    if (sql.includes('SELECT id FROM course_assignments')) return { rows: [{ id: assignmentId }], rowCount: 1 };
    if (/INSERT INTO|UPDATE course_steps|DELETE FROM/.test(sql)) {
      writes.push({ sql, params });
      if (sql.includes('course_assignment_submissions')) return { rows: [{ id: stepId }], rowCount: 1 };
      return { rows: [{ id: assignmentId }], rowCount: 1 };
    }
    if (sql.includes('FROM enrollments e')) return { rows: [{ full_name: 'Student', id: stepId }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
  const app = express();
  app.use(express.json());
  app.use('/steps', require('../routes/courseStepsRoutes'));
  app.use('/assignments', require('../routes/courseAssignmentsRoutes'));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = (id, role) => ({ 'x-id': id, 'x-role': role });
  async function json(path, method, id, role, body) {
    return fetch(base + path, { method, headers: { ...headers(id, role), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }
  assert.equal((await json(`/steps/${courseId}`, 'POST', studentId, 'student', { title: 'Topic', instructions: '', position: 1, estimatedHours: 3 })).status, 403);
  assert.equal((await json(`/steps/${courseId}`, 'POST', tutorId, 'tutor', { title: 'Topic', instructions: 'Study', position: 1, estimatedHours: 3 })).status, 201);
  assert.equal((await json(`/steps/${courseId}/${stepId}/progress`, 'PUT', otherId, 'student', { completed: true })).status, 403);
  assert.equal((await json(`/steps/${courseId}/${stepId}/progress`, 'PUT', studentId, 'student', { completed: true })).status, 200);
  assert.equal((await json(`/steps/${courseId}/${stepId}/progress`, 'PUT', tutorId, 'tutor', { completed: true })).status, 403);

  const document = () => new Blob(['%PDF-1.4 test'], { type: 'application/pdf' });
  const bad = new FormData();
  bad.set('title', 'Assignment');
  bad.set('video', new Blob(['not a video']), 'guide.mp4');
  assert.equal((await fetch(`${base}/assignments/${courseId}`, { method: 'POST', headers: headers(tutorId, 'tutor'), body: bad })).status, 400);
  const create = new FormData();
  create.set('title', 'Assignment');
  create.set('dueAt', '2099-01-01T12:00:00.000Z');
  create.set('submissionTypes', '["document","image","video"]');
  create.set('document', document(), 'assignment.pdf');
  assert.equal((await fetch(`${base}/assignments/${courseId}`, { method: 'POST', headers: headers(tutorId, 'tutor'), body: create })).status, 201);
  const submit = new FormData();
  submit.set('documents', document(), 'answer.pdf');
  assert.equal((await fetch(`${base}/assignments/${courseId}/${assignmentId}/submission`, { method: 'POST', headers: headers(studentId, 'student'), body: submit })).status, 201);
  assert.equal((await fetch(`${base}/assignments/${courseId}/${assignmentId}/submissions`, { headers: headers(studentId, 'student') })).status, 403);
  assert.equal((await fetch(`${base}/assignments/${courseId}/${assignmentId}/submissions`, { headers: headers(tutorId, 'tutor') })).status, 200);
  assert.equal(writes.filter(write => write.sql.includes('course_assignment_submissions')).length, 1);
});
