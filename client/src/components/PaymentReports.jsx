import { useEffect, useState } from 'react';
import { api, formatDate, formatKes } from '../lib/api';
import { EmptyState, Notice, StatCard } from './shared/Ui';

export default function PaymentReports({ role, refreshKey = 0 }) {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const refresh = () => api(`/${role}/payment-reports`).then(result => {
      if (active) { setReport(result); setError(''); }
    }).catch(requestError => { if (active) setError(requestError.message); });
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [role, refreshKey]);

  if (!report) return <Notice>{error || 'Loading payment report…'}</Notice>;
  const expected = report.courses.reduce((sum, course) => sum + Number(course.expected), 0);
  const collected = report.courses.reduce((sum, course) => sum + Number(course.collected), 0);

  return (
    <>
      <Notice>{error}</Notice>
      <section className="stats-grid stats-grid-compact">
        <StatCard label="Total expected" value={formatKes(expected)} note="Enrolled students' fee records" icon="◈" tone="blue" />
        <StatCard label="Total paid" value={formatKes(collected)} note="Recorded successful payments" icon="✓" tone="green" />
        <StatCard label="Outstanding" value={formatKes(expected - collected)} note="Pending or failed fees" icon="◷" tone="orange" />
      </section>
      {report.uncertain.length > 0 && <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">ACTION REQUIRED</p><h2>Payments needing verification</h2></div></div>
        <div className="table-scroll">
          <table><thead><tr><th>Student</th><th>Course</th><th>Recorded fee</th><th>M-Pesa confirmation</th><th>Action</th></tr></thead>
            <tbody>{report.uncertain.map(payment => <tr key={payment.id}>
              <td>{payment.student_name}<span className="cell-subtext">{payment.student_email}</span></td>
              <td>{payment.course_title || 'Course fee'}</td><td>{formatKes(payment.amount)}</td>
              <td><strong>{payment.mpesa_receipt || payment.reference || 'No code'}</strong><span className="cell-subtext">{payment.phone || 'No paying phone'}</span></td>
              <td>{payment.result_description || 'Verify with M-Pesa before reconciling or retrying.'}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>}
      {report.retryReviews.length > 0 && <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">AUDIT</p><h2>Manual retry reviews</h2></div></div>
        <div className="table-scroll">
          <table><thead><tr><th>Student / course</th><th>Reviewed by</th><th>Verification notes</th><th>Previous checkouts</th><th>Date</th></tr></thead>
            <tbody>{report.retryReviews.map(review => <tr key={review.id}>
              <td>{review.student_name}<span className="cell-subtext">{review.course_title || 'Course fee'}</span></td>
              <td>{review.reviewer_name || 'Former user'} ({review.reviewer_role})</td>
              <td>{review.reason}</td>
              <td>{review.checkout_request_id || 'None'}{review.reconciliation_checkout_request_id && <span className="cell-subtext">Earlier: {review.reconciliation_checkout_request_id}</span>}</td>
              <td>{formatDate(review.created_at)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>}
      <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">COURSE FEES</p><h2>Expected and paid by course</h2></div></div>
        <div className="table-scroll">
          <table><thead><tr><th>Course</th><th>Enrolled</th><th>Expected</th><th>Paid</th><th>Outstanding</th></tr></thead>
            <tbody>{report.courses.map(course => <tr key={course.id}>
              <td>{course.title}</td><td>{course.enrolled}</td><td>{formatKes(course.expected)}</td>
              <td>{formatKes(course.collected)}</td><td>{formatKes(Number(course.expected) - Number(course.collected))}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="field-note">Totals use fee records for active, completed and awaiting-payment enrollments. Free enrollments without fee records add no expected fee.</p>
      </section>
      <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">M-PESA</p><h2>Declined payment attempts</h2></div></div>
        <div className="table-scroll">
          <table><thead><tr><th>Student</th><th>Course</th><th>Reason</th><th>Date</th></tr></thead>
            <tbody>{report.declines.map(decline => <tr key={decline.id}>
              <td>{decline.student_name}<span className="cell-subtext">{decline.student_email}</span></td>
              <td>{decline.course_title || 'Course fee'}</td>
              <td>{decline.result_description || `M-Pesa result ${decline.result_code}`}</td>
              <td>{formatDate(decline.created_at)}</td>
            </tr>)}</tbody>
          </table>
          {report.declines.length === 0 && <EmptyState title="No declined attempts">Declined M-Pesa attempts will appear here.</EmptyState>}
        </div>
      </section>
    </>
  );
}
