const logger = require('../config/logger');
const SystemLogModel = require('../models/SystemLogModel');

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
      page: req.auditPage || null,
      ip: req.ip,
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

module.exports = { requestLogger };
