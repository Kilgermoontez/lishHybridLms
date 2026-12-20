const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { query, pool } = require('../../config/db');
const UserModel = require('../../models/UserModel');
const DepartmentModel = require('../../models/DepartmentModel');
const LoginOtpModel = require('../../models/LoginOtpModel');
const mailer = require('../../config/mailer');
const logger = require('../../config/logger');

const roles = new Set(['admin', 'support', 'tutor', 'student', 'accountant']);
const adminPermissions = new Set(['overview', 'courses', 'applications', 'payments', 'payroll', 'users', 'logs', 'settings', 'homepage', 'support']);

async function getMetrics(_req, res) {
  const result = await query(`
    SELECT
      (SELECT COUNT(*)::int FROM users) AS users,
      (SELECT COUNT(*)::int FROM users WHERE role = 'student') AS students,
      (SELECT COUNT(*)::int FROM users WHERE role = 'tutor') AS tutors,
      (SELECT COUNT(*)::int FROM courses WHERE status = 'published') AS courses,
      (SELECT COUNT(*)::int FROM course_applications WHERE status = 'pending') AS pending_applications,
      (SELECT COUNT(*)::int FROM enrollments WHERE status = 'active') AS enrollments,
      (SELECT COUNT(*)::int FROM payments WHERE status = 'paid') AS paid_payments,
      (SELECT COALESCE(SUM(amount), 0)::numeric(12,2) FROM payments WHERE status = 'paid') AS revenue
  `);
  return res.json(result.rows[0]);
}

async function listUsers(_req, res) {
  return res.json({ users: await UserModel.list() });
}

async function memberDetails(body) {
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const role = body.role;
  let department = typeof body.department === 'string' ? body.department.trim() : '';

  if (fullName.length < 2 || fullName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Enter a valid name and email address.' };
  }
  if (password.length < 10 || password.length > 128) {
    return { error: 'Password must be between 10 and 128 characters.' };
  }
  if (!roles.has(role)) return { error: 'Choose a valid user role.' };
  if (role === 'admin') {
    return { error: 'Create the account first, then use the authorized admin promotion process.' };
  }
  if (department) {
    const existing = await DepartmentModel.findByName(department);
    if (!existing) return { error: 'Choose an existing department.' };
    department = existing.name;
  }
  return { fullName, email, password, role, department };
}

function memberIntent(details) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET)
    .update(JSON.stringify([details.fullName, details.email, details.password, details.role, details.department]))
    .digest('hex');
}

async function requestUserAuthorization(req, res) {
  const details = await memberDetails(req.body || {});
  if (details.error) return res.status(400).json({ error: details.error });
  if (await UserModel.findByEmail(details.email)) return res.status(409).json({ error: 'An account with this email already exists.' });
  const admin = await UserModel.findById(req.user.id);
  if (!admin) return res.status(401).json({ error: 'Your account is no longer available.' });
  if (!mailer.isConfigured()) return res.status(503).json({ error: 'Email verification is unavailable. Contact an administrator.' });
  const code = String(crypto.randomInt(100000, 1000000));
  const challengeId = await LoginOtpModel.create(admin.id, await bcrypt.hash(code, 10), 'admin_create_user', memberIntent(details));
  try {
    await mailer.sendOtp(admin, code, 'account creation');
  } catch (error) {
    logger.error('member_creation_otp_email_failed', { userId: admin.id, error: error.message });
    return res.status(502).json({ error: 'Could not send your verification code. Please try again.' });
  }
  return res.json({ challengeId, message: 'A verification code has been sent to your email.' });
}

async function createUser(req, res) {
  const details = await memberDetails(req.body || {});
  if (details.error) return res.status(400).json({ error: details.error });
  const { challengeId, code } = req.body;
  if (typeof challengeId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(challengeId)
      || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Enter the six-digit verification code sent to your email.' });
  }
  if (await UserModel.findByEmail(details.email)) return res.status(409).json({ error: 'An account with this email already exists.' });
  const verification = await LoginOtpModel.verifyAndConsume(challengeId, code, bcrypt, 'admin_create_user', req.user.id, memberIntent(details));
  if (verification.status !== 'verified') return res.status(401).json({ error: 'The code is incorrect, expired, or does not match these account details. Request a new code if needed.' });

  const passwordHash = await bcrypt.hash(details.password, 12);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const user = await UserModel.create({ ...details, passwordHash, mustResetPassword: true }, (sql, params) => client.query(sql, params));
    try {
      await mailer.sendNewMemberCredentials(user, details.password);
    } catch (error) {
      logger.error('member_credentials_email_failed', { userId: req.user.id, error: error.message });
      await client.query('ROLLBACK');
      return res.status(502).json({ error: 'Could not email the new member. No account was created; request a new verification code and try again.' });
    }
    await client.query('COMMIT');
    return res.status(201).json({ user });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function listDepartments(_req, res) {
  return res.json({ departments: await DepartmentModel.list() });
}

async function createDepartment(req, res) {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 120) return res.status(400).json({ error: 'Enter a department name of up to 120 characters.' });
  const department = await DepartmentModel.create(name);
  return res.status(201).json({ department });
}

async function deleteDepartment(req, res) {
  const department = await DepartmentModel.remove(req.params.departmentId);
  if (!department) return res.status(404).json({ error: 'Department not found.' });
  return res.json({ department, message: 'Department removed. Its users and courses now have no department.' });
}

async function updateUserRole(req, res) {
  const { userId } = req.params;
  const { role } = req.body;
  if (!roles.has(role)) return res.status(400).json({ error: 'Choose a valid user role.' });
  if ((role === 'admin') && (!req.body.challengeId || !req.body.code)) {
    return res.status(400).json({ error: 'An authorization code from the super administrator is required.' });
  }
  if (role === 'admin') {
    const authorization = await LoginOtpModel.verifyAndConsume(
      req.body.challengeId, String(req.body.code), bcrypt, 'admin_role_change', req.user.id
    );
    if (authorization.status !== 'verified') return res.status(400).json({ error: 'Authorization code is invalid, expired, or locked.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
    const target = await client.query('SELECT id, role FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (!target.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found.' });
    }

    if (target.rows[0].role === 'admin' && role !== 'admin') {
      const admins = await client.query("SELECT COUNT(*)::int AS count FROM users WHERE role = 'admin'");
      if (admins.rows[0].count <= 1) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'The last administrator cannot be demoted.' });
      }
    }
    const result = await client.query(
      `UPDATE users SET role = $2,
         admin_permissions = CASE WHEN $2 = 'support' THEN '["support"]'::jsonb ELSE admin_permissions END
       WHERE id = $1 RETURNING id, full_name, email, role, admin_permissions, created_at`,
      [userId, role]
    );
    await client.query('COMMIT');
    return res.json({ user: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function updateUserManagement(req, res) {
  const { userId } = req.params;
  const updates = {};
  if (req.body.isActive !== undefined) {
    if (typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({ error: 'Account status must be active or suspended.' });
    }

    if (!req.body.isActive && userId === req.user.id) {
      return res.status(409).json({ error: 'You cannot suspend your own account.' });
    }
    updates.isActive = req.body.isActive;
  }
  if (req.body.department !== undefined) {
    if (typeof req.body.department !== 'string' || req.body.department.trim().length > 120) {
      return res.status(400).json({ error: 'Department must be 120 characters or fewer.' });
    }
    const name = req.body.department.trim();
    const department = name ? await DepartmentModel.findByName(name) : null;
    if (name && !department) return res.status(400).json({ error: 'Choose an existing department.' });
    updates.department = department?.name || '';
  }
  if (!Object.keys(updates).length) {
    return res.status(400).json({ error: 'Choose a valid account change.' });
  }
  const user = await UserModel.updateManagementFields(userId, updates);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  return res.json({ user });
}

async function requestAdminAuthorization(req, res) {
  const target = await UserModel.findById(req.params.userId);
  if (!target) return res.status(404).json({ error: 'User not found.' });
  const superAdmin = await UserModel.findById(req.user.id);
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const challengeId = await LoginOtpModel.create(req.user.id, await bcrypt.hash(code, 10), 'admin_role_change');
  await mailer.sendOtp(superAdmin, code, 'administrator authorization');
  return res.json({ challengeId, message: `Authorization code sent to ${superAdmin.email} for ${target.email}.` });
}

async function updateAdminPermissions(req, res) {
  const permissions = Array.isArray(req.body.permissions)
    ? [...new Set(req.body.permissions.filter(permission => adminPermissions.has(permission)))] : [];
  if (!permissions.length) return res.status(400).json({ error: 'Select at least one admin section.' });
  if (req.params.userId === req.user.id) return res.status(409).json({ error: 'Super administrator permissions are permanent.' });
  const user = await UserModel.updateAdminPermissions(req.params.userId, permissions);
  if (!user) return res.status(404).json({ error: 'Admin account not found.' });
  return res.json({ user });
}

async function forcePasswordReset(req, res) {
  if (req.params.userId === req.user.id) {
    return res.status(409).json({ error: 'You cannot force a password reset for your own account.' });
  }
  const user = await UserModel.updateManagementFields(req.params.userId, { mustResetPassword: true });
  if (!user) return res.status(404).json({ error: 'User not found.' });
  return res.json({ user });
}

module.exports = {
  getMetrics, listUsers, createUser, requestUserAuthorization, listDepartments, createDepartment, updateUserRole, updateUserManagement, forcePasswordReset,
  requestAdminAuthorization, updateAdminPermissions, deleteDepartment,
};
