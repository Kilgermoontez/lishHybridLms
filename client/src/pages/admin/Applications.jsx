import { useCallback, useEffect, useState } from 'react';
import { api, formatDate } from '../../lib/api';
import { EmptyState, Notice, PageHeader, RealtimeSearch, StatusBadge } from '../../components/shared/Ui';
import IdentityDocuments from '../../components/IdentityDocuments';

const statuses = ['pending', 'reviewed', 'accepted', 'declined'];

export default function Applications() {
  const [applications, setApplications] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [updatingId, setUpdatingId] = useState(null);
  const [search, setSearch] = useState('');

  const loadApplications = useCallback(async () => {
    try {
      const result = await api('/admin/applications');
      setApplications(result.applications);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  useEffect(() => {
    api('/admin/applications')
      .then(result => setApplications(result.applications))
      .catch(requestError => setError(requestError.message));
  }, []);

  async function updateStatus(applicationId, status) {
    setError('');
    setSuccess('');
    setUpdatingId(applicationId); // Lock the UI for this specific application
    
    try {
      const result = await api(`/admin/applications/${applicationId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      
      setSuccess(result.message || 'Application status updated.');
      await loadApplications();
    } catch (requestError) {
      setError(requestError.message);
      await loadApplications();
    } finally {
      setUpdatingId(null); // Unlock the UI when finished
    }
  }

  const visibleApplications = applications.filter(application =>
    `${application.full_name} ${application.email} ${application.phone} ${application.course_title} ${application.education_level} ${application.motivation} ${application.status}`
      .toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <>
      <PageHeader eyebrow="ADMISSIONS" title="Course applications" description="Review learner applications and update their progress." />
      <Notice>{error}</Notice>
      <Notice tone="success">{success}</Notice>
      {/* Show a clear loading banner while the email is sending */}
      {updatingId && <Notice tone="info">Updating status and sending email notification. Please wait...</Notice>}
      
      <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">INCOMING</p><h2>Applications <span className="count-chip">{applications.length}</span></h2></div></div>
        <RealtimeSearch value={search} onChange={setSearch} label="Search course applications" placeholder="Applicant, email, phone, course or status…" />
        {applications.length === 0 ? <EmptyState title="No applications yet">Applications submitted from the public homepage will appear here.</EmptyState> : (
          <div className="table-scroll">
            <table><thead><tr><th>Applicant</th><th>Course</th><th>Education</th><th>Interest</th><th>Received</th><th>Confirmation</th><th>Status</th></tr></thead>
              <tbody>{visibleApplications.map(application => (
                <tr key={application.id}>
                  <td><div className="table-person"><div className="avatar">{application.full_name.slice(0, 1).toUpperCase()}</div><div><strong>{application.full_name}</strong><a className="cell-subtext" href={`mailto:${application.email}`}>{application.email}</a><span className="cell-subtext">{application.phone}</span></div></div></td>
                  <td>{application.course_title}{application.registration_number && <span className="cell-subtext">{application.registration_number}</span>}
                    {application.enrollment_id && <details><summary>Certificate documents</summary><IdentityDocuments enrollmentId={application.enrollment_id} administrator /></details>}
                  </td>
                  <td>{application.education_level}</td>
                  <td className="application-motivation">{application.motivation}</td>
                  <td>{formatDate(application.created_at)}</td>
                  <td><StatusBadge>{application.email_sent_at ? 'sent' : 'pending'}</StatusBadge></td>
                  <td>
                    <label className="application-status">
                      <StatusBadge>{application.status}</StatusBadge>
                      <select 
                        aria-label={`Update status for ${application.full_name}`} 
                        value={application.status} 
                        onChange={event => updateStatus(application.id, event.target.value)}
                        disabled={updatingId === application.id}
                      >
                        {updatingId === application.id ? (
                          <option value={application.status}>Updating...</option>
                        ) : (
                          statuses.map(status => <option key={status} value={status}>{status}</option>)
                        )}
                      </select>
                    </label>
                    {application.status === 'accepted' && <button type="button" className="button button-quiet button-small" disabled={updatingId === application.id} onClick={() => updateStatus(application.id, 'accepted')}>Resend acceptance email</button>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
            {!visibleApplications.length && <p className="table-empty">No applications match your search.</p>}
          </div>
        )}
      </section>
    </>
  );
}