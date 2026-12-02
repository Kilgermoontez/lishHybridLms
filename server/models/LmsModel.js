const { query } = require('../config/db');

// Classes Management
async function listClassesByTutor(tutorId) {
  const result = await query(
    `SELECT * FROM classes WHERE tutor_id = $1 ORDER BY class_date DESC, start_time ASC`,
    [tutorId]
  );
  return result.rows;
}

async function listStudentClasses(studentId) {
  const result = await query(
    `SELECT c.* FROM classes c 
     JOIN course_enrollments ce ON c.course_id = ce.course_id 
     WHERE ce.student_id = $1 
     ORDER BY c.class_date DESC, c.start_time ASC`,
    [studentId]
  );
  return result.rows;
}

async function getClassById(classId) {
  const result = await query('SELECT * FROM classes WHERE id = $1', [classId]);
  return result.rows[0] || null;
}

async function createClass(tutorId, data) {
  const result = await query(
    `INSERT INTO classes (
      tutor_id, course_id, title, description, class_date, start_time, end_time,
      location, delivery_mode, latitude, longitude, geofence_radius
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING *`,
    [
      tutorId, data.courseId || null, data.title, data.description || '',
      data.classDate, data.startTime, data.endTime,
      data.location || '', data.deliveryMode || 'hybrid',
      data.latitude || null, data.longitude || null,
      data.geofenceRadius || 500
    ]
  );
  return result.rows[0];
}

async function updateClass(classId, tutorId, data) {
  const result = await query(
    `UPDATE classes SET
      title = COALESCE($3, title),
      description = COALESCE($4, description),
      class_date = COALESCE($5, class_date),
      start_time = COALESCE($6, start_time),
      end_time = COALESCE($7, end_time),
      location = COALESCE($8, location),
      delivery_mode = COALESCE($9, delivery_mode),
      latitude = COALESCE($10, latitude),
      longitude = COALESCE($11, longitude),
      geofence_radius = COALESCE($12, geofence_radius),
      status = COALESCE($13, status),
      updated_at = NOW()
     WHERE id = $1 AND tutor_id = $2
     RETURNING *`,
    [
      classId, tutorId, data.title || null, data.description || null,
      data.classDate || null, data.startTime || null, data.endTime || null,
      data.location || null, data.deliveryMode || null,
      data.latitude || null, data.longitude || null, data.geofenceRadius || null,
      data.status || null
    ]
  );
  return result.rows[0] || null;
}

// Attendance Management
async function checkInStudent(classId, studentId, checkInData) {
  const result = await query(
    `INSERT INTO attendance_records (
      class_id, student_id, check_in_time, check_in_method, qr_code_used,
      latitude, longitude, distance_from_campus, is_remote, status
    ) VALUES ($1, $2, NOW(), $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (class_id, student_id, DATE(check_in_time)) 
     DO UPDATE SET check_in_time = NOW(), updated_at = NOW()
     RETURNING *`,
    [
      classId, studentId, checkInData.method || 'qr',
      checkInData.qrCode || null, checkInData.latitude || null,
      checkInData.longitude || null, checkInData.distance || null,
      checkInData.isRemote || false, 'present'
    ]
  );
  return result.rows[0];
}

async function getAttendanceByClass(classId) {
  const result = await query(
    `SELECT ar.*, u.full_name, u.email 
     FROM attendance_records ar 
     JOIN users u ON ar.student_id = u.id 
     WHERE ar.class_id = $1 
     ORDER BY ar.check_in_time DESC`,
    [classId]
  );
  return result.rows;
}

async function getStudentAttendance(studentId, classId = null) {
  let sql = `SELECT ar.*, c.title as class_title, c.class_date 
     FROM attendance_records ar 
     JOIN classes c ON ar.class_id = c.id 
     WHERE ar.student_id = $1`;
  const params = [studentId];
  
  if (classId) {
    sql += ` AND c.id = $2`;
    params.push(classId);
  }
  
  sql += ` ORDER BY c.class_date DESC`;
  const result = await query(sql, params);
  return result.rows;
}

// Assignment Management
async function createAssignment(classId, tutorId, data) {
  const result = await query(
    `INSERT INTO assignments (
      class_id, tutor_id, title, description, instructions, attachment_url,
      due_date, total_points, assignment_type, rubric, late_submission_allowed, late_penalty_percent
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING *`,
    [
      classId, tutorId, data.title, data.description || '',
      data.instructions || '', data.attachmentUrl || null,
      data.dueDate, data.totalPoints || 100, data.assignmentType || 'submission',
      data.rubric ? JSON.stringify(data.rubric) : null,
      data.lateSubmissionAllowed !== false, data.latePenaltyPercent || 0
    ]
  );
  return result.rows[0];
}

async function getAssignmentsByClass(classId) {
  const result = await query(
    `SELECT a.*, 
            COUNT(s.id) as total_submissions,
            SUM(CASE WHEN s.submitted_at IS NOT NULL THEN 1 ELSE 0 END) as submitted_count
     FROM assignments a 
     LEFT JOIN submissions s ON a.id = s.assignment_id 
     WHERE a.class_id = $1 
     GROUP BY a.id 
     ORDER BY a.due_date DESC`,
    [classId]
  );
  return result.rows;
}

async function getAssignmentById(assignmentId) {
  const result = await query('SELECT * FROM assignments WHERE id = $1', [assignmentId]);
  return result.rows[0] || null;
}

// Submission Management
async function submitAssignment(assignmentId, studentId, data) {
  const result = await query(
    `INSERT INTO submissions (
      assignment_id, student_id, submission_text, submission_url, attachments, submitted_at, status
    ) VALUES ($1, $2, $3, $4, $5, NOW(), 'submitted')
     ON CONFLICT (assignment_id, student_id)
     DO UPDATE SET 
      submission_text = COALESCE($3, submissions.submission_text),
      submission_url = COALESCE($4, submissions.submission_url),
      attachments = COALESCE($5, submissions.attachments),
      submitted_at = NOW(),
      status = 'submitted',
      updated_at = NOW()
     RETURNING *`,
    [
      assignmentId, studentId, data.submissionText || null,
      data.submissionUrl || null, data.attachments ? JSON.stringify(data.attachments) : null
    ]
  );
  return result.rows[0];
}

async function getSubmissionsByAssignment(assignmentId) {
  const result = await query(
    `SELECT s.*, u.full_name, u.email, g.points_earned, g.feedback
     FROM submissions s 
     JOIN users u ON s.student_id = u.id 
     LEFT JOIN grades g ON s.id = g.submission_id 
     WHERE s.assignment_id = $1 
     ORDER BY s.submitted_at DESC`,
    [assignmentId]
  );
  return result.rows;
}

// Grading Management
async function gradeSubmission(submissionId, classId, assignmentId, studentId, gradeData) {
  const result = await query(
    `INSERT INTO grades (
      submission_id, class_id, student_id, assignment_id, points_earned, 
      total_points, percentage, letter_grade, feedback, graded_by, graded_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
     ON CONFLICT (submission_id) DO UPDATE SET
      points_earned = $5,
      percentage = $7,
      letter_grade = $8,
      feedback = $9,
      graded_by = $10,
      graded_at = NOW(),
      updated_at = NOW()
     RETURNING *`,
    [
      submissionId, classId, studentId, assignmentId,
      gradeData.pointsEarned, gradeData.totalPoints,
      (gradeData.pointsEarned / gradeData.totalPoints) * 100,
      gradeData.letterGrade || null, gradeData.feedback || null,
      gradeData.gradedBy
    ]
  );
  return result.rows[0];
}

async function getStudentGrades(studentId, classId = null) {
  let sql = `SELECT g.*, a.title as assignment_title, c.title as class_title
     FROM grades g 
     JOIN assignments a ON g.assignment_id = a.id 
     JOIN classes c ON g.class_id = c.id 
     WHERE g.student_id = $1`;
  const params = [studentId];
  
  if (classId) {
    sql += ` AND c.id = $2`;
    params.push(classId);
  }
  
  sql += ` ORDER BY g.graded_at DESC`;
  const result = await query(sql, params);
  return result.rows;
}

// Analytics
async function updateStudentAnalytics(studentId, classId) {
  const stats = await query(
    `SELECT 
      COUNT(DISTINCT ar.id) as attended_classes,
      COUNT(DISTINCT c.id) as total_classes,
      COUNT(DISTINCT CASE WHEN s.status = 'submitted' THEN s.id END) as submitted_assignments,
      COUNT(DISTINCT a.id) as total_assignments,
      AVG(g.percentage) as average_grade
     FROM classes c
     LEFT JOIN attendance_records ar ON c.id = ar.class_id AND ar.student_id = $1 AND ar.status = 'present'
     LEFT JOIN assignments a ON c.id = a.class_id
     LEFT JOIN submissions s ON a.id = s.assignment_id AND s.student_id = $1
     LEFT JOIN grades g ON s.id = g.submission_id
     WHERE c.id = $2`,
    [studentId, classId]
  );

  const stats_row = stats.rows[0];
  const attended = parseInt(stats_row.attended_classes) || 0;
  const total = parseInt(stats_row.total_classes) || 1;
  const attendancePercentage = (attended / total) * 100;
  const isAtRisk = attendancePercentage < 75 || (stats_row.average_grade || 0) < 60;

  const result = await query(
    `INSERT INTO student_analytics (
      student_id, class_id, total_classes, attended_classes, attendance_percentage,
      total_assignments, submitted_assignments, submission_rate, average_grade, is_at_risk
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (student_id, class_id) DO UPDATE SET
      total_classes = $3,
      attended_classes = $4,
      attendance_percentage = $5,
      total_assignments = $6,
      submitted_assignments = $7,
      submission_rate = $8,
      average_grade = $9,
      is_at_risk = $10,
      updated_at = NOW()
     RETURNING *`,
    [
      studentId, classId, total, attended, attendancePercentage,
      stats_row.total_assignments || 0, stats_row.submitted_assignments || 0,
      (stats_row.submitted_assignments || 0) / (stats_row.total_assignments || 1) * 100,
      stats_row.average_grade || 0, isAtRisk
    ]
  );
  return result.rows[0];
}

async function getAtRiskStudents(classId) {
  const result = await query(
    `SELECT sa.*, u.full_name, u.email, sa.risk_reason
     FROM student_analytics sa 
     JOIN users u ON sa.student_id = u.id 
     WHERE sa.class_id = $1 AND sa.is_at_risk = true 
     ORDER BY sa.attendance_percentage ASC`,
    [classId]
  );
  return result.rows;
}

async function getClassAnalytics(classId) {
  const result = await query(
    `SELECT 
      COUNT(DISTINCT ar.student_id) as students_present,
      COUNT(DISTINCT c.id) as total_students_enrolled,
      AVG(g.percentage) as class_average_grade,
      COUNT(DISTINCT CASE WHEN sa.is_at_risk THEN sa.student_id END) as at_risk_count
     FROM classes c
     LEFT JOIN attendance_records ar ON c.id = ar.class_id
     LEFT JOIN grades g ON c.id = g.class_id
     LEFT JOIN student_analytics sa ON c.id = sa.class_id
     WHERE c.id = $1`,
    [classId]
  );
  return result.rows[0];
}

// Activity Logging
async function logActivity(userId, action, entityType, entityId, details) {
  await query(
    `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, created_at)
     VALUES ($1, $2, $3, $4, $5, NOW())`,
    [userId, action, entityType, entityId, details ? JSON.stringify(details) : null]
  );
}

async function getUserActivityLogs(userId, limit = 50, offset = 0) {
  const result = await query(
    `SELECT * FROM activity_logs 
     WHERE user_id = $1 
     ORDER BY created_at DESC 
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset]
  );
  return result.rows;
}

module.exports = {
  // Classes
  listClassesByTutor, listStudentClasses, getClassById, createClass, updateClass,
  // Attendance
  checkInStudent, getAttendanceByClass, getStudentAttendance,
  // Assignments
  createAssignment, getAssignmentsByClass, getAssignmentById,
  // Submissions
  submitAssignment, getSubmissionsByAssignment,
  // Grades
  gradeSubmission, getStudentGrades,
  // Analytics
  updateStudentAnalytics, getAtRiskStudents, getClassAnalytics,
  // Activity
  logActivity, getUserActivityLogs
};
