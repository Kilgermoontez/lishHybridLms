import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api';

export default function AiAssistant({ embedded = false, onOpen }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([{ role: 'assistant', text: 'Hi! Ask me about courses, this portal, or your current activities.' }]);
  const [busy, setBusy] = useState(false);
  const messagesRef = useRef(null);
  useEffect(() => {
    messagesRef.current?.scrollTo({ top: messagesRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);
  async function send(event) {
    event.preventDefault();
    const value = question.trim();
    if (!value || busy) return;
    setMessages(current => [...current, { role: 'user', text: value }]);
    setQuestion(''); setBusy(true);
    try {
      const result = await api('/assistant/chat', { method: 'POST', body: JSON.stringify({ message: value }) });
      setMessages(current => [...current, { role: 'assistant', text: result.answer }]);
    } catch (error) {
      setMessages(current => [...current, { role: 'assistant', text: error.message, error: true }]);
    } finally { setBusy(false); }
  }
  const panel = open ? <section className={`ai-assistant-panel${embedded ? ' ai-assistant-panel-embedded' : ''}`} aria-label="Lish AI assistant">
      <header><div><strong>Lish Assistant</strong><span>Course and portal help</span></div><button type="button" aria-label="Close assistant" onClick={() => setOpen(false)}>×</button></header>
      <div className="ai-assistant-messages" aria-live="polite" ref={messagesRef}>
        {messages.map((message, index) => <div key={index} className={`ai-message ${message.role}${message.error ? ' error' : ''}`}>{message.text}</div>)}
        {busy && <div className="ai-message assistant">Thinking…</div>}
      </div>
      <form onSubmit={send}><input value={question} onChange={event => setQuestion(event.target.value)} maxLength="2000" placeholder="Ask about courses or your work…" aria-label="Ask the assistant" disabled={busy} />
        <button className="button button-primary" disabled={busy || !question.trim()}>Send</button></form>
    </section> : null;
  return <div className={`ai-assistant${embedded ? ' embedded' : ''}${open ? ' open' : ''}`}>
    {embedded && typeof document !== 'undefined' ? createPortal(panel, document.body) : panel}
    {embedded
      ? <button type="button" className="help-card ai-help-card" aria-label={open ? 'Close AI assistant' : 'Open AI assistant'} onClick={() => {
          if (!open) onOpen?.();
          setOpen(value => !value);
        }}>
          <span className="help-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14H3v4a2 2 0 0 0 2 2h2v-6H4ZM20 14h1v4a2 2 0 0 1-2 2h-2v-6h3ZM17 20c-1.3 1.3-2.8 2-5 2" /></svg></span>
          <strong>Need a hand?</strong><p>Ask our support assistant.</p>
        </button>
      : <button type="button" className="ai-assistant-toggle" aria-label={open ? 'Close AI assistant' : 'Open AI assistant'} onClick={() => setOpen(value => !value)}>
          {open ? '×' : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14H3v4a2 2 0 0 0 2 2h2v-6H4ZM20 14h1v4a2 2 0 0 1-2 2h-2v-6h3ZM17 20c-1.3 1.3-2.8 2-5 2" /></svg>}
        </button>}
  </div>;
}
