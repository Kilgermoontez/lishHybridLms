const PlatformSettingsModel = require('../../models/PlatformSettingsModel');

function mpesaReadiness() {
  const required = [
    'MPESA_CONSUMER_KEY',
    'MPESA_CONSUMER_SECRET',
    'MPESA_SHORTCODE',
    'MPESA_PASSKEY',
    'MPESA_CALLBACK_URL',
  ];
  return {
    configured: required.every(key => Boolean(process.env[key])),
    mode: process.env.MPESA_ENV === 'sandbox' ? 'sandbox' : 'production',
    missing: required.filter(key => !process.env[key]),
  };
}

async function getSettings(_req, res) {
  const record = await PlatformSettingsModel.get();
  return res.json({
    settings: record.setting_value,
    updatedAt: record.updated_at,
    mpesa: mpesaReadiness(),
  });
}

async function updateSettings(req, res) {
  const body = req.body || {};
  const settings = {
    semesterName: typeof body.semesterName === 'string' ? body.semesterName.trim().slice(0, 100) : '',
    semesterStart: typeof body.semesterStart === 'string' ? body.semesterStart : '',
    semesterEnd: typeof body.semesterEnd === 'string' ? body.semesterEnd : '',
    campusName: typeof body.campusName === 'string' ? body.campusName.trim().slice(0, 120) : '',
    campusAddress: typeof body.campusAddress === 'string' ? body.campusAddress.trim().slice(0, 300) : '',
    timezone: typeof body.timezone === 'string' ? body.timezone.trim().slice(0, 80) : 'Africa/Nairobi',
  };

  for (const field of ['semesterStart', 'semesterEnd']) {
    if (settings[field] && !/^\d{4}-\d{2}-\d{2}$/.test(settings[field])) {
      return res.status(400).json({ error: 'Semester dates must use YYYY-MM-DD format.' });
    }
  }
  if (settings.semesterStart && settings.semesterEnd &&
      settings.semesterStart > settings.semesterEnd) {
    return res.status(400).json({ error: 'Semester end date must be on or after the start date.' });
  }

  const record = await PlatformSettingsModel.save(settings, req.user.id);
  return res.json({ settings: record.setting_value, updatedAt: record.updated_at, mpesa: mpesaReadiness() });
}

module.exports = { getSettings, updateSettings };
