const { query } = require('../config/db');

const applicationColumns = `id, course_id, full_name, first_name, middle_name, last_name, email, phone,
       has_laptop, laptop_ram, operating_system, gender, birth_date, country, residence,
       identification_number, heard_from, occupation, institution_name, education_level, motivation,
       contact_consent, status, email_sent_at, created_at`;

async function createOrGet(application) {
  const inserted = await query(
    `INSERT INTO course_applications
       (course_id, full_name, email, phone, education_level, motivation, contact_consent,
        first_name, middle_name, last_name, has_laptop, laptop_ram, operating_system, gender,
        birth_date, country, residence, identification_number, heard_from, occupation, institution_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
     ON CONFLICT DO NOTHING
     RETURNING ${applicationColumns}`,
    [application.courseId, application.fullName, application.email, application.phone,
      application.educationLevel, application.motivation, application.contactConsent,
      application.firstName, application.middleName, application.lastName, application.hasLaptop,
      application.laptopRam, application.operatingSystem, application.gender, application.birthDate || null,
      application.country, application.residence, application.identificationNumber, application.heardFrom,
      application.occupation, application.institutionName]
  );
  if (inserted.rowCount) return { application: inserted.rows[0], created: true };

  const existing = await query(
    `SELECT ${applicationColumns} FROM course_applications
     WHERE course_id = $2 AND (lower(email) = lower($1) OR ($3 <> '' AND upper(identification_number) = upper($3)))
     ORDER BY created_at LIMIT 1`,
    [application.email, application.courseId, application.identificationNumber]
  );
  const found = existing.rows[0];
  return { application: found, created: false, otherCourse: false };
}

async function markEmailSent(id) {
  await query('UPDATE course_applications SET email_sent_at = NOW(), updated_at = NOW() WHERE id = $1', [id]);
}

async function list() {
  const result = await query(
    `SELECT a.id, a.course_id, a.full_name, a.first_name, a.middle_name, a.last_name, a.email, a.phone,
       a.education_level, a.has_laptop, a.laptop_ram, a.operating_system, a.gender, a.birth_date,
       a.country, a.residence, a.identification_number, a.heard_from, a.occupation, a.institution_name,
       a.motivation, a.contact_consent, a.status, a.email_sent_at, a.created_at,
       c.title AS course_title, e.registration_number, e.id AS enrollment_id
     FROM course_applications a
     JOIN courses c ON c.id = a.course_id
     LEFT JOIN enrollments e ON e.course_id = a.course_id AND e.student_id = a.student_id
     ORDER BY a.created_at DESC`
  );
  return result.rows;
}

async function updateStatus(id, status) {
  const result = await query(
    `UPDATE course_applications 
     SET status = $2, updated_at = NOW()
     WHERE id = $1 AND status <> 'accepted'
     RETURNING id, status, updated_at, full_name, email, 
              (SELECT title FROM courses WHERE id = course_applications.course_id) AS course_title`,
    [id, status]
  );
  if (result.rowCount) return result.rows[0];
  const existing = await query('SELECT status FROM course_applications WHERE id = $1', [id]);
  if (existing.rowCount && existing.rows[0].status === 'accepted') {
    const error = new Error('An accepted application cannot be changed here; manage the student account and enrollment separately.');
    error.status = 409;
    throw error;
  }
  return null;
}

module.exports = { createOrGet, markEmailSent, list, updateStatus };