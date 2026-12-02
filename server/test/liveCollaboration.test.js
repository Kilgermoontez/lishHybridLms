const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { AccessToken } = require('agora-access-token/src/AccessToken');
const db = require('../config/db');
const auth = require('../middlewares/authMiddleware');

const courseId = '11111111-1111-4111-8111-111111111111';
const tutorId = '22222222-2222-4222-8222-222222222222';
const studentId = '33333333-3333-4333-8333-333333333333';
const otherId = '44444444-4444-4444-8444-444444444444';
const channel = '55555555-5555-4555-8555-555555555555';

test('screen-sharing invitations require the owning tutor and student acceptance', async t => {
  const oldId = process.env.AGORA_APP_ID;
  const oldCertificate = process.env.AGORA_APP_CERTIFICATE;
  process.env.AGORA_APP_ID = 'a'.repeat(32);
  process.env.AGORA_APP_CERTIFICATE = 'b'.repeat(32);
  t.after(() => {
    if (oldId === undefined) delete process.env.AGORA_APP_ID; else process.env.AGORA_APP_ID = oldId;
    if (oldCertificate === undefined) delete process.env.AGORA_APP_CERTIFICATE; else process.env.AGORA_APP_CERTIFICATE = oldCertificate;
  });
  let invited = false;
  let accepted = false;
  t.mock.method(auth, 'authenticateToken', (req, _res, next) => {
    req.user = { id: req.get('x-id'), role: req.get('x-role') };
    next();
  });
  t.mock.method(db, 'query', async (sql, params) => {
    if (sql.includes('FROM courses c')) return { rows: [{ id: courseId, tutor_id: tutorId, enrolled: params[1] === studentId }], rowCount: 1 };
    if (sql.includes('FROM course_stream_schedule')) return { rows: [{ id: 'schedule' }], rowCount: 1 };
    if (sql.includes('course_live_attendance')) return { rows: [], rowCount: 1 };
    if (sql.includes('INSERT INTO course_live_participants')) return { rows: [{ uid: 7, sharing: accepted }], rowCount: 1 };
    if (sql.includes('SELECT channel_name FROM course_live_streams')) return { rows: [{ channel_name: channel }], rowCount: 1 };
    if (sql.includes('SET share_invited_at = NOW()')) {
      if (params[1] !== studentId) return { rows: [], rowCount: 0 };
      invited = true; return { rows: [{ uid: 7 }], rowCount: 1 };
    }
    if (sql.includes('SET share_accepted = true')) {
      if (!invited || params[1] !== studentId) return { rows: [], rowCount: 0 };
      invited = false; accepted = true; return { rows: [{ uid: 7 }], rowCount: 1 };
    }
    if (sql.includes('SET share_invited_at = NULL')) { invited = false; accepted = false; return { rows: [], rowCount: 1 }; }
    if (sql.includes('SET last_seen_at = NOW()')) return { rows: [{ invited, share_accepted: accepted }], rowCount: 1 };
    if (sql.includes('SELECT u.id, u.full_name')) return { rows: [{ id: studentId, full_name: 'Student' }], rowCount: 1 };
    if (sql.includes('FROM course_recordings')) return { rows: params[1] ? [{ status: 'failed' }] : [], rowCount: params[1] ? 1 : 0 };
    throw new Error(`Unexpected query: ${sql}`);
  });
  const app = express();
  app.use(express.json());
  app.use('/live', require('../routes/liveCourseRoutes'));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/live/${courseId}`;
  async function request(path, id, role, body) {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-id': id, 'x-role': role, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  }
  const body = { channelName: channel };
  assert.equal((await request('/share/accept', studentId, 'student', body)).status, 409);
  assert.equal((await request('/share/invite', studentId, 'student', { ...body, studentId })).status, 403);
  assert.equal((await request('/share/invite', otherId, 'tutor', { ...body, studentId })).status, 403);
  assert.equal((await request('/share/invite', tutorId, 'tutor', { ...body, studentId })).status, 200);
  assert.equal((await request('/presence', studentId, 'student', body)).body.invited, true);
  const grant = await request('/share/accept', studentId, 'student', body);
  assert.equal(grant.status, 200);
  const token = new AccessToken('', '', '', '');
  assert.equal(token.fromString(grant.body.token), true);
  assert.ok(token.messages[3]);
  assert.equal(token.messages[2], undefined);
  assert.equal((await request('/token', studentId, 'student')).body.uid, 7);
  assert.equal((await request('/share/stop', studentId, 'student', body)).status, 200);
  const viewer = await request('/token', studentId, 'student');
  const viewerToken = new AccessToken('', '', '', '');
  viewerToken.fromString(viewer.body.token);
  assert.equal(viewerToken.messages[3], undefined);
  assert.equal((await request('/presence', studentId, 'student', body)).body.students.length, 0);
  assert.equal((await request('/presence', tutorId, 'tutor', body)).body.students.length, 1);
  assert.equal((await request('/recordings', otherId, 'student')).status, 403);
  assert.equal((await request('/recordings', studentId, 'student')).body.recordings.length, 0);
  assert.equal((await request('/recordings', tutorId, 'tutor')).body.recordings[0].status, 'failed');
});
