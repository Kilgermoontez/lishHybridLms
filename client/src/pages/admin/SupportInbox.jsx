import { useCallback, useEffect, useState } from 'react';
import { api, formatDate } from '../../lib/api';
import { Notice, PageHeader, StatusBadge } from '../../components/shared/Ui';

export default function SupportInbox() {
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [sending, setSending] = useState(false);

  const loadConversations = useCallback(async () => {
    try {
      const result = await api('/admin/support/conversations');
      setConversations(result.conversations);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  const loadConversation = useCallback(async id => {
    if (!id) return;
    try {
      const result = await api(`/admin/support/conversations/${id}`);
      setConversation(result.conversation);
      setMessages(result.messages);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  useEffect(() => {
    const initial = setTimeout(loadConversations, 0);
    const timer = setInterval(loadConversations, 10000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [loadConversations]);

  useEffect(() => {
    if (!selectedId) return undefined;
    const initial = setTimeout(() => loadConversation(selectedId), 0);
    const timer = setInterval(() => loadConversation(selectedId), 5000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [selectedId, loadConversation]);

  async function sendReply(event) {
    event.preventDefault();
    const value = reply.trim();
    if (!value || !conversation) return;
    setSending(true);
    setError('');
    setSuccess('');
    try {
      await api(`/admin/support/conversations/${conversation.id}/replies`, {
        method: 'POST',
        body: JSON.stringify({ message: value }),
      });
      setReply('');
      setSuccess('Reply sent to the user.');
      await Promise.all([loadConversation(conversation.id), loadConversations()]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  async function closeConversation() {
    if (!conversation) return;
    setSending(true);
    try {
      await api(`/admin/support/conversations/${conversation.id}/close`, { method: 'POST' });
      setSuccess('Conversation closed.');
      await Promise.all([loadConversation(conversation.id), loadConversations()]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  }

  return <>
    <PageHeader eyebrow="CUSTOMER SUPPORT" title="Support inbox" description="Read recent AI conversations, take over escalated requests, and reply directly to members." />
    <Notice>{error}</Notice>
    <Notice tone="success">{success}</Notice>
    <div className="support-inbox">
      <section className="content-card support-conversation-list">
        <div className="section-heading"><div><p className="eyebrow">RECENT CONVERSATIONS</p><h2>Last 7 days <span className="count-chip">{conversations.length}</span></h2></div></div>
        {!conversations.length && <p className="table-empty">No support conversations yet.</p>}
        {conversations.map(item => <button
          type="button"
          key={item.id}
          className={`support-conversation-item${selectedId === item.id ? ' selected' : ''}`}
          onClick={() => setSelectedId(item.id)}
        >
          <span className="support-conversation-heading"><strong>{item.full_name}</strong><StatusBadge>{item.status}</StatusBadge></span>
          <span>{item.email}</span>
          <p>{item.latest_message || 'No messages yet.'}</p>
          <small>{formatDate(item.updated_at)} · {item.message_count} messages{item.assigned_name ? ` · ${item.assigned_name}` : ''}</small>
        </button>)}
      </section>
      <section className="content-card support-thread">
        {!conversation ? <div className="support-empty"><h2>Select a conversation</h2><p>Choose a member to inspect the AI and human support history.</p></div> : <>
          <header className="support-thread-header">
            <div><p className="eyebrow">CONVERSATION WITH</p><h2>{conversation.full_name}</h2><span>{conversation.email}</span></div>
            <div><StatusBadge>{conversation.status}</StatusBadge><small>Expires {formatDate(conversation.expires_at)}</small></div>
          </header>
          <div className="support-thread-messages">
            {messages.map(message => <article key={message.id} className={`support-thread-message ${message.sender_type}`}>
              <div><strong>{message.sender_type === 'user' ? conversation.full_name : message.sender_type === 'agent' ? message.sender_name || 'Support agent' : message.sender_type === 'assistant' ? 'Lish AI' : 'System'}</strong><time>{new Date(message.created_at).toLocaleString()}</time></div>
              <p>{message.content}</p>
            </article>)}
          </div>
          <form className="support-reply-form" onSubmit={sendReply}>
            <label>Reply as a human agent<textarea value={reply} onChange={event => setReply(event.target.value)} minLength="2" maxLength="4000" rows="4" placeholder="Explain the next step or ask for more detail…" disabled={conversation.status === 'closed'} required /></label>
            <div><button className="button button-quiet" type="button" disabled={sending || conversation.status === 'closed'} onClick={closeConversation}>Close request</button><button className="button button-primary" disabled={sending || conversation.status === 'closed' || !reply.trim()}>{sending ? 'Sending…' : 'Send reply'}</button></div>
          </form>
        </>}
      </section>
    </div>
  </>;
}
