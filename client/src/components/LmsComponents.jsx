import React, { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle, Clock, Users, TrendingUp } from 'lucide-react';

export function ClassManagementDashboard({ userRole, userId }) {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchClasses();
  }, []);

  const fetchClasses = async () => {
    try {
      setLoading(true);
      const endpoint = userRole === 'student' 
        ? `/api/student/lms/classes`
        : `/api/tutor/lms/classes`;
      
      const response = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      if (!response.ok) throw new Error('Failed to fetch classes');
      const data = await response.json();
      setClasses(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div className="dashboard-loading">Loading classes...</div>;
  if (error) return <div className="dashboard-error">Error: {error}</div>;

  return (
    <div className="class-management-dashboard">
      <div className="dashboard-header">
        <h1>Classes Dashboard</h1>
        <p>Manage and track your classes</p>
      </div>

      {classes.length === 0 ? (
        <div className="empty-state">
          <p>No classes found. {userRole === 'tutor' && 'Create your first class to get started!'}</p>
        </div>
      ) : (
        <div className="classes-grid">
          {classes.map(cls => (
            <ClassCard key={cls.id} classData={cls} userRole={userRole} />
          ))}
        </div>
      )}
    </div>
  );
}

function ClassCard({ classData, userRole }) {
  const [expanded, setExpanded] = useState(false);
  const [analytics, setAnalytics] = useState(null);

  const fetchAnalytics = async () => {
    try {
      const response = await fetch(
        `/api/tutor/lms/classes/${classData.id}/analytics`,
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      if (response.ok) {
        const data = await response.json();
        setAnalytics(data);
      }
    } catch (err) {
      console.error('Failed to fetch analytics:', err);
    }
  };

  const toggleExpanded = () => {
    if (!expanded && userRole === 'tutor') {
      fetchAnalytics();
    }
    setExpanded(!expanded);
  };

  return (
    <div className="class-card">
      <div className="class-header">
        <div>
          <h3>{classData.title}</h3>
          <p className="class-info">
            {classData.class_date} | {classData.start_time}
          </p>
        </div>
        <span className="delivery-badge">{classData.delivery_mode}</span>
      </div>

      <div className="class-description">
        {classData.description}
      </div>

      {userRole === 'tutor' && (
        <div className="class-actions">
          <button onClick={toggleExpanded} className="btn-secondary">
            {expanded ? 'Collapse' : 'View Details'}
          </button>
        </div>
      )}

      {expanded && analytics && (
        <div className="class-analytics">
          <div className="analytics-row">
            <div className="stat">
              <Users size={20} />
              <div>
                <p>Students Present</p>
                <strong>{analytics.students_present || 0}</strong>
              </div>
            </div>
            <div className="stat">
              <TrendingUp size={20} />
              <div>
                <p>Class Average</p>
                <strong>{(analytics.class_average_grade || 0).toFixed(2)}%</strong>
              </div>
            </div>
            {analytics.at_risk_count > 0 && (
              <div className="stat alert">
                <AlertCircle size={20} />
                <div>
                  <p>At Risk Students</p>
                  <strong>{analytics.at_risk_count}</strong>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function AttendanceTracker({ classId, userRole, userId }) {
  const [attendance, setAttendance] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchAttendance();
  }, [classId]);

  const fetchAttendance = async () => {
    try {
      setLoading(true);
      const endpoint = userRole === 'student'
        ? `/api/student/lms/attendance?classId=${classId}`
        : `/api/tutor/lms/classes/${classId}/attendance`;
      
      const response = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      if (response.ok) {
        const data = await response.json();
        setAttendance(data);
      }
    } catch (err) {
      console.error('Failed to fetch attendance:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div>Loading attendance...</div>;

  return (
    <div className="attendance-tracker">
      <h2>Attendance Record</h2>
      
      {attendance.length === 0 ? (
        <p>No attendance records yet.</p>
      ) : (
        <table className="attendance-table">
          <thead>
            <tr>
              <th>Name/Date</th>
              <th>Check-in Time</th>
              <th>Method</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {attendance.map(record => (
              <tr key={record.id}>
                <td>{record.full_name || record.class_title}</td>
                <td>{new Date(record.check_in_time).toLocaleString()}</td>
                <td>{record.check_in_method}</td>
                <td>
                  <span className={`status-badge ${record.status}`}>
                    {record.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function AssignmentCenter({ classId, userRole, userId }) {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAssignments();
  }, [classId]);

  const fetchAssignments = async () => {
    try {
      setLoading(true);
      const endpoint = userRole === 'student'
        ? `/api/student/lms/assignments?classId=${classId}`
        : `/api/tutor/lms/classes/${classId}/assignments`;
      
      const response = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      if (response.ok) {
        const data = await response.json();
        setAssignments(data);
      }
    } catch (err) {
      console.error('Failed to fetch assignments:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div>Loading assignments...</div>;

  return (
    <div className="assignment-center">
      <div className="assignments-header">
        <h2>Assignments</h2>
        {userRole === 'tutor' && (
          <button className="btn-primary">+ Create Assignment</button>
        )}
      </div>

      {assignments.length === 0 ? (
        <p>No assignments yet.</p>
      ) : (
        <div className="assignments-list">
          {assignments.map(assignment => (
            <AssignmentCard 
              key={assignment.id} 
              assignment={assignment} 
              userRole={userRole}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function AssignmentCard({ assignment, userRole }) {
  const dueDate = new Date(assignment.due_date);
  const isOverdue = dueDate < new Date();

  return (
    <div className="assignment-card">
      <div className="assignment-header">
        <h3>{assignment.title}</h3>
        <span className={`due-badge ${isOverdue ? 'overdue' : ''}`}>
          {dueDate.toLocaleDateString()}
        </span>
      </div>

      <p className="assignment-description">{assignment.description}</p>

      {userRole === 'tutor' && (
        <div className="assignment-stats">
          <div>
            <span className="stat-label">Submissions:</span>
            <strong>{assignment.submitted_count || 0}/{assignment.total_submissions || 0}</strong>
          </div>
        </div>
      )}

      {userRole === 'student' && (
        <button className="btn-secondary">
          {isOverdue ? 'Late Submission' : 'Submit Work'}
        </button>
      )}
    </div>
  );
}

export function StudentAnalyticsDashboard({ classId, userId }) {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAnalytics();
  }, [classId]);

  const fetchAnalytics = async () => {
    try {
      setLoading(true);
      const response = await fetch(
        `/api/student/lms/analytics?classId=${classId}`,
        { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
      );
      
      if (response.ok) {
        const data = await response.json();
        setAnalytics(data);
      }
    } catch (err) {
      console.error('Failed to fetch analytics:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div>Loading your analytics...</div>;
  if (!analytics) return <div>No analytics available.</div>;

  return (
    <div className="analytics-dashboard">
      <h2>Your Performance</h2>
      
      <div className="analytics-grid">
        <div className="metric-card">
          <Clock size={24} />
          <div>
            <p>Attendance</p>
            <strong>{analytics.attendance_percentage?.toFixed(1) || 0}%</strong>
          </div>
        </div>

        <div className="metric-card">
          <CheckCircle size={24} />
          <div>
            <p>Submissions</p>
            <strong>{analytics.submitted_assignments || 0}/{analytics.total_assignments || 0}</strong>
          </div>
        </div>

        <div className="metric-card">
          <TrendingUp size={24} />
          <div>
            <p>Average Grade</p>
            <strong>{(analytics.average_grade || 0).toFixed(2)}%</strong>
          </div>
        </div>

        {analytics.is_at_risk && (
          <div className="metric-card alert">
            <AlertCircle size={24} />
            <div>
              <p>Status: At Risk</p>
              <strong>Needs Support</strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ClassManagementDashboard;
