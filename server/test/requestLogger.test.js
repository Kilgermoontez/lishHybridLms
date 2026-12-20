const test = require('node:test');
const assert = require('node:assert/strict');
const { actionFor } = require('../middlewares/requestLogger');

test('audit actions describe meaningful user activities', () => {
  assert.equal(actionFor({
    path: '/api/course-assignments/course-1/assignment-1/submission',
    method: 'POST',
    body: {},
  }), 'Submitted an assignment');
  assert.equal(actionFor({
    path: '/api/live-courses/course-1/start',
    method: 'POST',
    body: {},
  }), 'Started a live class stream');
  assert.equal(actionFor({
    path: '/api/admin/users/user-1/role',
    method: 'PATCH',
    body: { role: 'support' },
  }), 'Assigned the support role to a member');
  assert.equal(actionFor({
    path: '/api/admin/courses/course-1/tutor',
    method: 'PATCH',
    body: {},
  }), 'Assigned a tutor to a course');
});
