const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../config/db');
const DepartmentModel = require('../models/DepartmentModel');

test('removing a department clears existing user and course assignments first', async t => {
  const queries = [];
  const department = { id: 'department-1', name: 'Engineering' };
  const client = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (sql.includes('SELECT id, name FROM departments')) return { rowCount: 1, rows: [department] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);

  const result = await DepartmentModel.remove(department.id);
  assert.deepEqual(result, department);
  assert.match(queries[2].sql, /UPDATE users SET department/);
  assert.match(queries[3].sql, /UPDATE courses SET department/);
  assert.match(queries[4].sql, /DELETE FROM departments/);
  assert.equal(queries.at(-1).sql, 'COMMIT');
});
