import { useCallback, useEffect, useState } from 'react';
import { api, formatDate, formatKes } from '../../lib/api';
import { EmptyState, Notice, PageHeader, StatCard, StatusBadge } from '../../components/shared/Ui';
import PaymentReports from '../../components/PaymentReports';

export default function FinanceDashboard({ role = 'accountant' }) {
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [savingId, setSavingId] = useState('');
  const [reportVersion, setReportVersion] = useState(0);

  const loadPayments = useCallback(async () => {
    try {
      const result = await api(`/${role}/payments`);
      setPayments(result.payments);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [role]);

  useEffect(() => {
    let active = true;
    api(`/${role}/payments`)
      .then(result => { if (active) setPayments(result.payments); })
      .catch(requestError => { if (active) setError(requestError.message); });
    const timer = setInterval(loadPayments, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [loadPayments, role]);

  async function reconcile(event, payment) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setSavingId(payment.id);
    setError('');
    setSuccess('');
    try {
      await api(`/${role}/payments/${payment.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'paid', reference: data.reference, verifiedAmount: data.verifiedAmount, verified: data.verified === 'on' }),
      });
      setSuccess('Payment marked paid. The student can see the successful payment.');
      await loadPayments();
      setReportVersion(version => version + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId('');
    }
  }

  async function allowRetry(payment) {
    setSavingId(payment.id);
    setError('');
    setSuccess('');
    try {
      const result = await api(`/${role}/payments/${payment.id}/retry`, { method: 'POST' });
      setSuccess(result.message);
      await loadPayments();
      setReportVersion(version => version + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId('');
    }
  }

  async function manualRetry(event, payment) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setSavingId(payment.id);
    setError('');
    setSuccess('');
    try {
      const result = await api(`/${role}/payments/${payment.id}/manual-retry`, {
        method: 'POST',
        body: JSON.stringify({ reason: data.reason, verifiedUnpaid: data.verifiedUnpaid === 'on' }),
      });
      form.reset();
      setSuccess(result.message);
      await loadPayments();
      setReportVersion(version => version + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId('');
    }
  }

  const collected = payments.filter(payment => payment.status === 'paid').reduce((sum, payment) => sum + Number(payment.amount), 0);
  const pending = payments.filter(payment => payment.status === 'pending').length;
  const needsReference = payments.filter(payment => !payment.reference).length;

  return (
    <>
      <PageHeader eyebrow="FINANCE DESK" title="Payments & reconciliation" description="Review course fees and reconcile M-Pesa transactions against student records." />
      <Notice>{error}</Notice><Notice tone="success">{success}</Notice>
      <PaymentReports role={role} refreshKey={reportVersion} />
      <section className="stats-grid stats-grid-compact">
        <StatCard label="Ledger collected" value={formatKes(collected)} note="Most recent 1,000 records" icon="◈" tone="green" />
        <StatCard label="Pending review" value={pending} note="Awaiting confirmation" icon="◷" tone="orange" />
        <StatCard label="Missing references" value={needsReference} note="Needs M-Pesa code" icon="#" tone="blue" />
      </section>
      <section className="content-card table-card">
        <div className="section-heading"><div><p className="eyebrow">TRANSACTION LEDGER</p><h2>Student payments <span className="count-chip">{payments.length}</span></h2></div></div>
        <div className="table-scroll">
          <table className="finance-table"><thead><tr><th>Student / course</th><th>Amount</th><th>M-Pesa confirmation</th><th>Status</th><th>Record created</th><th>Update</th></tr></thead>
            <tbody>{payments.map(payment => (
              <tr key={`${payment.id}:${payment.status}:${payment.reference || ''}`}>
                <td><div><strong>{payment.student_name}</strong><span className="cell-subtext">{payment.course_title || 'Course fee'} · {payment.student_email}</span></div></td>
                <td>{formatKes(payment.amount)}</td>
                <td>
                  <strong>{payment.mpesa_receipt || payment.reference || (payment.status === 'paid' ? 'Receipt not provided by M-Pesa' : 'Not entered')}</strong>
                  <span className="cell-subtext">Paying phone: {payment.phone || 'Not recorded'}</span>
                  {payment.reference && payment.reference !== payment.mpesa_receipt && <span className="cell-subtext">Verified reference: {payment.reference}</span>}
                  {payment.mpesa_receipt && payment.mpesa_receipt !== payment.reference && <span className="cell-subtext danger-text">Receipt/reference mismatch: verify with M-Pesa.</span>}
                </td>
                <td><StatusBadge>{payment.status}</StatusBadge>{payment.stk_initiating && <span className="cell-subtext">STK request uncertain: verify with M-Pesa before reconciling.</span>}{payment.result_description && <span className="cell-subtext">{payment.result_description}</span>}</td>
                <td>{formatDate(payment.created_at)}</td>
                <td>
                  {payment.status === 'paid' ? <span className="notice-inline-success">Confirmed with reference code</span> : <>
                    <form className="reconcile-form" onSubmit={event => reconcile(event, payment)}>
                      <input name="reference" aria-label="Verified transaction reference" placeholder="Transaction reference" maxLength="100" required />
                      <input name="verifiedAmount" type="number" min="0.01" step="0.01" aria-label="Verified amount paid" placeholder="Verified amount" required />
                      <label><input name="verified" type="checkbox" required /> I verified the full amount and reference.</label>
                      <button className="button button-primary button-small" disabled={savingId === payment.id}>{savingId === payment.id ? 'Saving' : 'Mark paid'}</button>
                    </form>
                    <button type="button" className="button button-secondary button-small" disabled={savingId === payment.id} onClick={() => allowRetry(payment)}>Allow retry</button>
                    <details>
                      <summary>Manual retry after independent review</summary>
                      <p className="field-note">A previous attempt may have succeeded. Check all attempts and any reversal directly with M-Pesa. Retrying while money was received or a request is processing can charge the student twice.</p>
                      {payment.checkout_request_id && <p className="field-note">Latest checkout: {payment.checkout_request_id}</p>}
                      {payment.reconciliation_checkout_request_id && <p className="field-note">Earlier checkout requiring review: {payment.reconciliation_checkout_request_id}</p>}
                      <form className="reconcile-form" onSubmit={event => manualRetry(event, payment)}>
                        <textarea name="reason" aria-label="Manual retry verification details" placeholder="How did you verify that no payment remains received?" minLength="10" maxLength="500" required />
                        <label><input name="verifiedUnpaid" type="checkbox" required /> I checked all attempts and confirmed no payment remains received and none is processing.</label>
                        <button className="button button-secondary button-small" disabled={savingId === payment.id}>Record review and allow retry</button>
                      </form>
                    </details>
                  </>}
                </td>
              </tr>
            ))}</tbody>
          </table>
          {payments.length === 0 && <EmptyState title="No payment records yet">Student fees will appear here when learners enroll in paid courses.</EmptyState>}
        </div>
      </section>
      <p className="field-note finance-note">M-Pesa status is updated by Daraja; manual reconciliation should only be used after verifying the transaction.</p>
    </>
  );
}
