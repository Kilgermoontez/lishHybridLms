const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const logger = require('../config/logger');
const LoginOtpModel = require('../models/LoginOtpModel');
const mailer = require('../config/mailer');
const UserModel = require('../models/UserModel');
const nodemailer = require('nodemailer'); // Added to send the password reset emails
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function issueToken(user) {
  const token = jwt.sign(
    { role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { subject: user.id, expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
  );
  return { token, user };
}

// Added a helper to issue a strict, short-lived token just for resetting passwords
function issueResetToken(userId) {
  return jwt.sign(
    { resetAuth: true },
    process.env.JWT_SECRET,
    { subject: userId, expiresIn: '15m' } // 15-minute expiration
  );
}

async function login(req, res) {
  try {
    const body = req.body || {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = email ? await UserModel.findByEmail(email) : null;

    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: 'Your account is suspended. Contact an administrator.' });
    }

    req.user = { id: user.id, role: user.role, email: user.email };
    if (!mailer.isConfigured()) {
      return res.status(503).json({ error: 'Email sign-in is unavailable. Please contact the Lish Learning Hub administrator.' });
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = await bcrypt.hash(code, 10);
    const challengeId = await LoginOtpModel.create(user.id, codeHash, 'login');
    try {
      await mailer.sendLoginOtp(user, code);
    } catch (error) {
      logger.error('login_otp_email_failed', { userId: user.id, error: error.message });
      return res.status(502).json({ error: 'We could not send your sign-in code. Please try again later.' });
    }
    return res.json({
      requiresOtp: true,
      challengeId,
      email: user.email,
      message: 'A sign-in code has been sent to your email address.',
    });
  } catch (error) {
    logger.error('login_unexpected_error', { error: error.message, stack: error.stack });
    return res.status(500).json({ error: 'An unexpected error occurred during login. Please try again later.' });
  }
}

async function verifyLoginOtp(req, res) {
  try {
    const body = req.body || {};
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!uuidPattern.test(challengeId) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Enter the six-digit code sent to your email.' });
    }

    const result = await LoginOtpModel.verifyAndConsume(challengeId, code, bcrypt);
    if (result.status !== 'verified') {
      const error = result.status === 'expired'
        ? 'That code has expired. Sign in again to request a new code.'
        : result.status === 'locked'
          ? 'Too many incorrect codes. Sign in again to request a new code.'
          : 'The code is incorrect or has already been used.';
      return res.status(401).json({ error });
    }

    const user = await UserModel.findProfileById(result.userId);
    if (!user) return res.status(401).json({ error: 'This account is no longer available.' });
    if (!user.is_active) return res.status(403).json({ error: 'Your account is suspended. Contact an administrator.' });
    req.user = { id: user.id, role: user.role, email: user.email };
    const { password_hash: _passwordHash, ...safeUser } = user;
    return res.json(issueToken(safeUser));
  } catch (error) {
    logger.error('verify_login_otp_unexpected_error', { error: error.message, stack: error.stack });
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again later.' });
  }
}

async function me(req, res) {
  try {
    const user = await UserModel.findProfileById(req.user.id);
    if (!user) return res.status(404).json({ error: 'Account no longer exists.' });
    return res.json({ user });
  } catch (error) {
    logger.error('me_unexpected_error', { error: error.message, stack: error.stack });
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again later.' });
  }
}

async function changePassword(req, res) {
  try {
    const body = req.body || {};
    const password = typeof body.password === 'string' ? body.password : '';
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (password.length < 10 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 10 and 128 characters.' });
    }
    if (!uuidPattern.test(challengeId) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Enter the six-digit password change code sent to your email.' });
    }
    const verification = await LoginOtpModel.verifyAndConsume(challengeId, code, bcrypt, 'password_change', req.user.id);
    if (verification.status !== 'verified') {
      return res.status(401).json({ error: 'The code is incorrect, expired, or has already been used.' });
    }
    const updated = await UserModel.updatePassword(req.user.id, await bcrypt.hash(password, 12));
    const user = updated ? await UserModel.findProfileById(req.user.id) : null;
    if (!user) return res.status(404).json({ error: 'Account no longer exists.' });
    return res.json({ user });
  } catch (error) {
    logger.error('change_password_unexpected_error', { error: error.message, stack: error.stack });
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again later.' });
  }
}

async function requestPasswordChangeOtp(req, res) {
  try {
    const user = await UserModel.findById(req.user.id);
    if (!user) return res.status(404).json({ error: 'Account no longer exists.' });
    if (!mailer.isConfigured()) return res.status(503).json({ error: 'Email verification is unavailable. Contact an administrator.' });
    const code = String(crypto.randomInt(100000, 1000000));
    const challengeId = await LoginOtpModel.create(user.id, await bcrypt.hash(code, 10), 'password_change');
    try {
      await mailer.sendPasswordChangeOtp(user, code);
    } catch (error) {
      logger.error('password_change_email_failed', { userId: user.id, error: error.message });
      return res.status(502).json({ error: 'We could not send your verification code. Please try again later.' });
    }
    return res.json({ challengeId, message: 'A verification code has been sent to your email.' });
  } catch (error) {
    logger.error('password_change_otp_unexpected_error', { error: error.message, stack: error.stack });
    return res.status(500).json({ error: 'Could not request a verification code. Please try again later.' });
  }
}

// --- NEW FORGOT PASSWORD FLOW --- //

async function forgotPassword(req, res) {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email) return res.status(400).json({ error: 'Email address is required.' });

    const user = await UserModel.findByEmail(email);
    // We return a generic message even if the user isn't found to prevent email scanning/enumeration
    if (!user) {
      return res.json({ message: 'If an account exists, a verification code has been sent.' });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: 'Your account is suspended. Contact an administrator.' });
    }

    // Create the exact same OTP challenge logic used in the login flow
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = await bcrypt.hash(code, 10);
    const challengeId = await LoginOtpModel.create(user.id, codeHash, 'password_reset');

    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASSWORD,
        },
      });

      await transporter.sendMail({
        from: `"Lish Learning Hub" <${process.env.SMTP_USER}>`,
        to: user.email,
        subject: 'Your password reset code - Lish Learning Hub',
        text: `Hello ${user.full_name},\n\nYou requested a password reset. Your 6-digit verification code is: ${code}\n\nThis code expires in 10 minutes.\n\nIf you did not request this, please ignore this email.\n\nBest regards,\nLish Learning Hub`,
      });
    } catch (error) {
      logger.error('password_reset_email_failed', { userId: user.id, error: error.message });
      return res.status(502).json({ error: 'We could not send your reset code. Please try again later.' });
    }

    return res.json({
      challengeId, // Send challengeId back to the frontend
      message: 'If an account exists, a verification code has been sent.',
    });
  } catch (error) {
    logger.error('forgot_password_unexpected_error', { error: error.message, stack: error.stack });
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again later.' });
  }
}

async function verifyResetOtp(req, res) {
  try {
    const body = req.body || {};
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    
    if (!uuidPattern.test(challengeId) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Enter the six-digit code sent to your email.' });
    }

    // Reuse the existing robust verifyAndConsume logic
    const result = await LoginOtpModel.verifyAndConsume(challengeId, code, bcrypt, 'password_reset');
    if (result.status !== 'verified') {
      const error = result.status === 'expired'
        ? 'That code has expired. Please request a new code.'
        : result.status === 'locked'
          ? 'Too many incorrect codes. Please request a new code.'
          : 'The code is incorrect or has already been used.';
      return res.status(401).json({ error });
    }

    // Issue a temporary token to authorize the actual password change
    const resetToken = issueResetToken(result.userId);
    return res.json({ resetToken, message: 'Code verified successfully.' });
  } catch (error) {
    logger.error('verify_reset_otp_unexpected_error', { error: error.message, stack: error.stack });
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again later.' });
  }
}

async function resetPassword(req, res) {
  try {
    const body = req.body || {};
    const resetToken = typeof body.resetToken === 'string' ? body.resetToken : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (newPassword.length < 10 || newPassword.length > 128) {
      return res.status(400).json({ error: 'Password must be between 10 and 128 characters.' });
    }

    let decoded;
    try {
      // Verify the temporary reset token
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
      if (!decoded.resetAuth) throw new Error('Invalid token type');
    } catch (error) {
      return res.status(401).json({ error: 'Your session has expired. Please verify your email again.' });
    }

    const user = await UserModel.findById(decoded.sub);
    if (!user) return res.status(404).json({ error: 'Account no longer exists.' });

    // Update password in the database
    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await UserModel.updatePassword(user.id, hashedPassword);

    return res.json({ message: 'Password has been successfully reset.' });
  } catch (error) {
    logger.error('reset_password_unexpected_error', { error: error.message, stack: error.stack });
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again later.' });
  }
}

module.exports = { 
  login, 
  verifyLoginOtp, 
  me, 
  changePassword,
  requestPasswordChangeOtp,
  forgotPassword,     // New
  verifyResetOtp,     // New
  resetPassword       // New
};