const { query, pool } = require('../config/db');

async function list({ from = '', to = '', status = '', courseId = '' } = {}) {
  const conditions = [];
  const params = [];
  if (from) {
    params.push(from);
    conditions.push(`p.created_at >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    conditions.push(`p.created_at < ($${params.length}::date + INTERVAL '1 day')`);
  }
  if (status && ['pending', 'paid', 'failed'].includes(status)) {
    params.push(status);
    conditions.push(`p.status = $${params.length}`);
  }
  if (courseId) {
    params.push(courseId);
    conditions.push(`p.course_id = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await query(`
    SELECT p.id, p.student_id, u.full_name AS student_name, u.email AS student_email,
      p.course_id, c.title AS course_title, p.amount, p.currency, p.method,
      COALESCE(p.mpesa_receipt, p.reference,
        (SELECT NULLIF(l.payload->>'receipt', '')
         FROM mpesa_callback_logs l
         WHERE l.checkout_request_id = p.checkout_request_id AND l.payload->>'receipt' IS NOT NULL
         ORDER BY l.created_at DESC LIMIT 1)) AS reference,
      p.phone, COALESCE(p.mpesa_receipt,
        (SELECT NULLIF(l.payload->>'receipt', '')
         FROM mpesa_callback_logs l
         WHERE l.checkout_request_id = p.checkout_request_id AND l.payload->>'receipt' IS NOT NULL
         ORDER BY l.created_at DESC LIMIT 1)) AS mpesa_receipt, p.checkout_request_id,
      p.result_description, p.stk_initiating, p.reconciliation_checkout_request_id,
      p.status, p.paid_at, p.created_at
    FROM payments p JOIN users u ON u.id = p.student_id
    LEFT JOIN courses c ON c.id = p.course_id
    ${where}
    ORDER BY p.created_at DESC
    LIMIT 1000
  `, params);
  return result.rows;
}

async function listByStudent(studentId) {
  const result = await query(`
    SELECT p.id, p.course_id, c.title AS course_title, p.amount, p.currency,
      p.method, p.reference, p.phone, p.mpesa_receipt, p.status, p.result_description,
      p.paid_at, p.created_at, COALESCE(c.payment_enabled, false) AS payment_open
    FROM payments p LEFT JOIN courses c ON c.id = p.course_id
    WHERE p.student_id = $1 ORDER BY p.created_at DESC
  `, [studentId]);
  return result.rows;
}

async function findPendingForStudent(id, studentId) {
  const result = await query(
    `SELECT p.id, p.student_id, p.amount, p.course_id, p.status, p.checkout_request_id, p.result_description, p.stk_initiating,
       COALESCE(c.payment_enabled, false) AS payment_open
     FROM payments p LEFT JOIN courses c ON c.id = p.course_id
     WHERE p.id = $1 AND p.student_id = $2`,
    [id, studentId]
  );
  return result.rows[0] || null;
}

async function saveCheckoutRequest(id, { phone, checkoutRequestId, merchantRequestId }) {
  const result = await query(`
    UPDATE payments SET phone = $2, checkout_request_id = $3, merchant_request_id = $4,
      method = 'M-Pesa STK Push', status = 'pending', result_description = NULL
    WHERE id = $1 AND status IN ('pending', 'failed')
    RETURNING id, checkout_request_id, phone, status
  `, [id, phone, checkoutRequestId, merchantRequestId]);
  return result.rows[0] || null;
}

async function initiateForStudent(id, studentId, phone, expectedAmount, initiateStk) {
  const client = await pool.connect();
  let payment;
  try {
    await client.query('BEGIN');
    const course = await client.query(
      `SELECT c.id, c.payment_enabled FROM courses c
       JOIN payments p ON p.course_id = c.id
       WHERE p.id = $1 AND p.student_id = $2 FOR UPDATE OF c`,
      [id, studentId]
    );
    if (!course.rowCount) {
      const error = new Error('Payment not found.');
      error.status = 404;
      throw error;
    }
    const result = await client.query(
      'SELECT id, amount, status, checkout_request_id, reconciliation_checkout_request_id, result_description, stk_initiating FROM payments WHERE id = $1 AND student_id = $2 FOR UPDATE',
      [id, studentId]
    );
    payment = result.rows[0];
    if (!payment || payment.status === 'paid' || payment.stk_initiating || payment.reconciliation_checkout_request_id) {
      const error = new Error('Payment is already paid or awaiting confirmation. Check its status before trying again.');
      error.status = 409;
      throw error;
    }
    if (payment.checkout_request_id) {
      const error = new Error('Ask an administrator or accountant to verify the previous payment and allow a retry.');
      error.status = 409;
      throw error;
    }
    if (!course.rows[0].payment_enabled) {
      const error = new Error('Payment for this course is not open yet. Please contact the administrator.');
      error.status = 409;
      throw error;
    }
    if (Number(payment.amount) !== Number(expectedAmount)) {
      const error = new Error('The course fee has changed. Review the updated fee before paying.');
      error.status = 409;
      throw error;
    }
    if (!Number.isSafeInteger(Number(payment.amount)) || Number(payment.amount) <= 0) {
      const error = new Error('M-Pesa requires a positive whole-shilling fee. Contact the administrator.');
      error.status = 409;
      throw error;
    }
    await client.query('UPDATE payments SET stk_initiating = true, stk_initiated_at = NOW() WHERE id = $1', [id]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  let response;
  try {
    response = await initiateStk({
      phone,
      amount: payment.amount,
      accountReference: `LISH-${payment.id.slice(0, 8)}`,
      transactionDesc: `Course fee ${payment.id.slice(0, 8)}`,
    });
  } catch (error) {
    if (error.stkRequestNotSent) {
      await query('UPDATE payments SET stk_initiating = false WHERE id = $1 AND stk_initiating = true', [id]);
      throw error;
    }
    require('../config/logger').error('mpesa_initiation_uncertain', { paymentId: id, error: error.message });
    const uncertain = new Error('Payment request could not be confirmed. Contact the accountant before trying again.');
    uncertain.status = 409;
    throw uncertain;
  }

  let savedClient;
  let earlyCallbacks;
  try {
    savedClient = await pool.connect();
    await savedClient.query('BEGIN');
    await savedClient.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [response.CheckoutRequestID]);
    const saved = await savedClient.query(
      `UPDATE payments SET phone = $2, checkout_request_id = $3, merchant_request_id = $4,
       method = 'M-Pesa STK Push', status = 'pending',
       result_description = CASE WHEN reconciliation_checkout_request_id IS NULL THEN NULL ELSE result_description END,
       stk_initiating = (reconciliation_checkout_request_id IS NOT NULL)
       WHERE id = $1 AND stk_initiating = true AND status IN ('pending', 'failed') RETURNING id`,
      [id, phone, response.CheckoutRequestID, response.MerchantRequestID]
    );
    if (!saved.rowCount) throw new Error('Payment reservation changed before the STK request was saved.');
    const logs = await savedClient.query(
      `SELECT result_code, result_description, payload FROM mpesa_callback_logs
       WHERE checkout_request_id = $1 AND verified = true ORDER BY id`,
      [response.CheckoutRequestID]
    );
    earlyCallbacks = logs.rows;
    await savedClient.query('COMMIT');
  } catch (error) {
    if (savedClient) await savedClient.query('ROLLBACK');
    require('../config/logger').error('mpesa_initiation_uncertain', { paymentId: id, error: error.message });
    const uncertain = new Error('Payment request could not be confirmed. Contact the accountant before trying again.');
    uncertain.status = 409;
    throw uncertain;
  } finally {
    if (savedClient) savedClient.release();
  }
  for (const log of earlyCallbacks) {
    try {
      await recordCallback({
        checkoutRequestId: response.CheckoutRequestID, resultCode: log.result_code,
        resultDescription: log.result_description, receipt: log.payload.receipt, phone: log.payload.phone,
      });
    } catch (error) {
      require('../config/logger').error('mpesa_early_callback_replay_failed', { paymentId: id, error: error.message });
      const uncertain = new Error('The payment request was sent, but its confirmation could not be saved. Check its status or contact the accountant before trying again.');
      uncertain.status = 409;
      throw uncertain;
    }
  }
  return response;
}

async function recordCallback({
  checkoutRequestId, resultCode, resultDescription, receipt, phone, verified = true,
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [checkoutRequestId]);
    await client.query(
      `INSERT INTO mpesa_callback_logs
       (checkout_request_id, result_code, result_description, payload, verified)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [checkoutRequestId, resultCode, resultDescription || '', JSON.stringify({ receipt: receipt || null, phone: phone || null }), verified]
    );
    if (!verified) {
      await client.query('COMMIT');
      return null;
    }
    if (resultCode === 0) {
      const historical = await client.query(`
        UPDATE payments p SET stk_initiated_at = CASE WHEN p.stk_initiating THEN p.stk_initiated_at
            ELSE NOW() - INTERVAL '2 minutes 1 second' END,
          stk_initiating = true,
          reconciliation_checkout_request_id = $1,
          result_description = 'A previously reset STK attempt was confirmed successful. Verify all transactions with M-Pesa before continuing.'
        WHERE p.checkout_request_id IS DISTINCT FROM $1 AND (
          EXISTS (SELECT 1 FROM payment_retry_reviews r WHERE r.payment_id = p.id
            AND (r.checkout_request_id = $1 OR r.reconciliation_checkout_request_id = $1))
          OR EXISTS (SELECT 1 FROM payment_declines d WHERE d.payment_id = p.id AND d.checkout_request_id = $1)
        )
        RETURNING p.id, p.student_id, p.course_id, p.status
      `, [checkoutRequestId]);
      if (historical.rowCount) {
        await client.query('COMMIT');
        return historical.rows[0];
      }
    }
    if (resultCode === 4999) {
      const pending = await client.query(`
        UPDATE payments SET status = 'pending', result_description = $2
        WHERE checkout_request_id = $1
          AND (status = 'pending' OR (status = 'failed' AND result_description = 'The transaction is still under processing'))
        RETURNING id, student_id, course_id, status
      `, [checkoutRequestId, resultDescription || 'The transaction is still under processing']);
      await client.query('DELETE FROM payment_declines WHERE checkout_request_id = $1 AND result_code = 4999', [checkoutRequestId]);
      await client.query('COMMIT');
      return pending.rows[0] || null;
    }
    const result = await client.query(`
      UPDATE payments SET
        status = CASE WHEN $2 = 0 THEN 'paid' ELSE 'failed' END,
        reference = CASE WHEN $2 = 0 THEN COALESCE(reference, $3) ELSE reference END,
        mpesa_receipt = CASE WHEN $2 = 0 THEN COALESCE(mpesa_receipt, $3) ELSE mpesa_receipt END,
        phone = COALESCE(NULLIF($5, ''), phone),
        stk_initiated_at = CASE WHEN $2 = 0 AND $3::text IS NOT NULL AND
          ((reference IS NOT NULL AND reference <> $3) OR (mpesa_receipt IS NOT NULL AND mpesa_receipt <> $3))
          THEN COALESCE(stk_initiated_at, NOW() - INTERVAL '2 minutes 1 second') ELSE stk_initiated_at END,
        stk_initiating = CASE WHEN $2 = 0 AND $3::text IS NOT NULL AND
          ((reference IS NOT NULL AND reference <> $3) OR (mpesa_receipt IS NOT NULL AND mpesa_receipt <> $3))
          THEN true ELSE stk_initiating END,
        reconciliation_checkout_request_id = CASE WHEN $2 = 0 AND $3::text IS NOT NULL AND
          ((reference IS NOT NULL AND reference <> $3) OR (mpesa_receipt IS NOT NULL AND mpesa_receipt <> $3))
          THEN checkout_request_id ELSE reconciliation_checkout_request_id END,
        result_description = CASE WHEN $2 = 0 AND $3::text IS NOT NULL AND
          ((reference IS NOT NULL AND reference <> $3) OR (mpesa_receipt IS NOT NULL AND mpesa_receipt <> $3))
          THEN 'The callback receipt differs from the recorded reference. Verify with M-Pesa.'
          ELSE $4 END,
        paid_at = CASE WHEN $2 = 0 THEN COALESCE(paid_at, NOW()) ELSE paid_at END
      WHERE checkout_request_id = $1
        AND (status = 'pending' OR (status = 'failed' AND result_description = 'The transaction is still under processing')
          OR (status = 'paid' AND $2 = 0 AND $3::text IS NOT NULL))
      RETURNING id, student_id, course_id, status
    `, [checkoutRequestId, resultCode, receipt || null, resultDescription || '', phone || '']);
    if (result.rowCount) {
      await client.query('DELETE FROM payment_declines WHERE checkout_request_id = $1 AND result_code = 4999', [checkoutRequestId]);
    }
    if (result.rowCount && result.rows[0].status === 'failed') {
      await client.query(
        `INSERT INTO payment_declines (payment_id, checkout_request_id, result_code, result_description)
         VALUES ($1, $2, $3, $4) ON CONFLICT (checkout_request_id) DO NOTHING`,
        [result.rows[0].id, checkoutRequestId, resultCode, resultDescription || '']
      );
    }
    if (result.rowCount && result.rows[0].status === 'paid' && result.rows[0].course_id) {
      await client.query(
        `UPDATE enrollments SET status = 'active'
         WHERE student_id = $1 AND course_id = $2 AND status = 'pending_payment'`,
        [result.rows[0].student_id, result.rows[0].course_id]
      );
    }
    await client.query('COMMIT');
    return result.rows[0] || null;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function courseSummary() {
  const result = await query(`
    SELECT c.id, c.title, COUNT(DISTINCT e.id)::int AS enrolled,
      COALESCE(SUM(p.amount), 0) AS expected,
      COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'paid'), 0) AS collected
    FROM courses c
    LEFT JOIN enrollments e ON e.course_id = c.id AND e.status IN ('active', 'completed', 'pending_payment')
    LEFT JOIN payments p ON p.student_id = e.student_id AND p.course_id = e.course_id
    GROUP BY c.id, c.title ORDER BY c.title
  `);
  return result.rows;
}

async function listDeclines() {
  const result = await query(`
    SELECT d.id, d.created_at, d.result_description, d.result_code,
      u.full_name AS student_name, u.email AS student_email, c.title AS course_title
    FROM payment_declines d JOIN payments p ON p.id = d.payment_id
    JOIN users u ON u.id = p.student_id
    LEFT JOIN courses c ON c.id = p.course_id
    ORDER BY d.created_at DESC LIMIT 1000
  `);
  return result.rows;
}

async function listUncertain() {
  const result = await query(`
    SELECT p.id, p.amount, p.result_description, p.reference, p.mpesa_receipt, p.phone,
      u.full_name AS student_name, u.email AS student_email, c.title AS course_title
    FROM payments p JOIN users u ON u.id = p.student_id
    LEFT JOIN courses c ON c.id = p.course_id
    WHERE p.stk_initiating = true OR p.reconciliation_checkout_request_id IS NOT NULL
      AND p.status <> 'paid' ORDER BY p.created_at DESC
  `);
  return result.rows;
}

async function listRetryReviews() {
  const result = await query(`
    SELECT r.id, r.created_at, r.reviewer_role, r.reason, r.checkout_request_id,
      r.reconciliation_checkout_request_id, reviewer.full_name AS reviewer_name,
      student.full_name AS student_name, c.title AS course_title
    FROM payment_retry_reviews r JOIN payments p ON p.id = r.payment_id
    JOIN users student ON student.id = p.student_id
    LEFT JOIN users reviewer ON reviewer.id = r.reviewed_by
    LEFT JOIN courses c ON c.id = p.course_id
    ORDER BY r.created_at DESC LIMIT 1000
  `);
  return result.rows;
}

async function create({ studentId, courseId, amount, reference, status = 'pending', method = 'M-Pesa' }) {
  const result = await query(`
    INSERT INTO payments (student_id, course_id, amount, reference, status, method, paid_at)
    VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $5 = 'paid' THEN NOW() ELSE NULL END)
    RETURNING id, student_id, course_id, amount, currency, method, reference, status, paid_at, created_at
  `, [studentId, courseId || null, amount, reference || null, status, method]);
  return result.rows[0];
}

async function updateStatus(id, status, reference, verifiedAmount) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const currentPayment = await client.query(
      'SELECT amount, status FROM payments WHERE id = $1 FOR UPDATE', [id]
    );
    if (!currentPayment.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    if (currentPayment.rows[0].status === 'paid') {
      const error = new Error('This payment is already marked paid.');
      error.status = 409;
      throw error;
    }
    if (status === 'paid' && Number(currentPayment.rows[0].amount) !== Number(verifiedAmount)) {
      const error = new Error('The verified payment amount must match the full fee. Review partial or excess payments separately.');
      error.status = 409;
      throw error;
    }
    const result = await client.query(`
      UPDATE payments SET status = $2, stk_initiating = false, reference = COALESCE($3, reference),
        paid_at = CASE WHEN $2 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE NULL END
      WHERE id = $1 AND (NOT stk_initiating OR stk_initiated_at < NOW() - INTERVAL '2 minutes')
      RETURNING id, student_id, course_id, amount, currency, method, reference, status, paid_at, created_at
    `, [id, status, reference || null]);
    if (!result.rowCount) {
      const current = await client.query('SELECT stk_initiating FROM payments WHERE id = $1', [id]);
      if (current.rows[0]?.stk_initiating) {
        const error = new Error('The STK request may still be processing. Wait two minutes and verify it with M-Pesa before reconciling.');
        error.status = 409;
        throw error;
      }
    }
    if (result.rowCount && status === 'paid' && result.rows[0].course_id) {
      await client.query(
        `UPDATE enrollments SET status = 'active'
         WHERE student_id = $1 AND course_id = $2 AND status = 'pending_payment'`,
        [result.rows[0].student_id, result.rows[0].course_id]
      );
    }
    await client.query('COMMIT');
    return result.rows[0] || null;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function findForRetry(id) {
  const result = await query(
    `SELECT id, status, checkout_request_id, reconciliation_checkout_request_id, stk_initiating,
       stk_initiated_at IS NOT NULL AND stk_initiated_at < NOW() - INTERVAL '2 minutes' AS reservation_old_enough
     FROM payments WHERE id = $1`, [id]
  );
  return result.rows[0] || null;
}

async function allowRetry(snapshot, verification, review = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id, status, checkout_request_id, reconciliation_checkout_request_id, stk_initiating,
         stk_initiated_at IS NOT NULL AND stk_initiated_at < NOW() - INTERVAL '2 minutes' AS reservation_old_enough
       FROM payments WHERE id = $1 FOR UPDATE`, [snapshot.id]
    );
    const current = result.rows[0];
    if (!current || current.status === 'paid' ||
        current.status !== snapshot.status ||
        current.stk_initiating !== snapshot.stk_initiating ||
        current.reconciliation_checkout_request_id !== snapshot.reconciliation_checkout_request_id ||
        current.checkout_request_id !== snapshot.checkout_request_id ||
        (current.stk_initiating && (!review || !current.reservation_old_enough ||
          !current.checkout_request_id || !current.reconciliation_checkout_request_id)) ||
        (current.reconciliation_checkout_request_id && !review)) {
      const error = new Error('The payment changed or needs verification. Refresh the ledger before continuing.');
      error.status = 409;
      throw error;
    }
    if (review) {
      await client.query(
        `INSERT INTO payment_retry_reviews
           (payment_id, reviewed_by, reviewer_role, reason, checkout_request_id,
            reconciliation_checkout_request_id, previous_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [current.id, review.userId, review.role, review.reason, current.checkout_request_id,
          current.reconciliation_checkout_request_id, current.status]
      );
    } else if (current.checkout_request_id) {
      await client.query(
        `INSERT INTO payment_declines (payment_id, checkout_request_id, result_code, result_description)
         VALUES ($1, $2, $3, $4) ON CONFLICT (checkout_request_id) DO NOTHING`,
        [current.id, current.checkout_request_id, verification.code, verification.description]
      );
    }
    await client.query(
      `UPDATE payments SET status = 'pending', checkout_request_id = NULL, merchant_request_id = NULL,
       reconciliation_checkout_request_id = NULL, stk_initiating = false, stk_initiated_at = NULL,
       result_description = NULL WHERE id = $1`,
      [current.id]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  list, listByStudent, create, updateStatus, findPendingForStudent,
  saveCheckoutRequest, recordCallback, initiateForStudent, courseSummary, listDeclines, listUncertain, listRetryReviews,
  findForRetry, allowRetry,
};
