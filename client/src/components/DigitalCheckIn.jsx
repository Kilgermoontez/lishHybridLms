import React, { useState, useEffect } from 'react';
import { MapPin, QrCode, AlertCircle, CheckCircle, Clock } from 'lucide-react';

export function DigitalCheckInSystem({ classId, studentId, userRole }) {
  const [checkInStatus, setCheckInStatus] = useState(null);
  const [distance, setDistance] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [qrCode, setQrCode] = useState(null);
  const [geofenceRadius] = useState(500); // meters
  const [userLocation, setUserLocation] = useState(null);

  // Get user's current location
  useEffect(() => {
    if (userRole === 'student' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          });
        },
        (err) => setError('Location access denied. Manual check-in available.')
      );
    }
  }, [userRole]);

  // Calculate distance between two coordinates (Haversine formula)
  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371000; // Earth's radius in meters
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  // Perform check-in
  const handleCheckIn = async (method = 'location') => {
    try {
      setLoading(true);
      setError(null);

      let checkInData = {
        classId,
        method: method === 'qr' ? 'qr' : 'location',
        isRemote: userRole === 'student' && !userLocation
      };

      // For in-person: verify geofence
      if (userLocation && method === 'location') {
        // In real scenario, would fetch campus coordinates from class data
        const campusLat = 1.2921; // Example: Nairobi coordinates
        const campusLon = 36.8219;
        
        const dist = calculateDistance(
          userLocation.latitude, userLocation.longitude,
          campusLat, campusLon
        );
        
        setDistance(dist);

        if (dist > geofenceRadius) {
          setError(`You are ${Math.round(dist)}m away from campus. Required: ${geofenceRadius}m`);
          setLoading(false);
          return;
        }

        checkInData = {
          ...checkInData,
          latitude: userLocation.latitude,
          longitude: userLocation.longitude,
          distance: dist
        };
      }

      // Send check-in to backend
      const response = await fetch('/api/student/lms/check-in', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(checkInData)
      });

      if (!response.ok) throw new Error('Check-in failed');

      const data = await response.json();
      setCheckInStatus({
        success: true,
        time: new Date().toLocaleTimeString(),
        method: method === 'qr' ? 'QR Code' : 'Location Verified',
        message: `Checked in successfully at ${new Date().toLocaleTimeString()}`
      });

    } catch (err) {
      setError(err.message || 'Failed to check in');
    } finally {
      setLoading(false);
    }
  };

  // Generate QR code on demand (would be generated server-side in production)
  const generateQRCode = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/tutor/lms/classes/${classId}/qr-code`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });

      if (response.ok) {
        const data = await response.json();
        setQrCode(data.qrCodeUrl);
      }
    } catch (err) {
      setError('Failed to generate QR code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="digital-checkin-system">
      <div className="checkin-header">
        <h2>Class Check-In</h2>
        <p>Mark your attendance for this session</p>
      </div>

      {/* Status Message */}
      {checkInStatus && (
        <div className="status-message success">
          <CheckCircle size={24} />
          <div>
            <strong>Checked In Successfully</strong>
            <p>{checkInStatus.message}</p>
          </div>
        </div>
      )}

      {error && (
        <div className="status-message error">
          <AlertCircle size={24} />
          <div>
            <strong>Check-In Failed</strong>
            <p>{error}</p>
          </div>
        </div>
      )}

      <div className="checkin-methods">
        {/* Location-Based Check-In */}
        <div className="checkin-method">
          <div className="method-icon location">
            <MapPin size={32} />
          </div>
          <div className="method-content">
            <h3>Location Verification</h3>
            <p className="method-desc">In-person attendance verification</p>
            
            {userLocation && (
              <div className="location-info">
                <div className="location-stat">
                  <span className="label">Your Location:</span>
                  <span className="value">
                    {userLocation.latitude.toFixed(4)}, {userLocation.longitude.toFixed(4)}
                  </span>
                </div>
                
                {distance !== null && (
                  <div className="location-stat">
                    <span className="label">Distance from Campus:</span>
                    <span className={`value ${distance > geofenceRadius ? 'alert' : 'ok'}`}>
                      {Math.round(distance)}m / {geofenceRadius}m
                    </span>
                  </div>
                )}
              </div>
            )}

            <button
              onClick={() => handleCheckIn('location')}
              disabled={loading || !userLocation}
              className={`btn-checkin ${loading ? 'loading' : ''}`}
            >
              {loading ? 'Verifying Location...' : 'Check In by Location'}
            </button>
          </div>
        </div>

        {/* QR Code Check-In */}
        <div className="checkin-method">
          <div className="method-icon qr">
            <QrCode size={32} />
          </div>
          <div className="method-content">
            <h3>QR Code Scan</h3>
            <p className="method-desc">Scan the class QR code (rotates every 10 seconds)</p>
            
            {qrCode && (
              <div className="qr-display">
                <img src={qrCode} alt="Class QR Code" className="qr-image" />
                <p className="qr-note">🔄 Refreshes automatically for security</p>
              </div>
            )}

            <button
              onClick={generateQRCode}
              disabled={loading}
              className={`btn-checkin ${loading ? 'loading' : ''}`}
            >
              {loading ? 'Generating...' : 'Get QR Code'}
            </button>
          </div>
        </div>

        {/* Remote Check-In */}
        <div className="checkin-method">
          <div className="method-icon remote">
            <Clock size={32} />
          </div>
          <div className="method-content">
            <h3>Live Stream Join</h3>
            <p className="method-desc">Automatic check-in via live session duration</p>
            
            <div className="remote-info">
              <p>✓ Automatically tracked by joining the live stream</p>
              <p>✓ Attendance based on session duration</p>
              <p>✓ No action required</p>
            </div>

            <button
              onClick={() => handleCheckIn('remote')}
              disabled={loading}
              className={`btn-checkin remote ${loading ? 'loading' : ''}`}
            >
              {loading ? 'Registering...' : 'Register as Remote Participant'}
            </button>
          </div>
        </div>
      </div>

      {/* Attendance Statistics */}
      <div className="attendance-stats">
        <h3>Class Attendance</h3>
        <div className="stats-grid">
          <div className="stat-card">
            <span className="stat-label">Present Today</span>
            <span className="stat-value">24/30</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Your Attendance Rate</span>
            <span className="stat-value">92%</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Sessions Attended</span>
            <span className="stat-value">12/13</span>
          </div>
        </div>
      </div>

      {/* Late Submission Note */}
      {checkInStatus && distance && distance > geofenceRadius && (
        <div className="note-box">
          <AlertCircle size={18} />
          <p><strong>Note:</strong> You were checked in as remote due to your distance from campus.</p>
        </div>
      )}
    </div>
  );
}

// Tutor Check-In Monitoring Component
export function TutorCheckInMonitor({ classId }) {
  const [attendanceList, setAttendanceList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);

  useEffect(() => {
    fetchAttendance();
    
    if (autoRefresh) {
      const interval = setInterval(fetchAttendance, 5000); // Refresh every 5 seconds
      return () => clearInterval(interval);
    }
  }, [classId, autoRefresh]);

  const fetchAttendance = async () => {
    try {
      const response = await fetch(
        `/api/tutor/lms/classes/${classId}/attendance`,
        { headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` } }
      );

      if (response.ok) {
        const data = await response.json();
        setAttendanceList(data);
      }
    } catch (err) {
      console.error('Failed to fetch attendance:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <div>Loading attendance data...</div>;

  const presentCount = attendanceList.filter(r => r.status === 'present').length;
  const remoteCount = attendanceList.filter(r => r.is_remote).length;
  const lateCount = attendanceList.filter(r => r.status === 'late').length;

  return (
    <div className="tutor-checkin-monitor">
      <div className="monitor-header">
        <h2>Live Attendance Monitor</h2>
        <label className="auto-refresh">
          <input 
            type="checkbox" 
            checked={autoRefresh}
            onChange={(e) => setAutoRefresh(e.target.checked)}
          />
          Auto-refresh (5s)
        </label>
      </div>

      <div className="attendance-summary">
        <div className="summary-card">
          <span className="summary-label">Present</span>
          <span className="summary-number">{presentCount}</span>
        </div>
        <div className="summary-card remote">
          <span className="summary-label">Remote</span>
          <span className="summary-number">{remoteCount}</span>
        </div>
        <div className="summary-card late">
          <span className="summary-label">Late</span>
          <span className="summary-number">{lateCount}</span>
        </div>
      </div>

      <table className="attendance-monitor-table">
        <thead>
          <tr>
            <th>Student Name</th>
            <th>Check-In Time</th>
            <th>Method</th>
            <th>Distance</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {attendanceList.map(record => (
            <tr key={record.id} className={`status-${record.status}`}>
              <td>{record.full_name}</td>
              <td>{new Date(record.check_in_time).toLocaleTimeString()}</td>
              <td>
                <span className={`method-badge ${record.check_in_method}`}>
                  {record.is_remote ? '🌐 Remote' : '📍 On-campus'}
                </span>
              </td>
              <td>{record.distance_from_campus ? `${Math.round(record.distance_from_campus)}m` : 'Remote'}</td>
              <td>
                <span className={`status-badge ${record.status}`}>
                  {record.status.toUpperCase()}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default DigitalCheckInSystem;
