import { useEffect, useState } from 'react';
import { api, formatDate } from '../../lib/api';
import { EmptyState, Notice, PageHeader, StatusBadge } from '../../components/shared/Ui';
import CourseProgress from '../../components/CourseProgress';

export default function StudentTracker() {
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState('');
  const [now] = useState(() => Date.now());

  useEffect(() => {
    api('/tutor/students').then(result => setStudents(result.students)).catch(requestError => setError(requestError.message));
  }, []);

  function certificateWindow(student) {
    if (student.enrollment_status !== 'completed' || !student.completion_at) return false;
    const elapsed = now - new Date(student.completion_at).getTime();
    return elapsed >= 0 && elapsed <= 7 * 86400000;
  }

  async function issueCertificate(student) {
    setBusyId(student.enrollment_id); setError(''); setMessage('');
    try {
      await api(`/tutor/enrollments/${student.enrollment_id}/certificate`, { method: 'POST' });
      setMessage(`Certificate initiated for ${student.student_name}.`);
      const result = await api('/tutor/students');
      setStudents(result.students);
    } catch (requestError) { setError(requestError.message); }
    finally { setBusyId(''); }
  }

  return (
    <>
      <PageHeader eyebrow="LEARNER PROGRESS" title="Your students" description="See who has enrolled in your courses and check their progress." />
      <Notice>{error}</Notice>
      <Notice tone="success">{message}</Notice>
      <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">ENROLLMENTS</p><h2>Learner tracker <span className="count-chip">{students.length}</span></h2></div></div>
        <div className="table-scroll">
          <table><thead><tr><th>Student</th><th>Course</th><th>Progress</th><th>Certificate</th></tr></thead>
            <tbody>{students.map(student => (
              <tr key={student.enrollment_id}>
                <td><div className="table-person"><div className="avatar">{student.student_name.slice(0, 1).toUpperCase()}</div><div><strong>{student.student_name}</strong><span>{student.student_email}</span><span className="cell-subtext">Registration: {student.registration_number || 'Not assigned'}</span></div></div></td>
                <td>{student.course_title}<span className="cell-subtext">Enrolled {formatDate(student.enrolled_at)}</span></td>
                <td><StatusBadge>{student.enrollment_status}</StatusBadge><CourseProgress item={student} compact /></td>
                <td>{student.certificate_id
                  ? <span className="notice-inline-success">Initiated · {student.certificate_number}</span>
                  : certificateWindow(student)
                    ? <button className="button button-primary button-small" disabled={Boolean(busyId)} onClick={() => issueCertificate(student)}>{busyId === student.enrollment_id ? 'Initiating…' : 'Initiate certificate'}</button>
                    : <span className="muted small-text">{student.enrollment_status === 'completed' ? '7-day window closed' : 'Available after completion'}</span>}</td>
              </tr>
            ))}</tbody>
          </table>
          {students.length === 0 && <EmptyState title="No learners enrolled yet">Once a learner joins one of your published courses, they will appear here.</EmptyState>}
        </div>
      </section>
    </>
  );
}
