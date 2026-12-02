const PaymentModel = require('../../models/PaymentModel');
const mpesa = require('../../config/mpesa');
const logger = require('../../config/logger');

function normalizeKenyanPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  if (/^[17]\d{8}$/.test(digits)) return `254${digits}`;
  return null;
}

function findPayloadValue(payload, names) {
  if (!payload || typeof payload !== 'object') return null;
  const wanted = names.map(name => name.toLowerCase());
  if (typeof payload.Name === 'string' && payload.Value !== undefined
    && wanted.includes(payload.Name.toLowerCase())) return payload.Value;
  for (const [key, value] of Object.entries(payload)) {
    if (wanted.includes(key.toLowerCase())) return value;
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findPayloadValue(item, names);
        if (found) return found;
      }
    } else if (value && typeof value === 'object') {
      const found = findPayloadValue(value, names);
      if (found) return found;
    }
  }
  return null;
}

function receiptAndPhone(payload) {
  const receipt = findPayloadValue(payload, ['MpesaReceiptNumber', 'ReceiptNumber', 'ReceiptNo', 'TransactionID']);
  const phone = findPayloadValue(payload, ['PhoneNumber', 'Phone', 'MSISDN']);
  return {
    receipt: typeof receipt === 'string' && /^[a-z0-9-]{1,100}$/i.test(receipt.trim()) ? receipt.trim() : null,
    phone: phone === null || phone === undefined ? null : String(phone),
  };
}

async function initiatePayment(req, res) {
  const phone = normalizeKenyanPhone(req.body.phone);
  if (!phone) {
    return res.status(400).json({ error: 'Enter a valid Kenyan mobile number, such as 0712345678.' });
  }
  const expectedAmount = req.body.amount;
  if ((typeof expectedAmount !== 'string' && typeof expectedAmount !== 'number') ||
      String(expectedAmount).trim() === '' || !Number.isFinite(Number(expectedAmount)) ||
      Number(expectedAmount) <= 0) {
    return res.status(400).json({ error: 'Reload the page to confirm the current course fee before paying.' });
  }

  const response = await PaymentModel.initiateForStudent(req.params.paymentId, req.user.id, phone, expectedAmount, mpesa.initiateStk);
  logger.info('mpesa_stk_initiated', {
    paymentId: req.params.paymentId,
    checkoutRequestId: response.CheckoutRequestID,
    phoneSuffix: phone.slice(-4),
  });
  return res.json({
    message: response.CustomerMessage || 'Check your phone and enter your M-Pesa PIN to complete payment.',
    checkoutRequestId: response.CheckoutRequestID,
  });
}

async function paymentStatus(req, res) {
  const payment = await PaymentModel.findPendingForStudent(req.params.paymentId, req.user.id);
  if (!payment) return res.status(404).json({ error: 'Payment not found.' });
  if (payment.status === 'paid') return res.json({ status: 'paid', message: payment.result_description || '' });
  if (payment.stk_initiating) {
    return res.json({ status: 'pending', message: 'Payment request status is uncertain. Contact the accountant before trying again.' });
  }
  if ((payment.status === 'pending' ||
       (payment.status === 'failed' && payment.result_description === 'The transaction is still under processing')) &&
      payment.checkout_request_id) {
    try {
      const verification = await mpesa.queryStkStatus(payment.checkout_request_id);
      if (verification.ResultCode === undefined || verification.ResultCode === null ||
          String(verification.ResultCode).trim() === '' || !Number.isInteger(Number(verification.ResultCode))) {
        throw new Error('Daraja returned an invalid payment result.');
      }
      const verifiedDetails = receiptAndPhone(verification);
      await PaymentModel.recordCallback({
        checkoutRequestId: payment.checkout_request_id,
        resultCode: Number(verification.ResultCode),
        resultDescription: String(verification.ResultDesc || '').slice(0, 500),
        receipt: verifiedDetails.receipt,
        phone: verifiedDetails.phone,
      });
    } catch (error) {
      logger.warn('mpesa_status_check_failed', { paymentId: payment.id, error: error.message });
      return res.status(503).json({ error: 'Could not verify the payment status yet. Try again later.' });
    }
  }
  const [current] = (await PaymentModel.listByStudent(req.user.id)).filter(item => item.id === payment.id);
  return res.json({ status: current.status, message: current.result_description || '' });
}

async function callback(req, res) {
  const stkCallback = req.body?.Body?.stkCallback;
  if (typeof stkCallback?.CheckoutRequestID !== 'string' || !stkCallback.CheckoutRequestID.trim() ||
      stkCallback.ResultCode === null || stkCallback.ResultCode === undefined ||
      String(stkCallback.ResultCode).trim() === '' || !Number.isInteger(Number(stkCallback.ResultCode))) {
    return res.status(400).json({ error: 'Invalid M-Pesa callback payload.' });
  }

  const resultCode = Number(stkCallback.ResultCode);
  const { receipt, phone } = receiptAndPhone(stkCallback);

  if (resultCode === 0) {
    if (!receipt) logger.warn('mpesa_callback_receipt_missing', { checkoutRequestId: stkCallback.CheckoutRequestID });
    try {
      const verification = await mpesa.queryStkStatus(stkCallback.CheckoutRequestID);
      if (String(verification.ResultCode) !== '0') {
        logger.warn('mpesa_callback_not_verified', {
          checkoutRequestId: stkCallback.CheckoutRequestID,
          resultCode: verification.ResultCode,
        });
        await PaymentModel.recordCallback({
          checkoutRequestId: stkCallback.CheckoutRequestID,
          resultCode,
          resultDescription: 'Payment callback could not be verified with Daraja.',
          receipt,
          phone,
          verified: false,
        });
        return res.status(503).json({ error: 'Payment verification is not complete yet.' });
      }
    } catch (error) {
      logger.error('mpesa_callback_verification_failed', {
        checkoutRequestId: stkCallback.CheckoutRequestID,
        error: error.message,
      });
      return res.status(503).json({ error: 'Payment verification is temporarily unavailable.' });
    }
  }

  const payment = await PaymentModel.recordCallback({
    checkoutRequestId: stkCallback.CheckoutRequestID,
    resultCode,
    resultDescription: String(stkCallback.ResultDesc || '').slice(0, 500),
    receipt,
    phone,
  });
  if (!payment) {
    logger.warn('mpesa_callback_unmatched', { checkoutRequestId: stkCallback.CheckoutRequestID });
  }
  return res.status(200).json({ result: 'received' });
}

module.exports = { initiatePayment, paymentStatus, callback };
