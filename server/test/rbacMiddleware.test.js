const test = require('node:test');
const assert = require('node:assert/strict');
const { requireRole } = require('../middlewares/rbacMiddleware');

function responseMock() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('requireRole allows an authenticated role in the allow list', () => {
  let continued = false;
  const response = responseMock();
  requireRole(['admin', 'tutor'])({ user: { role: 'tutor' } }, response, () => { continued = true; });
  assert.equal(continued, true);
  assert.equal(response.statusCode, 200);
});

test('requireRole rejects a role outside the allow list', () => {
  let continued = false;
  const response = responseMock();
  requireRole(['admin'])({ user: { role: 'student' } }, response, () => { continued = true; });
  assert.equal(continued, false);
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.error, 'You do not have permission to access this resource.');
});

test('requireRole rejects requests without an authenticated user', () => {
  const response = responseMock();
  requireRole(['admin'])({}, response, () => assert.fail('next should not be called'));
  assert.equal(response.statusCode, 403);
});
