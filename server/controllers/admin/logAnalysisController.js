const fs = require('fs/promises');
const path = require('path');
const logger = require('../../config/logger');
const SystemLogModel = require('../../models/SystemLogModel');

async function readFileLogs(filename, limit) {
  try {
    const contents = await fs.readFile(path.join(__dirname, '..', '..', 'logs', filename), 'utf8');
    return contents.split(/\r?\n/).filter(Boolean).slice(-limit).flatMap((line, index) => {
      try {
        const record = JSON.parse(line);
        const { level, timestamp, message, ...metadata } = record;
        return [{
          id: `${filename}-${index}-${timestamp}`,
          level: level || 'info',
          message: message || 'log_event',
          metadata,
          created_at: timestamp,
          source: filename,
        }];
      } catch {
        logger.warn('Unable to parse a server log line', { filename, lineNumber: index + 1 });
        return [];
      }
    });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function getLogs(req, res) {
  const parsedLimit = Number.parseInt(req.query.limit, 10);
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 500) : 200;
  const filters = {
    userId: /^[0-9a-f-]{36}$/i.test(req.query.userId || '') ? req.query.userId : null,
    role: typeof req.query.role === 'string' ? req.query.role.slice(0, 30) : null,
    action: typeof req.query.action === 'string' ? req.query.action.slice(0, 80) : null,
    method: typeof req.query.method === 'string' ? req.query.method.toUpperCase().slice(0, 10) : null,
    level: ['info', 'warn', 'error'].includes(req.query.level) ? req.query.level : null,
  };
  const [databaseLogs, accessLogs, errorLogs] = await Promise.all([
    SystemLogModel.list(limit, filters),
    readFileLogs('access.log', limit),
    readFileLogs('error.log', limit),
  ]);
  const persistedRequestIds = new Set(databaseLogs.map(log => log.metadata?.requestId).filter(Boolean));
  const logs = [...databaseLogs, ...accessLogs, ...errorLogs].filter(log => {
    if (!databaseLogs.includes(log) && log.metadata?.requestId && persistedRequestIds.has(log.metadata.requestId)) return false;
    if (filters.role && log.metadata?.role !== filters.role) return false;
    if (filters.action && !(log.metadata?.action || log.message || '').toLowerCase().includes(filters.action.toLowerCase())) return false;
    if (filters.method && log.metadata?.method !== filters.method) return false;
    if (filters.level && log.level !== filters.level) return false;
    if (filters.userId && log.metadata?.userId !== filters.userId) return false;
    return true;
  })
    .sort((left, right) => new Date(right.created_at) - new Date(left.created_at))
    .slice(0, limit);
  const summary = logs.reduce((counts, log) => {
    counts[log.level] = (counts[log.level] || 0) + 1;
    return counts;
  }, {});
  const users = [...new Map(databaseLogs
    .filter(log => log.metadata?.userId)
    .map(log => [log.metadata.userId, {
      id: log.metadata.userId,
      fullName: log.metadata.fullName || log.metadata.email,
      email: log.metadata.email,
      role: log.metadata.role,
    }])).values()].sort((a, b) => String(a.fullName).localeCompare(String(b.fullName)));
  return res.json({ logs, summary, users, filters });
}

module.exports = { getLogs };
