const { query } = require('../../config/db');
const mailer = require('../../config/mailer');
const logger = require('../../config/logger');

async function availableFunds() {
  const result = await query(`
    SELECT
      (SELECT COALESCE(SUM(amount), 0)::numeric(12,2) FROM payments WHERE status = 'paid')
      - (SELECT COALESCE(SUM(paid_amount), 0)::numeric(12,2) FROM tutor_payroll)
      - (SELECT COALESCE(SUM(amount), 0)::numeric(12,2) FROM spending_requests WHERE status = 'paid')
      AS available
  `);
  return Number(result.rows[0]?.available || 0);
}

async function summary(req, res) {
  const [tutors, payroll, requests, available] = await Promise.all([
    query(`SELECT id, full_name, email, department FROM users WHERE role = 'tutor' AND is_active ORDER BY full_name`),
    query(`SELECT p.*, u.full_name AS tutor_name, u.email AS tutor_email
      FROM tutor_payroll p JOIN users u ON u.id = p.tutor_id ORDER BY p.pay_month DESC, u.full_name`),
    query(`SELECT s.*, requester.full_name AS requested_by_name, approver.full_name AS approved_by_name
      FROM spending_requests s JOIN users requester ON requester.id = s.requested_by
      LEFT JOIN users approver ON approver.id = s.approved_by ORDER BY s.requested_at DESC`),
    availableFunds(),
  ]);
  return res.json({ tutors: tutors.rows, payroll: payroll.rows, requests: requests.rows, available });
}

async function planPayroll(req, res) {
  const tutorId = req.body.tutorId;
  const month = req.body.payMonth;
  const amount = Number(req.body.agreedSalary);
  const payDay = Number(req.body.payDay);
  const staffRole = typeof req.body.staffRole === 'string' ? req.body.staffRole.trim().slice(0, 120) : '';
  const employmentType = req.body.employmentType === 'contract' ? 'contract' : 'employed';
  const contractEndDate = req.body.contractEndDate || null;
  if (!/^\d{4}-\d{2}-01$/.test(month || '') || !Number.isFinite(amount) || amount <= 0
    || !Number.isInteger(payDay) || payDay < 1 || payDay > 28 || staffRole.length < 2
    || (employmentType === 'contract' && (!contractEndDate || Number.isNaN(Date.parse(contractEndDate))))) {
    return res.status(400).json({ error: 'Choose a valid month, agreed salary, payment day, and contract end date when required.' });
  }
  const tutor = await query("SELECT id, full_name, email FROM users WHERE id = $1 AND role = 'tutor' AND is_active", [tutorId]);
  if (!tutor.rowCount) return res.status(404).json({ error: 'Active tutor not found.' });
  const available = await availableFunds();
  const result = await query(
    `INSERT INTO tutor_payroll (tutor_id, pay_month, planned_amount, agreed_salary, planned_by, employment_type, contract_end_date, pay_day, staff_role)
     VALUES ($1, $2, $3, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (tutor_id, pay_month) DO UPDATE SET planned_amount = EXCLUDED.planned_amount,
       agreed_salary = EXCLUDED.agreed_salary, employment_type = EXCLUDED.employment_type,
       contract_end_date = EXCLUDED.contract_end_date, pay_day = EXCLUDED.pay_day, staff_role = EXCLUDED.staff_role
     WHERE tutor_payroll.status = 'planned'
     RETURNING *`,
    [tutorId, month, amount, req.user.id, employmentType, employmentType === 'contract' ? contractEndDate : null, payDay, staffRole]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'Paid payroll cannot be changed.' });
  mailer.sendPayrollPlanned(tutor.rows[0], result.rows[0])
    .catch(error => logger.error('payroll_email_failed', { payrollId: result.rows[0].id, error: error.message }));
  return res.status(201).json({ payroll: result.rows[0], available });
}

async function initiatePayroll(req, res) {
  const result = await query(
    `UPDATE tutor_payroll SET status = 'approval_pending'
     WHERE id = $1 AND status = 'planned' AND planned_amount <=
       ((SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'paid')
        - (SELECT COALESCE(SUM(paid_amount), 0) FROM tutor_payroll)
        - (SELECT COALESCE(SUM(amount), 0) FROM spending_requests WHERE status = 'paid'))
     RETURNING *`,
    [req.params.payrollId]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'Payroll is already paid or available funds are insufficient.' });
  return res.json({ payroll: result.rows[0], available: await availableFunds() });
}

async function approvePayroll(req, res) {
  const result = await query(
    `UPDATE tutor_payroll SET status = 'approved', approved_by = $2, approved_at = NOW()
     WHERE id = $1 AND status = 'approval_pending' RETURNING *`,
    [req.params.payrollId, req.user.id]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'Only payroll awaiting approval can be approved.' });
  return res.json({ payroll: result.rows[0] });
}

async function completePayroll(req, res) {
  const reference = typeof req.body.reference === 'string' ? req.body.reference.trim() : '';
  if (!reference) return res.status(400).json({ error: 'Enter the payment reference.' });
  const result = await query(
    `UPDATE tutor_payroll SET status = 'paid', paid_amount = planned_amount,
       payment_reference = $2, paid_at = NOW()
     WHERE id = $1 AND status = 'approved' RETURNING *`,
    [req.params.payrollId, reference]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'Payroll must be approved before payment.' });
  return res.json({ payroll: result.rows[0], available: await availableFunds() });
}

async function payrollDocument(req, res) {
  const month = req.params.month;
  if (!/^\d{4}-\d{2}-01$/.test(month)) return res.status(400).json({ error: 'Choose a valid payroll month.' });
  const result = await query(
    `SELECT p.*, u.full_name, u.email, u.department
     FROM tutor_payroll p JOIN users u ON u.id = p.tutor_id
     WHERE p.pay_month = $1::date AND p.status IN ('approved', 'paid')
     ORDER BY u.full_name`,
    [month]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'No approved payroll is available for this month.' });
  const total = result.rows.reduce((sum, item) => sum + Number(item.planned_amount), 0);
  const rows = result.rows.map(item => `<tr><td>${escapeHtml(item.full_name)}</td><td>${escapeHtml(item.email)}</td><td>${escapeHtml(item.staff_role)}</td><td>${escapeHtml(item.employment_type)}</td><td>${escapeHtml(item.department || '')}</td><td>KES ${Number(item.agreed_salary).toLocaleString('en-KE')}</td><td>Day ${item.pay_day}</td><td>${item.contract_end_date ? escapeHtml(new Date(item.contract_end_date).toLocaleDateString()) : '—'}</td><td>${escapeHtml(item.status)}</td></tr>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Payroll ${month}</title><style>body{font-family:Arial;padding:36px;color:#18324f}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccd8e2;padding:8px;font-size:12px;text-align:left}th{background:#eaf4fb}.signature{margin-top:42px}</style></head><body><h1>Lish Learning Hub Payroll</h1><p>Payment month: ${month.slice(0, 7)}</p><table><thead><tr><th>Staff</th><th>Email</th><th>Assigned role</th><th>Type</th><th>Department</th><th>Agreed salary</th><th>Pay day</th><th>Contract end</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table><h3>Total payroll: KES ${total.toLocaleString('en-KE')}</h3><p class="signature">Admin approval: ____________________ &nbsp;&nbsp; Date: ____________________</p><p>Payment processing: ____________________</p></body></html>`;
  res.setHeader('Content-Disposition', `attachment; filename="payroll-${month.slice(0, 7)}.doc"`);
  res.type('application/msword').send(Buffer.from(html));
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
}

async function requestSpending(req, res) {
  const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
  const purpose = typeof req.body.purpose === 'string' ? req.body.purpose.trim() : '';
  const amount = Number(req.body.amount);
  if (title.length < 3 || purpose.length < 10 || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Enter a title, purpose, and amount greater than zero.' });
  }
  if (amount > await availableFunds()) return res.status(409).json({ error: 'The request exceeds available collected funds.' });
  const result = await query(
    `INSERT INTO spending_requests (title, purpose, amount, requested_by)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [title, purpose, amount, req.user.id]
  );
  return res.status(201).json({ request: result.rows[0] });
}

async function decideSpending(req, res) {
  if (!['approved', 'declined'].includes(req.body.status)) return res.status(400).json({ error: 'Choose approve or decline.' });
  const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
  if (req.body.status === 'approved' && await availableFunds() <= 0) return res.status(409).json({ error: 'No collected funds are available.' });
  const result = await query(
    `UPDATE spending_requests SET status = $2, decision_note = $3, approved_by = $4, approved_at = NOW()
     WHERE id = $1 AND status = 'pending'
     RETURNING *`,
    [req.params.requestId, req.body.status, note, req.user.id]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'This request has already been decided.' });
  return res.json({ request: result.rows[0] });
}

async function paySpending(req, res) {
  const reference = typeof req.body.reference === 'string' ? req.body.reference.trim() : '';
  if (!reference) return res.status(400).json({ error: 'Enter the payment/reference used for this spend.' });
  const result = await query(
    `UPDATE spending_requests SET status = 'paid', payment_reference = $2, paid_at = NOW()
     WHERE id = $1 AND status = 'approved' AND amount <=
       ((SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'paid')
        - (SELECT COALESCE(SUM(paid_amount), 0) FROM tutor_payroll)
        - (SELECT COALESCE(SUM(amount), 0) FROM spending_requests WHERE status = 'paid'))
     RETURNING *`,
    [req.params.requestId, reference]
  );
  if (!result.rowCount) return res.status(409).json({ error: 'Only an approved request with sufficient available funds can be marked paid.' });
  return res.json({ request: result.rows[0], available: await availableFunds() });
}

module.exports = { summary, planPayroll, initiatePayroll, approvePayroll, completePayroll, payrollDocument, requestSpending, decideSpending, paySpending };
