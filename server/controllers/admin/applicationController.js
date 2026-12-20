const ApplicationModel = require('../../models/ApplicationModel');
const { acceptApplication } = require('../../services/admissions');
const jobQueue = require('../../services/jobQueue');

const applicationStatuses = new Set(['pending', 'reviewed', 'accepted', 'declined']);

async function listApplications(_req, res) {
  return res.json({ applications: await ApplicationModel.list() });
}

async function updateApplicationStatus(req, res) {
  const { status } = req.body;
  if (!applicationStatuses.has(status)) {
    return res.status(400).json({ error: 'Choose a valid application status.' });
  }
  
  // Fallback check just in case your route is defined as /:id/status
  const targetId = req.params.applicationId || req.params.id;
  
  let application;
  let registrationNumber;
  if (status === 'accepted') {
    const result = await acceptApplication(targetId);
    if (result.status === 'not_found') return res.status(404).json({ error: 'Application not found.' });
    if (result.status === 'existing_account') {
      return res.status(409).json({ error: 'This email has a conflicting, unavailable, or non-student account. Review the application manually.' });
    }
    if (result.status === 'already_enrolled') return res.status(409).json({ error: 'This student already has an enrollment for this course. Review it manually.' });
    application = result.application;
    registrationNumber = result.registrationNumber;
  } else {
    application = await ApplicationModel.updateStatus(targetId, status);
  }
  if (!application) return res.status(404).json({ error: 'Application not found.' });

  let subject = '';
  let message = '';

  switch (status) {
    case 'reviewed':
      subject = 'Your application is under review - Lish Learning Hub';
      message = `Hello ${application.full_name},\n\nWe wanted to let you know that your course application is currently being reviewed by our admissions team. We will get back to you shortly with a final decision.\n\nBest regards,\nLish Learning Hub`;
      break;
    case 'accepted':
      subject = 'Congratulations! You have been accepted - Lish Learning Hub';
      message = `Hello ${application.full_name},\n\nYour application for ${application.course_title} has been accepted. Your registration number is ${registrationNumber}.\n\nYou can now sign in to the portal using your email. If you already had an account, continue using your existing password. If this is your first account, use the phone number exactly as you entered it on your application as your initial password; you must then set a new password. Sign-in requires an email code. Paid courses become available after payment.\n\nBest regards,\nLish Learning Hub`;
      break;
    case 'declined':
      subject = 'Update on your application - Lish Learning Hub';
      message = `Hello ${application.full_name},\n\nThank you for applying. After careful consideration, we regret to inform you that we cannot move forward with your application at this time.\n\nWe encourage you to apply for other opportunities in the future.\n\nBest regards,\nLish Learning Hub`;
      break;
    default:
      subject = 'Application Status Update - Lish Learning Hub';
      message = `Hello ${application.full_name},\n\nYour course application status has been updated to: ${status}.\n\nBest regards,\nLish Learning Hub`;
  }

  let emailMessage = 'Status updated (no email sent for pending)';

  if (status !== 'pending' && application.email) {
    await jobQueue.enqueue('email', {
      template: 'notification',
      recipient: application.email,
      subject,
      message,
    });
    emailMessage = `Status updated and email queued for ${application.email}`;
  }

  return res.json({ application, message: emailMessage });
}

module.exports = { listApplications, updateApplicationStatus };