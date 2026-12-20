const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', error => {
  require('./logger').error('Unexpected PostgreSQL pool error', { error: error.message });
});

const query = (text, params) => pool.query(text, params);

async function initializeDatabase() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'tutor', 'student', 'accountant')),
      is_active BOOLEAN NOT NULL DEFAULT true,
      must_reset_password BOOLEAN NOT NULL DEFAULT false,
      department TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS must_reset_password BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_permissions JSONB NOT NULL DEFAULT '["overview","courses","applications","payments","users","logs","settings","homepage","support"]'::jsonb;
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'users'::regclass
          AND conname = 'users_role_check'
          AND pg_get_constraintdef(oid) NOT LIKE '%support%'
      ) THEN
        ALTER TABLE users DROP CONSTRAINT users_role_check;
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'users'::regclass AND conname = 'users_role_check'
      ) THEN
        ALTER TABLE users ADD CONSTRAINT users_role_check
          CHECK (role IN ('admin', 'support', 'tutor', 'student', 'accountant'));
      END IF;
    END $$;
    UPDATE users SET is_super_admin = (LOWER(email) = 'masakarobert69@gmail.com');
    ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image BYTEA;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_image_type TEXT;
    CREATE TABLE IF NOT EXISTS login_otps (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts SMALLINT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
      consumed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE login_otps ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'login';
    ALTER TABLE login_otps ADD COLUMN IF NOT EXISTS intent_hash TEXT;
    CREATE TABLE IF NOT EXISTS courses (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tutor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      level TEXT NOT NULL DEFAULT 'Beginner',
      duration TEXT NOT NULL DEFAULT 'Self-paced',
      completion_at TIMESTAMPTZ,
      start_date DATE,
      end_date DATE,
      application_deadline TIMESTAMPTZ,
      publicly_listed BOOLEAN NOT NULL DEFAULT false,
      delivery_mode TEXT NOT NULL DEFAULT 'online',
      department TEXT NOT NULL DEFAULT '',
      schedule JSONB NOT NULL DEFAULT '[]'::jsonb,
      modules JSONB NOT NULL DEFAULT '[]'::jsonb,
      price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (price >= 0),
      content TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS level TEXT NOT NULL DEFAULT 'Beginner';
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS duration TEXT NOT NULL DEFAULT 'Self-paced';
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS completion_at TIMESTAMPTZ;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS start_date DATE;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS end_date DATE;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS application_deadline TIMESTAMPTZ;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS publicly_listed BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS delivery_mode TEXT NOT NULL DEFAULT 'online';
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT '';
    CREATE TABLE IF NOT EXISTS departments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS departments_name_lower_unique ON departments (LOWER(name));
    INSERT INTO departments (name)
      SELECT DISTINCT ON (LOWER(TRIM(department))) TRIM(department)
      FROM (SELECT department FROM users UNION ALL SELECT department FROM courses) existing
      WHERE TRIM(department) <> '' AND LENGTH(TRIM(department)) <= 120
      ORDER BY LOWER(TRIM(department)), TRIM(department)
      ON CONFLICT DO NOTHING;
    CREATE TABLE IF NOT EXISTS support_conversations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'ai' CHECK (status IN ('ai', 'human', 'closed')),
      assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
      escalated_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS support_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      conversation_id UUID NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
      sender_type TEXT NOT NULL CHECK (sender_type IN ('user', 'assistant', 'agent', 'system')),
      sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS support_conversations_user_updated_idx
      ON support_conversations(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS support_conversations_status_updated_idx
      ON support_conversations(status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS support_messages_conversation_created_idx
      ON support_messages(conversation_id, created_at);
    CREATE TABLE IF NOT EXISTS job_queue (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      job_type TEXT NOT NULL,
      payload JSONB NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
      attempts SMALLINT NOT NULL DEFAULT 0,
      available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      locked_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS job_queue_pending_idx
      ON job_queue(status, available_at, created_at);
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS schedule JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS modules JSONB NOT NULL DEFAULT '[]'::jsonb;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS image_url TEXT;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS payment_enabled BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS review_status TEXT;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS review_version INTEGER NOT NULL DEFAULT 0;
    UPDATE courses c SET review_status = CASE
      WHEN c.status = 'published' OR u.role = 'admin' THEN 'approved' ELSE 'pending' END
      FROM users u WHERE c.tutor_id = u.id AND c.review_status IS NULL;
    ALTER TABLE courses ALTER COLUMN review_status SET DEFAULT 'pending';
    ALTER TABLE courses ALTER COLUMN review_status SET NOT NULL;
    CREATE TABLE IF NOT EXISTS course_documents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      section TEXT NOT NULL CHECK (section IN ('syllabus', 'module', 'material', 'timetable')),
      module_title TEXT,
      filename TEXT NOT NULL,
      content_type TEXT NOT NULL,
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    UPDATE courses c SET publicly_listed = true
      FROM users u WHERE c.tutor_id = u.id AND u.role = 'admin'
        AND c.status = 'published' AND c.publicly_listed = false;
    CREATE TABLE IF NOT EXISTS course_applications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      education_level TEXT NOT NULL,
      motivation TEXT NOT NULL,
      contact_consent BOOLEAN NOT NULL DEFAULT false,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'reviewed', 'accepted', 'declined')),
      email_sent_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS student_id UUID REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS first_name TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS middle_name TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS last_name TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS has_laptop TEXT NOT NULL DEFAULT 'no';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS laptop_ram TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS operating_system TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS gender TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS birth_date DATE;
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS residence TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS identification_number TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS heard_from TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS occupation TEXT NOT NULL DEFAULT '';
    ALTER TABLE course_applications ADD COLUMN IF NOT EXISTS institution_name TEXT NOT NULL DEFAULT '';
    CREATE UNIQUE INDEX IF NOT EXISTS course_applications_course_email_unique_idx ON course_applications(course_id, lower(email));
    CREATE UNIQUE INDEX IF NOT EXISTS course_applications_course_id_number_unique_idx
      ON course_applications(course_id, upper(identification_number)) WHERE identification_number <> '';
    CREATE TABLE IF NOT EXISTS enrollments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_payment', 'completed', 'cancelled')),
      enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (student_id, course_id)
    );
    ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS registration_number TEXT;
    ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS certificate_processed_at TIMESTAMPTZ;
    CREATE UNIQUE INDEX IF NOT EXISTS enrollments_registration_number_unique_idx ON enrollments(registration_number);
    UPDATE enrollments
      SET registration_number = regexp_replace(registration_number, '^([A-Z]{3})([A-Z]{1,2}[0-9]{4}/[0-9]{2})$', '\\1/\\2')
      WHERE registration_number ~ '^[A-Z]{3}[A-Z]{1,2}[0-9]{4}/[0-9]{2}$'
        AND registration_number !~ '^[A-Z]{3}/';
    CREATE TABLE IF NOT EXISTS identity_documents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      enrollment_id UUID NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      content_type TEXT NOT NULL,
      encrypted_data BYTEA NOT NULL,
      nonce BYTEA NOT NULL,
      auth_tag BYTEA NOT NULL,
      processed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS course_live_streams (
      course_id UUID PRIMARY KEY REFERENCES courses(id) ON DELETE CASCADE,
      channel_name TEXT NOT NULL,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS course_live_participants (
      uid BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY CHECK (uid > 0 AND uid < 4294967295),
      channel_name TEXT NOT NULL,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (channel_name, user_id)
    );
    ALTER TABLE course_live_participants ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
    ALTER TABLE course_live_participants ADD COLUMN IF NOT EXISTS share_invited_at TIMESTAMPTZ;
    ALTER TABLE course_live_participants ADD COLUMN IF NOT EXISTS share_accepted BOOLEAN NOT NULL DEFAULT false;
    CREATE TABLE IF NOT EXISTS course_live_attendance (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      schedule_id UUID REFERENCES course_stream_schedule(id) ON DELETE SET NULL,
      channel_name TEXT NOT NULL,
      stream_title TEXT NOT NULL,
      student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      left_at TIMESTAMPTZ,
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (channel_name, student_id)
    );
    ALTER TABLE course_live_attendance ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
    CREATE TABLE IF NOT EXISTS course_certificates (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      enrollment_id UUID NOT NULL UNIQUE REFERENCES enrollments(id) ON DELETE CASCADE,
      certificate_number TEXT NOT NULL UNIQUE,
      issued_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      initiated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS practical_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      location TEXT NOT NULL,
      starts_at TIMESTAMPTZ NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 120 CHECK (duration_minutes > 0),
      audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'groups')),
      groups JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS practical_session_attendance (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID NOT NULL REFERENCES practical_sessions(id) ON DELETE CASCADE,
      student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      group_name TEXT,
      attended BOOLEAN NOT NULL DEFAULT false,
      attended_at TIMESTAMPTZ,
      excuse TEXT NOT NULL DEFAULT '',
      excuse_at TIMESTAMPTZ,
      rescheduled_at TIMESTAMPTZ,
      reschedule_status TEXT NOT NULL DEFAULT 'none'
        CHECK (reschedule_status IN ('none', 'requested', 'approved', 'declined')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (session_id, student_id)
    );
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS auto_record BOOLEAN NOT NULL DEFAULT false;
    CREATE TABLE IF NOT EXISTS course_recordings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
      channel_name TEXT NOT NULL UNIQUE,
      resource_id TEXT,
      sid TEXT,
      object_prefix TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'starting' CHECK (status IN ('starting', 'recording', 'stopping', 'ready', 'failed', 'deleted')),
      files JSONB NOT NULL DEFAULT '[]'::jsonb,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '7 days',
      last_error TEXT
    );
    CREATE TABLE IF NOT EXISTS course_stream_schedule (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      starts_at TIMESTAMPTZ NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes > 0 AND duration_minutes <= 480),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE course_stream_schedule ADD COLUMN IF NOT EXISTS duration_minutes INTEGER NOT NULL DEFAULT 60;
    CREATE TABLE IF NOT EXISTS stream_email_queue (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      schedule_id UUID NOT NULL REFERENCES course_stream_schedule(id) ON DELETE CASCADE,
      student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sent_at TIMESTAMPTZ,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_error TEXT,
      UNIQUE (schedule_id, student_id)
    );
    CREATE TABLE IF NOT EXISTS course_steps (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL CHECK (position > 0),
      estimated_hours NUMERIC(8,2) NOT NULL CHECK (estimated_hours > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS course_step_progress (
      step_id UUID NOT NULL REFERENCES course_steps(id) ON DELETE CASCADE,
      student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (step_id, student_id)
    );
    CREATE TABLE IF NOT EXISTS course_assignments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      due_at TIMESTAMPTZ,
      submission_types JSONB NOT NULL DEFAULT '["document","image","video"]'::jsonb,
      video_max_minutes INTEGER NOT NULL DEFAULT 10 CHECK (video_max_minutes IN (10, 15, 20, 30)),
      document_name TEXT, document_type TEXT, document_data BYTEA,
      video_name TEXT, video_type TEXT, video_data BYTEA,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE course_assignments ADD COLUMN IF NOT EXISTS submission_types JSONB NOT NULL DEFAULT '["document","image","video"]'::jsonb;
    ALTER TABLE course_assignments ADD COLUMN IF NOT EXISTS video_max_minutes INTEGER NOT NULL DEFAULT 10;
    CREATE TABLE IF NOT EXISTS course_assignment_submissions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      assignment_id UUID NOT NULL REFERENCES course_assignments(id) ON DELETE CASCADE,
      student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      submission_text TEXT NOT NULL DEFAULT '',
      filename TEXT NOT NULL, content_type TEXT NOT NULL, data BYTEA NOT NULL,
      submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (assignment_id, student_id)
    );
    CREATE TABLE IF NOT EXISTS course_assignment_submission_files (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      submission_id UUID NOT NULL REFERENCES course_assignment_submissions(id) ON DELETE CASCADE,
      file_kind TEXT NOT NULL CHECK (file_kind IN ('document', 'image', 'video')),
      filename TEXT NOT NULL,
      content_type TEXT NOT NULL,
      data BYTEA NOT NULL,
      duration_seconds INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE course_documents ALTER COLUMN filename DROP NOT NULL;
    ALTER TABLE course_documents ALTER COLUMN content_type DROP NOT NULL;
    ALTER TABLE course_documents ALTER COLUMN data DROP NOT NULL;
    ALTER TABLE course_documents ADD COLUMN IF NOT EXISTS external_url TEXT;
    CREATE TABLE IF NOT EXISTS payments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      course_id UUID REFERENCES courses(id) ON DELETE SET NULL,
      amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
      currency TEXT NOT NULL DEFAULT 'KES',
      method TEXT NOT NULL DEFAULT 'M-Pesa',
      reference TEXT UNIQUE,
      phone TEXT,
      checkout_request_id TEXT UNIQUE,
      merchant_request_id TEXT,
      mpesa_receipt TEXT,
      result_description TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
      paid_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS phone TEXT;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS checkout_request_id TEXT UNIQUE;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS merchant_request_id TEXT;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS mpesa_receipt TEXT;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS result_description TEXT;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS stk_initiating BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS stk_initiated_at TIMESTAMPTZ;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS reconciliation_checkout_request_id TEXT;
    CREATE TABLE IF NOT EXISTS platform_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS course_reviews (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
      review_text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (course_id, student_id)
    );
    CREATE TABLE IF NOT EXISTS mpesa_callback_logs (
      id BIGSERIAL PRIMARY KEY,
      checkout_request_id TEXT,
      result_code INTEGER,
      result_description TEXT NOT NULL DEFAULT '',
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE mpesa_callback_logs ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT false;
    CREATE TABLE IF NOT EXISTS payment_declines (
      id BIGSERIAL PRIMARY KEY,
      payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
      checkout_request_id TEXT NOT NULL UNIQUE,
      result_code INTEGER NOT NULL,
      result_description TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS tutor_payroll (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tutor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pay_month DATE NOT NULL,
      planned_amount NUMERIC(12,2) NOT NULL CHECK (planned_amount >= 0),
      employment_type TEXT NOT NULL DEFAULT 'employed' CHECK (employment_type IN ('employed', 'contract')),
      contract_end_date DATE,
      agreed_salary NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (agreed_salary >= 0),
      pay_day SMALLINT NOT NULL DEFAULT 1 CHECK (pay_day BETWEEN 1 AND 28),
      staff_role TEXT NOT NULL DEFAULT '',
      paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
      status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'approval_pending', 'approved', 'paid')),
      approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
      approved_at TIMESTAMPTZ,
      payment_reference TEXT,
      planned_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      paid_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (tutor_id, pay_month)
    );
    ALTER TABLE tutor_payroll ADD COLUMN IF NOT EXISTS employment_type TEXT NOT NULL DEFAULT 'employed';
    ALTER TABLE tutor_payroll ADD COLUMN IF NOT EXISTS contract_end_date DATE;
    ALTER TABLE tutor_payroll ADD COLUMN IF NOT EXISTS agreed_salary NUMERIC(12,2) NOT NULL DEFAULT 0;
    ALTER TABLE tutor_payroll ADD COLUMN IF NOT EXISTS pay_day SMALLINT NOT NULL DEFAULT 1;
    ALTER TABLE tutor_payroll ADD COLUMN IF NOT EXISTS staff_role TEXT NOT NULL DEFAULT '';
    ALTER TABLE tutor_payroll ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE tutor_payroll ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
    ALTER TABLE tutor_payroll DROP CONSTRAINT IF EXISTS tutor_payroll_status_check;
    ALTER TABLE tutor_payroll ADD CONSTRAINT tutor_payroll_status_check CHECK (status IN ('planned', 'approval_pending', 'approved', 'paid'));
    CREATE TABLE IF NOT EXISTS spending_requests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT NOT NULL,
      purpose TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
      requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'paid')),
      decision_note TEXT NOT NULL DEFAULT '',
      payment_reference TEXT,
      requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      approved_at TIMESTAMPTZ,
      paid_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS payment_retry_reviews (
      id BIGSERIAL PRIMARY KEY,
      payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
      reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
      reviewer_role TEXT NOT NULL,
      reason TEXT NOT NULL,
      checkout_request_id TEXT,
      reconciliation_checkout_request_id TEXT,
      previous_status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    INSERT INTO payment_declines (payment_id, checkout_request_id, result_code, result_description, created_at)
    SELECT DISTINCT ON (l.checkout_request_id) p.id, l.checkout_request_id, l.result_code, l.result_description, l.created_at
    FROM mpesa_callback_logs l JOIN payments p ON p.checkout_request_id = l.checkout_request_id
    WHERE l.result_code NOT IN (0, 4999) AND p.status = 'failed'
    ORDER BY l.checkout_request_id, l.created_at
    ON CONFLICT (checkout_request_id) DO NOTHING;
    DELETE FROM payment_declines WHERE result_code = 4999;
    CREATE TABLE IF NOT EXISTS system_logs (
      id BIGSERIAL PRIMARY KEY,
      level TEXT NOT NULL,
      message TEXT NOT NULL,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'enrollments'::regclass
          AND conname = 'enrollments_status_check'
          AND pg_get_constraintdef(oid) NOT LIKE '%pending_payment%'
      ) THEN
        ALTER TABLE enrollments DROP CONSTRAINT enrollments_status_check;
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'enrollments'::regclass AND conname = 'enrollments_status_check'
      ) THEN
        ALTER TABLE enrollments ADD CONSTRAINT enrollments_status_check
          CHECK (status IN ('active', 'pending_payment', 'completed', 'cancelled'));
      END IF;
    END $$;
    CREATE INDEX IF NOT EXISTS courses_status_created_idx ON courses(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS login_otps_user_created_idx ON login_otps(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS courses_tutor_idx ON courses(tutor_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS applications_created_idx ON course_applications(created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS applications_course_email_unique_idx
      ON course_applications(course_id, email);
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM course_applications GROUP BY lower(email) HAVING count(*) > 1) THEN
        CREATE UNIQUE INDEX IF NOT EXISTS applications_email_unique_idx ON course_applications(lower(email));
      END IF;
    END $$;
    CREATE INDEX IF NOT EXISTS enrollments_student_idx ON enrollments(student_id, enrolled_at DESC);
    CREATE INDEX IF NOT EXISTS payments_status_created_idx ON payments(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS payments_checkout_request_idx ON payments(checkout_request_id);
    CREATE INDEX IF NOT EXISTS system_logs_created_idx ON system_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS system_logs_user_created_idx
      ON system_logs ((metadata->>'userId'), created_at DESC);
    CREATE INDEX IF NOT EXISTS courses_public_listing_idx
      ON courses(created_at DESC)
      WHERE status = 'published' AND publicly_listed = true AND review_status = 'approved';
    CREATE INDEX IF NOT EXISTS course_reviews_approved_created_idx
      ON course_reviews(created_at DESC) WHERE status = 'approved';
    CREATE INDEX IF NOT EXISTS enrollments_course_student_status_idx
      ON enrollments(course_id, student_id, status);
    CREATE INDEX IF NOT EXISTS users_role_active_idx
      ON users(role, is_active);
  `);
}

module.exports = { pool, query, initializeDatabase };