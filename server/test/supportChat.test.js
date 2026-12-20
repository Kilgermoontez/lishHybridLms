const test = require('node:test');
const assert = require('node:assert/strict');
const { requireAdminPermission } = require('../middlewares/rbacMiddleware');
const support = require('../controllers/admin/supportController');
const SupportChatModel = require('../models/SupportChatModel');
const assistantRoutes = require('../routes/assistantRoutes');

function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; } };
}

test('human-support phrases trigger escalation without interrupting ordinary questions', () => {
  assert.equal(assistantRoutes.requestsHuman('I need to speak to a human agent'), true);
  assert.equal(assistantRoutes.requestsHuman('Let me talk to a real person now'), true);
  assert.equal(assistantRoutes.requestsHuman('Connect me to customer support'), true);
  assert.equal(assistantRoutes.requestsHuman('How do I support my password change?'), false);
});

test('support panel access requires the support permission', () => {
  const denied = response();
  requireAdminPermission('support')({ user: { role: 'support', admin_permissions: ['overview'] } }, denied, () => assert.fail('permission should be denied'));
  assert.equal(denied.statusCode, 403);

  const allowed = response();
  let continued = false;
  requireAdminPermission('support')({ user: { role: 'support', admin_permissions: ['support'] } }, allowed, () => { continued = true; });
  assert.equal(continued, true);
});

test('support agents can reply to a saved conversation', async t => {
  const conversation = { id: 'conversation-1', status: 'human' };
  const message = { id: 'message-1', content: 'We are checking this now.' };
  t.mock.method(SupportChatModel, 'assignAndReply', async (id, agentId, content) => {
    assert.equal(id, conversation.id);
    assert.equal(agentId, 'agent-1');
    assert.equal(content, message.content);
    return { conversation, message };
  });
  const res = response();
  await support.reply({
    params: { conversationId: conversation.id },
    user: { id: 'agent-1' },
    body: { message: message.content },
  }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.message.content, message.content);
});
