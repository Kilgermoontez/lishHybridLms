# 🚀 Hybrid LMS - Quick Start Guide

## ⚡ 5-Minute Setup

### Step 1: Verify Dependencies
```bash
# Check Node.js version
node -v  # Should be v18+

# Check PostgreSQL is running
psql --version
```

### Step 2: Setup Environment
```bash
# Navigate to server directory
cd server

# Update .env with your database credentials
# DB_HOST=localhost
# DB_PORT=5432
# DB_NAME=hybrid_lms
# DB_USER=postgres
# DB_PASSWORD=your_password
```

### Step 3: Initialize Database
```bash
# Run the LMS table initialization
node scripts/initializeLmsTables.js

# Expected output:
# ✅ LMS tables initialized successfully
```

### Step 4: Start Backend
```bash
# Terminal 1
npm run dev

# Server output:
# Lishai Labs API running on http://localhost:5001
# ✓ Database initialized successfully
```

### Step 5: Start Frontend
```bash
# Terminal 2
cd client
npm run dev

# Frontend output:
# Local: http://localhost:5173
```

### Step 6: Access the Application
```
Open browser: http://localhost:5173
Login as Tutor or Student
Start creating classes and assignments!
```

---

## 🎯 Key Routes to Test

### Admin
- Dashboard: `/admin/dashboard`
- Activity Logs: `/admin/activity-logs`
- System Stats: `/admin/system-stats`

### Tutor
- My Classes: `/tutor/classes`
- Create Class: `/tutor/classes/new`
- Class Details: `/tutor/classes/1`
- Assignments: `/tutor/classes/1/assignments`
- Attendance: `/tutor/classes/1/attendance`
- Analytics: `/tutor/classes/1/analytics`

### Student
- My Classes: `/student/classes`
- Class Details: `/student/classes/1`
- Check In: `/student/check-in`
- Assignments: `/student/assignments`
- Grades: `/student/grades`
- Analytics: `/student/analytics`

---

## 💡 Quick Workflows

### Create a Class (Tutor)
1. Login as Tutor
2. Navigate to "My Classes"
3. Click "Create Class"
4. Fill in:
   - Title: "Advanced JavaScript"
   - Date: 2024-12-01
   - Time: 09:00-11:00
   - Delivery Mode: "hybrid"
5. Click "Create"

### Create Assignment
1. Open Class
2. Click "Assignments"
3. Click "Create Assignment"
4. Fill in:
   - Title: "Quiz 1"
   - Due Date: 2024-12-05
   - Total Points: 100
   - Rubric (optional)
5. Click "Create"

### Student Check-In
1. Login as Student
2. Click "Check In"
3. Choose method:
   - **QR Code:** Scan QR code (ask tutor)
   - **Location:** Allow location access
   - **Remote:** Click if joining live stream
4. See confirmation

### Grade Assignment
1. Open Assignment
2. Click "Submissions"
3. Select student submission
4. Enter points and feedback
5. Click "Grade"
6. Grade instantly visible to student

---

## 🔍 Feature Overview

### ✅ Implemented Features

#### Attendance Tracking
- Real-time check-in with QR codes
- GPS geofence verification (500m radius)
- Remote student tracking
- Attendance dashboard

#### Assignment Management
- Create assignments with rubrics
- Student submission workflow
- Late submission handling
- Plagiarism score tracking

#### Grading
- Point-based grading
- Automatic percentage calculation
- Letter grade assignment
- Detailed feedback

#### Analytics
- Attendance percentages
- Grade averages
- Submission rates
- At-risk student alerts
- Engagement scores

#### Activity Logging
- System audit trail
- User activity tracking
- Complete action history
- Admin oversight

#### Certificates
- Digital certificate generation
- Verification codes
- QR verification
- Completion tracking

---

## 🔐 Default Test Credentials

### Admin
- Email: admin@example.com
- Password: Admin@123456

### Tutor
- Email: tutor@example.com
- Password: Tutor@123456

### Student
- Email: student@example.com
- Password: Student@123456

> **Note:** Create these users via admin panel first

---

## 📊 Database Tables Created

```sql
-- Attendance & Check-In
attendance_records (check-ins)
qr_codes (rotating codes)

-- Classes
classes (course sessions)
live_sessions (streaming)
session_recordings (recordings)

-- Assignments & Submissions
assignments
submissions
grades

-- Analytics & Tracking
student_analytics
activity_logs

-- Certificates
certificates
```

---

## 🌐 API Base URL
```
http://localhost:5001/api
```

### Role-Based Endpoints
```
/admin/lms/*        - Admin features
/tutor/lms/*        - Tutor features
/student/lms/*      - Student features
/accountant/lms/*   - Accountant features
```

---

## 🛠️ Troubleshooting

### "Cannot connect to database"
```
✓ Check PostgreSQL is running
✓ Verify database name in .env
✓ Check username/password
✓ Ensure database exists
```

### "Port 5001 already in use"
```bash
# Find process using port
netstat -ano | findstr :5001

# Kill process (Windows)
taskkill /PID <PID> /F

# Or use different port
PORT=5002 npm run dev
```

### "Frontend cannot fetch API"
```
✓ Check CORS_ORIGIN in .env
✓ Verify backend is running
✓ Check network tab in DevTools
✓ Ensure token is included in headers
```

### "Check-In shows wrong location"
```
✓ Update campus coordinates in DigitalCheckIn.jsx (line ~40)
✓ Currently set to: 1.2921, 36.8219 (Nairobi)
✓ Increase geofence_radius if needed (default 500m)
```

---

## 📱 Mobile Responsive

All components are fully responsive:
- ✅ Attendance tracking
- ✅ Check-in system
- ✅ Assignment center
- ✅ Analytics dashboard
- ✅ Activity logs

Test on mobile: Use Chrome DevTools (F12) → Toggle Device Toolbar

---

## 🎓 Use Cases

### High School
- Track daily attendance
- Manage homework assignments
- Monitor student progress
- Generate end-of-term reports

### University
- Hybrid lecture tracking
- Lab attendance
- Project submissions
- Grade analytics

### Online Training
- Remote participant tracking
- Assignment workflow
- Completion certificates
- Participant analytics

---

## 📈 Next Steps

1. ✅ System setup (5 min)
2. ✅ Create test classes (5 min)
3. ✅ Test check-in (5 min)
4. ✅ Create assignment (5 min)
5. ✅ Grade submission (5 min)
6. ⏳ Configure email notifications
7. ⏳ Setup video recording
8. ⏳ Deploy to production

---

## 💬 Support & Questions

For issues:
1. Check logs in `/server/logs`
2. Review error messages in browser console
3. Check database connection
4. Verify authentication tokens

---

## 📚 Documentation Files

- `HYBRID_LMS_IMPLEMENTATION.md` - Full feature documentation
- `IMPLEMENTATION_SUMMARY.md` - Comprehensive overview
- `HYBRID_LMS_IMPLEMENTATION_PLAN.md` - Development plan
- API responses in backend route handlers

---

**Version:** 1.0 Beta  
**Last Updated:** November 25, 2026  
**Status:** Ready for Testing

🎉 **Happy Learning!**
