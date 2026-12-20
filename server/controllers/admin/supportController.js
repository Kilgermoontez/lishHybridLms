const SupportChatModel = require('../../models/SupportChatModel');

async function listConversations(_req, res) {
  await SupportChatModel.cleanupExpired();
  return res.json({ conversations: await SupportChatModel.listForSupport() });
}

async function getConversation(req, res) {
  const conversation = await SupportChatModel.findWithUser(req.params.conversationId);
  if (!conversation) return res.status(404).json({ error: 'Support conversation not found or expired.' });
  return res.json({
    conversation,
    messages: await SupportChatModel.messages(conversation.id),
  });
}

async function reply(req, res) {
  const content = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (content.length < 2 || content.length > 4000) {
    return res.status(400).json({ error: 'Enter a reply between 2 and 4,000 characters.' });
  }
  const result = await SupportChatModel.assignAndReply(req.params.conversationId, req.user.id, content);
  if (!result) return res.status(404).json({ error: 'Support conversation not found or expired.' });
  return res.status(201).json(result);
}

async function closeConversation(req, res) {
  const conversation = await SupportChatModel.close(req.params.conversationId, req.user.id);
  if (!conversation) return res.status(404).json({ error: 'Support conversation not found or expired.' });
  return res.json({ conversation });
}

module.exports = { listConversations, getConversation, reply, closeConversation };
