const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { pool } = require('../config/db');

function initials(value) {
  return value.trim().split(/\s+/).map(part => part.match(/[a-z0-9]/i)?.[0] || '').join('').toUpperCase().slice(0, 12) || 'X';
}

async function acceptApplication(applicationId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT a.*, c.title AS course_title, c.price, c.payment_enabled
       FROM course_applications a JOIN courses c ON c.id = a.course_id
       WHERE a.id = $1 FOR UPDATE OF a, c`,
      [applicationId]
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return { status: 'not_found' };
    }
    const application = result.rows[0];
    if (application.status === 'accepted' && application.student_id) {
      const enrollment = await client.query(
        'SELECT registration_number FROM enrollments WHERE student_id = $1 AND course_id = $2',
        [application.student_id, application.course_id]
      );
      if (!enrollment.rowCount) throw new Error('Accepted application has no enrollment.');
      if (!enrollment.rows[0].registration_number) {
        await client.query('ROLLBACK');
        return { status: 'existing_account' };
      }
      await client.query('COMMIT');
      return { status: 'accepted', application, registrationNumber: enrollment.rows[0].registration_number };
    }
    const existingUser = await client.query(
      'SELECT id, role, is_active FROM users WHERE lower(email) = lower($1) FOR UPDATE',
      [application.email]
    );
    if (existingUser.rowCount > 1 || (existingUser.rowCount && (existingUser.rows[0].role !== 'student' || !existingUser.rows[0].is_active))) {
      await client.query('ROLLBACK');
      return { status: 'existing_account' };
    }
    let studentId;
    if (existingUser.rowCount) {
      studentId = existingUser.rows[0].id;
      const existingEnrollment = await client.query(
        'SELECT id FROM enrollments WHERE student_id = $1 AND course_id = $2',
        [studentId, application.course_id]
      );
      if (existingEnrollment.rowCount) {
        await client.query('ROLLBACK');
        return { status: 'already_enrolled' };
      }
    } else {
      const passwordHash = await bcrypt.hash(application.phone, 12);
      const user = await client.query(
        `INSERT INTO users (full_name, email, password_hash, role, must_reset_password)
         VALUES ($1, $2, $3, 'student', true)
         ON CONFLICT (email) DO NOTHING RETURNING id`,
        [application.full_name, application.email.toLowerCase(), passwordHash]
      );
      if (!user.rowCount) {
        await client.query('ROLLBACK');
        return { status: 'existing_account' };
      }
      studentId = user.rows[0].id;
    }
    const paymentRequired = application.payment_enabled === true && Number(application.price) > 0;
    const year = String(new Date(application.created_at).getUTCFullYear()).slice(-2);
    const prefix = initials(application.course_title).slice(0, 3);
    const studentCode = initials(application.full_name).slice(0, 2);
    let registrationNumber;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const candidate = `${prefix}/${studentCode}${crypto.randomInt(1000, 10000)}/${year}`;
      const enrollment = await client.query(
        `INSERT INTO enrollments (student_id, course_id, status, registration_number)
         VALUES ($1, $2, CASE WHEN $3::boolean THEN 'pending_payment' ELSE 'active' END, $4)
         ON CONFLICT (registration_number) DO NOTHING RETURNING registration_number`,
        [studentId, application.course_id, paymentRequired, candidate]
      );
      if (enrollment.rowCount) {
        registrationNumber = enrollment.rows[0].registration_number;
        break;
      }
    }
    if (!registrationNumber) throw new Error('Unable to allocate a unique registration number.');
    if (paymentRequired) {
      await client.query(
        'INSERT INTO payments (student_id, course_id, amount) VALUES ($1, $2, $3)',
        [studentId, application.course_id, application.price]
      );
    }
    await client.query(
      "UPDATE course_applications SET status = 'accepted', student_id = $2, updated_at = NOW() WHERE id = $1",
      [application.id, studentId]
    );
    await client.query('COMMIT');
    return { status: 'accepted', application: { ...application, status: 'accepted' }, registrationNumber };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { acceptApplication };
