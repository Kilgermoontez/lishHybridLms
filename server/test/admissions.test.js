const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { acceptApplication } = require('../services/admissions');

const application = {
  id: '11111111-1111-4111-8111-111111111111',
  course_id: '22222222-2222-4222-8222-222222222222',
  full_name: 'Jane Doe', email: 'jane@example.test', phone: '+254 700 000 000',
  course_title: 'Digital Marketing Essentials', price: '100.00', payment_enabled: true,
  created_at: new Date('2026-03-01T10:00:00Z'), status: 'pending', student_id: null,
};

test('acceptance creates a forced-reset student, paid enrollment and registration atomically', async t => {
  const statements = [];
  let insertedHash;
  const client = {
    async query(sql, params = []) {
      statements.push(sql);
      if (sql.includes('FROM course_applications a')) return { rowCount: 1, rows: [application] };
      if (sql.includes('FROM users WHERE lower(email)')) return { rowCount: 0, rows: [] };
      if (sql.includes('INSERT INTO users')) {
        insertedHash = params[2];
        assert.match(sql, /must_reset_password/);
        return { rowCount: 1, rows: [{ id: '33333333-3333-4333-8333-333333333333' }] };
      }
      if (sql.includes('INSERT INTO enrollments')) {
        assert.equal(params[2], true);
        return { rowCount: 1, rows: [{ registration_number: params[3] }] };
      }
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const result = await acceptApplication(application.id);
  assert.equal(result.status, 'accepted');
  assert.match(result.registrationNumber, /^DME\/JD\d{4}\/26$/);
  assert.equal(await bcrypt.compare(application.phone, insertedHash), true);
  assert.ok(statements.some(sql => sql.includes('INSERT INTO payments')));
  assert.ok(statements.includes('COMMIT'));
  assert.equal(statements.includes('ROLLBACK'), false);
});

test('acceptance enrolls an existing student without replacing their account or password', async t => {
  const statements = [];
  const client = {
    async query(sql, params = []) {
      statements.push(sql);
      if (sql.includes('FROM course_applications a')) return { rowCount: 1, rows: [application] };
      if (sql.includes('FROM users WHERE lower(email)')) return { rowCount: 1, rows: [{ id: 'existing', role: 'student', is_active: true }] };
      if (sql.includes('SELECT id FROM enrollments')) return { rowCount: 0, rows: [] };
      if (sql.includes('INSERT INTO enrollments')) {
        assert.equal(params[0], 'existing');
        return { rowCount: 1, rows: [{ registration_number: params[3] }] };
      }
      if (sql.includes('UPDATE course_applications')) assert.equal(params[1], 'existing');
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const result = await acceptApplication(application.id);
  assert.equal(result.status, 'accepted');
  assert.match(result.registrationNumber, /^DME\/JD\d{4}\/26$/);
  assert.ok(statements.includes('COMMIT'));
  assert.ok(statements.some(sql => sql.includes('INSERT INTO payments')));
  assert.equal(statements.some(sql => /INSERT INTO users|UPDATE users/.test(sql)), false);
});

test('acceptance skips payment when the course has payment switched off', async t => {
  const statements = [];
  const client = {
    async query(sql, params = []) {
      statements.push(sql);
      if (sql.includes('FROM course_applications a')) return { rowCount: 1, rows: [{ ...application, payment_enabled: false }] };
      if (sql.includes('FROM users WHERE lower(email)')) return { rowCount: 0, rows: [] };
      if (sql.includes('INSERT INTO users')) return { rowCount: 1, rows: [{ id: '33333333-3333-4333-8333-333333333333' }] };
      if (sql.includes('INSERT INTO enrollments')) {
        assert.equal(params[2], false);
        return { rowCount: 1, rows: [{ registration_number: params[3] }] };
      }
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const result = await acceptApplication(application.id);
  assert.equal(result.status, 'accepted');
  assert.equal(statements.some(sql => sql.includes('INSERT INTO payments')), false);
});

test('non-student and suspended accounts require manual review', async t => {
  for (const account of [{ role: 'admin', is_active: true }, { role: 'student', is_active: false }]) {
    const statements = [];
    const client = {
      async query(sql) {
        statements.push(sql);
        if (sql.includes('FROM course_applications a')) return { rowCount: 1, rows: [application] };
        if (sql.includes('FROM users WHERE lower(email)')) return { rowCount: 1, rows: [{ id: 'existing', ...account }] };
        return { rowCount: 1, rows: [] };
      },
      release() {},
    };
    const mock = t.mock.method(db.pool, 'connect', async () => client);
    const result = await acceptApplication(application.id);
    assert.equal(result.status, 'existing_account');
    assert.ok(statements.includes('ROLLBACK'));
    assert.equal(statements.some(sql => sql.includes('INSERT INTO enrollments')), false);
    mock.mock.restore();
  }
});

test('an existing enrollment is not duplicated on acceptance', async t => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.includes('FROM course_applications a')) return { rowCount: 1, rows: [application] };
      if (sql.includes('FROM users WHERE lower(email)')) return { rowCount: 1, rows: [{ id: 'existing', role: 'student', is_active: true }] };
      if (sql.includes('SELECT id FROM enrollments')) return { rowCount: 1, rows: [{ id: 'enrollment' }] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const result = await acceptApplication(application.id);
  assert.equal(result.status, 'already_enrolled');
  assert.ok(statements.includes('ROLLBACK'));
  assert.equal(statements.some(sql => sql.includes('INSERT INTO enrollments')), false);
});
