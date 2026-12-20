import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, streamApi } from '../lib/api';
import { useAuth } from '../context/useAuth';

const welcome = { role: 'assistant', text: 'Hi! Ask me about courses, this portal, or your current activities.' };

function clientMessage(message) {
  return {
    role: message.sender_type === 'user' ? 'user' : 'assistant',
    text: message.content,
    agent: message.sender_type === 'agent' ? (message.sender_name || 'Support agent') : '',
    system: message.sender_type === 'system',
    id: message.id,
  };
}

export default function AiAssistant({ embedded = false, onOpen }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([welcome]);
  const [conversationStatus, setConversationStatus] = useState('ai');
  const [conversationId, setConversationId] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const messagesRef = useRef(null);

  const loadConversation = useCallback(async ({ quiet = false } = {}) => {
    if (!user) return;
    if (!quiet) setLoadingHistory(true);
    try {
      const result = await api('/assistant/conversation');
      setConversationId(result.conversation.id || '');
      setConversationStatus(result.conversation.status);
      setMessages(result.messages.length ? result.messages.map(clientMessage) : [welcome]);
    } catch (error) {
      if (!quiet) setMessages(current => [...current, { role: 'assistant', text: error.message, error: true }]);
    } finally {
      if (!quiet) setLoadingHistory(false);
    }
  }, [user]);

  const applySnapshot = useCallback(result => {
    setConversationId(result.conversation.id);
    setConversationStatus(result.conversation.status);
    setMessages(result.messages.length ? result.messages.map(clientMessage) : [welcome]);
    if (result.messages.at(-1)?.sender_type !== 'user') setBusy(false);
  }, []);

  useEffect(() => {
    messagesRef.current?.scrollTo({ top: messagesRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy, open]);

  useEffect(() => {
    if (!open) return undefined;
    loadConversation();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open, loadConversation]);

  useEffect(() => {
    if (!open || !user || !conversationId) return undefined;
    const controller = new AbortController();
    let reconnect;
    let stopped = false;
    const connect = async () => {
      try {
        await streamApi('/assistant/events', {
          signal: controller.signal,
          onEvent(event, payload) {
            if (event === 'conversation') applySnapshot(payload);
            if (event === 'closed') setConversationStatus('closed');
          },
        });
      } catch (error) {
        if (stopped || error.name === 'AbortError' || error.status === 409) return;
      }
      if (!stopped) reconnect = setTimeout(connect, 5000);
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(reconnect);
      controller.abort();
    };
  }, [open, user, conversationId, applySnapshot]);

  async function send(event) {
    event.preventDefault();
    const value = question.trim();
    if (!value || busy) return;
    setMessages(current => [...current, { role: 'user', text: value }]);
    setQuestion('');
    setBusy(true);
    try {
      const result = await api('/assistant/chat', { method: 'POST', body: JSON.stringify({ message: value }) });
      if (!result.queued) {
        setMessages(current => [...current, { role: 'assistant', text: result.answer, system: result.status === 'human' }]);
      }
      setConversationId(result.conversationId || '');
      setConversationStatus(result.status || 'ai');
      if (result.queued) return;
    } catch (error) {
      setMessages(current => [...current, { role: 'assistant', text: error.message, error: true }]);
    } finally {
      setBusy(false);
    }
  }

  async function requestAgent() {
    if (busy) return;
    if (!user) {
      setMessages(current => [...current, { role: 'assistant', text: 'Sign in to contact a human support agent. Signed-in conversations are saved for seven days.', error: true }]);
      return;
    }
    const value = question.trim();
    if (value) {
      setQuestion('');
      setMessages(current => [...current, { role: 'user', text: value }]);
    }
    setBusy(true);
    try {
      const result = await api('/assistant/escalate', {
        method: 'POST',
        body: JSON.stringify(value ? { message: value } : {}),
      });
      setConversationId(result.conversationId);
      setMessages(current => [...current, { role: 'assistant', text: result.answer, system: true }]);
      setConversationStatus('human');
    } catch (error) {
      setMessages(current => [...current, { role: 'assistant', text: error.message, error: true }]);
    } finally {
      setBusy(false);
    }
  }

  const panel = open ? <section className={`ai-assistant-panel${embedded ? ' ai-assistant-panel-embedded' : ''}`} aria-label="Lish AI assistant">
    <header>
      <div><strong>{conversationStatus === 'human' ? 'Lish Support' : 'Lish Assistant'}</strong>
        <span>{conversationStatus === 'human' ? 'A support agent has been notified' : 'Course and portal help · 7-day signed-in history'}</span></div>
      <button type="button" aria-label="Close assistant" onClick={() => setOpen(false)}>×</button>
    </header>
    <div className="ai-assistant-messages" aria-live="polite" ref={messagesRef}>
      {messages.map((message, index) => <div key={message.id || index} className={`ai-message ${message.role}${message.error ? ' error' : ''}${message.system ? ' system' : ''}`}>
        {message.agent && <small className="ai-agent-name">{message.agent}</small>}{message.text}
      </div>)}
      {(busy || loadingHistory) && <div className="ai-message assistant">{loadingHistory ? 'Restoring conversation…' : 'Thinking…'}</div>}
    </div>
    <div className="ai-assistant-actions">
      <button type="button" className="button button-secondary button-small" disabled={busy || conversationStatus === 'human'} onClick={requestAgent}>
        {conversationStatus === 'human' ? 'Waiting for an agent' : 'Speak to a human'}
      </button>
      <span>History expires after 7 days.</span>
    </div>
    <form onSubmit={send}>
      <input value={question} onChange={event => setQuestion(event.target.value)} maxLength="2000" placeholder={conversationStatus === 'human' ? 'Message the support agent…' : 'Ask about courses or your work…'} aria-label="Ask the assistant" disabled={busy || loadingHistory} />
      <button className="button button-primary" disabled={busy || loadingHistory || !question.trim()}>Send</button>
    </form>
  </section> : null;

  return <div className={`ai-assistant${embedded ? ' embedded' : ''}${open ? ' open' : ''}`}>
    {embedded && typeof document !== 'undefined' ? createPortal(panel, document.body) : panel}
    {embedded
      ? <button type="button" className="help-card ai-help-card" aria-label={open ? 'Close AI assistant' : 'Open AI assistant'} onClick={() => {
          if (!open) onOpen?.();
          setOpen(value => !value);
        }}>
          <span className="help-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14H3v4a2 2 0 0 0 2 2h2v-6H4ZM20 14h1v4a2 2 0 0 1-2 2h-2v-6h3ZM17 20c-1.3 1.3-2.8 2-5 2" /></svg></span>
          <strong>Need a hand?</strong><p>Ask our AI or human support.</p>
        </button>
      : <button type="button" className="ai-assistant-toggle" aria-label={open ? 'Close AI assistant' : 'Open AI assistant'} onClick={() => setOpen(value => !value)}>
          {open ? '×' : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14H3v4a2 2 0 0 0 2 2h2v-6H4ZM20 14h1v4a2 2 0 0 1-2 2h-2v-6h3ZM17 20c-1.3 1.3-2.8 2-5 2" /></svg>}
        </button>}
  </div>;
}
