const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../config/db');
const courses = require('../models/CourseModel');
const payments = require('../models/PaymentModel');
const logger = require('../config/logger');
const mpesa = require('../config/mpesa');
const finance = require('../controllers/accountant/financeController');
const mpesaController = require('../controllers/student/mpesaController');
const auth = require('../middlewares/authMiddleware');
const express = require('express');

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('changing a course fee updates unpaid records but blocks an in-progress STK request', async t => {
  const statements = [];
  let inProgress = false;
  const client = {
    async query(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes('SELECT price FROM courses')) return { rowCount: 1, rows: [{ price: '100.00' }] };
      if (sql.includes('SELECT p.status')) return {
        rowCount: 1, rows: [{ status: 'pending', checkout_request_id: inProgress ? 'checkout' : null }],
      };
      if (sql.includes('UPDATE courses SET')) return { rowCount: 1, rows: [{ id: 'course', price: '200.00' }] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const updated = await courses.updateWithFees('course', null, { price: 200 });
  assert.equal(updated.price, '200.00');
  const update = statements.find(item => item.sql.includes('UPDATE payments p'));
  assert.match(update.sql, /e\.status = 'pending_payment'/);
  assert.match(update.sql, /p\.status IN \('pending', 'failed'\)/);
  assert.equal(update.params[1], 200);
  inProgress = true;
  statements.length = 0;
  await assert.rejects(courses.updateWithFees('course', null, { price: 300 }), { status: 409 });
  assert.ok(statements.some(item => item.sql === 'ROLLBACK'));
  assert.ok(!statements.some(item => item.sql.includes('UPDATE payments p')));
});

test('STK request reserves the fee before contacting Daraja and prevents duplicate prompts', async t => {
  const events = [];
  let reserved = false;
  const client = {
    async query(sql) {
      events.push(sql);
      if (sql.includes('SELECT c.id')) return { rowCount: 1, rows: [{ id: 'course', payment_enabled: true }] };
      if (sql.includes('SELECT id, amount')) return { rowCount: 1, rows: [{
        id: 'payment-id', amount: '100.00', status: 'pending', checkout_request_id: null, stk_initiating: reserved,
      }] };
      if (sql.includes('SET stk_initiating = true')) reserved = true;
      if (sql.includes('UPDATE payments SET phone')) return { rowCount: 1, rows: [{ id: 'payment-id' }] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const response = await payments.initiateForStudent('payment-id', 'student', '254700000000', '100.00', async request => {
    assert.equal(request.amount, '100.00');
    assert.ok(events.includes('COMMIT'));
    return { CheckoutRequestID: 'checkout', MerchantRequestID: 'merchant' };
  });
  assert.equal(response.CheckoutRequestID, 'checkout');
  await assert.rejects(
    payments.initiateForStudent('payment-id', 'student', '254700000000', '100.00', async () => assert.fail('duplicate STK request')),
    { status: 409 }
  );
});

test('declined callbacks are saved once even when the student retries later', async t => {
  const statements = [];
  const client = {
    async query(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes('UPDATE payments SET')) return { rowCount: 1, rows: [{ id: 'payment-id', status: 'failed' }] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  await payments.recordCallback({ checkoutRequestId: 'checkout', resultCode: 1032, resultDescription: 'Cancelled' });
  const history = statements.find(item => item.sql.includes('INSERT INTO payment_declines'));
  assert.deepEqual(history.params, ['payment-id', 'checkout', 1032, 'Cancelled']);
  assert.match(history.sql, /ON CONFLICT \(checkout_request_id\) DO NOTHING/);
});

test('Daraja processing code stays pending and does not create a decline', async t => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.includes("SET status = 'pending'")) return { rowCount: 1, rows: [{ id: 'payment-id', status: 'pending' }] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const result = await payments.recordCallback({
    checkoutRequestId: 'checkout', resultCode: 4999, resultDescription: 'The transaction is still under processing',
  });
  assert.equal(result.status, 'pending');
  assert.ok(!statements.some(sql => sql.includes('INSERT INTO payment_declines')));
  assert.ok(statements.some(sql => sql.includes('DELETE FROM payment_declines') && sql.includes('4999')));
});

test('a historically misclassified processing payment cannot start another STK request', async t => {
  const client = {
    async query(sql) {
      if (sql.includes('SELECT c.id')) return { rowCount: 1, rows: [{ id: 'course', payment_enabled: true }] };
      if (sql.includes('SELECT id, amount')) return { rowCount: 1, rows: [{
        id: 'payment-id', amount: '100.00', status: 'failed', checkout_request_id: 'checkout',
        result_description: 'The transaction is still under processing', stk_initiating: false,
      }] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  await assert.rejects(
    payments.initiateForStudent('payment-id', 'student', '254700000000', '100.00', async () => assert.fail('duplicate STK request')),
    { status: 409 }
  );
});

test('a failed attempt cannot be retried before staff verification', async t => {
  const client = {
    async query(sql) {
      if (sql.includes('SELECT c.id')) return { rowCount: 1, rows: [{ id: 'course', payment_enabled: true }] };
      if (sql.includes('SELECT id, amount')) return { rowCount: 1, rows: [{
        id: 'payment-id', amount: '100.00', status: 'failed', checkout_request_id: 'checkout', stk_initiating: false,
      }] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  await assert.rejects(
    payments.initiateForStudent('payment-id', 'student', '254700000000', '100.00', async () => assert.fail('unexpected STK')),
    { status: 409, message: 'Ask an administrator or accountant to verify the previous payment and allow a retry.' }
  );
});

test('only definitely unsent STK requests release the reservation on error', async t => {
  const statements = [];
  t.mock.method(logger, 'error', () => {});
  const client = {
    async query(sql) {
      if (sql.includes('SELECT c.id')) return { rowCount: 1, rows: [{ id: 'course', payment_enabled: true }] };
      if (sql.includes('SELECT id, amount')) return { rowCount: 1, rows: [{
        id: 'payment-id', amount: '100.00', status: 'pending', checkout_request_id: null, stk_initiating: false,
      }] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  t.mock.method(db.pool, 'query', async sql => {
    statements.push(sql);
    return { rowCount: 1, rows: [] };
  });
  const authError = new Error('Authentication failed');
  authError.stkRequestNotSent = true;
  await assert.rejects(payments.initiateForStudent('payment-id', 'student', '254700000000', '100.00', async () => {
    throw authError;
  }), /Authentication failed/);
  assert.ok(statements.some(sql => sql.includes('stk_initiating = false')));
  statements.length = 0;
  await assert.rejects(payments.initiateForStudent('payment-id', 'student', '254700000000', '100.00', async () => {
    throw new Error('Timed out');
  }), { status: 409 });
  assert.equal(statements.length, 0);
});

test('a stale displayed fee cannot initiate an STK request', async t => {
  let reserved = false;
  const client = {
    async query(sql) {
      if (sql.includes('SELECT c.id')) return { rowCount: 1, rows: [{ id: 'course', payment_enabled: true }] };
      if (sql.includes('SELECT id, amount')) return { rowCount: 1, rows: [{
        id: 'payment-id', amount: '3.00', status: 'pending', checkout_request_id: null, stk_initiating: false,
      }] };
      if (sql.includes('SET stk_initiating = true')) reserved = true;
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  await assert.rejects(
    payments.initiateForStudent('payment-id', 'student', '254700000000', '5.00', async () => assert.fail('unexpected STK')),
    { status: 409, message: 'The course fee has changed. Review the updated fee before paying.' }
  );
  assert.equal(reserved, false);
});

test('only a verified cancellation permits an STK retry', async t => {
  const payment = { id: 'payment', status: 'failed', checkout_request_id: 'checkout', stk_initiating: false };
  t.mock.method(payments, 'findForRetry', async () => payment);
  let code = '4999';
  t.mock.method(mpesa, 'queryStkStatus', async () => ({ ResultCode: code, ResultDesc: 'Result' }));
  let resets = 0;
  t.mock.method(payments, 'allowRetry', async () => { resets += 1; });
  t.mock.method(logger, 'info', () => {});
  const req = { params: { paymentId: 'payment' }, user: { id: 'admin', role: 'admin' } };
  for (code of ['4999', '0', '9999', '']) {
    const res = response();
    await finance.allowRetry(req, res);
    assert.equal(res.statusCode, 409);
  }
  assert.equal(resets, 0);
  code = '1032';
  const res = response();
  await finance.allowRetry(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(resets, 1);
  code = '2001';
  const pinFailure = response();
  await finance.allowRetry(req, pinFailure);
  assert.equal(pinFailure.statusCode, 200);
  assert.equal(resets, 2);
  payment.reconciliation_checkout_request_id = 'earlier-success';
  const blocked = response();
  await finance.allowRetry(req, blocked);
  assert.equal(blocked.statusCode, 409);
  assert.equal(resets, 2);
});

test('manual paid status requires a verified reference and full matching amount', async t => {
  const req = { params: { paymentId: 'payment' }, user: { id: 'admin', role: 'admin' },
    body: { status: 'paid', reference: 'receipt', verifiedAmount: '3', verified: false } };
  let res = response();
  await finance.updatePayment(req, res);
  assert.equal(res.statusCode, 400);
  const client = {
    async query(sql) {
      if (sql.includes('SELECT amount, status')) return { rowCount: 1, rows: [{ amount: '5.00', status: 'pending' }] };
      return { rowCount: 0, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  req.body.verified = true;
  res = response();
  await assert.rejects(finance.updatePayment(req, res), {
    status: 409, message: 'The verified payment amount must match the full fee. Review partial or excess payments separately.',
  });
});

test('manual retry requires verification and rejects paid or potentially active requests', async t => {
  const payment = { id: 'payment', status: 'failed', checkout_request_id: 'latest',
    reconciliation_checkout_request_id: 'earlier', stk_initiating: true, reservation_old_enough: true };
  t.mock.method(payments, 'findForRetry', async () => payment);
  let review;
  t.mock.method(payments, 'allowRetry', async (_payment, _verification, details) => { review = details; });
  t.mock.method(logger, 'warn', () => {});
  const req = { params: { paymentId: 'payment' }, user: { id: 'accountant', role: 'accountant' },
    body: { reason: 'Checked M-Pesa settlement and reversal', verifiedUnpaid: false } };
  let res = response();
  await finance.manuallyAllowRetry(req, res);
  assert.equal(res.statusCode, 400);
  req.body.verifiedUnpaid = true;
  payment.status = 'paid';
  res = response();
  await finance.manuallyAllowRetry(req, res);
  assert.equal(res.statusCode, 409);
  payment.status = 'pending';
  payment.checkout_request_id = null;
  res = response();
  await finance.manuallyAllowRetry(req, res);
  assert.equal(res.statusCode, 409);
  payment.status = 'failed';
  payment.checkout_request_id = 'latest';
  payment.reservation_old_enough = false;
  res = response();
  await finance.manuallyAllowRetry(req, res);
  assert.equal(res.statusCode, 409);
  payment.reservation_old_enough = true;
  res = response();
  await finance.manuallyAllowRetry(req, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(review, { userId: 'accountant', role: 'accountant', reason: req.body.reason });
});

test('manual retry audits the old identifiers atomically and rejects stale snapshots', async t => {
  const current = { id: 'payment', status: 'failed', checkout_request_id: 'latest',
    reconciliation_checkout_request_id: 'earlier', stk_initiating: true, reservation_old_enough: true };
  const statements = [];
  const client = {
    async query(sql, params = []) {
      statements.push({ sql, params });
      if (sql.includes('FOR UPDATE')) return { rowCount: 1, rows: [current] };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const review = { userId: 'accountant', role: 'accountant', reason: 'Verified reversal with M-Pesa' };
  await payments.allowRetry({ ...current }, null, review);
  const audit = statements.find(item => item.sql.includes('INSERT INTO payment_retry_reviews'));
  assert.deepEqual(audit.params, ['payment', 'accountant', 'accountant', review.reason, 'latest', 'earlier', 'failed']);
  assert.ok(statements.some(item => item.sql.includes('reconciliation_checkout_request_id = NULL')));
  assert.equal(statements.at(-1).sql, 'COMMIT');
  statements.length = 0;
  await assert.rejects(payments.allowRetry({ ...current, checkout_request_id: 'changed' }, null, review), { status: 409 });
  assert.ok(statements.some(item => item.sql === 'ROLLBACK'));
  assert.ok(!statements.some(item => item.sql.includes('INSERT INTO payment_retry_reviews')));
});

test('a verified success for a reset checkout flags it for review', async t => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.includes('UPDATE payments p SET stk_initiated_at')) return {
        rowCount: 1, rows: [{ id: 'payment', status: 'pending' }],
      };
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  const result = await payments.recordCallback({ checkoutRequestId: 'old', resultCode: 0 });
  assert.equal(result.id, 'payment');
  assert.ok(statements.some(sql => sql.includes('payment_retry_reviews')));
  assert.ok(statements.includes('COMMIT'));
  assert.ok(!statements.some(sql => sql.includes("status = CASE WHEN")));
});

test('successful callbacks retain the M-Pesa receipt after independent status verification', async t => {
  let saved;
  let code = '0';
  t.mock.method(mpesa, 'queryStkStatus', async () => ({ ResultCode: code }));
  t.mock.method(payments, 'recordCallback', async data => { saved = data; return { id: 'payment' }; });
  t.mock.method(logger, 'warn', () => {});
  const req = { body: { Body: { stkCallback: {
    CheckoutRequestID: 'checkout', ResultCode: 0,
    CallbackMetadata: { Item: [{ Name: 'MpesaReceiptNumber', Value: ' ABC123 ' }] },
  } } } };
  const res = response();
  await mpesaController.callback(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(saved.receipt, 'ABC123');
  assert.equal(saved.verified, undefined);
  code = '4999';
  const pending = response();
  await mpesaController.callback(req, pending);
  assert.equal(pending.statusCode, 503);
  assert.equal(saved.verified, false);
  req.body.Body.stkCallback.ResultCode = null;
  const invalid = response();
  await mpesaController.callback(req, invalid);
  assert.equal(invalid.statusCode, 400);
});

test('a verified callback received before the checkout is saved is replayed with its receipt', async t => {
  let recorded;
  const client = {
    async query(sql, params = []) {
      if (sql.includes('SELECT c.id')) return { rowCount: 1, rows: [{ id: 'course', payment_enabled: true }] };
      if (sql.includes('SELECT id, amount')) return { rowCount: 1, rows: [{
        id: 'payment', amount: '10', status: 'pending', checkout_request_id: null, stk_initiating: false,
      }] };
      if (sql.includes('UPDATE payments SET phone')) return { rowCount: 1, rows: [{ id: 'payment' }] };
      if (sql.includes('SELECT result_code, result_description, payload')) return { rowCount: 1, rows: [{
        result_code: 0, result_description: 'Success', payload: { receipt: 'EARLY123', phone: null },
      }] };
      if (sql.includes('INSERT INTO mpesa_callback_logs')) recorded = JSON.parse(params[3]);
      if (sql.includes('UPDATE payments p SET stk_initiated_at')) return { rowCount: 0, rows: [] };
      if (sql.includes('UPDATE payments SET') && sql.includes("status = CASE WHEN")) {
        return { rowCount: 1, rows: [{ id: 'payment', status: 'paid' }] };
      }
      return { rowCount: 1, rows: [] };
    },
    release() {},
  };
  t.mock.method(db.pool, 'connect', async () => client);
  await payments.initiateForStudent('payment', 'student', '254700000000', 10, async () => ({
    CheckoutRequestID: 'checkout', MerchantRequestID: 'merchant',
  }));
  assert.equal(recorded.receipt, 'EARLY123');
});

test('only admins and accountants can access their payment controls', async t => {
  t.mock.method(auth, 'authenticateToken', (req, _res, next) => {
    req.user = { id: 'user', role: req.get('x-role') };
    next();
  });
  t.mock.method(payments, 'findForRetry', async () => ({ id: 'payment', status: 'failed', checkout_request_id: null }));
  t.mock.method(payments, 'allowRetry', async () => {});
  t.mock.method(logger, 'info', () => {});
  t.mock.method(logger, 'warn', () => {});
  const app = express();
  app.use(express.json());
  app.use('/admin', require('../routes/adminRoutes'));
  app.use('/accountant', require('../routes/accountantRoutes'));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function send(path, role, body) {
    return fetch(base + path, { method: 'POST',
      headers: { 'x-role': role, 'content-type': 'application/json' },
      body: body && JSON.stringify(body) });
  }
  assert.equal((await send('/admin/payments/payment/retry', 'admin')).status, 200);
  assert.equal((await send('/accountant/payments/payment/retry', 'accountant')).status, 200);
  assert.equal((await send('/admin/payments/payment/retry', 'student')).status, 403);
  assert.equal((await send('/accountant/payments/payment/retry', 'student')).status, 403);
  assert.equal((await send('/admin/payments/payment/retry', 'accountant')).status, 403);
  assert.equal((await send('/admin/payments/payment/manual-retry', 'student')).status, 403);
  assert.equal((await send('/accountant/payments/payment/manual-retry', 'student')).status, 403);
  const review = { verifiedUnpaid: true, reason: 'Verified all attempts with M-Pesa' };
  assert.equal((await send('/admin/payments/payment/manual-retry', 'admin', review)).status, 200);
  assert.equal((await send('/accountant/payments/payment/manual-retry', 'accountant', review)).status, 200);
  assert.equal((await send('/accountant/payments/payment/manual-retry', 'accountant', { reason: review.reason })).status, 400);
});
