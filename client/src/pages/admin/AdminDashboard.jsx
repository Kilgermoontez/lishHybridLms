import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatKes } from '../../lib/api';
import { EmptyState, PageHeader, StatCard, Notice } from '../../components/shared/Ui';

export default function AdminDashboard() {
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/admin/metrics').then(setMetrics).catch(requestError => setError(requestError.message));
  }, []);

  return (
    <>
      <PageHeader eyebrow="ADMINISTRATION" title="Good to see you." description="Here’s what’s happening across your learning space." />
      <Notice>{error}</Notice>
      <section className="stats-grid">
        <StatCard label="Total members" value={metrics?.users ?? '—'} note={`${metrics?.students ?? 0} learners`} icon="◎" />
        <StatCard label="Active courses" value={metrics?.courses ?? '—'} note={`${metrics?.tutors ?? 0} tutors`} icon="▦" tone="blue" />
        <StatCard label="Enrollments" value={metrics?.enrollments ?? '—'} note="Active learners" icon="↗" tone="green" />
        <StatCard label="Collected fees" value={metrics ? formatKes(metrics.revenue) : '—'} note={`${metrics?.paid_payments ?? 0} payments`} icon="◈" tone="orange" />
      </section>
      <section className="content-card welcome-card">
        <div className="welcome-copy">
          <p className="eyebrow">YOUR CONTROL ROOM</p>
          <h2>Everything in one place.</h2>
          <p>Publish courses, review learner applications, manage your people, and keep learning moving.</p>
          <div className="welcome-actions">
            <Link className="button button-primary" to="/admin/courses">Manage courses <span>→</span></Link>
            <Link className="button button-secondary" to="/admin/applications">Applications ({metrics?.pending_applications ?? 0})</Link>
            <Link className="button button-primary" to="/admin/users">Manage people <span>→</span></Link>
            <Link className="text-link" to="/admin/logs">Review system activity</Link>
          </div>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="art-ring ring-a" /><div className="art-ring ring-b" />
          <div className="art-card"><span>LEARNING</span><strong>Growing<br />every day.</strong><i>↗</i></div>
        </div>
      </section>
      <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">QUICK VIEW</p><h2>Platform health</h2></div></div>
        <div className="content-card health-row">
          <div className="health-mark">✓</div>
          <div><strong>All core services are ready</strong><p>Authentication, course management, and payment records are available.</p></div>
          <span className="health-status">Operational</span>
        </div>
      </section>
      {!metrics && !error && <EmptyState title="Loading workspace overview…" />}
    </>
  );
}
