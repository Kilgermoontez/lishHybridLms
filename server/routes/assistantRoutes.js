const express = require('express');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { query } = require('../config/db');
const UserModel = require('../models/UserModel');
const CourseModel = require('../models/CourseModel');
const SupportChatModel = require('../models/SupportChatModel');
const mailer = require('../config/mailer');
const logger = require('../config/logger');
const supportEvents = require('../services/supportEvents');
const jobQueue = require('../services/jobQueue');

const navigationGuide = {
  student: [
    { label: 'Explore courses', path: '/student', purpose: 'Browse published courses and apply for new courses.' },
    { label: 'My learning', path: '/student/learning', purpose: 'Open enrolled courses, course progress, timetable, documents, assignments, live classes, recordings, payments, and certificate downloads.' },
    { label: 'Assignments', path: '/student/assignments', purpose: 'Review assignment instructions, deadlines, criteria, submit or replace work, and preview submitted images/videos before retention expiry.' },
    { label: 'Syllabus & resources', path: '/student/syllabus', purpose: 'Open syllabus documents, links, spreadsheets, images, videos, and other learning resources.' },
    { label: 'Practical sessions', path: '/student/practical', purpose: 'Choose practical groups, submit absence excuses, and see approved rescheduled sessions.' },
    { label: 'My course reviews', path: '/student/reviews', purpose: 'Submit or update course reviews for admin approval.' },
    { label: 'My profile', path: '/profile', purpose: 'Change name, profile image, password, and certificate identity documents.' },
  ],
  tutor: [
    { label: 'My courses', path: '/tutor', purpose: 'Create or edit course suggestions, course dates, materials, live schedules, recordings, documents, and assignments.' },
    { label: 'Assignments', path: '/tutor/assignments', purpose: 'Create assignments, set deadlines and submission criteria, view students, download or preview submissions.' },
    { label: 'Syllabus & resources', path: '/tutor/syllabus', purpose: 'Upload syllabus/resource files and links.' },
    { label: 'Practical sessions', path: '/tutor/practical', purpose: 'Schedule onsite practicals, create groups, mark attendance, review excuses, and approve reschedules.' },
    { label: 'Students', path: '/tutor/students', purpose: 'Review learner progress and initiate eligible certificates within seven days after completion.' },
    { label: 'My profile', path: '/profile', purpose: 'Update personal profile and password.' },
  ],
  accountant: [
    { label: 'Payments', path: '/accountant', purpose: 'Reconcile course payments, verify M-Pesa references and phones, review reports, and safely allow retries.' },
    { label: 'Payroll & spending', path: '/accountant/payroll', purpose: 'Set staff agreed salary and role, contract end date, monthly pay day, initiate due payroll, complete approved payroll, and request spending.' },
    { label: 'My profile', path: '/profile', purpose: 'Update personal profile and password.' },
  ],
  admin: [
    { label: 'Overview', path: '/admin', permission: 'overview', purpose: 'See platform member, course, enrollment, application, and payment summaries.' },
    { label: 'Courses', path: '/admin/courses', permission: 'courses', purpose: 'Create/update courses, set duration/start/end dates, assign tutors, approve suggestions, publish, and control M-Pesa payment availability.' },
    { label: 'Homepage & stories', path: '/admin/homepage', permission: 'homepage', purpose: 'Manage homepage statistics, benefits, images, footer, and moderate student reviews.' },
    { label: 'Applications', path: '/admin/applications', permission: 'applications', purpose: 'Review and accept/decline course applications and certificate identity documents.' },
    { label: 'Payments', path: '/admin/payments', permission: 'payments', purpose: 'Reconcile payments, inspect references/phones, verify uncertain attempts, and review finance reports.' },
    { label: 'Payroll & spending', path: '/admin/payroll', permission: 'payroll', purpose: 'Approve initiated payroll, inspect payroll terms, download approved Word payroll documents, and approve/decline spending requests.' },
    { label: 'People', path: '/admin/users', permission: 'users', purpose: 'Create and manage users. Super admins promote admins through email OTP and assign sidebar permissions.' },
    { label: 'System logs', path: '/admin/logs', permission: 'logs', purpose: 'Review recorded system and security-related activity.' },
    { label: 'Platform settings', path: '/admin/settings', permission: 'settings', purpose: 'Manage semester/campus settings and view M-Pesa configuration readiness.' },
    { label: 'Support inbox', path: '/admin/support', permission: 'support', purpose: 'Review saved AI conversations, respond as a human support agent, and close resolved requests.' },
    { label: 'My profile', path: '/profile', purpose: 'Update personal profile and password.' },
  ],
  support: [
    { label: 'Support inbox', path: '/admin/support', permission: 'support', purpose: 'Review saved AI conversations, respond as a human support agent, and close resolved requests.' },
    { label: 'My profile', path: '/profile', purpose: 'Update personal profile and password.' },
  ],
};

function guideFor(user) {
  const guide = navigationGuide[user?.role === 'support' ? 'admin' : user?.role] || [];
  if (!['admin', 'support'].includes(user?.role)) return guide;
  return user.is_super_admin ? guide : guide.filter(item => !item.permission || (user.admin_permissions || []).includes(item.permission));
}

const router = express.Router();
router.use(rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false }));

async function optionalUser(req) {
  const authorization = req.get('authorization') || '';
  const [scheme, token] = authorization.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    if (claims.resetAuth) return null;
    const user = await UserModel.findById(claims.sub);
    if (user) {
      req.user = {
        id: user.id,
        role: user.role,
        email: user.email,
        fullName: user.full_name,
        is_super_admin: user.is_super_admin,
        admin_permissions: user.admin_permissions,
      };
    }
    return user;
  } catch { return null; }
}

async function contextFor(user) {
  if (!user) {
    const courses = await CourseModel.listPublished();
    const homepage = await query("SELECT setting_value FROM platform_settings WHERE setting_key = 'homepage'");
    return {
      audience: 'public visitor',
      courses: courses.map(course => ({
        title: course.title, description: course.description, category: course.category,
        level: course.level, duration: course.duration, startDate: course.start_date,
        endDate: course.end_date, learningMode: course.delivery_mode, price: course.price,
      })),
      homepage: homepage.rows[0]?.setting_value || {},
      navigation: [
        { label: 'Courses', path: '/courses', purpose: 'Search and browse every published course.' },
        { label: 'Why Lish', path: '/#why-lish', purpose: 'Read platform learning benefits.' },
        { label: 'Stories', path: '/#stories', purpose: 'Read approved student success stories.' },
        { label: 'FAQ', path: '/#faq', purpose: 'Read common course and payment questions.' },
      ],
    };
  }
  if (user.role === 'student') {
    const learning = await query(
      `SELECT c.title, c.description, c.start_date, c.end_date, c.duration, e.status,
         e.registration_number FROM enrollments e JOIN courses c ON c.id = e.course_id
       WHERE e.student_id = $1 AND e.status IN ('active', 'completed', 'pending_payment')`,
      [user.id]
    );
    const assignments = await query(
      `SELECT a.title, a.due_at, a.submission_types, s.submitted_at
       FROM course_assignments a JOIN enrollments e ON e.course_id = a.course_id
       LEFT JOIN course_assignment_submissions s ON s.assignment_id = a.id AND s.student_id = e.student_id
       WHERE e.student_id = $1 ORDER BY a.due_at`, [user.id]
    );
    return { audience: 'student', name: user.full_name, navigation: guideFor(user), learning: learning.rows, assignments: assignments.rows };
  }
  if (user.role === 'tutor') {
    const courses = await query(
      `SELECT c.title, c.start_date, c.end_date, c.duration, c.status,
         (SELECT COUNT(*)::int FROM enrollments e WHERE e.course_id = c.id AND e.status IN ('active','completed')) AS students
       FROM courses c WHERE c.tutor_id = $1`, [user.id]
    );
    const schedules = await query(
      `SELECT c.title AS course, s.title, s.starts_at, s.duration_minutes
       FROM course_stream_schedule s JOIN courses c ON c.id = s.course_id
       WHERE c.tutor_id = $1 AND s.starts_at > NOW() ORDER BY s.starts_at LIMIT 20`, [user.id]
    );
    return { audience: 'tutor', name: user.full_name, navigation: guideFor(user), courses: courses.rows, upcomingClasses: schedules.rows };
  }
  if (user.role === 'accountant') {
    const [totals, payroll, requests] = await Promise.all([query(`
      SELECT (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='paid') AS collected,
        (SELECT COALESCE(SUM(paid_amount),0) FROM tutor_payroll) AS paid_payroll,
        (SELECT COUNT(*)::int FROM spending_requests WHERE status='pending') AS pending_requests
    `), query(`
      SELECT u.full_name, u.email, p.pay_month, p.agreed_salary, p.planned_amount, p.paid_amount,
        p.employment_type, p.contract_end_date, p.pay_day, p.staff_role, p.status, p.payment_reference
      FROM tutor_payroll p JOIN users u ON u.id = p.tutor_id
      ORDER BY p.pay_month DESC, u.full_name
    `), query(`
      SELECT title, purpose, amount, status, decision_note, payment_reference, requested_at
      FROM spending_requests ORDER BY requested_at DESC LIMIT 100
    `)]);
    return {
      audience: 'accountant', name: user.full_name, currency: 'KES', navigation: guideFor(user),
      finance: totals.rows[0], payroll: payroll.rows, spendingRequests: requests.rows,
    };
  }
  const admin = await query(`
    SELECT (SELECT COUNT(*)::int FROM users WHERE role='student') AS students,
      (SELECT COUNT(*)::int FROM users WHERE role='tutor') AS tutors,
      (SELECT COUNT(*)::int FROM courses) AS courses,
      (SELECT COUNT(*)::int FROM course_applications WHERE status='pending') AS pending_applications,
      (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='paid') AS collected
  `);
  return {
    audience: user.is_super_admin ? 'super administrator' : user.role === 'support' ? 'customer support agent' : 'administrator',
    name: user.full_name,
    permissions: user.is_super_admin ? ['all'] : user.admin_permissions,
    navigation: guideFor(user),
    overview: admin.rows[0],
  };
}

function requestsHuman(message) {
  return /\b(human|real person|live agent|customer support|support agent|speak (to|with) (a |an )?(person|agent|someone)|talk to (a |an )?(person|agent|human|someone))\b/i.test(message);
}

async function notifyAdmins(conversation, user) {
  const recipients = await query(
    `SELECT email FROM users
     WHERE is_active = true AND role = 'admin' AND email <> ''`
  );
  if (!mailer.isConfigured() || !recipients.rowCount) return;
  try {
    await jobQueue.enqueue('email', {
      template: 'support_escalation',
      conversation,
      user,
      recipients: recipients.rows.map(item => item.email),
    });
  } catch (error) {
    logger.error('support_email_queue_failed', { conversationId: conversation.id, error: error.message });
  }
}

async function requireOptionalUser(req, res) {
  const user = await optionalUser(req);
  if (!user) {
    res.status(401).json({ error: 'Sign in to save support conversations and contact a human agent.' });
    return null;
  }
  return user;
}

router.get('/events', async (req, res) => {
  const user = await optionalUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required for live support updates.' });
  const conversation = await SupportChatModel.latestForUser(user.id);
  if (!conversation || conversation.status === 'closed') {
    return res.status(409).json({ error: 'Start a conversation before requesting live updates.' });
  }

  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  let closed = false;
  const send = (event, data) => {
    if (!closed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const snapshot = async () => {
    const current = await SupportChatModel.findForUser(conversation.id, user.id);
    if (!current) {
      send('closed', {});
      res.end();
      return;
    }
    send('conversation', {
      conversation: { id: current.id, status: current.status, expires_at: current.expires_at },
      messages: await SupportChatModel.messages(current.id),
    });
  };

  const unsubscribe = supportEvents.subscribe(conversation.id, () => {
    snapshot().catch(error => {
      logger.error('support_event_snapshot_failed', { conversationId: conversation.id, error: error.message });
    });
  });
  await snapshot();
  const heartbeat = setInterval(() => {
    if (!closed) res.write(': keepalive\n\n');
  }, 15000);
  req.on('close', () => {
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
  });
});

router.get('/conversation', async (req, res) => {
  const user = await requireOptionalUser(req, res);
  if (!user) return;
  await SupportChatModel.cleanupExpired();
  const conversation = await SupportChatModel.latestForUser(user.id);
  if (!conversation || conversation.status === 'closed') {
    return res.json({
      conversation: { id: null, status: 'ai', expires_at: null },
      messages: [],
    });
  }
  return res.json({
    conversation: {
      id: conversation.id,
      status: conversation.status,
      expires_at: conversation.expires_at,
    },
    messages: await SupportChatModel.messages(conversation.id),
  });
});

router.post('/escalate', async (req, res) => {
  const user = await requireOptionalUser(req, res);
  if (!user) return;
  const conversation = await SupportChatModel.getOrCreateForUser(user.id);
  const text = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (text) await SupportChatModel.addMessage(conversation.id, 'user', text, user.id);
  const escalated = await SupportChatModel.escalate(conversation.id);
  await SupportChatModel.addMessage(
    conversation.id,
    'system',
    'A human support agent has been notified. They can review this conversation and reply here.'
  );
  await notifyAdmins(escalated, user);
  return res.json({
    conversationId: escalated.id,
    status: escalated.status,
    answer: 'A customer support agent has been notified. Please keep this conversation open; their reply will appear here.',
  });
});

async function generateAiAnswer(user, conversation, message) {
  if (!process.env.OPENROUTER_API_KEY || !process.env.OPENROUTER_MODEL) {
    const error = new Error('The AI assistant is not configured yet.');
    error.status = 503;
    throw error;
  }
  const context = await contextFor(user);
  const history = conversation
    ? (await SupportChatModel.messages(conversation.id))
      .filter(item => ['user', 'assistant'].includes(item.sender_type))
      .slice(-18)
      .map(item => ({
        role: item.sender_type === 'assistant' ? 'assistant' : 'user',
        content: item.content,
      }))
    : [{ role: 'user', content: message }];
  if (!history.length || history[history.length - 1]?.content !== message) {
    history.push({ role: 'user', content: message });
  }
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.CLIENT_ORIGIN?.split(',')[0] || 'http://localhost:5173',
      'X-Title': 'Lish Learning Hub Assistant',
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL,
      temperature: 0.25,
      max_tokens: 700,
      messages: [
        { role: 'system', content: `You are the concise, helpful Lish Learning Hub assistant. When asked how to do something in the portal, give clear step-by-step directions using the exact navigation labels and paths in context.navigation. Explain what each page contains and which visible controls to use. Do not invent links or permissions. Use Kenyan Shillings (KES) and never describe LMS amounts as dollars unless the source explicitly says another currency. If a value is a salary, say "agreed salary"; if it is a monthly payroll amount, distinguish planned from paid amounts. Answer only from the supplied LMS context and its records. If the exact answer is absent, clearly say so and suggest the exact portal section to check. Never reveal secrets, passwords, payment tokens, private identity documents, or another user's private records. For payroll questions, name the staff member, role/title, employment type, amount in KES, month, contract end date, status, and pay day when supplied. Context: ${JSON.stringify(context)}` },
        ...history,
      ],
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.choices?.[0]?.message?.content) {
    const error = new Error('The assistant could not answer right now. Please try again shortly.');
    error.status = 502;
    throw error;
  }
  const answer = payload.choices[0].message.content;
  if (conversation) await SupportChatModel.addMessage(conversation.id, 'assistant', answer);
  return answer;
}

jobQueue.register('ai_chat', async job => {
  const { userId, conversationId, message } = job.payload;
  const user = await UserModel.findById(userId);
  const conversation = await SupportChatModel.findForUser(conversationId, userId);
  if (!user || !conversation || conversation.status !== 'ai') return;
  try {
    await generateAiAnswer(user, conversation, message);
  } catch (error) {
    if (job.attempts >= 4) {
      await SupportChatModel.addMessage(
        conversation.id,
        'system',
        `The AI assistant could not answer after several attempts: ${error.message}`
      );
    }
    throw error;
  }
});

router.post('/chat', async (req, res, next) => {
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (message.length < 2 || message.length > 2000) return res.status(400).json({ error: 'Enter a question between 2 and 2,000 characters.' });
    const user = await optionalUser(req);
    let conversation = null;
    if (user) {
      conversation = await SupportChatModel.getOrCreateForUser(user.id);
      await SupportChatModel.addMessage(conversation.id, 'user', message, user.id);
      if (requestsHuman(message) || conversation.status === 'human') {
        const escalated = await SupportChatModel.escalate(conversation.id);
        if (conversation.status !== 'human') {
          await SupportChatModel.addMessage(
            conversation.id,
            'system',
            'A human support agent has been notified and can reply in this conversation.'
          );
          await notifyAdmins(escalated, user);
        }
        return res.json({
          answer: conversation.status === 'human'
            ? 'Your message has been sent to the support team. Their reply will appear here.'
            : 'A customer support agent has been notified. Their reply will appear here.',
          conversationId: escalated.id,
          status: 'human',
        });
      }
      if (!process.env.OPENROUTER_API_KEY || !process.env.OPENROUTER_MODEL) {
        return res.status(503).json({ error: 'The AI assistant is not configured yet.' });
      }
      await jobQueue.enqueue('ai_chat', { userId: user.id, conversationId: conversation.id, message });
      return res.status(202).json({
        queued: true,
        conversationId: conversation.id,
        status: conversation.status,
      });
    }
    const answer = await generateAiAnswer(null, null, message);
    return res.json({ answer, conversationId: null, status: 'ai' });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
module.exports.requestsHuman = requestsHuman;
