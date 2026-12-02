import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDate, formatKes } from '../../lib/api';
import { EmptyState, Notice, PageHeader, StatusBadge } from '../../components/shared/Ui';
import SemesterTimetable from '../../components/SemesterTimetable';
import CourseDocuments from '../../components/CourseDocuments';
import CourseSteps from '../../components/CourseSteps';
import CourseAssignments from '../../components/CourseAssignments';
import CourseSchedule from '../../components/CourseSchedule';
import CourseRecordings from '../../components/CourseRecordings';
import PayCourse from '../../components/PayCourse';
import CourseProgress from '../../components/CourseProgress';
import { downloadFile } from '../../lib/api';

export default function MyLearning() {
  const [enrollments, setEnrollments] = useState([]);
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState('');
  const requestSequence = useRef(0);

  const loadData = useCallback(async () => {
    const requestId = ++requestSequence.current;
    try {
      const [learning, paymentData] = await Promise.all([api('/student/learning'), api('/student/payments')]);
      if (requestId !== requestSequence.current) return;
      setEnrollments(learning.enrollments);
      setPayments(paymentData.payments);
      setError('');
    } catch (requestError) {
      if (requestId === requestSequence.current) setError(requestError.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const requestId = ++requestSequence.current;
    Promise.all([api('/student/learning'), api('/student/payments')])
      .then(([learning, paymentData]) => {
        if (!active || requestId !== requestSequence.current) return;
        setEnrollments(learning.enrollments);
        setPayments(paymentData.payments);
      })
      .catch(requestError => { if (active && requestId === requestSequence.current) setError(requestError.message); });
    const timer = setInterval(loadData, 5000);
    return () => { active = false; requestSequence.current += 1; clearInterval(timer); };
  }, [loadData]);

  return (
    <>
      <PageHeader eyebrow="YOUR LIBRARY" title="My learning" description="Your enrolled courses and fee records, all in one place." />
      <Notice>{error}</Notice>
      <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">ENROLLED COURSES</p><h2>Keep moving forward</h2></div></div>
        <div className="course-grid">
          {enrollments.map(enrollment => enrollment.enrollment_status === 'pending_payment' ? (
            <article className="course-card learning-card" key={enrollment.enrollment_id}>
              <div className="course-card-top"><span className="course-category">{enrollment.category}</span><StatusBadge>payment due</StatusBadge></div>
              <h3>{enrollment.title}</h3>
              <p>{enrollment.description || 'Complete your payment to unlock this course.'}</p>
              <div className="course-card-meta"><span>With {enrollment.tutor_name}</span><span>Accepted {formatDate(enrollment.enrolled_at)}</span></div>
              {enrollment.registration_number && <p>Registration number: <strong>{enrollment.registration_number}</strong></p>}
              {enrollment.payment_id
                ? <PayCourse paymentId={enrollment.payment_id} amount={enrollment.payment_amount} open={enrollment.payment_open} onPaid={loadData} onRefresh={loadData} />
                : <p className="pay-note">Your fee record is being prepared. Please contact the administrator.</p>}
            </article>
          ) : (
            <article className="course-card learning-card" key={enrollment.enrollment_id}>
              <div className="course-card-top"><span className="course-category">{enrollment.category}</span><StatusBadge>{enrollment.enrollment_status}</StatusBadge></div>
              <h3>{enrollment.title}</h3>
              <p>{enrollment.description || 'Your learning material is ready.'}</p>
              <div className="course-card-meta"><span>With {enrollment.tutor_name}</span><span>Joined {formatDate(enrollment.enrolled_at)}</span></div>
              <CourseProgress item={enrollment} />
              <p className="field-note">{enrollment.enrollment_status === 'completed'
                ? `Course completed${enrollment.completion_at ? ` on ${new Date(enrollment.completion_at).toLocaleString()}` : ' by administration'}.`
                : `Scheduled completion: ${enrollment.completion_at ? new Date(enrollment.completion_at).toLocaleString() : 'Not set by administration'}`}</p>
              {enrollment.registration_number && <p>Registration number: <strong>{enrollment.registration_number}</strong></p>}
              {payments.some(payment => payment.course_id === enrollment.course_id && payment.status === 'paid') &&
                <p className="notice notice-success" role="status">Payment made successfully. Your course is unlocked.</p>}
              {enrollment.content && <details className="learning-material"><summary>Open course materials</summary><div>{enrollment.content}</div></details>}
              <details><summary>Semester timetable</summary><SemesterTimetable schedule={enrollment.schedule} startDate={enrollment.start_date} endDate={enrollment.end_date} /></details>
              <details><summary>Course documents</summary><CourseDocuments courseId={enrollment.course_id} /></details>
              <details><summary>Learning steps and progress</summary><CourseSteps courseId={enrollment.course_id} /></details>
              <details><summary>Assignments</summary><CourseAssignments courseId={enrollment.course_id} /></details>
              <details><summary>Scheduled live classes</summary><CourseSchedule courseId={enrollment.course_id} /></details>
              <details><summary>Class recordings</summary><CourseRecordings courseId={enrollment.course_id} /></details>
              <Link className="button button-secondary button-wide" to={`/student/live/${enrollment.course_id}`}>Live classroom</Link>
              {enrollment.certificate_id && <button type="button" className="button button-primary button-wide"
                onClick={() => downloadFile(`/student/enrollments/${enrollment.enrollment_id}/certificate`, `${enrollment.certificate_number}.pdf`).catch(requestError => setError(requestError.message))}>
                Download certificate PDF
              </button>}
            </article>
          ))}
          {enrollments.length === 0 && <div className="content-card course-empty"><EmptyState title="Your library is waiting">Apply for a course from the catalog to get started. Courses appear here after acceptance and any required payment.</EmptyState></div>}
        </div>
      </section>
      <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">FEE RECORDS</p><h2>Payments</h2></div></div>
        <div className="content-card table-card">
          <div className="table-scroll">
            <table><thead><tr><th>Course</th><th>Amount</th><th>Reference</th><th>Status</th><th>Created</th></tr></thead>
              <tbody>{payments.map(payment => (
                <tr key={payment.id}><td>{payment.course_title || 'Course fee'}</td><td>{formatKes(payment.amount)}</td><td>{payment.reference || (payment.status === 'paid' ? 'Awaiting M-Pesa receipt' : 'Awaiting reconciliation')}</td><td><StatusBadge>{payment.status}</StatusBadge>{payment.status === 'paid' && <span className="cell-subtext">Payment made successfully</span>}</td><td>{formatDate(payment.created_at)}</td></tr>
              ))}</tbody>
            </table>
            {payments.length === 0 && <p className="table-empty">You don’t have any fee records yet.</p>}
          </div>
        </div>
      </section>
    </>
  );
}
