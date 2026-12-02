# Agora RTC Configuration Guide

## Course live classrooms

The current course dashboards provide a live classroom for each course: its tutor
can start or end the stream, and students with an active or completed enrollment
can watch. Students do not publish audio or video. This flow does not record
streams. A tutor must end the stream when finished; if the browser or server
closes unexpectedly, reopen the classroom and end it.

1. Set `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE` in `server/.env`. Use a valid
   Agora project with token authentication enabled. Keep the certificate private.
2. Restart the backend so it loads the credentials and creates the
   `course_live_streams` table. Restart the frontend if necessary.
3. Open **Live classroom** on the tutor's course, allow camera and microphone
   access, and start the stream. An enrolled student can open **Live classroom**
   in My learning and join.

Use localhost or HTTPS for camera and microphone access. Ask Agora support to
enable hosting-in authentication for the project to enforce subscriber-only
publishing privileges; without it Agora may allow subscriber tokens to publish.
Ending a stream stops token renewal and the classroom disconnects viewers after
the next status check; previously issued tokens may remain usable until expiry.
Avoid sharing tokens or the channel name.

The older class-based streaming, cloud recording, moderation and statistics
examples below are incomplete placeholders, not the course classroom
implementation. The old arbitrary-channel token endpoint is disabled.

## Overview

The Hybrid LMS now supports live streaming using **Agora RTC** (Real-Time Communication) platform. This guide explains how to configure and use the Agora integration.

## Prerequisites

1. **Agora Account**: Sign up at https://www.agora.io
2. **Agora Project**: Create a new project in Agora Console
3. **Credentials**: Obtain your App ID and App Certificate

## Setup Instructions

### Step 1: Get Agora Credentials

1. Visit [Agora Console](https://console.agora.io)
2. Sign in with your Agora account
3. Create a new project (or use existing)
4. Copy your **App ID** and **App Certificate**

### Step 2: Update Environment Variables

Add these variables to your `.env` file:

```env
# Agora Configuration
AGORA_APP_ID=your_app_id_here
AGORA_APP_CERTIFICATE=your_app_certificate_here
AGORA_REST_API_KEY=your_rest_api_key_here
AGORA_CUSTOMER_KEY=your_customer_key_here
AGORA_CUSTOMER_SECRET=your_customer_secret_here
```

### Step 3: Install Dependencies

```bash
cd server
npm install agora-access-token agora-rtc-sdk
```

### Step 4: Restart Server

```bash
npm run dev
```

## API Endpoints

### 1. Generate RTC Token

**Endpoint**: `GET /api/streaming/token`

**Purpose**: Get a token to join a live stream channel

**Query Parameters**:
- `channelName` (required): Class ID or unique channel identifier
- `role` (required): Either `publisher` (for tutors) or `subscriber` (for students)

**Example Request**:
```bash
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/token?channelName=class-101&role=subscriber"
```

**Response**:
```json
{
  "token": "006...",
  "appId": "your_app_id",
  "channelName": "class-101",
  "userId": 123,
  "role": "subscriber",
  "timestamp": "2026-11-25T15:00:00Z",
  "expiresIn": 3600
}
```

### 2. Generate RTM Token

**Endpoint**: `GET /api/streaming/rtm-token`

**Purpose**: Get a token for real-time messaging in the stream

**Example Request**:
```bash
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/rtm-token"
```

**Response**:
```json
{
  "token": "006...",
  "userId": 123,
  "timestamp": "2026-11-25T15:00:00Z",
  "expiresIn": 3600
}
```

### 3. Start Live Session

**Endpoint**: `POST /api/streaming/session/start`

**Purpose**: Start a new live streaming session

**Required Role**: Tutor only

**Request Body**:
```json
{
  "classId": "101",
  "channelName": "class-101-session-1",
  "recordingEnabled": true,
  "quality": "720p"
}
```

**Quality Options**:
- `1080p`: Full HD (1920x1080, 30fps, 2500 kbps)
- `720p`: HD (1280x720, 30fps, 1500 kbps) - Recommended
- `480p`: SD (640x480, 30fps, 800 kbps)
- `360p`: Low (640x360, 15fps, 400 kbps)

**Example Request**:
```bash
curl -X POST -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "classId": "101",
    "channelName": "class-101-session-1",
    "recordingEnabled": true,
    "quality": "720p"
  }' \
  "http://localhost:5001/api/streaming/session/start"
```

**Response**:
```json
{
  "message": "Live session started successfully",
  "sessionId": "session-uuid",
  "classId": "101",
  "channelName": "class-101-session-1",
  "quality": "720p",
  "recordingEnabled": true,
  "startTime": "2026-11-25T15:00:00Z",
  "status": "active"
}
```

### 4. End Live Session

**Endpoint**: `POST /api/streaming/session/:sessionId/end`

**Purpose**: End an active live streaming session

**Required Role**: Tutor only

**Example Request**:
```bash
curl -X POST -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/session/session-uuid/end"
```

**Response**:
```json
{
  "message": "Live session ended successfully",
  "sessionId": "session-uuid",
  "endTime": "2026-11-25T15:30:00Z",
  "status": "ended"
}
```

### 5. Get Session Details

**Endpoint**: `GET /api/streaming/session/:sessionId`

**Purpose**: Get details and statistics for a live session

**Example Request**:
```bash
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/session/session-uuid"
```

**Response**:
```json
{
  "sessionId": "session-uuid",
  "classId": "101",
  "channelName": "class-101-session-1",
  "tutorId": 42,
  "quality": "720p",
  "recordingEnabled": true,
  "status": "active",
  "startTime": "2026-11-25T15:00:00Z",
  "endTime": null,
  "statistics": {
    "viewer_count": 25,
    "active_speakers": 2,
    "cpu_usage": 35,
    "memory_usage": 45,
    "network_quality": "excellent"
  }
}
```

### 6. Mute User

**Endpoint**: `POST /api/streaming/mute/:channelName/:uid`

**Purpose**: Mute a specific user's audio (tutor only)

**Required Role**: Tutor only

**Example Request**:
```bash
curl -X POST -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/mute/class-101-session-1/123"
```

**Response**:
```json
{
  "channel_name": "class-101-session-1",
  "uid": 123,
  "muted": true,
  "timestamp": "2026-11-25T15:05:00Z",
  "action": "muted"
}
```

### 7. Unmute User

**Endpoint**: `POST /api/streaming/unmute/:channelName/:uid`

**Purpose**: Unmute a user's audio

**Example Request**:
```bash
curl -X POST -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/unmute/class-101-session-1/123"
```

### 8. Kick User

**Endpoint**: `POST /api/streaming/kick/:channelName/:uid`

**Purpose**: Remove a user from the stream

**Required Role**: Tutor only

**Example Request**:
```bash
curl -X POST -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/kick/class-101-session-1/123"
```

### 9. Get Session Recordings

**Endpoint**: `GET /api/streaming/recordings/:classId`

**Purpose**: Get all recordings for a class

**Example Request**:
```bash
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/recordings/101"
```

**Response**:
```json
{
  "classId": "101",
  "recordings": [
    {
      "recording_id": "rec-uuid-1",
      "channel_name": "class-101-session-1",
      "start_time": "2026-11-25T15:00:00Z",
      "end_time": "2026-11-25T16:00:00Z",
      "file_path": "recordings/class-101/rec-uuid-1.mp4",
      "file_size": 1536000000,
      "duration_seconds": 3600,
      "status": "completed"
    }
  ],
  "count": 1
}
```

### 10. Calculate Bandwidth Requirements

**Endpoint**: `GET /api/streaming/bandwidth`

**Purpose**: Calculate estimated bandwidth needed for a stream

**Query Parameters**:
- `participants` (optional): Number of participants (default: 50)
- `quality` (optional): Video quality (default: '720p')

**Example Request**:
```bash
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/bandwidth?participants=100&quality=720p"
```

**Response**:
```json
{
  "participants": 100,
  "quality": "720p",
  "bandwidth": {
    "video_bitrate_kbps": 1500,
    "audio_bitrate_kbps": 128,
    "total_per_user_kbps": 1628,
    "estimated_total_kbps": 162800,
    "recommended_bandwidth_mbps": 163
  }
}
```

### 11. Get Optimal Region

**Endpoint**: `GET /api/streaming/region`

**Purpose**: Get the optimal Agora server region for a user

**Query Parameters**:
- `region` (optional): User's region code (US, EU, CN, INDIA, JP, SG, AU)

**Example Request**:
```bash
curl -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  "http://localhost:5001/api/streaming/region?region=EU"
```

**Response**:
```json
{
  "userRegion": "EU",
  "optimalRegion": "eu",
  "timestamp": "2026-11-25T15:00:00Z"
}
```

### 12. Health Check

**Endpoint**: `GET /api/streaming/health`

**Purpose**: Check if Agora service is configured and healthy

**Example Request**:
```bash
curl "http://localhost:5001/api/streaming/health"
```

**Response**:
```json
{
  "status": "healthy",
  "configured": true,
  "requirements": {
    "appId": true,
    "appCertificate": true
  },
  "timestamp": "2026-11-25T15:00:00Z"
}
```

## Frontend Implementation

### Integration with React

```javascript
import { useEffect, useRef, useState } from 'react';
import AgoraRTC from 'agora-rtc-sdk-ng';

function LiveStream({ sessionId, role }) {
  const containerRef = useRef(null);
  const [users, setUsers] = useState([]);
  const [token, setToken] = useState(null);
  const [rtcEngine] = useState(() => AgoraRTC.createClient({ mode: 'live', codec: 'h264' }));

  useEffect(() => {
    // Get token from backend
    const fetchToken = async () => {
      const response = await fetch(
        `/api/streaming/token?channelName=${sessionId}&role=${role}`,
        {
          headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
        }
      );
      const data = await response.json();
      setToken(data.token);
    };

    fetchToken();
  }, [sessionId, role]);

  useEffect(() => {
    if (!token) return;

    const setupClient = async () => {
      rtcEngine.on('user-published', async (user, mediaType) => {
        await rtcEngine.subscribe(user, mediaType);
        setUsers(prevUsers => [...prevUsers, user]);
      });

      rtcEngine.on('user-unpublished', (user) => {
        setUsers(prevUsers => prevUsers.filter(u => u.uid !== user.uid));
      });

      await rtcEngine.join(
        process.env.REACT_APP_AGORA_APP_ID,
        sessionId,
        token,
        null
      );

      if (role === 'publisher') {
        const localTracks = await AgoraRTC.createMicrophoneAndCameraTracks();
        await rtcEngine.publish(localTracks);
        setUsers(prevUsers => [...prevUsers, ...localTracks]);
      }
    };

    setupClient();

    return () => {
      rtcEngine.leave();
    };
  }, [token, rtcEngine, sessionId, role]);

  return <div ref={containerRef} style={{ width: '100%', height: '600px' }} />;
}
```

## Troubleshooting

### Common Issues

1. **"Agora service not configured"**
   - Check `.env` file has `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE`
   - Restart server after updating `.env`

2. **"Failed to generate token"**
   - Verify App ID and App Certificate are correct
   - Check Agora Console that credentials are still valid
   - Ensure `agora-access-token` package is installed

3. **"User kicked unexpectedly"**
   - Token expired (default: 1 hour)
   - Network connection dropped
   - Channel limit exceeded

4. **"Poor video quality"**
   - Check bandwidth: Use `/api/streaming/bandwidth` endpoint
   - Reduce video quality (try 480p or 360p)
   - Check network connection stability

5. **"Recording not working"**
   - Ensure `recordingEnabled: true` when starting session
   - Verify Agora Cloud Recording service is enabled in Console
   - Check storage credentials in Agora Console

## Performance Tuning

### Video Quality Selection

- **1080p (2500 kbps)**: Best quality, requires 150+ Mbps for 100 participants
- **720p (1500 kbps)**: Recommended default, requires 100+ Mbps for 100 participants
- **480p (800 kbps)**: Lower quality, requires 50+ Mbps for 100 participants
- **360p (400 kbps)**: Minimum quality, requires 25+ Mbps for 100 participants

### Regional Deployment

- **US Region**: North America, fastest for US-based users
- **EU Region**: Europe, recommended for European institutions
- **Asia Regions**: SG (Singapore), JP (Japan), IN (India)
- **CN Region**: China mainland (special configuration required)

## Security Best Practices

1. **Token Expiration**: Tokens expire after 1 hour by default
2. **Role-Based Access**: Only tutors can publish (stream), students subscribe only
3. **User Muting**: Tutors can mute/unmute and kick users
4. **Activity Logging**: All streaming actions are logged for auditing
5. **HTTPS Only**: Always use HTTPS in production

## Support and Resources

- **Agora Documentation**: https://docs.agora.io
- **API Reference**: https://docs.agora.io/en/Interactive%20Broadcast/API%20Reference/java/index.html
- **Agora Support**: https://support.agora.io
- **Community Forum**: https://github.com/AgoraIO

## Next Steps

1. Configure environment variables
2. Install Agora packages
3. Test health endpoint: `GET /api/streaming/health`
4. Generate test tokens and join a channel
5. Integrate with frontend React components
6. Test recording functionality
7. Monitor bandwidth and quality in production

---

**Last Updated**: November 25, 2026
**Version**: 1.0 Beta
