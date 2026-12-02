import { useCallback, useEffect, useState } from 'react';
import { api, downloadFile, formatDate, formatKes } from '../lib/api';
import { Notice, StatCard, StatusBadge } from './shared/Ui';

export default function FinancePlanning({ role }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const accountant = role === 'accountant';
  const [employmentType, setEmploymentType] = useState('employed');
  const [editingPayroll, setEditingPayroll] = useState(null);
  const load = useCallback(async () => {
    const result = await api(`/${role === 'admin' ? 'admin/finance-planning' : 'accountant/planning'}`);
    setData(result);
  }, [role]);
  useEffect(() => {
    api(`/${role === 'admin' ? 'admin/finance-planning' : 'accountant/planning'}`)
      .then(result => setData(result))
      .catch(requestError => setError(requestError.message));
  }, [role]);

  async function request(path, body, success, method = 'POST') {
    setBusy(true); setError(''); setMessage('');
    try { await api(path, { method, body: JSON.stringify(body || {}) }); setMessage(success); await load(); }
    catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function createPayroll(event) {
    event.preventDefault(); const form = event.currentTarget; const raw = Object.fromEntries(new FormData(form));
    await request('/accountant/payroll', { tutorId: raw.tutorId, payMonth: `${raw.payMonth}-01`, agreedSalary: Number(raw.agreedSalary), employmentType: raw.employmentType, contractEndDate: raw.contractEndDate || null, payDay: Number(raw.payDay), staffRole: raw.staffRole }, editingPayroll ? 'Payroll terms updated and tutor notified by email.' : 'Payroll terms saved and tutor notified by email.');
    form.reset();
    setEditingPayroll(null);
  }

  async function createSpend(event) {
    event.preventDefault(); const form = event.currentTarget; const raw = Object.fromEntries(new FormData(form));
    await request('/accountant/spending-requests', { title: raw.title, purpose: raw.purpose, amount: Number(raw.amount) }, 'Spending request submitted for admin approval.');
    form.reset();
  }

  if (!data) return <Notice>{error || 'Loading financial planning…'}</Notice>;
  return <section className="finance-planning">
    <Notice>{error}</Notice><Notice tone="success">{message}</Notice>
    <div className="stats-grid stats-grid-compact">
      <StatCard label="Available funds" value={formatKes(data.available)} note="Collected minus paid payroll/spend" icon="◈" tone="green" />
      <StatCard label="Planned payroll" value={formatKes(data.payroll.filter(item => item.status === 'planned').reduce((sum, item) => sum + Number(item.planned_amount), 0))} note="Unpaid tutor payroll" icon="◎" tone="blue" />
      <StatCard label="Pending requests" value={data.requests.filter(item => item.status === 'pending').length} note="Awaiting admin decision" icon="◷" tone="orange" />
    </div>
    {accountant && <div className="finance-planning-grid">
      <form className="content-card form-card form-stack" onSubmit={createPayroll}>
        <div className="section-heading"><div><p className="eyebrow">TUTOR PAYROLL</p><h2>{editingPayroll ? 'Edit payroll terms' : 'Plan monthly pay'}</h2></div></div>
        <label>Tutor<select name="tutorId" required disabled={Boolean(editingPayroll)} key={`tutor-${editingPayroll?.id || 'new'}`} defaultValue={editingPayroll?.tutor_id || ''}><option value="">Select tutor</option>{data.tutors.map(tutor => <option key={tutor.id} value={tutor.id}>{tutor.full_name} · {tutor.department || tutor.email}</option>)}</select></label>
        <label>Assigned payroll role/title<input name="staffRole" minLength="2" maxLength="120" defaultValue={editingPayroll?.staff_role || ''} placeholder="e.g. Senior tutor, Mathematics tutor" required /></label>
        <label>Starting payroll month<input type="month" name="payMonth" required disabled={Boolean(editingPayroll)} key={`month-${editingPayroll?.id || 'new'}`} defaultValue={editingPayroll?.pay_month?.slice(0, 7) || ''} /></label>
        <label>Agreed salary for the period (KES)<input type="number" name="agreedSalary" min="1" step="0.01" key={`salary-${editingPayroll?.id || 'new'}`} defaultValue={editingPayroll?.agreed_salary || ''} required /></label>
        <label>Monthly payment day<select name="payDay" key={`day-${editingPayroll?.id || 'new'}`} defaultValue={editingPayroll?.pay_day || '25'}>{Array.from({ length: 28 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
        <label>Employment type<select name="employmentType" value={editingPayroll?.employment_type || employmentType} onChange={event => { setEmploymentType(event.target.value); if (editingPayroll) setEditingPayroll({ ...editingPayroll, employment_type: event.target.value }); }}><option value="employed">Employed</option><option value="contract">Contract</option></select></label>
        {(editingPayroll?.employment_type || employmentType) === 'contract' && <label>Contract end date<input type="date" name="contractEndDate" key={`end-${editingPayroll?.id || 'new'}`} defaultValue={editingPayroll?.contract_end_date ? String(editingPayroll.contract_end_date).slice(0, 10) : ''} required /></label>}
        <div className="form-actions"><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : editingPayroll ? 'Update payroll plan' : 'Save payroll plan'}</button>{editingPayroll && <button type="button" className="button button-secondary" onClick={() => setEditingPayroll(null)}>Cancel edit</button>}</div>
      </form>
      <form className="content-card form-card form-stack" onSubmit={createSpend}>
        <div className="section-heading"><div><p className="eyebrow">AVAILABLE FUNDS</p><h2>Request money to use</h2></div></div>
        <label>Request title<input name="title" minLength="3" maxLength="160" required /></label>
        <label>Purpose<textarea name="purpose" rows="3" minLength="10" maxLength="1500" required /></label>
        <label>Requested amount (KES)<input type="number" name="amount" min="1" step="0.01" max={data.available} required /></label>
        <button className="button button-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit for admin approval'}</button>
      </form>
    </div>}
    <section className="content-card table-card">
      <div className="section-heading"><div><p className="eyebrow">MONTHLY PLANS</p><h2>Tutor payroll</h2></div></div>
      <div className="table-scroll"><table><thead><tr><th>Tutor</th><th>Month / type</th><th>Agreed salary</th><th>Pay date</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>{data.payroll.map(item => <tr key={item.id}><td>{item.tutor_name}<span className="cell-subtext">{item.tutor_email}</span></td>
          <td>{new Date(item.pay_month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}<span className="cell-subtext">{item.staff_role || 'Tutor'} · {item.employment_type === 'contract' ? `Contract ends ${formatDate(item.contract_end_date)}` : 'Employed'}</span></td>
          <td>{formatKes(item.agreed_salary)}</td><td>Day {item.pay_day}</td><td><StatusBadge>{item.status}</StatusBadge></td>
          <td>{accountant && item.status === 'planned'
            ? <div className="stacked-actions"><button className="button button-secondary button-small" disabled={busy} onClick={() => { setEditingPayroll(item); setEmploymentType(item.employment_type); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit salary / role</button>{new Date(`${item.pay_month.slice(0, 7)}-${String(item.pay_day).padStart(2, '0')}T00:00:00`) <= new Date()
            ? <button className="button button-primary button-small" disabled={busy} onClick={() => request(`/accountant/payroll/${item.id}/initiate`, {}, 'Payment initiated for admin approval.')}>Initiate payment</button>
              : <span className="muted small-text">Available on pay day</span>
            }</div>
            : accountant && item.status === 'approved'
              ? <form className="inline-payment-action" onSubmit={event => { event.preventDefault(); request(`/accountant/payroll/${item.id}/complete`, { reference: new FormData(event.currentTarget).get('reference') }, 'Payroll marked paid and document completed.'); }}>
                <input name="reference" placeholder="Payment reference" required /><button className="button button-primary button-small">Complete payment</button>
              </form>
              : !accountant && item.status === 'approval_pending'
                ? <button className="button button-primary button-small" disabled={busy} onClick={() => request(`/admin/payroll/${item.id}/approve`, {}, 'Payroll approved for payment.')}>Approve payroll</button>
                : item.status === 'approved' ? <button type="button" className="button button-secondary button-small" onClick={() => downloadFile(`/${role}/payroll/document/${item.pay_month}`, `payroll-${String(item.pay_month).slice(0, 7)}.doc`).catch(requestError => setError(requestError.message))}>Download Word payroll</button>
                  : item.payment_reference || '—'}</td></tr>)}</tbody></table>
        {!data.payroll.length && <p className="table-empty">No payroll plans yet.</p>}
      </div>
    </section>
    <section className="content-card table-card">
      <div className="section-heading"><div><p className="eyebrow">SPENDING CONTROL</p><h2>Money-use requests</h2></div></div>
      <div className="table-scroll"><table><thead><tr><th>Request</th><th>Amount</th><th>Status</th><th>Requested by</th><th>Decision / payment</th></tr></thead>
        <tbody>{data.requests.map(item => <tr key={item.id}><td><strong>{item.title}</strong><span className="cell-subtext">{item.purpose}</span></td>
          <td>{formatKes(item.amount)}</td><td><StatusBadge>{item.status}</StatusBadge><span className="cell-subtext">{formatDate(item.requested_at)}</span></td>
          <td>{item.requested_by_name}</td><td>
            {!accountant && item.status === 'pending' && <form className="inline-payment-action" onSubmit={event => {
              event.preventDefault(); const decision = new FormData(event.currentTarget); const status = event.nativeEvent.submitter.value;
              request('/admin/spending-requests/' + item.id, { status, note: decision.get('note') }, `Request ${status}.`, 'PATCH');
            }}>
              <input name="note" placeholder="Decision note" /><button className="button button-primary button-small" name="status" value="approved">Approve</button>
              <button className="button button-quiet button-small danger-text" name="status" value="declined">Decline</button>
            </form>}
            {accountant && item.status === 'approved' && <form className="inline-payment-action" onSubmit={event => {
              event.preventDefault(); request('/accountant/spending-requests/' + item.id + '/pay', { reference: new FormData(event.currentTarget).get('reference') }, 'Spend marked paid and funds updated.');
            }}><input name="reference" placeholder="Payment/reference" required /><button className="button button-primary button-small">Mark paid</button></form>}
            {item.status === 'paid' && <span>{item.payment_reference}</span>}
            {item.decision_note && item.status !== 'pending' && <span className="cell-subtext">{item.decision_note}</span>}
          </td></tr>)}</tbody></table>
        {!data.requests.length && <p className="table-empty">No spending requests yet.</p>}
      </div>
    </section>
  </section>;
}
