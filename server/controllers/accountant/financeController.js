const UserModel = require('../../models/UserModel');
const PaymentModel = require('../../models/PaymentModel');
const mpesa = require('../../config/mpesa');
const logger = require('../../config/logger');

async function listPayments(_req, res) {
  return res.json({ payments: await PaymentModel.list() });
}

async function reports(_req, res) {
  const [courses, declines, uncertain, retryReviews] = await Promise.all([
    PaymentModel.courseSummary(), PaymentModel.listDeclines(), PaymentModel.listUncertain(), PaymentModel.listRetryReviews(),
  ]);
  return res.json({ courses, declines, uncertain, retryReviews });
}

async function createPayment(req, res) {
  const studentId = typeof req.body.studentId === 'string' ? req.body.studentId : '';
  const amount = Number(req.body.amount);
  const status = req.body.status || 'pending';
  const method = typeof req.body.method === 'string' && req.body.method.trim()
    ? req.body.method.trim().slice(0, 40)
    : 'M-Pesa';
  const reference = typeof req.body.reference === 'string' ? req.body.reference.trim().slice(0, 100) : '';
  const courseId = typeof req.body.courseId === 'string' && req.body.courseId ? req.body.courseId : null;

  if (!studentId || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Select a student and enter a payment amount greater than zero.' });
  }
  if (!['pending', 'paid', 'failed'].includes(status)) {
    return res.status(400).json({ error: 'Choose a valid payment status.' });
  }
  const student = await UserModel.findById(studentId);
  if (!student || student.role !== 'student') {
    return res.status(404).json({ error: 'Student account not found.' });
  }

  const payment = await PaymentModel.create({
    studentId, courseId, amount, reference, status, method,
  });
  return res.status(201).json({ payment });
}

async function updatePayment(req, res) {
  const { status } = req.body;
  const reference = typeof req.body.reference === 'string' ? req.body.reference.trim().slice(0, 100) : '';
  if (status !== 'paid') {
    return res.status(400).json({ error: 'Use Allow retry to reset an unpaid fee.' });
  }
  if (!reference) {
    return res.status(400).json({ error: 'Enter the transaction reference before marking this payment as paid.' });
  }
  const amount = req.body.verifiedAmount;
  if (req.body.verified !== true || (typeof amount !== 'number' && typeof amount !== 'string') ||
      String(amount).trim() === '' || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    return res.status(400).json({ error: 'Confirm the transaction and enter the verified amount.' });
  }
  const payment = await PaymentModel.updateStatus(req.params.paymentId, status, reference, amount);
  if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
  logger.info('payment_manually_marked_paid', { paymentId: payment.id, userId: req.user.id, role: req.user.role });
  return res.json({ payment });
}

async function allowRetry(req, res) {
  const payment = await PaymentModel.findForRetry(req.params.paymentId);
  if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
  if (payment.status === 'paid' || payment.stk_initiating || payment.reconciliation_checkout_request_id) {
    return res.status(409).json({ error: 'This payment is paid or needs manual verification. Do not retry until it is resolved.' });
  }
  let verification = null;
  if (payment.checkout_request_id) {
    const result = await mpesa.queryStkStatus(payment.checkout_request_id);
    const code = String(result.ResultCode ?? '');
    if (!['1', '1032', '1037', '2001'].includes(code)) {
      return res.status(409).json({ error: 'M-Pesa did not confirm a retryable failure. Do not retry; verify the payment first.' });
    }
    verification = { code: Number(code), description: String(result.ResultDesc || '').slice(0, 500) };
  }
  await PaymentModel.allowRetry(payment, verification);
  logger.info('payment_retry_allowed', { paymentId: payment.id, userId: req.user.id, role: req.user.role });
  return res.json({ message: 'Payment reset. The student can try again.' });
}

async function manuallyAllowRetry(req, res) {
  const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
  if (req.body.verifiedUnpaid !== true || reason.length < 10 || reason.length > 500) {
    return res.status(400).json({ error: 'Confirm your independent verification and provide a reason (10 to 500 characters).' });
  }
  const payment = await PaymentModel.findForRetry(req.params.paymentId);
  if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
  if (payment.status === 'paid') {
    return res.status(409).json({ error: 'This payment is already marked paid. It cannot be reset.' });
  }
  if (payment.stk_initiating && (!payment.reservation_old_enough ||
      !payment.checkout_request_id || !payment.reconciliation_checkout_request_id)) {
    return res.status(409).json({ error: 'The STK request may still be starting or processing. Verify its final result before retrying.' });
  }
  await PaymentModel.allowRetry(payment, null, { userId: req.user.id, role: req.user.role, reason });
  logger.warn('payment_retry_manually_allowed', { paymentId: payment.id, userId: req.user.id, role: req.user.role });
  return res.json({ message: 'Manual review recorded. The student can try again.' });
}

module.exports = { listPayments, createPayment, updatePayment, reports, allowRetry, manuallyAllowRetry };
