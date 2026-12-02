const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../config/db');
const mailer = require('../config/mailer');
const logger = require('../config/logger');

test('scheduled stream email failures are logged and queued for retry', async t => {
  const statements = [];
  let selected = false;
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.includes('FOR UPDATE')) {
        if (selected) return { rows: [], rowCount: 0 };
        selected = true;
        return { rows: [{ id: 'queue', course_title: 'Course', title: 'Class', starts_at: new Date() }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  t.mock.method(mailer, 'sendStreamScheduled', async () => { throw new Error('SMTP unavailable'); });
  t.mock.method(logger, 'error', () => {});
  await require('../services/streamNotifications').processPending();
  assert.ok(statements.some(sql => sql.includes("INTERVAL '5 minutes'")));
  assert.ok(statements.includes('COMMIT'));
  assert.equal(logger.error.mock.callCount(), 1);
});
