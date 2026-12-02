const express = require('express');
const multer = require('multer');
const UserModel = require('../models/UserModel');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { query } = require('../config/db');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } });
router.use(authenticateToken);

router.get('/', async (req, res) => {
  const user = await UserModel.findProfileById(req.user.id);
  if (!user) return res.status(404).json({ error: 'Account no longer exists.' });
  let application = null;
  if (user.role === 'student') {
    const result = await query(
      `SELECT first_name, middle_name, last_name, phone, education_level, has_laptop,
         laptop_ram, operating_system, gender, birth_date, country, residence,
         identification_number, heard_from, occupation, institution_name, motivation
       FROM course_applications WHERE student_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [req.user.id]
    );
    application = result.rows[0] || null;
  }
  return res.json({ user, application });
});

router.patch('/', (req, res, next) => {
  upload.single('picture')(req, res, error => {
    if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Upload one image no larger than 3 MB.' });
    if (error) return next(error);
    return next();
  });
}, async (req, res) => {
  const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
  if (fullName.length < 2 || fullName.length > 120) {
    return res.status(400).json({ error: 'Name must be between 2 and 120 characters.' });
  }
  let type = null;
  if (req.file) {
    const bytes = req.file.buffer;
    if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) type = 'image/jpeg';
    else if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) type = 'image/png';
    else if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') type = 'image/webp';
    else return res.status(400).json({ error: 'Upload a JPEG, PNG, or WebP image.' });
  }
  const user = await UserModel.updateProfile(req.user.id, fullName, req.file?.buffer || null, type);
  if (!user) return res.status(404).json({ error: 'Account no longer exists.' });
  if (user.role === 'student') {
    await query(
      `UPDATE course_applications SET full_name = $2, first_name = $3, middle_name = $4,
         last_name = $5, phone = $6, education_level = $7, has_laptop = $8, laptop_ram = $9,
         operating_system = $10, gender = $11, birth_date = $12, country = $13, residence = $14,
         identification_number = $15, heard_from = $16, occupation = $17, institution_name = $18,
         motivation = $19, updated_at = NOW()
       WHERE student_id = $1`,
      [req.user.id, fullName, req.body.firstName || '', req.body.middleName || '',
        req.body.lastName || '', req.body.phone || '', req.body.educationLevel || 'other',
        req.body.hasLaptop === 'yes' ? 'yes' : 'no', req.body.hasLaptop === 'yes' ? req.body.laptopRam || '' : '',
        req.body.hasLaptop === 'yes' ? req.body.operatingSystem || '' : '', req.body.gender || '',
        req.body.birthDate || null, req.body.country || '', req.body.residence || '',
        req.body.identificationNumber || '', req.body.heardFrom || '', req.body.occupation || '',
        ['Student', 'Industrial attachment'].includes(req.body.occupation) ? req.body.institutionName || '' : '',
        req.body.motivation || '']
    );
  }
  return res.json({ user });
});

module.exports = router;
