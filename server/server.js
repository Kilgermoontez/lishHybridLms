require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path'); // Added for serving static files
const { query, initializeDatabase, pool } = require('./config/db');
const logger = require('./config/logger');
const { requestLogger } = require('./middlewares/requestLogger');

const app = express();
const port = Number(process.env.PORT || 5001);
const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: false, // Allows images to load cross-origin if frontend is on a different port
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS.'));
  },
}));
app.use(express.json({ limit: '1mb' }));
app.use(requestLogger);

// Serve the uploads folder statically so the frontend can access the images
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.get('/api/health', async (_req, res) => {
  await query('SELECT 1');
  res.json({ status: 'ok', database: 'connected' });
});
app.use('/api/public/courses/:courseId/applications', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many applications from this connection. Please try again later.' },
}));
app.use('/api/public', require('./routes/publicRoutes'));
app.use('/api/assistant', require('./routes/assistantRoutes'));
app.use('/api/course-documents', require('./routes/courseDocumentRoutes'));
app.use('/api/course-steps', require('./routes/courseStepsRoutes'));
app.use('/api/course-assignments', require('./routes/courseAssignmentsRoutes'));
app.use('/api/course-schedules', require('./routes/courseSchedulesRoutes'));
app.use('/api/practical-sessions', require('./routes/practicalSessionRoutes'));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/audit', require('./routes/auditRoutes'));
app.use('/api/profile', require('./routes/profileRoutes'));
app.use('/api/identity-documents', require('./routes/identityDocumentRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/admin/lms', require('./routes/adminLmsRoutes'));
app.use('/api/tutor', require('./routes/tutorRoutes'));
app.use('/api/tutor/lms', require('./routes/tutorLmsRoutes'));
app.use('/api/student', require('./routes/studentRoutes'));
app.use('/api/student/lms', require('./routes/studentLmsRoutes'));
app.use('/api/accountant', require('./routes/accountantRoutes'));
app.use('/api/accountant/lms', require('./routes/accountantLmsRoutes'));
app.use('/api/streaming', require('./routes/streamingRoutes'));
app.use('/api/live-courses', require('./routes/liveCourseRoutes'));
app.use('/api/mpesa', require('./routes/mpesaRoutes'));

app.use((_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  const status = error.status || error.statusCode || (error.code === '23505' ? 409 : 500);
  const publicMessage = error.code === '23505'
    ? 'A record with the same unique value already exists.'
    : status < 500 ? error.message : 'An unexpected server error occurred.';
  logger.error('request_error', { status, error: error.message, stack: error.stack });
  res.status(status).json({ error: publicMessage });
});

async function start() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters.');
  }
  await initializeDatabase();
  const cleanupIdentityDocuments = require('./services/identityDocuments').cleanupExpired;
  const cleanupRecordings = require('./services/cloudRecording').cleanupExpired;
  const { processPending } = require('./services/streamNotifications');
  const courseCompletion = require('./services/courseCompletion');
  const assignmentRetention = require('./services/assignmentRetention');
  const jobQueue = require('./services/jobQueue');
  require('./services/emailJobs');
  const supportChatRetention = require('./models/SupportChatModel');
  await courseCompletion.completeElapsed();
  await assignmentRetention.deleteExpired();
  await supportChatRetention.cleanupExpired();
  const supportEvents = require('./services/supportEvents');
  supportEvents.start();
  await cleanupIdentityDocuments();
  await cleanupRecordings().catch(error => logger.error('recording_cleanup_failed', { error: error.message }));
  const cleanupTimer = setInterval(() => {
    cleanupIdentityDocuments().catch(error => logger.error('identity_document_cleanup_failed', { error: error.message }));
    cleanupRecordings().catch(error => logger.error('recording_cleanup_failed', { error: error.message }));
    supportChatRetention.cleanupExpired().catch(error => logger.error('support_chat_cleanup_failed', { error: error.message }));
  }, 60 * 1000);
  const completionTimer = setInterval(() => {
    courseCompletion.completeElapsed().catch(error => logger.error('course_completion_failed', { error: error.message }));
    assignmentRetention.deleteExpired().catch(error => logger.error('assignment_retention_cleanup_failed', { error: error.message }));
  }, 60 * 1000);
  let sendingNotifications = false;
  const sendNotifications = async () => {
    if (sendingNotifications) return;
    sendingNotifications = true;
    try { await processPending(); }
    catch (error) { logger.error('stream_notification_queue_failed', { error: error.message }); }
    finally { sendingNotifications = false; }
  };
  sendNotifications();
  const notificationTimer = setInterval(sendNotifications, 30000);
  let processingJobs = false;
  let jobTicks = 0;
  const processJobs = async () => {
    if (processingJobs) return;
    processingJobs = true;
    try {
      if (jobTicks++ % 30 === 0) await jobQueue.recoverStale();
      while (await jobQueue.processNext()) {}
    } catch (error) {
      logger.error('job_queue_failed', { error: error.message });
    } finally {
      processingJobs = false;
    }
  };
  processJobs();
  const jobTimer = setInterval(processJobs, 1000);
  const server = app.listen(port, () => logger.info('server_started', { port }));

  const shutdown = async signal => {
    logger.info('server_shutdown', { signal });
    clearInterval(cleanupTimer);
    clearInterval(notificationTimer);
    clearInterval(jobTimer);
    clearInterval(completionTimer);
    await supportEvents.stop();
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) {
  start().catch(error => {
    logger.error('server_start_failed', { error: error.message, stack: error.stack });
    process.exitCode = 1;
  });
}

module.exports = { app };