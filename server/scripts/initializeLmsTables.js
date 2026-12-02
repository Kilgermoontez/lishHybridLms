const { query } = require('../config/db');

async function initializeLmsTables() {
  try {
    console.log('⏳ Initializing LMS tables...');

    // Classes table - Core class management
    await query(`
      CREATE TABLE IF NOT EXISTS classes (
        id SERIAL PRIMARY KEY,
        tutor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        course_id INTEGER REFERENCES courses(id) ON DELETE SET NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        class_date DATE NOT NULL,
        start_time TIME NOT NULL,
        end_time TIME NOT NULL,
        location VARCHAR(255),
        delivery_mode VARCHAR(50) DEFAULT 'hybrid',
        status VARCHAR(50) DEFAULT 'scheduled',
        max_capacity INTEGER,
        latitude DECIMAL(10, 8),
        longitude DECIMAL(11, 8),
        geofence_radius INTEGER DEFAULT 500,
        is_recording BOOLEAN DEFAULT FALSE,
        recording_url VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Attendance records table - Track check-ins
    await query(`
      CREATE TABLE IF NOT EXISTS attendance_records (
        id SERIAL PRIMARY KEY,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        check_in_time TIMESTAMP,
        check_out_time TIMESTAMP,
        check_in_method VARCHAR(50),
        qr_code_used VARCHAR(255),
        latitude DECIMAL(10, 8),
        longitude DECIMAL(11, 8),
        distance_from_campus DECIMAL(10, 2),
        is_remote BOOLEAN DEFAULT FALSE,
        status VARCHAR(50) DEFAULT 'present',
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(class_id, student_id, DATE(check_in_time))
      )
    `);

    // Live sessions table - Stream management
    await query(`
      CREATE TABLE IF NOT EXISTS live_sessions (
        id SERIAL PRIMARY KEY,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        tutor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        stream_key VARCHAR(255) UNIQUE,
        rtmp_url VARCHAR(255),
        stream_title VARCHAR(255),
        status VARCHAR(50) DEFAULT 'scheduled',
        started_at TIMESTAMP,
        ended_at TIMESTAMP,
        viewer_count INTEGER DEFAULT 0,
        recording_id VARCHAR(255),
        is_recorded BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Session recordings table
    await query(`
      CREATE TABLE IF NOT EXISTS session_recordings (
        id SERIAL PRIMARY KEY,
        live_session_id INTEGER REFERENCES live_sessions(id) ON DELETE CASCADE,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        recording_url VARCHAR(255) NOT NULL,
        transcript TEXT,
        summary TEXT,
        duration_seconds INTEGER,
        file_size_mb DECIMAL(10, 2),
        status VARCHAR(50) DEFAULT 'processing',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Assignments table - Assignment management
    await query(`
      CREATE TABLE IF NOT EXISTS assignments (
        id SERIAL PRIMARY KEY,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        tutor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        instructions TEXT,
        attachment_url VARCHAR(255),
        due_date TIMESTAMP NOT NULL,
        total_points DECIMAL(10, 2) DEFAULT 100,
        assignment_type VARCHAR(50) DEFAULT 'submission',
        rubric JSONB,
        late_submission_allowed BOOLEAN DEFAULT TRUE,
        late_penalty_percent DECIMAL(5, 2) DEFAULT 0,
        status VARCHAR(50) DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Submissions table - Student work
    await query(`
      CREATE TABLE IF NOT EXISTS submissions (
        id SERIAL PRIMARY KEY,
        assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        submission_text TEXT,
        submission_url VARCHAR(255),
        attachments JSONB,
        submitted_at TIMESTAMP,
        is_late BOOLEAN DEFAULT FALSE,
        status VARCHAR(50) DEFAULT 'draft',
        plagiarism_score DECIMAL(5, 2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(assignment_id, student_id)
      )
    `);

    // Grades table - Grading records
    await query(`
      CREATE TABLE IF NOT EXISTS grades (
        id SERIAL PRIMARY KEY,
        submission_id INTEGER REFERENCES submissions(id) ON DELETE CASCADE,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        points_earned DECIMAL(10, 2),
        total_points DECIMAL(10, 2),
        percentage DECIMAL(5, 2),
        letter_grade VARCHAR(5),
        feedback TEXT,
        graded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        graded_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Student analytics table - Performance tracking
    await query(`
      CREATE TABLE IF NOT EXISTS student_analytics (
        id SERIAL PRIMARY KEY,
        student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        total_classes INTEGER DEFAULT 0,
        attended_classes INTEGER DEFAULT 0,
        attendance_percentage DECIMAL(5, 2) DEFAULT 0,
        total_assignments INTEGER DEFAULT 0,
        submitted_assignments INTEGER DEFAULT 0,
        submission_rate DECIMAL(5, 2) DEFAULT 0,
        average_grade DECIMAL(5, 2),
        highest_score DECIMAL(10, 2),
        lowest_score DECIMAL(10, 2),
        engagement_score DECIMAL(5, 2),
        last_activity TIMESTAMP,
        is_at_risk BOOLEAN DEFAULT FALSE,
        risk_reason VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(student_id, class_id)
      )
    `);

    // QR codes table - Dynamic QR codes for check-in
    await query(`
      CREATE TABLE IF NOT EXISTS qr_codes (
        id SERIAL PRIMARY KEY,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        qr_code_data VARCHAR(255) UNIQUE NOT NULL,
        qr_image_url VARCHAR(255),
        is_active BOOLEAN DEFAULT TRUE,
        generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        expires_at TIMESTAMP,
        rotation_interval_seconds INTEGER DEFAULT 10,
        last_rotated_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Certificates table - Digital certificates
    await query(`
      CREATE TABLE IF NOT EXISTS certificates (
        id SERIAL PRIMARY KEY,
        student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        certificate_number VARCHAR(255) UNIQUE,
        certificate_url VARCHAR(255),
        verification_code VARCHAR(255) UNIQUE,
        qr_verification_code VARCHAR(255),
        issue_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        expiry_date TIMESTAMP,
        grade_achieved VARCHAR(5),
        attendance_percentage DECIMAL(5, 2),
        is_verified BOOLEAN DEFAULT FALSE,
        verification_count INTEGER DEFAULT 0,
        last_verified_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Activity logs table - Track all user activities
    await query(`
      CREATE TABLE IF NOT EXISTS activity_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action VARCHAR(255) NOT NULL,
        entity_type VARCHAR(100),
        entity_id INTEGER,
        details JSONB,
        ip_address VARCHAR(50),
        user_agent TEXT,
        status VARCHAR(50),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create indexes for performance
    await query(`CREATE INDEX IF NOT EXISTS idx_attendance_class_id ON attendance_records(class_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_attendance_student_id ON attendance_records(student_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_assignments_class_id ON assignments(class_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_submissions_student_id ON submissions(student_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_submissions_assignment_id ON submissions(assignment_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_grades_student_id ON grades(student_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_analytics_student_id ON student_analytics(student_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_activity_logs_user_id ON activity_logs(user_id)`);
    await query(`CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON activity_logs(created_at)`);

    console.log('✅ LMS tables initialized successfully');
  } catch (error) {
    console.error('❌ Error initializing LMS tables:', error.message);
    throw error;
  }
}

// Run if executed directly
if (require.main === module) {
  initializeLmsTables()
    .then(() => process.exit(0))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { initializeLmsTables };
