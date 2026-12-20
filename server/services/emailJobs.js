const mailer = require('../config/mailer');
const ApplicationModel = require('../models/ApplicationModel');
const jobQueue = require('./jobQueue');

jobQueue.register('email', async job => {
  const {
    template, application, course, conversation, user, recipients, tutor, payroll,
    students, title, startsAt, location, audience, groups, recipient, subject, message,
  } = job.payload;
  if (template === 'application_confirmation') {
    await mailer.sendApplicationConfirmation(application, course);
    await ApplicationModel.markEmailSent(application.id);
    return;
  }
  if (template === 'support_escalation') {
    await mailer.sendSupportEscalation(conversation, user, recipients);
    return;
  }
  if (template === 'payroll_planned') {
    await mailer.sendPayrollPlanned(tutor, payroll);
    return;
  }
  if (template === 'practical_sessions') {
    for (const student of students) {
      await mailer.sendPracticalScheduled(
        student, student.course_title, title, startsAt, location, audience, groups
      );
    }
    return;
  }
  if (template === 'notification') {
    await mailer.sendQueuedNotification(recipient, subject, message);
    return;
  }
  throw new Error(`Unsupported email template: ${template}`);
});
