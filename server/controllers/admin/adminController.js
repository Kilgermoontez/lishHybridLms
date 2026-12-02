const bcrypt = require('bcryptjs');
const { query, pool } = require('../../config/db');
const UserModel = require('../../models/UserModel');
const LoginOtpModel = require('../../models/LoginOtpModel');
const mailer = require('../../config/mailer');

const roles = new Set(['admin', 'tutor', 'student', 'accountant']);
const adminPermissions = new Set(['overview', 'courses', 'applications', 'payments', 'payroll', 'users', 'logs', 'settings', 'homepage']);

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

async function createUser(req, res) {
  const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const role = req.body.role;
  const department = typeof req.body.department === 'string' ? req.body.department.trim().slice(0, 120) : '';

  if (fullName.length < 2 || fullName.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid name and email address.' });
  }
  if (password.length < 10 || password.length > 128) {
    return res.status(400).json({ error: 'Password must be between 10 and 128 characters.' });
  }
  if (!roles.has(role)) return res.status(400).json({ error: 'Choose a valid user role.' });
  if (role === 'admin' && req.user.is_super_admin !== undefined) {
    return res.status(400).json({ error: 'Create the account first, then use the authorized admin promotion process.' });
  }
  if (await UserModel.findByEmail(email)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const user = await UserModel.create({
    fullName,
    email,
    passwordHash: await bcrypt.hash(password, 12),
    role,
    department,
  });
  return res.status(201).json({ user });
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
      'UPDATE users SET role = $2 WHERE id = $1 RETURNING id, full_name, email, role, created_at',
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
    updates.department = req.body.department.trim();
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
  getMetrics, listUsers, createUser, updateUserRole, updateUserManagement, forcePasswordReset,
  requestAdminAuthorization, updateAdminPermissions,
};
