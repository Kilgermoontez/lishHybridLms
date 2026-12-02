export function PageHeader({ eyebrow, title, description, action }) {
  return (
    <div className="page-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="muted page-description">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({ label, value, note, icon, tone = 'purple' }) {
  return (
    <article className="stat-card">
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <div>
        <p className="stat-label">{label}</p>
        <strong className="stat-value">{value}</strong>
        {note && <span className="stat-note">{note}</span>}
      </div>
    </article>
  );
}

export function Notice({ children, tone = 'error' }) {
  if (!children) return null;
  return <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function StatusBadge({ children }) {
  const status = String(children || 'pending').toLowerCase();
  return <span className={`status-badge status-${status}`}>{status}</span>;
}

export function EmptyState({ title, children }) {
  return (
    <div className="empty-state">
      <span className="empty-symbol">✳</span>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

export function RealtimeSearch({ value, onChange, label = 'Search', placeholder = 'Search…', className = '' }) {
  return <label className={`realtime-search ${className}`}>
    <span>{label}</span>
    <div className="realtime-search-field">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m16 16 5 5" /></svg>
      <input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} />
    </div>
  </label>;
}

export function CourseDescription({ text, limit = 40, fallback = 'No description has been added yet.' }) {
  const [expanded, setExpanded] = useState(false);
  const value = text?.trim() || fallback;
  const words = value.split(/\s+/);
  const truncated = words.length > limit;
  return <p className="course-description">
    {truncated && !expanded ? `${words.slice(0, limit).join(' ')}…` : value}
    {truncated && <button type="button" className="text-link description-toggle" onClick={() => setExpanded(current => !current)}>
      {expanded ? ' View less' : ' View more'}
    </button>}
  </p>;
}

export function CourseModuleList({ modules = [], limit = 40 }) {
  const [expanded, setExpanded] = useState(false);
  const words = modules.flatMap(module => String(module.title || '').trim().split(/\s+/).filter(Boolean));
  const truncated = words.length > limit;
  const visibleWords = expanded ? words : words.slice(0, limit);
  return <div className="course-module-summary">
    <ul className="course-module-list">
      {visibleWords.map((word, index) => <li key={`${word}-${index}`}>{word}</li>)}
    </ul>
    {truncated && <button type="button" className="text-link description-toggle" onClick={() => setExpanded(current => !current)}>
      {expanded ? 'View less' : `View more (${words.length - limit} more words)`}
    </button>}
  </div>;
}
import { useState } from 'react';

