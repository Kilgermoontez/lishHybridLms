import { useEffect, useState } from 'react';
import { api, formatDate } from '../../lib/api';
import { Notice, PageHeader, StatCard, StatusBadge } from '../../components/shared/Ui';

export default function SystemLogs() {
  const [data, setData] = useState({ logs: [], summary: {} });
  const [error, setError] = useState('');

  useEffect(() => {
    api('/admin/logs?limit=100').then(setData).catch(requestError => setError(requestError.message));
  }, []);

  return (
    <>
      <PageHeader eyebrow="OBSERVABILITY" title="System activity" description="Recent authenticated activity and request errors captured by the platform." />
      <Notice>{error}</Notice>
      <section className="stats-grid stats-grid-compact">
        <StatCard label="Events shown" value={data.logs.length} icon="▤" />
        <StatCard label="Warnings" value={data.summary.warn || 0} icon="!" tone="orange" />
        <StatCard label="Errors" value={data.summary.error || 0} icon="×" tone="red" />
      </section>
      <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">LATEST EVENTS</p><h2>Request log</h2></div></div>
        <div className="table-scroll">
          <table><thead><tr><th>Level</th><th>Event</th><th>User</th><th>Registration numbers</th><th>Route</th><th>Code</th><th>When</th></tr></thead>
            <tbody>{data.logs.map(log => (
              <tr key={log.id}>
                <td><StatusBadge>{log.level}</StatusBadge></td>
                <td><strong>{log.message}</strong><span className="cell-subtext">{log.metadata?.requestId || 'System event'}</span></td>
                <td>{log.metadata?.email || '—'}<span className="cell-subtext">{log.metadata?.role || ''}</span></td>
                <td>{log.metadata?.registrationNumbers?.join(', ') || '—'}</td>
                <td>{log.metadata?.page || `${log.metadata?.method || ''} ${log.metadata?.path || ''}`}</td>
                <td>{log.metadata?.status || '—'}</td>
                <td>{formatDate(log.created_at)}</td>
              </tr>
            ))}</tbody>
          </table>
          {data.logs.length === 0 && <p className="table-empty">No activity events have been recorded.</p>}
        </div>
      </section>
    </>
  );
}
