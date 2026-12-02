const { query } = require('../config/db');
const logger = require('../config/logger');
const ApplicationModel = require('../models/ApplicationModel');
const CourseModel = require('../models/CourseModel');
const mailer = require('../config/mailer');

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const educationLevels = new Set(['secondary', 'certificate', 'diploma', 'degree', 'postgraduate', 'other']);
const text = (value, max = 160) => typeof value === 'string' ? value.trim().slice(0, max) : '';

async function listCourses(_req, res) {
  const courses = await CourseModel.listPublished();
  return res.json({ courses: courses.map(course => ({
    ...course,
    modules: Array.isArray(course.modules) ? course.modules.filter(module => module && typeof module.title === 'string').map(module => ({
      title: module.title,
      description: typeof module.description === 'string' ? module.description : '',
    })) : [],
  })) });
}

async function applyToCourse(req, res) {
  const body = req.body || {};
  const firstName = text(body.firstName, 80);
  const middleName = text(body.middleName, 80);
  const lastName = text(body.lastName, 80);
  const fullName = [firstName, middleName, lastName].filter(Boolean).join(' ').slice(0, 240);
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const educationLevel = body.educationLevel;
  const motivation = typeof body.motivation === 'string' ? body.motivation.trim() : '';
  const hasLaptop = body.hasLaptop === 'yes' ? 'yes' : 'no';
  const laptopRam = hasLaptop === 'yes' ? text(body.laptopRam, 20) : '';
  const operatingSystem = hasLaptop === 'yes' ? text(body.operatingSystem, 30) : '';
  const gender = text(body.gender, 30);
  const birthDate = text(body.birthDate, 10);
  const country = text(body.country, 120);
  const residence = text(body.residence, 160);
  const identificationNumber = text(body.identificationNumber, 80).toUpperCase();
  const heardFrom = text(body.heardFrom, 80);
  const occupation = text(body.occupation, 80);
  const institutionName = ['Student', 'Industrial attachment'].includes(occupation) ? text(body.institutionName, 160) : '';

  if (firstName.length < 2 || lastName.length < 2 || fullName.length > 240 || !emailPattern.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'Enter your full name and a valid email address.' });
  }
  if (!/^[+()\d\s.-]{7,30}$/.test(phone)) {
    return res.status(400).json({ error: 'Enter a valid phone number.' });
  }
  if (!educationLevels.has(educationLevel)) {
    return res.status(400).json({ error: 'Choose your current education level.' });
  }
  if (!['yes', 'no'].includes(hasLaptop) || (hasLaptop === 'yes' && (!laptopRam || !operatingSystem))
    || !['Male', 'Female', 'Prefer not to say'].includes(gender)
    || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(Date.parse(`${birthDate}T00:00:00Z`))
    || !country || !residence || !heardFrom || !occupation
    || (['Student', 'Industrial attachment'].includes(occupation) && !institutionName)) {
    return res.status(400).json({ error: 'Complete the personal, location, equipment, and discovery fields.' });
  }
  if (motivation.length < 20 || motivation.length > 2000) {
    return res.status(400).json({ error: 'Tell us a little more about your interest (20–2000 characters).' });
  }
  if (body.contactConsent !== true) {
    return res.status(400).json({ error: 'Please agree to be contacted about your application.' });
  }
  if (!mailer.isConfigured()) {
    return res.status(503).json({ error: 'Application email is not available yet. Please contact Lish Learning Hub directly.' });
  }

  const courseResult = await query(
    "SELECT id, title FROM courses WHERE id = $1 AND status = 'published' AND publicly_listed = true AND review_status = 'approved' AND (application_deadline IS NULL OR application_deadline > NOW())",
    [req.params.courseId]
  );
  if (!courseResult.rowCount) return res.status(404).json({ error: 'This course is not accepting applications.' });

  const { application, created, otherCourse } = await ApplicationModel.createOrGet({
    courseId: req.params.courseId,
    fullName,
    email,
    phone,
    educationLevel,
    motivation,
    contactConsent: true,
    firstName, middleName, lastName, hasLaptop, laptopRam, operatingSystem, gender, birthDate,
    country, residence, identificationNumber, heardFrom, occupation, institutionName,
  });
  if (otherCourse) {
    return res.status(409).json({ error: 'This email has already applied for a course. Each email can apply for only one course.' });
  }
  if (!created && application.email_sent_at) {
    return res.status(409).json({ error: 'An application with this email has already been submitted for this course.' });
  }

  try {
    await mailer.sendApplicationConfirmation(application, courseResult.rows[0]);
    await ApplicationModel.markEmailSent(application.id);
  } catch (error) {
    logger.error('application_confirmation_email_failed', {
      applicationId: application.id,
      error: error.message,
    });
    const status = error.status || 502;
    return res.status(status).json({
      error: 'Your application was received, but we could not send the confirmation email. Please try again or contact Lish Learning Hub.',
    });
  }

  return res.status(created ? 201 : 200).json({
    message: 'Your application was received successfully. A confirmation email has been sent to you.',
  });
}

module.exports = { listCourses, applyToCourse };
