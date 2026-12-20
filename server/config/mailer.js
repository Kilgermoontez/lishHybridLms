const nodemailer = require('nodemailer');

function isConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER
    && process.env.SMTP_PASSWORD && process.env.MAIL_FROM);
}

async function sendApplicationConfirmation(application, course) {
  if (!isConfigured()) {
    const error = new Error('Email delivery is not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASSWORD, and MAIL_FROM.');
    error.status = 503;
    throw error;
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
  });
  const safeName = escapeHtml(application.full_name);
  const safeTitle = escapeHtml(course.title);

  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM,
      to: application.email,
      subject: `We received your application — ${course.title}`,
      text: `Hello ${application.full_name},\n\nThank you for applying to ${course.title} at Lish Learning Hub. We have received your application and our team will contact you about the next steps.\n\nLish Learning Hub`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#173451"><h2 style="color:#145da0">Application received</h2><p>Hello ${safeName},</p><p>Thank you for applying to <strong>${safeTitle}</strong> at Lish Learning Hub. We have received your application and our team will contact you about the next steps.</p><p>Warm regards,<br>Lish Learning Hub</p></div>`,
    });
  } finally {
    transport.close();
  }
}

async function sendOtp(user, code, purpose) {
  if (!isConfigured()) {
    const error = new Error('Email delivery is not configured.');
    error.status = 503;
    throw error;
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
  });
  const safeName = escapeHtml(user.full_name);

  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM,
      to: user.email,
      subject: `Your Lish Learning Hub ${purpose} code`,
      text: `Hello ${user.full_name},\n\nYour Lish Learning Hub ${purpose} code is ${code}. It expires in 10 minutes. If you did not request this, you can ignore this message.\n\nLish Learning Hub`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#173451"><h2 style="color:#145da0">Your ${purpose} code</h2><p>Hello ${safeName},</p><p>Enter this one-time code to complete your ${purpose}:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px;color:#145da0">${code}</p><p>This code expires in 10 minutes. If you did not request this, you can ignore this message.</p></div>`,
    });
  } finally {
    transport.close();
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

const sendLoginOtp = (user, code) => sendOtp(user, code, 'sign-in');
const sendPasswordChangeOtp = (user, code) => sendOtp(user, code, 'password change');

async function sendNewMemberCredentials(user, password) {
  if (!isConfigured()) {
    const error = new Error('Email delivery is not configured.');
    error.status = 503;
    throw error;
  }
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM,
      to: user.email,
      subject: 'Your Lish Learning Hub account',
      text: `Hello ${user.full_name},\n\nYour Lish Learning Hub account has been created.\nEmail: ${user.email}\nTemporary password: ${password}\n\nSign in and choose a new password before accessing your account. Do not share your temporary password.\n\nLish Learning Hub`,
    });
  } finally { transport.close(); }
}

async function sendPayrollPlanned(tutor, payroll) {
  if (!isConfigured()) throw new Error('Email delivery is not configured.');
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  const contract = payroll.employment_type === 'contract'
    ? ` Your current contract ends on ${new Date(payroll.contract_end_date).toLocaleDateString()}.` : '';
  const month = new Date(payroll.pay_month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM, to: tutor.email,
      subject: `Payroll plan set for ${month}`,
      text: `Hello ${tutor.full_name},\n\nYour ${payroll.employment_type} payroll for ${month} has been planned at KES ${Number(payroll.planned_amount).toLocaleString('en-KE')}.${contract}\n\nLish Learning Hub`,
    });
  } finally { transport.close(); }
}

async function sendPracticalScheduled(student, courseTitle, title, startsAt, location, audience, groups) {
  if (!isConfigured()) throw new Error('Email delivery is not configured.');
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  const grouping = audience === 'all' ? 'All students should attend.'
    : `Select one of these groups in your portal: ${groups.join(', ')}.`;
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM, to: student.email,
      subject: `Onsite practical scheduled: ${courseTitle}`,
      text: `Hello ${student.full_name},\n\n${title} is scheduled for ${new Date(startsAt).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'full', timeStyle: 'short' })} (EAT).\nLocation: ${location}\n\n${grouping}\n\nLish Learning Hub`,
    });
  } finally { transport.close(); }
}

async function sendStreamScheduled(user, courseTitle, title, startsAt, durationMinutes = 60) {
  if (!isConfigured()) throw new Error('Email delivery is not configured.');
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM, to: user.email,
      subject: `Live class scheduled: ${courseTitle}`,
      text: `Hello ${user.full_name},\n\n${title} for ${courseTitle} is scheduled for ${new Date(startsAt).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'full', timeStyle: 'short' })} (EAT) and will last ${durationMinutes} minutes.\n\nSign in to your learning portal and open the course's live classroom to join.\n\nLish Learning Hub`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#173451"><h2 style="color:#145da0">Live class scheduled</h2><p>Hello ${escapeHtml(user.full_name)},</p><p><strong>${escapeHtml(title)}</strong> for <strong>${escapeHtml(courseTitle)}</strong> has been scheduled.</p><ul><li><strong>Date and time:</strong> ${new Date(startsAt).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', dateStyle: 'full', timeStyle: 'short' })} (EAT)</li><li><strong>Duration:</strong> ${durationMinutes} minutes</li></ul><p>Sign in to your learning portal and open the course's live classroom to join.</p><p>Lish Learning Hub</p></div>`,
    });
  } finally { transport.close(); }
}

async function sendSupportEscalation(conversation, user, recipients) {
  if (!isConfigured() || !recipients.length) {
    const error = new Error('Email delivery is not configured.');
    error.status = 503;
    throw error;
  }
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM,
      to: recipients,
      subject: `Human support requested by ${user.full_name}`,
      text: `${user.full_name} (${user.email}) asked to speak with a customer support agent.\n\nOpen the Support inbox in the administration panel to review the full conversation and reply.\nConversation: ${conversation.id}`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#173451"><h2 style="color:#145da0">Human support requested</h2><p><strong>${escapeHtml(user.full_name)}</strong> (${escapeHtml(user.email)}) asked to speak with a customer support agent.</p><p>Open the <strong>Support inbox</strong> in the administration panel to review the full conversation and reply.</p><p style="color:#64748b;font-size:12px">Conversation: ${escapeHtml(conversation.id)}</p></div>`,
    });
  } finally { transport.close(); }
}

async function sendQueuedNotification(recipient, subject, message) {
  if (!isConfigured()) {
    const error = new Error('Email delivery is not configured.');
    error.status = 503;
    throw error;
  }
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM,
      to: recipient,
      subject,
      text: message,
    });
  } finally {
    transport.close();
  }
}

module.exports = {
  isConfigured, sendApplicationConfirmation, sendLoginOtp, sendPasswordChangeOtp, sendOtp,
  sendNewMemberCredentials, sendStreamScheduled, sendPracticalScheduled, sendPayrollPlanned,
  sendSupportEscalation, sendQueuedNotification,
};
