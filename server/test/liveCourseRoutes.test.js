const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const db = require('../config/db');
const auth = require('../middlewares/authMiddleware');
const { AccessToken } = require('agora-access-token/src/AccessToken');
const crc32 = require('crc-32');
const recording = require('../services/cloudRecording');
const logger = require('../config/logger');

const courseId = '11111111-1111-4111-8111-111111111111';
const tutorId = '22222222-2222-4222-8222-222222222222';
const studentId = '33333333-3333-4333-8333-333333333333';
const otherId = '44444444-4444-4444-8444-444444444444';

test('course streams enforce enrollment and tutor ownership through their lifecycle', async t => {
  const previousId = process.env.AGORA_APP_ID;
  const previousCertificate = process.env.AGORA_APP_CERTIFICATE;
  process.env.AGORA_APP_ID = 'a'.repeat(32);
  process.env.AGORA_APP_CERTIFICATE = 'b'.repeat(32);
  t.after(() => {
    if (previousId === undefined) delete process.env.AGORA_APP_ID;
    else process.env.AGORA_APP_ID = previousId;
    if (previousCertificate === undefined) delete process.env.AGORA_APP_CERTIFICATE;
    else process.env.AGORA_APP_CERTIFICATE = previousCertificate;
  });

  let stream = null;
  let autoRecord = false;
  const uids = new Map([[tutorId, 101], [studentId, 102]]);
  t.mock.method(auth, 'authenticateToken', (req, _res, next) => {
    req.user = {
      id: req.get('x-user-id'),
      role: req.get('x-user-role'),
    };
    next();
  });
  t.mock.method(db, 'query', async (sql, params) => {
    if (sql.includes('FROM courses c')) {
      return { rows: [{ id: courseId, title: 'Course', tutor_id: tutorId, enrolled: params[1] === studentId, auto_record: autoRecord }], rowCount: 1 };
    }
    if (sql.includes('SELECT auto_record FROM courses')) {
      return { rows: [{ auto_record: autoRecord }], rowCount: 1 };
    }
    if (sql.includes('FROM course_stream_schedule')) {
      const startsAt = new Date(Date.now() - 60000);
      return { rows: [{ id: 'schedule', title: 'Scheduled class', starts_at: startsAt, ends_at: new Date(Date.now() + 3600000), duration_minutes: 60 }], rowCount: 1 };
    }
    if (sql.includes('course_live_attendance')) return { rows: [{ id: 'attendance' }], rowCount: 1 };
    if (sql.includes('INSERT INTO course_live_streams')) {
      if (stream) return { rows: [], rowCount: 0 };
      stream = params[1];
      return { rows: [{ channel_name: stream }], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO course_live_participants')) {
      return { rows: [{ uid: uids.get(params[1]) }], rowCount: 1 };
    }
    if (sql.includes('SELECT') && sql.includes('course_live_streams')) {
      return stream
        ? { rows: [{ channel_name: stream, started_at: new Date() }], rowCount: 1 }
        : { rows: [], rowCount: 0 };
    }
    if (sql.includes('UPDATE course_live_streams')) {
      if (stream !== params[1]) return { rows: [], rowCount: 0 };
      stream = null;
      return { rows: [{ course_id: courseId }], rowCount: 1 };
    }
    throw new Error(`Unexpected query: ${sql}`);
  });
  const app = express();
  app.use(express.json());
  app.use('/live-courses', require('../routes/liveCourseRoutes'));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/live-courses/${courseId}`;
  async function request(path, id, role, method = 'GET', body) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'x-user-id': id, 'x-user-role': role, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  }

  assert.equal((await request('/token', studentId, 'student')).status, 404);
  assert.equal((await request('/start', studentId, 'student', 'POST')).status, 403);
  assert.equal((await request('/start', otherId, 'tutor', 'POST')).status, 403);
  assert.equal((await request('/token', otherId, 'student')).status, 403);

  process.env.AGORA_APP_ID = '';
  assert.equal((await request('/start', tutorId, 'tutor', 'POST')).status, 503);
  process.env.AGORA_APP_ID = 'a'.repeat(32);

  assert.equal((await request('/start', tutorId, 'tutor', 'POST', { rejoinOnly: true })).status, 409);
  const start = await request('/start', tutorId, 'tutor', 'POST');
  assert.equal(start.status, 200);
  assert.equal(start.body.started, true);
  const rejoin = await request('/start', tutorId, 'tutor', 'POST', { rejoinOnly: true });
  assert.equal(rejoin.body.started, false);
  assert.equal(rejoin.body.channelName, start.body.channelName);

  for (const [id, role, canPublish] of [[tutorId, 'tutor', true], [studentId, 'student', false]]) {
    const response = await request('/token', id, role);
    assert.equal(response.status, 200);
    assert.equal(response.body.uid, uids.get(id));
    assert.equal(response.body.channelName, start.body.channelName);
    const token = new AccessToken('', '', '', '');
    assert.equal(token.fromString(response.body.token), true);
    assert.equal(token.crc_uid, crc32.str(String(uids.get(id))) >>> 0);
    assert.equal(token.crc_channel_name, crc32.str(start.body.channelName) >>> 0);
    assert.equal(Boolean(token.messages[2]), canPublish);
    assert.equal(Boolean(token.messages[3]), canPublish);
  }
  assert.equal((await request('/end', studentId, 'student', 'POST', { channelName: stream })).status, 403);
  assert.equal((await request('/end', tutorId, 'tutor', 'POST', { channelName: otherId })).status, 409);
  const unrecordedEnd = await request('/end', tutorId, 'tutor', 'POST', { channelName: stream });
  assert.equal(unrecordedEnd.status, 200);
  assert.equal(unrecordedEnd.body.recorded, false);
  assert.match(unrecordedEnd.body.message, /without a recording/);
  assert.equal((await request('/token', studentId, 'student')).status, 404);

  autoRecord = true;
  t.mock.method(logger, 'error', () => {});
  const startRecording = t.mock.method(recording, 'start', async () => {});
  const stopRecording = t.mock.method(recording, 'stop', async () => { throw new Error('upload failed'); });
  const recordedStart = await request('/start', tutorId, 'tutor', 'POST');
  assert.equal(recordedStart.status, 200);
  assert.equal(startRecording.mock.callCount(), 1);
  const end = await request('/end', tutorId, 'tutor', 'POST', { channelName: stream });
  assert.equal(end.body.recordingError, true);
  assert.equal(end.body.recorded, false);
  assert.equal(stopRecording.mock.callCount(), 1);
  stopRecording.mock.mockImplementation(async () => {});
  assert.equal((await request('/start', tutorId, 'tutor', 'POST')).status, 200);
  const saved = await request('/end', tutorId, 'tutor', 'POST', { channelName: stream });
  assert.equal(saved.body.recorded, true);
  assert.match(saved.body.message, /recording was saved/);
  startRecording.mock.mockImplementation(async () => { throw new Error('recording unavailable'); });
  assert.equal((await request('/start', tutorId, 'tutor', 'POST')).status, 502);
  assert.equal(stream, null);
});
