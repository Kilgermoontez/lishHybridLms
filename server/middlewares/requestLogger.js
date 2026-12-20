const logger = require('../config/logger');
const SystemLogModel = require('../models/SystemLogModel');

const sensitiveKeys = new Set([
  'password', 'password_hash', 'token', 'access_token', 'refresh_token',
  'code', 'challengeid', 'otp', 'authorization', 'cookie',
  'identity', 'identificationnumber', 'phone', 'emailbody',
]);

function safeFields(value) {
  if (!value || typeof value !== 'object') return [];
  return [...new Set(Object.keys(value)
    .filter(key => !sensitiveKeys.has(key.toLowerCase()))
    .map(key => key.slice(0, 80)))].slice(0, 30);
}

function actionFor(req) {
  const path = req.path;
  const method = req.method;
  const body = req.body || {};
  if (path === '/api/audit/page-view') return `Viewed ${req.auditPage || body.page || 'a page'}`;
  if (path === '/api/audit/logout') return 'Signed out';
  if (path.endsWith('/assistant/chat')) return 'Sent a message to the AI assistant';
  if (path.endsWith('/assistant/escalate')) return 'Requested a human support agent';
  if (path.endsWith('/assistant/events')) return 'Connected to live support updates';
  if (path === '/api/auth/login') return 'Requested a sign-in code';
  if (path === '/api/auth/login/verify-otp') return 'Verified sign-in';
  if (path === '/api/auth/password/otp') return 'Requested a password-change code';
  if (path === '/api/auth/password' && method === 'PATCH') return 'Changed their password';
  if (/\/users\/[^/]+\/role$/.test(path) && method === 'PATCH') return `Assigned the ${body.role || 'requested'} role to a member`;
  if (/\/users\/[^/]+\/permissions$/.test(path)) return 'Updated an administrator’s panel permissions';
  if (/\/users\/[^/]+$/.test(path) && method === 'PATCH') {
    if (typeof body.isActive === 'boolean') return body.isActive ? 'Reactivated a member account' : 'Suspended a member account';
    if (body.department !== undefined) return `Assigned a member to ${body.department || 'no department'}`;
    return 'Updated a member account';
  }
  if (/\/users\/[^/]+\/force-password-reset$/.test(path)) return 'Required a member to reset their password';
  if (path.endsWith('/admin/users') && method === 'POST') return 'Created a new member account';
  if (path.endsWith('/departments') && method === 'POST') return `Created the ${body.name || 'new'} department`;
  if (/\/departments\/[^/]+$/.test(path) && method === 'DELETE') return 'Removed a department';
  if (path.includes('/course-assignments/') && path.endsWith('/submission')) return 'Submitted an assignment';
  if (path.endsWith('/assignments') && method === 'POST') return `Created assignment ${body.title || ''}`.trim();
  if (/\/assignments\/[^/]+$/.test(path) && ['PATCH', 'PUT'].includes(method)) return 'Updated an assignment';
  if (/\/live-courses\/[^/]+\/start$/.test(path) && method === 'POST') return body.rejoinOnly ? 'Rejoined a live class stream' : 'Started a live class stream';
  if (/\/live-courses\/[^/]+\/end$/.test(path) && method === 'POST') return 'Ended a live class stream';
  if (/\/live-courses\/[^/]+\/recording\/start$/.test(path)) return 'Started live class recording';
  if (/\/live-courses\/[^/]+\/leave$/.test(path)) return 'Left a live class';
  if (/\/live-courses\/[^/]+\/share\/invite$/.test(path)) return 'Invited a student to share their screen';
  if (/\/live-courses\/[^/]+\/share\/accept$/.test(path)) return 'Accepted a screen-sharing invitation';
  if (path.endsWith('/streaming/session/start')) return 'Started a live streaming session';
  if (/\/streaming\/session\/[^/]+\/end$/.test(path)) return 'Ended a live streaming session';
  if (/\/applications\/[^/]+\/status$/.test(path)) return `Changed an application status to ${body.status || 'a new status'}`;
  if (/\/public\/courses\/[^/]+\/applications$/.test(path)) return 'Submitted a course application';
  if (path.endsWith('/student/reviews')) return 'Submitted a course review';
  if (/\/reviews\/[^/]+$/.test(path) && method === 'PATCH') return `Moderated a review as ${body.status || 'updated'}`;
  if (/\/courses\/[^/]+\/approve$/.test(path)) return 'Approved a suggested course';
  if (/\/courses\/[^/]+\/tutor$/.test(path)) return 'Assigned a tutor to a course';
  if (/\/courses\/[^/]+\/payment$/.test(path)) return body.enabled ? 'Enabled course payments' : 'Disabled course payments';
  if (path.includes('/courses') && method === 'POST') return `Created course ${body.title || ''}`.trim();
  if (path.includes('/courses') && method === 'PATCH') return `Updated course ${body.title || ''}`.trim();
  if (path.includes('/courses') && method === 'DELETE') return 'Deleted a course';
  if (/\/payments\/[^/]+\/manual-retry$/.test(path)) return 'Authorized a manual payment retry';
  if (/\/payments\/[^/]+\/retry$/.test(path)) return 'Allowed a payment retry';
  if (/\/payments\/[^/]+\/stk$/.test(path)) return 'Initiated an M-Pesa payment';
  if (path.includes('/payments') && method !== 'GET') return 'Updated a payment';
  if (/\/payroll\/[^/]+\/approve$/.test(path)) return 'Approved payroll';
  if (/\/payroll\/[^/]+\/initiate$/.test(path)) return 'Submitted payroll for approval';
  if (/\/payroll\/[^/]+\/complete$/.test(path)) return 'Completed payroll';
  if (path.endsWith('/payroll') && method === 'POST') return 'Created a payroll plan';
  if (/\/spending-requests\/[^/]+\/pay$/.test(path)) return 'Paid a spending request';
  if (/\/spending-requests\/[^/]+$/.test(path) && method === 'PATCH') return 'Reviewed a spending request';
  if (path.endsWith('/spending-requests') && method === 'POST') return 'Created a spending request';
  if (path.includes('/course-documents') && method === 'POST') return 'Uploaded course material';
  if (path.includes('/course-documents') && method === 'DELETE') return 'Removed course material';
  if (/\/practical-sessions\/.*\/group$/.test(path)) return `Selected the ${body.group || 'requested'} practical group`;
  if (/\/practical-sessions\/.*\/excuse$/.test(path)) return 'Submitted a practical-session absence excuse';
  if (path.includes('/practical-sessions') && method === 'POST') return 'Scheduled a practical session';
  if (/\/identity-documents\/[^/]+$/.test(path) && method === 'POST') return 'Uploaded an identity document';
  if (/\/identity-documents\/.*\/processed$/.test(path)) return 'Completed certificate document processing';
  if (path.includes('/support/conversations') && method === 'POST') {
    return path.endsWith('/close') ? 'Closed a support conversation' : 'Replied to a support conversation';
  }
  if (path.includes('/support/conversations')) return 'Viewed a support conversation';
  if (path === '/api/profile' && method === 'PATCH') return 'Updated their profile';
  if (path.endsWith('/admin/homepage') && method === 'PUT') return 'Updated the public homepage';
  if (path.endsWith('/admin/settings') && method === 'PUT') return 'Updated platform settings';
  if (method === 'GET') {
    const pageNames = [
      ['/admin/courses', 'Viewed the course catalog'],
      ['/admin/users', 'Viewed member accounts'],
      ['/admin/departments', 'Viewed departments'],
      ['/admin/support', 'Viewed the support inbox'],
      ['/admin/applications', 'Viewed course applications'],
      ['/admin/payments', 'Viewed payments'],
      ['/admin/payment-reports', 'Viewed payment reports'],
      ['/admin/logs', 'Viewed system activity'],
      ['/admin/metrics', 'Viewed the admin dashboard'],
      ['/admin/homepage', 'Viewed homepage settings'],
      ['/admin/settings', 'Viewed platform settings'],
      ['/student', 'Viewed their student workspace'],
      ['/tutor', 'Viewed their tutor workspace'],
      ['/accountant', 'Viewed their finance workspace'],
      ['/profile', 'Viewed their profile'],
    ];
    const match = pageNames.find(([prefix]) => path.startsWith(prefix));
    if (match) return match[1];
    if (path.includes('/documents')) return 'Viewed course documents';
    if (path.includes('/assignments')) return 'Viewed assignments';
    if (path.includes('/live-courses')) return 'Checked a live class';
    if (path.includes('/courses')) return 'Viewed courses';
    if (path.includes('/reviews')) return 'Viewed course reviews';
    if (path.includes('/payments')) return 'Viewed payment information';
    if (path.includes('/recordings')) return 'Viewed class recordings';
    return 'Viewed portal information';
  }
  if (method === 'DELETE') return 'Removed an item';
  if (method === 'PUT' || method === 'PATCH') return 'Updated portal information';
  if (method === 'POST') return 'Completed an action in the portal';
  return 'Used the portal';
}

function areaFor(req) {
  const path = req.path;
  if (req.auditPage?.startsWith('/admin')) return 'Administration panel';
  if (req.auditPage?.startsWith('/student')) return 'Student workspace';
  if (req.auditPage?.startsWith('/tutor')) return 'Tutor workspace';
  if (req.auditPage?.startsWith('/accountant')) return 'Finance workspace';
  if (req.auditPage === '/profile' || path.includes('/profile')) return 'Profile';
  if (path.includes('assistant')) return 'Assistant and support';
  if (path.includes('assignment')) return 'Assignments';
  if (path.includes('live-course') || path.includes('streaming')) return 'Live classes';
  if (path.includes('payment') || path.includes('payroll') || path.includes('spending')) return 'Finance';
  if (path.includes('application')) return 'Applications';
  if (path.includes('course')) return 'Courses';
  if (path.includes('review')) return 'Course reviews';
  if (path.includes('practical')) return 'Practical sessions';
  if (path.includes('identity-document')) return 'Identity documents';
  if (path.includes('document')) return 'Learning resources';
  if (path.includes('admin')) return 'Administration panel';
  if (path.includes('auth')) return 'Account access';
  return 'Portal';
}

function requestLogger(req, res, next) {
  const startedAt = Date.now();
  const suppliedId = req.get('x-request-id');
  const requestId = suppliedId && /^[A-Za-z0-9._-]{1,100}$/.test(suppliedId)
    ? suppliedId
    : require('crypto').randomUUID();
  res.setHeader('X-Request-Id', requestId);

  res.on('finish', () => {
    const entry = {
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
      userId: req.user?.id || null,
      role: req.user?.role || null,
      email: req.user?.email || null,
      fullName: req.user?.fullName || null,
      action: actionFor(req),
      area: areaFor(req),
      page: req.auditPage || null,
      ip: req.ip,
      userAgent: String(req.get('user-agent') || '').slice(0, 300),
      changedFields: safeFields(req.body),
      queryFields: safeFields(req.query),
      resourcePath: String(req.originalUrl || req.path).split('?')[0].slice(0, 500),
    };
    logger.info('http_request', entry);
    if (res.statusCode >= 400) {
      const level = res.statusCode >= 500 ? 'error' : 'warn';
      logger[level]('http_request_failed', entry);
      SystemLogModel.create(level, 'http_request_failed', entry)
        .catch(error => logger.error('Could not persist system log', { error: error.message, requestId }));
    } else if (req.user) {
      SystemLogModel.create('info', 'user_activity', entry)
        .catch(error => logger.error('Could not persist system log', { error: error.message, requestId }));
    }
  });

  next();
}

module.exports = { requestLogger, actionFor };
