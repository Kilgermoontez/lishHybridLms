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
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 200) : 100;
  const [databaseLogs, accessLogs, errorLogs] = await Promise.all([
    SystemLogModel.list(limit),
    readFileLogs('access.log', limit),
    readFileLogs('error.log', limit),
  ]);
  const persistedRequestIds = new Set(databaseLogs.map(log => log.metadata?.requestId).filter(Boolean));
  const logs = [...databaseLogs, ...accessLogs, ...errorLogs].filter(log =>
    databaseLogs.includes(log) || !log.metadata?.requestId || !persistedRequestIds.has(log.metadata.requestId))
    .sort((left, right) => new Date(right.created_at) - new Date(left.created_at))
    .slice(0, limit);
  const summary = logs.reduce((counts, log) => {
    counts[log.level] = (counts[log.level] || 0) + 1;
    return counts;
  }, {});
  return res.json({ logs, summary });
}

module.exports = { getLogs };
