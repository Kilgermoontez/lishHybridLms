const fs = require('fs');
const path = require('path');
const { createLogger, format, transports } = require('winston');

const logDirectory = path.join(__dirname, '..', 'logs');
fs.mkdirSync(logDirectory, { recursive: true });

const logger = createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: format.combine(format.timestamp(), format.errors({ stack: true }), format.json()),
  transports: [
    new transports.File({ filename: path.join(logDirectory, 'error.log'), level: 'error', maxsize: 5_000_000, maxFiles: 5 }),
    new transports.File({ filename: path.join(logDirectory, 'access.log'), maxsize: 10_000_000, maxFiles: 5 }),
  ],
});

if (process.env.NODE_ENV !== 'production') {
  logger.add(new transports.Console({ format: format.combine(format.colorize(), format.simple()) }));
}

module.exports = logger;
