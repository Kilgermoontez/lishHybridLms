const express = require('express');
const crypto = require('crypto');
const { RtcTokenBuilder, RtcRole } = require('agora-access-token');
const { AccessToken, priviledges } = require('agora-access-token/src/AccessToken');
const { query } = require('../config/db');
const { authenticateToken } = require('../middlewares/authMiddleware');
const recording = require('../services/cloudRecording');
const logger = require('../config/logger');

const router = express.Router();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.use(authenticateToken);

async function authorizeCourse(req, res, next) {
  if (!uuidPattern.test(req.params.courseId)) {
    return res.status(400).json({ error: 'Invalid course ID.' });
  }
  const result = await query(
    `SELECT c.id, c.title, c.tutor_id, c.auto_record,
       EXISTS (SELECT 1 FROM enrollments e
         WHERE e.course_id = c.id AND e.student_id = $2 AND e.status IN ('active', 'completed')) AS enrolled
     FROM courses c WHERE c.id = $1`,
    [req.params.courseId, req.user.id]
  );
  const course = result.rows[0];
  if (!course) return res.status(404).json({ error: 'Course not found.' });
  const isTutor = req.user.role === 'tutor' && course.tutor_id === req.user.id;
  if (!isTutor && !(req.user.role === 'student' && course.enrolled)) {
    return res.status(403).json({ error: 'You cannot access this live stream.' });
  }
  req.liveCourse = course;
  return next();
}

function configured() {
  return /^[a-f0-9]{32}$/i.test(process.env.AGORA_APP_ID || '')
    && /^[a-f0-9]{32}$/i.test(process.env.AGORA_APP_CERTIFICATE || '');
}

function videoToken(channelName, uid) {
  const token = new AccessToken(process.env.AGORA_APP_ID, process.env.AGORA_APP_CERTIFICATE, channelName, uid);
  const expires = Math.floor(Date.now() / 1000) + 300;
  token.addPriviledge(priviledges.kJoinChannel, expires);
  token.addPriviledge(priviledges.kPublishVideoStream, expires);
  return token.build();
}

router.use('/:courseId', authorizeCourse);

router.get('/:courseId', async (req, res) => {
  const schedule = await query(
    `SELECT id, title, starts_at, duration_minutes,
       (starts_at + duration_minutes * INTERVAL '1 minute') AS ends_at
     FROM course_stream_schedule
     WHERE course_id = $1 AND starts_at + duration_minutes * INTERVAL '1 minute' > NOW()
     ORDER BY starts_at LIMIT 1`,
    [req.liveCourse.id]
  );
  const result = await query(
    'SELECT channel_name, started_at FROM course_live_streams WHERE course_id = $1 AND ended_at IS NULL',
    [req.liveCourse.id]
  );
  const next = schedule.rows[0] || null;
  const inWindow = next && new Date(next.starts_at).getTime() <= Date.now()
    && new Date(next.ends_at).getTime() > Date.now();
  const visibleLive = Boolean(result.rowCount && (req.user.role === 'tutor' || inWindow));
  return res.json({
    live: visibleLive,
    channelName: visibleLive ? result.rows[0]?.channel_name || null : null,
    startedAt: visibleLive ? result.rows[0]?.started_at || null : null,
    autoRecord: req.liveCourse.auto_record,
    schedule: next,
    canStart: req.user.role === 'tutor' && Boolean(inWindow),
    countdownTo: next?.starts_at || null,
  });
});

router.put('/:courseId/recording-preference', async (req, res) => {
  if (req.user.role !== 'tutor') return res.status(403).json({ error: 'Only the course tutor can change recording settings.' });
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ error: 'Choose whether to record live classes.' });
  if (req.body.enabled && !recording.isConfigured()) return res.status(503).json({ error: 'Cloud recording is not configured. Contact an administrator.' });
  const result = await query(
    `UPDATE courses SET auto_record = $3 WHERE id = $1 AND tutor_id = $2
     AND NOT EXISTS (SELECT 1 FROM course_live_streams WHERE course_id = $1 AND ended_at IS NULL)
     RETURNING auto_record`, [req.liveCourse.id, req.user.id, req.body.enabled]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'Recording settings cannot be changed while a stream is live.' });
  return res.json({ autoRecord: result.rows[0].auto_record });
});

router.post('/:courseId/start', async (req, res) => {
  if (req.user.role !== 'tutor') return res.status(403).json({ error: 'Only the course tutor can start a stream.' });
  if (!configured()) return res.status(503).json({ error: 'Live streaming is not configured. Contact an administrator.' });
  const schedule = await query(
    `SELECT id, title FROM course_stream_schedule
     WHERE course_id = $1 AND starts_at <= NOW()
       AND starts_at + duration_minutes * INTERVAL '1 minute' > NOW()
     ORDER BY starts_at DESC LIMIT 1`,
    [req.liveCourse.id]
  );
  if (!schedule.rowCount) return res.status(409).json({ error: 'There is no scheduled live class at this time. Start within the instructor-set schedule.' });
  const result = req.body?.rejoinOnly === true ? { rows: [], rowCount: 0 } : await query(
    `INSERT INTO course_live_streams (course_id, channel_name)
     VALUES ($1, $2)
     ON CONFLICT (course_id) DO UPDATE SET channel_name = EXCLUDED.channel_name,
       started_at = NOW(), ended_at = NULL
     WHERE course_live_streams.ended_at IS NOT NULL
     RETURNING channel_name`,
    [req.liveCourse.id, crypto.randomUUID()]
  );
  const current = result.rows[0] || (await query(
    'SELECT channel_name FROM course_live_streams WHERE course_id = $1 AND ended_at IS NULL',
    [req.liveCourse.id]
  )).rows[0];
  if (!current) return res.status(409).json({ error: 'The stream has ended. Please choose whether to record before starting a new class.' });
  const settings = await query('SELECT auto_record FROM courses WHERE id = $1', [req.liveCourse.id]);
  if (settings.rows[0].auto_record) {
    try {
      await recording.start(req.liveCourse.id, current.channel_name);
    } catch (error) {
      if (result.rowCount) {
        await query('UPDATE course_live_streams SET ended_at = NOW() WHERE course_id = $1 AND channel_name = $2 AND ended_at IS NULL', [req.liveCourse.id, current.channel_name]);
      }
      logger.error('cloud_recording_start_failed', { courseId: req.liveCourse.id, error: error.message });
      return res.status(error.status || 502).json({ error: error.status ? error.message : 'Could not start recording. The stream was not started.' });
    }
  }
  return res.json({ channelName: current.channel_name, started: result.rowCount > 0, autoRecord: settings.rows[0].auto_record });
});

router.get('/:courseId/token', async (req, res) => {
  if (!configured()) return res.status(503).json({ error: 'Live streaming is not configured. Contact an administrator.' });
  const result = await query(
    'SELECT channel_name FROM course_live_streams WHERE course_id = $1 AND ended_at IS NULL',
    [req.liveCourse.id]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'This course is not live right now.' });
  const scheduled = await query(
    `SELECT id, title FROM course_stream_schedule
     WHERE course_id = $1 AND starts_at <= NOW()
       AND starts_at + duration_minutes * INTERVAL '1 minute' > NOW() LIMIT 1`,
    [req.liveCourse.id]
  );
  if (!scheduled.rowCount) return res.status(409).json({ error: 'This live class has no active scheduled time. Please wait for the scheduled session or contact the instructor.' });
  const channelName = result.rows[0].channel_name;
  if (req.user.role === 'student') {
    await query(
      `INSERT INTO course_live_attendance
         (course_id, schedule_id, channel_name, stream_title, student_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (channel_name, student_id) DO UPDATE SET last_seen_at = NOW()`,
      [req.liveCourse.id, scheduled.rows[0].id, channelName, scheduled.rows[0].title || req.liveCourse.title, req.user.id]
    );
  }
  const participant = await query(
    `INSERT INTO course_live_participants (channel_name, user_id) VALUES ($1, $2)
     ON CONFLICT (channel_name, user_id) DO UPDATE SET user_id = EXCLUDED.user_id
     RETURNING uid, share_accepted AND last_seen_at > NOW() - INTERVAL '40 seconds' AS sharing`,
    [channelName, req.user.id]
  );
  const uid = Number(participant.rows[0].uid);
  const token = req.user.role === 'student' && participant.rows[0].sharing
    ? videoToken(channelName, uid)
    : RtcTokenBuilder.buildTokenWithUid(
      process.env.AGORA_APP_ID, process.env.AGORA_APP_CERTIFICATE, channelName,
      uid, req.user.role === 'tutor' ? RtcRole.PUBLISHER : RtcRole.SUBSCRIBER, Math.floor(Date.now() / 1000) + 3600
    );
  return res.json({ token, appId: process.env.AGORA_APP_ID, channelName, uid });
});

router.post('/:courseId/presence', async (req, res) => {
  if (!uuidPattern.test(req.body?.channelName || '')) return res.status(400).json({ error: 'A valid stream channel is required.' });
  const presence = await query(
    `UPDATE course_live_participants p SET last_seen_at = NOW(),
       share_accepted = CASE WHEN p.last_seen_at IS NULL OR p.last_seen_at <= NOW() - INTERVAL '40 seconds'
         THEN false ELSE p.share_accepted END
     WHERE p.channel_name = $1 AND p.user_id = $2
       AND EXISTS (SELECT 1 FROM course_live_streams s WHERE s.course_id = $3 AND s.channel_name = p.channel_name AND s.ended_at IS NULL)
     RETURNING share_accepted, (share_invited_at > NOW() - INTERVAL '2 minutes') AS invited`,
    [req.body.channelName, req.user.id, req.liveCourse.id]
  );
  if (!presence.rowCount) return res.status(409).json({ error: 'The live stream is no longer active.' });
  if (req.user.role === 'student') {
    await query(
      `UPDATE course_live_attendance SET last_seen_at = NOW()
       WHERE channel_name = $1 AND student_id = $2 AND left_at IS NULL`,
      [req.body.channelName, req.user.id]
    );
  }
  const students = await query(
    `SELECT u.id, u.full_name FROM course_live_participants p
     JOIN users u ON u.id = p.user_id
     JOIN enrollments e ON e.student_id = u.id AND e.course_id = $2
     WHERE p.channel_name = $1 AND p.last_seen_at > NOW() - INTERVAL '40 seconds'
       AND u.role = 'student' AND u.is_active AND e.status IN ('active', 'completed')
     ORDER BY u.full_name`, [req.body.channelName, req.liveCourse.id]
  );
  return res.json({
    viewers: students.rowCount,
    students: req.user.role === 'tutor' ? students.rows : [],
    invited: !!presence.rows[0].invited && !presence.rows[0].share_accepted,
    sharingAllowed: presence.rows[0].share_accepted,
  });
});

router.post('/:courseId/share/invite', async (req, res) => {
  if (req.user.role !== 'tutor') return res.status(403).json({ error: 'Only the course tutor can invite a student to share.' });
  if (!uuidPattern.test(req.body?.channelName || '') || !uuidPattern.test(req.body?.studentId || '')) {
    return res.status(400).json({ error: 'A valid stream and student are required.' });
  }
  const result = await query(
    `UPDATE course_live_participants p SET share_invited_at = NOW(), share_accepted = false
     FROM users u, enrollments e
     WHERE p.channel_name = $1 AND p.user_id = $2 AND u.id = p.user_id AND u.role = 'student' AND u.is_active
       AND e.student_id = u.id AND e.course_id = $3 AND e.status IN ('active', 'completed')
       AND p.last_seen_at > NOW() - INTERVAL '40 seconds' AND NOT p.share_accepted
       AND EXISTS (SELECT 1 FROM course_live_streams s WHERE s.course_id = $3 AND s.channel_name = p.channel_name AND s.ended_at IS NULL)
     RETURNING p.uid`, [req.body.channelName, req.body.studentId, req.liveCourse.id]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'The student is not currently available to invite.' });
  return res.json({ message: 'Screen-sharing invitation sent.' });
});

router.post('/:courseId/share/accept', async (req, res) => {
  if (req.user.role !== 'student') return res.status(403).json({ error: 'Only an invited student can accept.' });
  if (!uuidPattern.test(req.body?.channelName || '')) return res.status(400).json({ error: 'A valid stream channel is required.' });
  const result = await query(
    `UPDATE course_live_participants p SET share_accepted = true, share_invited_at = NULL
     WHERE p.channel_name = $1 AND p.user_id = $2 AND p.last_seen_at > NOW() - INTERVAL '40 seconds'
       AND p.share_invited_at > NOW() - INTERVAL '2 minutes'
       AND EXISTS (SELECT 1 FROM course_live_streams s WHERE s.course_id = $3 AND s.channel_name = p.channel_name AND s.ended_at IS NULL)
     RETURNING uid`, [req.body.channelName, req.user.id, req.liveCourse.id]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'The screen-sharing invitation expired or the stream ended.' });
  return res.json({ token: videoToken(req.body.channelName, Number(result.rows[0].uid)) });
});

router.post('/:courseId/share/stop', async (req, res) => {
  if (req.user.role !== 'student') return res.status(403).json({ error: 'Only a student can end their screen share.' });
  if (!uuidPattern.test(req.body?.channelName || '')) return res.status(400).json({ error: 'A valid stream channel is required.' });
  await query('UPDATE course_live_participants SET share_invited_at = NULL, share_accepted = false WHERE channel_name = $1 AND user_id = $2', [req.body.channelName, req.user.id]);
  return res.json({ message: 'Screen sharing ended.' });
});

router.post('/:courseId/leave', async (req, res) => {
  if (!uuidPattern.test(req.body?.channelName || '')) return res.status(400).json({ error: 'A valid stream channel is required.' });
  await query('UPDATE course_live_participants SET last_seen_at = NULL, share_invited_at = NULL, share_accepted = false WHERE channel_name = $1 AND user_id = $2', [req.body.channelName, req.user.id]);
  if (req.user.role === 'student') {
    await query(
      `UPDATE course_live_attendance SET left_at = NOW(), last_seen_at = NOW()
       WHERE channel_name = $1 AND student_id = $2 AND left_at IS NULL`,
      [req.body.channelName, req.user.id]
    );
  }
  return res.status(204).end();
});

router.get('/:courseId/attendance', async (req, res) => {
  if (req.user.role !== 'tutor') return res.status(403).json({ error: 'Only the course tutor can view attendance.' });
  const result = await query(
    `SELECT a.id, a.stream_title, a.joined_at, a.left_at, a.last_seen_at,
       u.id AS student_id, u.full_name,
       COALESCE(EXTRACT(EPOCH FROM (COALESCE(a.left_at, a.last_seen_at) - a.joined_at)), 0)::int AS attended_seconds
     FROM course_live_attendance a JOIN users u ON u.id = a.student_id
     WHERE a.course_id = $1 AND a.joined_at >= NOW() - INTERVAL '30 days'
     ORDER BY a.joined_at DESC`,
    [req.liveCourse.id]
  );
  return res.json({ attendance: result.rows });
});

router.post('/:courseId/recording/start', async (req, res) => {
  if (req.user.role !== 'tutor') return res.status(403).json({ error: 'Only the course tutor can start a recording.' });
  if (!req.liveCourse.auto_record) return res.status(409).json({ error: 'Automatic recording is not enabled for this course.' });
  const result = await query('SELECT channel_name FROM course_live_streams WHERE course_id = $1 AND ended_at IS NULL', [req.liveCourse.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'This course is not live right now.' });
  try {
    await recording.start(req.liveCourse.id, result.rows[0].channel_name);
    return res.json({ message: 'Recording started.' });
  } catch (error) {
    logger.error('cloud_recording_start_failed', { courseId: req.liveCourse.id, error: error.message });
    return res.status(error.status || 502).json({ error: error.status ? error.message : 'Could not start recording. The stream was not recorded.' });
  }
});

router.get('/:courseId/recordings', async (req, res) => {
  const result = await query(
    `SELECT id, status, started_at, ended_at, expires_at, jsonb_array_length(files) AS parts
     FROM course_recordings WHERE course_id = $1 AND expires_at > NOW()
       AND (status = 'ready' OR ($2 AND status IN ('starting', 'recording', 'stopping', 'failed')))
     ORDER BY started_at DESC`, [req.liveCourse.id, req.user.role === 'tutor']
  );
  return res.json({ recordings: result.rows });
});

router.get('/:courseId/recordings/:recordingId/:part', async (req, res) => {
  if (!uuidPattern.test(req.params.recordingId) || !/^\d+$/.test(req.params.part)) return res.status(400).json({ error: 'Invalid recording.' });
  const result = await query(
    `SELECT files, expires_at FROM course_recordings WHERE id = $1 AND course_id = $2
     AND status = 'ready' AND expires_at > NOW()`, [req.params.recordingId, req.liveCourse.id]
  );
  const item = result.rows[0];
  const file = item?.files[Number(req.params.part)];
  if (!file) return res.status(404).json({ error: 'Recording not found or expired.' });
  try { return res.json({ url: await recording.signedUrl(file, item.expires_at) }); }
  catch (error) {
    logger.error('recording_playback_failed', { recordingId: req.params.recordingId, error: error.message });
    return res.status(502).json({ error: 'Could not open the recording. Please try again later.' });
  }
});

router.post('/:courseId/end', async (req, res) => {
  if (req.user.role !== 'tutor') return res.status(403).json({ error: 'Only the course tutor can end a stream.' });
  if (typeof req.body?.channelName !== 'string' || !uuidPattern.test(req.body.channelName)) {
    return res.status(400).json({ error: 'A valid stream channel is required.' });
  }
  const stream = await query('SELECT channel_name FROM course_live_streams WHERE course_id = $1 AND channel_name = $2 AND ended_at IS NULL', [req.liveCourse.id, req.body.channelName]);
  if (!stream.rowCount) return res.status(409).json({ error: 'This stream is no longer active.' });
  let recordingError = false;
  let recorded = false;
  if (req.liveCourse.auto_record) {
    try {
      await recording.stop(req.body.channelName);
      recorded = true;
    }
    catch (error) {
      recordingError = true;
      logger.error('cloud_recording_stop_failed', { courseId: req.liveCourse.id, error: error.message });
    }
  }
  const result = await query(
    `UPDATE course_live_streams SET ended_at = NOW()
     WHERE course_id = $1 AND channel_name = $2 AND ended_at IS NULL RETURNING course_id`,
    [req.liveCourse.id, req.body.channelName]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'This stream is no longer active.' });
  return res.json({
    message: recordingError ? 'Live stream ended, but the recording could not be saved. Contact an administrator.'
      : recorded ? 'Live stream ended and the recording was saved.'
        : 'Live stream ended without a recording. This session cannot be saved.',
    recordingError, recorded,
  });
});

module.exports = router;
