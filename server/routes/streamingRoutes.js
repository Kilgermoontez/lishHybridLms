/**
 * Agora RTC Streaming Routes
 * Handles all live streaming endpoints using Agora RTC
 * Routes for: tokens, recording, stream control, analytics
 */

const express = require('express');
const { authenticateToken } = require('../middlewares/authMiddleware');
const AgoraService = require('../services/AgoraService');
const { 
  startLiveSession, getLiveSession, endLiveSession,
  getSessionRecordings, updateSessionRecording,
  logActivity
} = require('../models/LmsModel');

const router = express.Router();

let agoraService;
try {
  agoraService = new AgoraService();
} catch (error) {
  console.warn('Agora service not fully configured:', error.message);
  agoraService = null;
}

/**
 * GET /api/streaming/token
 * Generate RTC token for user to join a stream
 * Query params:
 *   - channelName: Class ID/channel name (required)
 *   - role: 'publisher' (tutor) or 'subscriber' (student) (required)
 */
router.get('/token', authenticateToken, (_req, res) => {
  res.status(410).json({ error: 'Use the course live-stream endpoint to join a stream.' });
});

/**
 * GET /api/streaming/rtm-token
 * Generate RTM token for real-time messaging
 */
router.get('/rtm-token', authenticateToken, async (req, res) => {
  try {
    if (!agoraService) {
      return res.status(503).json({ error: 'Agora service not configured' });
    }

    const token = agoraService.generateRTMToken(req.user.id, 3600);

    res.json({
      token,
      userId: req.user.id,
      timestamp: new Date().toISOString(),
      expiresIn: 3600,
    });
  } catch (error) {
    console.error('Error generating RTM token:', error);
    res.status(500).json({ error: 'Failed to generate RTM token: ' + error.message });
  }
});

/**
 * POST /api/streaming/session/start
 * Start a new live streaming session
 * Body:
 *   - classId: Class ID (required)
 *   - channelName: Agora channel name (required)
 *   - recordingEnabled: Enable cloud recording (default: true)
 *   - quality: Video quality: '1080p', '720p', '480p', '360p' (default: '720p')
 */
router.post('/session/start', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ error: 'Only tutors can start live sessions' });
    }

    const { classId, channelName, recordingEnabled = true, quality = '720p' } = req.body;

    if (!classId || !channelName) {
      return res.status(400).json({ error: 'classId and channelName required' });
    }

    // Validate quality
    const validQualities = ['1080p', '720p', '480p', '360p'];
    if (!validQualities.includes(quality)) {
      return res.status(400).json({ error: 'Invalid quality. Must be 1080p, 720p, 480p, or 360p' });
    }

    // Start live session in database
    const session = await startLiveSession(
      classId,
      channelName,
      req.user.id,
      quality,
      recordingEnabled
    );

    // Log activity
    await logActivity(
      req.user.id,
      `Started live streaming session for class ${classId}`,
      'live_session_started',
      { classId, channelName, quality }
    );

    res.json({
      message: 'Live session started successfully',
      sessionId: session.id,
      classId,
      channelName,
      quality,
      recordingEnabled,
      startTime: session.start_time,
      status: 'active',
    });
  } catch (error) {
    console.error('Error starting live session:', error);
    res.status(500).json({ error: 'Failed to start session: ' + error.message });
  }
});

/**
 * POST /api/streaming/session/:sessionId/end
 * End a live streaming session
 */
router.post('/session/:sessionId/end', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ error: 'Only tutors can end live sessions' });
    }

    const session = await getLiveSession(req.params.sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    if (session.tutor_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only end your own sessions' });
    }

    // End session in database
    const updatedSession = await endLiveSession(req.params.sessionId);

    // Log activity
    await logActivity(
      req.user.id,
      `Ended live streaming session`,
      'live_session_ended',
      { sessionId: req.params.sessionId }
    );

    res.json({
      message: 'Live session ended successfully',
      sessionId: req.params.sessionId,
      endTime: updatedSession.end_time,
      status: 'ended',
    });
  } catch (error) {
    console.error('Error ending live session:', error);
    res.status(500).json({ error: 'Failed to end session: ' + error.message });
  }
});

/**
 * GET /api/streaming/session/:sessionId
 * Get live session details and status
 */
router.get('/session/:sessionId', authenticateToken, async (req, res) => {
  try {
    const session = await getLiveSession(req.params.sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Get stream statistics
    const stats = agoraService ? agoraService.getStreamStats(session.channel_name) : {};

    res.json({
      sessionId: session.id,
      classId: session.class_id,
      channelName: session.channel_name,
      tutorId: session.tutor_id,
      quality: session.video_quality,
      recordingEnabled: session.recording_enabled,
      status: session.status,
      startTime: session.start_time,
      endTime: session.end_time,
      statistics: stats,
    });
  } catch (error) {
    console.error('Error getting session:', error);
    res.status(500).json({ error: 'Failed to get session: ' + error.message });
  }
});

/**
 * GET /api/streaming/recordings/:classId
 * Get all recordings for a class
 */
router.get('/recordings/:classId', authenticateToken, async (req, res) => {
  try {
    const recordings = await getSessionRecordings(req.params.classId);

    res.json({
      classId: req.params.classId,
      recordings: recordings || [],
      count: recordings ? recordings.length : 0,
    });
  } catch (error) {
    console.error('Error getting recordings:', error);
    res.status(500).json({ error: 'Failed to get recordings: ' + error.message });
  }
});

/**
 * POST /api/streaming/mute/:channelName/:uid
 * Mute user audio in stream (tutor only)
 */
router.post('/mute/:channelName/:uid', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ error: 'Only tutors can mute users' });
    }

    if (!agoraService) {
      return res.status(503).json({ error: 'Agora service not configured' });
    }

    const result = agoraService.muteUser(req.params.channelName, parseInt(req.params.uid), true);

    // Log activity
    await logActivity(
      req.user.id,
      `Muted user ${req.params.uid} in channel ${req.params.channelName}`,
      'user_muted',
      { channel: req.params.channelName, uid: req.params.uid }
    );

    res.json(result);
  } catch (error) {
    console.error('Error muting user:', error);
    res.status(500).json({ error: 'Failed to mute user: ' + error.message });
  }
});

/**
 * POST /api/streaming/unmute/:channelName/:uid
 * Unmute user audio in stream (tutor only)
 */
router.post('/unmute/:channelName/:uid', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ error: 'Only tutors can unmute users' });
    }

    if (!agoraService) {
      return res.status(503).json({ error: 'Agora service not configured' });
    }

    const result = agoraService.muteUser(req.params.channelName, parseInt(req.params.uid), false);

    // Log activity
    await logActivity(
      req.user.id,
      `Unmuted user ${req.params.uid} in channel ${req.params.channelName}`,
      'user_unmuted',
      { channel: req.params.channelName, uid: req.params.uid }
    );

    res.json(result);
  } catch (error) {
    console.error('Error unmuting user:', error);
    res.status(500).json({ error: 'Failed to unmute user: ' + error.message });
  }
});

/**
 * POST /api/streaming/kick/:channelName/:uid
 * Kick user from stream (tutor only)
 */
router.post('/kick/:channelName/:uid', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'tutor') {
      return res.status(403).json({ error: 'Only tutors can kick users' });
    }

    if (!agoraService) {
      return res.status(503).json({ error: 'Agora service not configured' });
    }

    const result = agoraService.kickUser(req.params.channelName, parseInt(req.params.uid));

    // Log activity
    await logActivity(
      req.user.id,
      `Kicked user ${req.params.uid} from channel ${req.params.channelName}`,
      'user_kicked',
      { channel: req.params.channelName, uid: req.params.uid }
    );

    res.json(result);
  } catch (error) {
    console.error('Error kicking user:', error);
    res.status(500).json({ error: 'Failed to kick user: ' + error.message });
  }
});

/**
 * GET /api/streaming/bandwidth
 * Calculate estimated bandwidth requirements
 * Query params:
 *   - participants: Number of participants
 *   - quality: Video quality (default: '720p')
 */
router.get('/bandwidth', authenticateToken, async (req, res) => {
  try {
    if (!agoraService) {
      return res.status(503).json({ error: 'Agora service not configured' });
    }

    const participants = parseInt(req.query.participants) || 50;
    const quality = req.query.quality || '720p';

    const bandwidth = agoraService.estimateBandwidth(participants, quality);

    res.json({
      participants,
      quality,
      bandwidth,
    });
  } catch (error) {
    console.error('Error calculating bandwidth:', error);
    res.status(500).json({ error: 'Failed to calculate bandwidth: ' + error.message });
  }
});

/**
 * GET /api/streaming/region
 * Get optimal Agora region based on user location
 * Query params:
 *   - region: User region code (US, EU, CN, INDIA, JP, SG, AU)
 */
router.get('/region', authenticateToken, (req, res) => {
  try {
    if (!agoraService) {
      return res.status(503).json({ error: 'Agora service not configured' });
    }

    const userRegion = req.query.region || 'US';
    const optimalRegion = agoraService.getOptimalRegion(userRegion);

    res.json({
      userRegion,
      optimalRegion,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Error getting region:', error);
    res.status(500).json({ error: 'Failed to get region: ' + error.message });
  }
});

/**
 * GET /api/streaming/health
 * Check Agora service health and configuration status
 */
router.get('/health', (req, res) => {
  try {
    const isConfigured = agoraService !== null;
    const hasAppId = process.env.AGORA_APP_ID ? true : false;
    const hasAppCert = process.env.AGORA_APP_CERTIFICATE ? true : false;

    res.json({
      status: isConfigured ? 'healthy' : 'unconfigured',
      configured: isConfigured,
      requirements: {
        appId: hasAppId,
        appCertificate: hasAppCert,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({ error: 'Health check failed: ' + error.message });
  }
});

module.exports = router;
