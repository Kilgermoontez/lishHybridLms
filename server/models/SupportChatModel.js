const { query } = require('../config/db');

async function publishUpdate(execute, conversationId, type = 'message') {
  await execute(
    `SELECT pg_notify('support_updates', $1)`,
    [JSON.stringify({ conversationId, type })]
  );
}

async function cleanupExpired(execute = query) {
  const result = await execute('DELETE FROM support_conversations WHERE expires_at <= NOW()');
  return result.rowCount;
}

async function latestForUser(userId) {
  const result = await query(
    `SELECT * FROM support_conversations
     WHERE user_id = $1 AND expires_at > NOW()
     ORDER BY updated_at DESC LIMIT 1`,
    [userId]
  );
  return result.rows[0] || null;
}

async function getOrCreateForUser(userId) {
  const existing = await latestForUser(userId);
  if (existing && existing.status !== 'closed') return existing;
  const result = await query(
    `INSERT INTO support_conversations (user_id)
     VALUES ($1) RETURNING *`,
    [userId]
  );
  return result.rows[0];
}

async function findForUser(conversationId, userId) {
  const result = await query(
    `SELECT * FROM support_conversations
     WHERE id = $1 AND user_id = $2 AND expires_at > NOW()`,
    [conversationId, userId]
  );
  return result.rows[0] || null;
}

async function messages(conversationId) {
  const result = await query(
    `SELECT m.id, m.sender_type, m.sender_id, m.content, m.created_at,
       CASE WHEN m.sender_id IS NOT NULL THEN u.full_name ELSE NULL END AS sender_name
     FROM support_messages m
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE m.conversation_id = $1
     ORDER BY m.created_at, m.id`,
    [conversationId]
  );
  return result.rows;
}

async function addMessage(conversationId, senderType, content, senderId = null) {
  const result = await query(
    `WITH inserted AS (
       INSERT INTO support_messages (conversation_id, sender_type, sender_id, content)
       VALUES ($1, $2, $3, $4) RETURNING *
     )
     UPDATE support_conversations
       SET updated_at = NOW(), expires_at = NOW() + INTERVAL '7 days'
       WHERE id = $1
     RETURNING (SELECT row_to_json(inserted) FROM inserted) AS message`,
    [conversationId, senderType, senderId, content]
  );
  const message = result.rows[0]?.message || null;
  if (message) await publishUpdate(query, conversationId);
  return message;
}

async function escalate(conversationId) {
  const result = await query(
    `UPDATE support_conversations
     SET status = 'human', escalated_at = COALESCE(escalated_at, NOW()),
       updated_at = NOW(), expires_at = NOW() + INTERVAL '7 days'
     WHERE id = $1 RETURNING *`,
    [conversationId]
  );
  if (result.rows[0]) await publishUpdate(query, conversationId, 'status');
  return result.rows[0] || null;
}

async function listForSupport() {
  const result = await query(
    `SELECT c.id, c.status, c.created_at, c.updated_at, c.escalated_at, c.expires_at,
       u.id AS user_id, u.full_name, u.email,
       a.full_name AS assigned_name,
       (SELECT m.content FROM support_messages m WHERE m.conversation_id = c.id
        ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS latest_message,
       (SELECT COUNT(*)::int FROM support_messages m
        WHERE m.conversation_id = c.id) AS message_count
     FROM support_conversations c
     JOIN users u ON u.id = c.user_id
     LEFT JOIN users a ON a.id = c.assigned_to
     WHERE c.expires_at > NOW()
     ORDER BY CASE c.status WHEN 'human' THEN 0 WHEN 'ai' THEN 1 ELSE 2 END,
       c.updated_at DESC`
  );
  return result.rows;
}

async function findWithUser(conversationId) {
  const result = await query(
    `SELECT c.*, u.full_name, u.email, a.full_name AS assigned_name
     FROM support_conversations c
     JOIN users u ON u.id = c.user_id
     LEFT JOIN users a ON a.id = c.assigned_to
     WHERE c.id = $1 AND c.expires_at > NOW()`,
    [conversationId]
  );
  return result.rows[0] || null;
}

async function assignAndReply(conversationId, agentId, content) {
  const client = await require('../config/db').pool.connect();
  try {
    await client.query('BEGIN');
    const conversation = await client.query(
      `UPDATE support_conversations
       SET status = 'human', assigned_to = $2,
         updated_at = NOW(), expires_at = NOW() + INTERVAL '7 days'
       WHERE id = $1 AND expires_at > NOW()
       RETURNING *`,
      [conversationId, agentId]
    );
    if (!conversation.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    const message = await client.query(
      `INSERT INTO support_messages (conversation_id, sender_type, sender_id, content)
       VALUES ($1, 'agent', $2, $3) RETURNING *`,
      [conversationId, agentId, content]
    );
    await publishUpdate((sql, params) => client.query(sql, params), conversationId);
    await client.query('COMMIT');
    return { conversation: conversation.rows[0], message: message.rows[0] };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function close(conversationId, agentId) {
  const result = await query(
    `UPDATE support_conversations
     SET status = 'closed', assigned_to = COALESCE(assigned_to, $2),
       updated_at = NOW(), expires_at = NOW() + INTERVAL '7 days'
     WHERE id = $1 AND expires_at > NOW() RETURNING *`,
    [conversationId, agentId]
  );
  if (result.rows[0]) await publishUpdate(query, conversationId, 'status');
  return result.rows[0] || null;
}

module.exports = {
  cleanupExpired, latestForUser, getOrCreateForUser, findForUser, messages, addMessage, escalate,
  listForSupport, findWithUser, assignAndReply, close,
};
