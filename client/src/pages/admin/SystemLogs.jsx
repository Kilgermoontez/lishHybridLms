import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Notice, PageHeader, StatCard, StatusBadge } from '../../components/shared/Ui';

export default function SystemLogs() {
  const [data, setData] = useState({ logs: [], summary: {}, users: [] });
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ userId: '', role: '', level: '', method: '', action: '' });
  const [loading, setLoading] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '500' });
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      const result = await api(`/admin/logs?${params}`);
      setData(current => ({
        ...result,
        users: filters.userId || filters.role || filters.level || filters.method || filters.action
          ? [...new Map([...current.users, ...result.users].map(user => [user.id, user])).values()]
          : result.users,
      }));
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    const timer = setTimeout(loadLogs, 0);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  function updateFilter(key, value) {
    setFilters(current => ({ ...current, [key]: value }));
  }

  return (
    <>
      <PageHeader eyebrow="OBSERVABILITY" title="System activity" description="Review actions performed by every logged-in user, including page views and failed requests." />
      <Notice>{error}</Notice>
      <section className="stats-grid stats-grid-compact">
        <StatCard label="Events shown" value={data.logs.length} icon="▤" />
        <StatCard label="Warnings" value={data.summary.warn || 0} icon="!" tone="orange" />
        <StatCard label="Errors" value={data.summary.error || 0} icon="×" tone="red" />
      </section>
      <section className="content-card form-card">
        <div className="section-heading"><div><p className="eyebrow">FILTER ACTIVITY</p><h2>Find a user or action</h2></div></div>
        <div className="form-grid">
          <label>User<select value={filters.userId} onChange={event => updateFilter('userId', event.target.value)}><option value="">All users</option>{data.users.map(user => <option key={user.id} value={user.id}>{user.fullName || user.email} ({user.email})</option>)}</select></label>
          <label>Role<select value={filters.role} onChange={event => updateFilter('role', event.target.value)}><option value="">All roles</option>{['admin', 'support', 'tutor', 'student', 'accountant'].map(role => <option key={role}>{role}</option>)}</select></label>
          <label>Level<select value={filters.level} onChange={event => updateFilter('level', event.target.value)}><option value="">All levels</option><option>info</option><option>warn</option><option>error</option></select></label>
          <label>Action or page<input value={filters.action} onChange={event => updateFilter('action', event.target.value)} placeholder="Submitted, started, updated profile…" /></label>
          <label>&nbsp;<button type="button" className="button button-secondary" onClick={() => setFilters({ userId: '', role: '', level: '', method: '', action: '' })}>Clear filters</button></label>
        </div>
      </section>
      <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">LATEST EVENTS</p><h2>Activity log <span className="count-chip">{data.logs.length}</span></h2></div><button type="button" className="button button-secondary button-small" disabled={loading} onClick={loadLogs}>{loading ? 'Loading…' : 'Refresh'}</button></div>
        <div className="table-scroll">
          <table><thead><tr><th>Type</th><th>Activity</th><th>User</th><th>Role</th><th>Page</th><th>When</th></tr></thead>
            <tbody>{data.logs.map(log => (
              <tr key={log.id}>
                <td><StatusBadge>{log.level === 'info' ? 'activity' : log.level === 'warn' ? 'warning' : 'error'}</StatusBadge></td>
                <td><strong>{log.metadata?.action || 'Completed an activity in the portal'}</strong></td>
                <td>{log.metadata?.fullName || log.metadata?.email || 'System'}<span className="cell-subtext">{log.metadata?.email || ''}</span></td>
                <td>{log.metadata?.role || '—'}</td>
                <td>{log.metadata?.area || (log.metadata?.page ? 'Portal' : 'Portal')}</td>
                <td>{new Date(log.created_at).toLocaleString()}</td>
              </tr>
            ))}</tbody>
          </table>
          {data.logs.length === 0 && <p className="table-empty">No activity events have been recorded.</p>}
        </div>
      </section>
    </>
  );
}
