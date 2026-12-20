const CourseModel = require('../../models/CourseModel');
const DepartmentModel = require('../../models/DepartmentModel');
const mpesa = require('../../config/mpesa');
const { validateCourse } = require('../../validation/course');

function applyCourseDates(body) {
  if (!body.startDate || !body.duration) return;
  const [amount, unit] = String(body.duration).split(' ');
  const date = new Date(`${body.startDate}T00:00:00Z`);
  const count = Number(amount);
  if (Number.isNaN(date.getTime()) || !Number.isFinite(count)) return;
  date.setUTCMonth(date.getUTCMonth() + count * (unit.startsWith('year') ? 12 : 1));
  body.endDate = date.toISOString().slice(0, 10);
  body.completionAt = `${body.endDate}T23:59:00.000Z`;
}

async function listCourses(_req, res) {
  return res.json({ courses: await CourseModel.listAll() });
}

async function createCourse(req, res) {
  const body = req.body || {};
  applyCourseDates(body);
  
  // 1. Parse stringified arrays back into real Javascript arrays before validation
  if (typeof body.modules === 'string') {
    try { body.modules = JSON.parse(body.modules); } catch (e) { body.modules = []; }
  }
  if (typeof body.schedule === 'string') {
    try { body.schedule = JSON.parse(body.schedule); } catch (e) { body.schedule = []; }
  }

  // 2. If an image was uploaded, attach its path to the body
  if (req.file) {
    body.image_url = `/uploads/${req.file.filename}`;
  }

  // 3. Now run validation
  const errors = validateCourse(body);
  if (errors.length) return res.status(400).json({ error: errors[0], details: errors });
  if (body.department?.trim()) {
    const department = await DepartmentModel.findByName(body.department.trim());
    if (!department) return res.status(400).json({ error: 'Choose an existing department.' });
    body.department = department.name;
  }
  
  const course = await CourseModel.create(req.user.id, {
    ...body,
    publiclyListed: body.status === 'published',
    adminCreated: true,
  });
  return res.status(201).json({ course });
}

async function approveCourse(req, res) {
  const version = req.body?.reviewVersion;
  if (!Number.isSafeInteger(version) || version < 0) {
    return res.status(400).json({ error: 'Refresh the suggested course before approving it.' });
  }
  const course = await CourseModel.approve(req.params.courseId, version);
  if (!course) return res.status(409).json({ error: 'This suggestion changed or was already reviewed. Refresh and review it again.' });
  return res.json({ course });
}

async function updateCourse(req, res) {
  const body = req.body || {};
  applyCourseDates(body);
  
  // 1. Parse stringified arrays back into real Javascript arrays before validation
  if (typeof body.modules === 'string') {
    try { body.modules = JSON.parse(body.modules); } catch (e) { body.modules = []; }
  }
  if (typeof body.schedule === 'string') {
    try { body.schedule = JSON.parse(body.schedule); } catch (e) { body.schedule = []; }
  }
  
  // 2. If a new image was uploaded, update the image path
  if (req.file) {
    body.image_url = `/uploads/${req.file.filename}`;
  }

  // 3. Now run validation
  const errors = validateCourse(body, true);
  if (errors.length) return res.status(400).json({ error: errors[0], details: errors });
  if (body.department?.trim()) {
    const department = await DepartmentModel.findByName(body.department.trim());
    if (!department) return res.status(400).json({ error: 'Choose an existing department.' });
    body.department = department.name;
  }
  
  const course = await CourseModel.updateWithFees(req.params.courseId, null, body);
  if (!course) return res.status(404).json({ error: 'Course not found.' });
  return res.json({ course });
}

async function deleteCourse(req, res) {
  const removed = await CourseModel.removeAny(req.params.courseId);
  if (!removed) return res.status(404).json({ error: 'Course not found.' });
  return res.status(204).end();
}

async function assignTutor(req, res) {
  const tutorId = typeof req.body.tutorId === 'string' ? req.body.tutorId : '';
  const tutor = tutorId ? await require('../../models/UserModel').findById(tutorId) : null;
  if (!tutor || tutor.role !== 'tutor' || !tutor.is_active) {
    return res.status(400).json({ error: 'Select an active tutor account.' });
  }
  const assignment = await CourseModel.assignTutor(req.params.courseId, tutorId);
  if (!assignment) return res.status(404).json({ error: 'Course not found.' });
  return res.json({ assignment });
}

async function setPayment(req, res) {
  if (typeof req.body?.enabled !== 'boolean') {
    return res.status(400).json({ error: 'Choose whether payment is on or off.' });
  }
  if (req.body.enabled && !mpesa.isConfigured()) {
    return res.status(503).json({ error: 'M-Pesa is not configured on the server yet.' });
  }
  const { course, freeCourse } = await CourseModel.setPaymentEnabled(req.params.courseId, req.body.enabled);
  if (freeCourse) return res.status(400).json({ error: 'Set a price above zero before turning on payment.' });
  if (!course) return res.status(404).json({ error: 'Course not found.' });
  return res.json({ courseId: course.id, paymentEnabled: course.payment_enabled });
}

module.exports = { listCourses, createCourse, updateCourse, deleteCourse, assignTutor, setPayment, approveCourse };