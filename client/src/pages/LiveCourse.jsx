import { useCallback, useEffect, useRef, useState } from 'react';
import AgoraRTC from 'agora-rtc-sdk-ng';
import { useParams } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { api } from '../lib/api';
import { Notice, PageHeader } from '../components/shared/Ui';
import CourseRecordings from '../components/CourseRecordings';
import CourseSchedule from '../components/CourseSchedule';
import './LiveCourse.css';

function Video({ track, label }) {
  const ref = useRef(null);
  const panelRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!track || !ref.current) return undefined;
    track.play(ref.current);
    return () => track.stop();
  }, [track]);
  async function fullscreen() {
    const panel = panelRef.current;
    if (!panel) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      setExpanded(false);
      return;
    }
    if (panel.requestFullscreen) {
      try {
        await panel.requestFullscreen();
        setExpanded(true);
        return;
      } catch {
        // Fall back to the in-page expanded panel below.
      }
    }
    setExpanded(value => !value);
  }
  return <div className={`live-video-panel${expanded ? ' live-video-panel-expanded' : ''}`} ref={panelRef}>
    <div className="live-video-label"><p>{label}</p><button type="button" className="live-fullscreen-button" onClick={fullscreen} aria-label={`Expand ${label}`}>⛶</button></div>
    <div className="live-video" ref={ref} aria-label={label} />
  </div>;
}

function elapsed(startedAt, now) {
  if (!startedAt) return '00:00:00';
  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

function countdown(target, now) {
  const seconds = Math.max(0, Math.ceil((new Date(target).getTime() - now) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

function withTimeout(promise, milliseconds, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => window.setTimeout(() => reject(new Error(message)), milliseconds)),
  ]);
}

export default function LiveCourse() {
  const { courseId } = useParams();
  const { user } = useAuth();
  const tutor = user.role === 'tutor';
  const [live, setLive] = useState(false);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [autoRecord, setAutoRecord] = useState(false);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [schedule, setSchedule] = useState(null);
  const [canStart, setCanStart] = useState(false);
  const [startedAt, setStartedAt] = useState(null);
  const [now, setNow] = useState(0);
  const [viewers, setViewers] = useState(0);
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [invited, setInvited] = useState(false);
  const [localVideo, setLocalVideo] = useState(null);
  const [screen, setScreen] = useState(null);
  const [remoteVideos, setRemoteVideos] = useState([]);
  const [recordingRevision, setRecordingRevision] = useState(0);
  const [choosingRecording, setChoosingRecording] = useState(false);
  const sessionRef = useRef(null);
  const attemptRef = useRef(null);
  const revisionRef = useRef(0);
  const liveRef = useRef(false);
  const autoJoinedRef = useRef(false);
  const path = `/live-courses/${courseId}`;

  const disconnect = useCallback(async () => {
    const session = sessionRef.current;
    sessionRef.current = null;
    if (!session) return;
    api(`${path}/leave`, {
      method: 'POST', keepalive: true, body: JSON.stringify({ channelName: session.channelName }),
    }).catch(leaveError => console.error('Could not update classroom presence:', leaveError));
    if (session.screen) session.screen.close();
    for (const track of session.tracks) track.close();
    if (session.client.connectionState !== 'DISCONNECTED') await session.client.leave();
  }, [path]);

  useEffect(() => {
    let active = true;
    async function refresh() {
      const revision = revisionRef.current;
      try {
        const status = await api(path);
        if (!active || attemptRef.current || revision !== revisionRef.current) return;
        if (liveRef.current && !status.live) setRecordingRevision(value => value + 1);
        liveRef.current = status.live;
        setLive(status.live);
        setStartedAt(status.startedAt);
        setAutoRecord(status.autoRecord === true);
        setStatusLoaded(true);
        setSchedule(status.schedule);
        setCanStart(status.canStart === true);
        if (!status.live) autoJoinedRef.current = false;
        const session = sessionRef.current;
        if (session && (!status.live || status.channelName !== session.channelName)) {
          await disconnect();
          if (active) {
            setConnected(false);
            setLocalVideo(null);
            setScreen(null);
            setRemoteVideos([]);
            setMessage('The live stream has ended.');
          }
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      }
    }
    refresh();
    const timer = window.setInterval(refresh, 10000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearInterval(clock);
      if (attemptRef.current) attemptRef.current.cancelled = true;
      const session = sessionRef.current;
      if (tutor && session) {
        api(`${path}/end`, {
          method: 'POST', keepalive: true, body: JSON.stringify({ channelName: session.channelName }),
        }).catch(endError => console.error('Could not end the live stream:', endError));
      }
      disconnect().catch(disconnectError => console.error('Could not leave the live stream:', disconnectError));
    };
  }, [path, tutor, disconnect]);

  useEffect(() => {
    if (!connected) return undefined;
    let active = true;
    async function heartbeat() {
      const session = sessionRef.current;
      if (!session) return;
      try {
        const result = await api(`${path}/presence`, { method: 'POST', body: JSON.stringify({ channelName: session.channelName }) });
        if (!active || sessionRef.current !== session) return;
        setViewers(result.viewers);
        setStudents(result.students);
        setInvited(result.invited);
        if (tutor) {
          const attendanceResult = await api(`${path}/attendance`);
          if (active && sessionRef.current === session) setAttendance(attendanceResult.attendance);
        }
      } catch (requestError) {
        if (active) setError(`Could not update the live viewer count: ${requestError.message}`);
      }
    }
    heartbeat();
    const timer = window.setInterval(heartbeat, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, [connected, path, tutor]);

  useEffect(() => {
    if (!tutor && live && !connected && !busy && statusLoaded && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      join().catch(() => {});
    }
    // join owns Agora setup and is intentionally invoked only when live status transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutor, live, connected, busy, statusLoaded]);

  async function join(rejoinOnly = false) {
    revisionRef.current += 1;
    const attempt = { cancelled: false };
    attemptRef.current = attempt;
    const checkCancelled = () => {
      if (attempt.cancelled) throw new Error('You left the live classroom.');
    };
    setBusy(true);
    setError('');
    setMessage('');
    let client;
    let tracks = [];
    let started;
    try {
      if (tutor) {
        setMessage('Allow camera and microphone access to start the stream…');
        tracks = await withTimeout(
          AgoraRTC.createMicrophoneAndCameraTracks(),
          30000,
          'Camera or microphone access was not confirmed. Check the browser permission prompt and try again.'
        );
      }
      checkCancelled();
      client = AgoraRTC.createClient({ mode: 'live', codec: 'vp8' });
      await client.setClientRole(tutor ? 'host' : 'audience');
      client.on('user-published', async (remoteUser, mediaType) => {
        try {
          await client.subscribe(remoteUser, mediaType);
          if (mediaType === 'video' && remoteUser.videoTrack) {
            setRemoteVideos(current => [...current.filter(item => item.uid !== remoteUser.uid), { uid: remoteUser.uid, track: remoteUser.videoTrack }]);
          }
          if (mediaType === 'audio' && remoteUser.audioTrack) remoteUser.audioTrack.play();
        } catch (subscribeError) {
          setError(`Could not play the stream: ${subscribeError.message}`);
        }
      });
      client.on('user-unpublished', (remoteUser, mediaType) => {
        if (mediaType === 'video') setRemoteVideos(current => current.filter(item => item.uid !== remoteUser.uid));
      });
      client.on('user-left', remoteUser => setRemoteVideos(current => current.filter(item => item.uid !== remoteUser.uid)));
      checkCancelled();
      if (tutor) started = await api(`${path}/start`, { method: 'POST', body: JSON.stringify({ rejoinOnly }) });
      checkCancelled();
      const credentials = await api(`${path}/token`);
      checkCancelled();
      if (started && started.channelName !== credentials.channelName) throw new Error('The live stream changed. Please try again.');
      client.on('token-privilege-will-expire', async () => {
        try {
          const renewed = await api(`${path}/token`);
          if (renewed.channelName !== credentials.channelName) throw new Error('The live stream has ended.');
          await client.renewToken(renewed.token);
        } catch (renewError) { setError(`Could not renew the stream connection: ${renewError.message}`); }
      });
      client.on('token-privilege-did-expire', async () => {
        try {
          await disconnect();
          setConnected(false);
          setError('The stream connection expired. Please join again.');
        } catch (disconnectError) { setError(`The stream connection expired: ${disconnectError.message}`); }
      });
      await client.join(credentials.appId, credentials.channelName, credentials.token, credentials.uid);
      checkCancelled();
      if (tutor) {
        await client.publish(tracks);
        checkCancelled();
        setLocalVideo(tracks[1]);
      }
      const status = await api(path);
      checkCancelled();
      if (!status.live || status.channelName !== credentials.channelName) throw new Error('The live stream has ended. Please try again.');
      sessionRef.current = { client, tracks, channelName: credentials.channelName, screen: null, stopping: false };
      setLive(true);
      setConnected(true);
      setStartedAt(status.startedAt);
      setAutoRecord(status.autoRecord === true);
      liveRef.current = status.live;
    } catch (joinError) {
      for (const track of tracks) track.close();
      sessionRef.current = null;
      setLocalVideo(null);
      setConnected(false);
      if (client && client.connectionState !== 'DISCONNECTED') {
        try { await client.leave(); } catch (leaveError) { console.error('Could not leave the live stream:', leaveError); }
      }
      if (started?.started) {
        try { await api(`${path}/end`, { method: 'POST', body: JSON.stringify({ channelName: started.channelName }) }); }
        catch (endError) {
          console.error('Could not end the failed live stream:', endError);
          if (!attempt.cancelled) setError(`${joinError.message} The stream could not be ended automatically; reopen the classroom to end it.`);
          return;
        }
      }
      if (!attempt.cancelled) setError(joinError.message);
    } finally {
      if (attemptRef.current === attempt) attemptRef.current = null;
      if (!attempt.cancelled) setBusy(false);
    }
  }

  async function stopSharing() {
    const session = sessionRef.current;
    if (!session?.screen || session.stopping) return;
    session.stopping = true;
    const track = session.screen;
    let failure = '';
    try {
      await session.client.unpublish(track);
      if (tutor) {
        await session.client.publish(session.tracks[1]);
        setLocalVideo(session.tracks[1]);
      }
    } catch (shareError) {
      failure = shareError.message;
    } finally {
      track.close();
      session.screen = null;
      session.stopping = false;
      setScreen(null);
    }
    if (!tutor) {
      try { await session.client.setClientRole('audience'); }
      catch (roleError) { failure = [failure, roleError.message].filter(Boolean).join(' '); }
      try {
        await api(`${path}/share/stop`, { method: 'POST', body: JSON.stringify({ channelName: session.channelName }) });
        const credentials = await api(`${path}/token`);
        await session.client.renewToken(credentials.token);
      } catch (revokeError) { failure = [failure, revokeError.message].filter(Boolean).join(' '); }
    }
    if (failure) setError(`Could not stop screen sharing cleanly: ${failure}`);
  }

  async function startSharing() {
    const session = sessionRef.current;
    if (!session || session.screen) return;
    setBusy(true);
    setError('');
    let track;
    let accepted = false;
    let cameraUnpublished = false;
    try {
      track = await AgoraRTC.createScreenVideoTrack({}, 'disable');
      if (sessionRef.current !== session) throw new Error('The classroom has ended.');
      if (tutor) {
        await session.client.unpublish(session.tracks[1]);
        cameraUnpublished = true;
      } else {
        const grant = await api(`${path}/share/accept`, { method: 'POST', body: JSON.stringify({ channelName: session.channelName }) });
        accepted = true;
        await session.client.renewToken(grant.token);
        await session.client.setClientRole('host');
      }
      await session.client.publish(track);
      session.screen = track;
      track.on('track-ended', () => { stopSharing().catch(shareError => setError(shareError.message)); });
      setScreen(track);
      setInvited(false);
      if (tutor) setLocalVideo(track);
    } catch (shareError) {
      let details = shareError.message;
      if (track) track.close();
      if (cameraUnpublished && sessionRef.current === session) {
        try { await session.client.publish(session.tracks[1]); }
        catch (restoreError) { details += ` Could not restore the camera: ${restoreError.message}`; }
      }
      if (accepted) {
        try { await session.client.setClientRole('audience'); }
        catch (roleError) { details += ` Could not return to viewing mode: ${roleError.message}`; }
        try { await api(`${path}/share/stop`, { method: 'POST', body: JSON.stringify({ channelName: session.channelName }) }); }
        catch (revokeError) { details += ` Could not end screen-sharing permission: ${revokeError.message}`; }
      }
      setError(`Could not share your screen: ${details}`);
    } finally { setBusy(false); }
  }

  async function invite(studentId) {
    setError('');
    try {
      await api(`${path}/share/invite`, { method: 'POST', body: JSON.stringify({ channelName: sessionRef.current.channelName, studentId }) });
      setMessage('Screen-sharing invitation sent. The student must accept it.');
    } catch (requestError) { setError(requestError.message); }
  }

  async function decline() {
    const session = sessionRef.current;
    if (!session) return;
    try {
      await api(`${path}/share/stop`, { method: 'POST', body: JSON.stringify({ channelName: session.channelName }) });
      setInvited(false);
    } catch (requestError) { setError(requestError.message); }
  }

  async function leave() {
    revisionRef.current += 1;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (tutor && sessionRef.current) {
        const result = await api(`${path}/end`, { method: 'POST', body: JSON.stringify({ channelName: sessionRef.current.channelName }) });
        setLive(false);
        setRecordingRevision(value => value + 1);
        if (result.recordingError) setError(result.message);
        else setMessage(result.message);
      } else setMessage('You left the live classroom.');
      await disconnect();
      setConnected(false);
      setLocalVideo(null);
      setScreen(null);
      setRemoteVideos([]);
      setInvited(false);
    } catch (leaveError) { setError(leaveError.message); }
    finally { setBusy(false); }
  }

  async function startWithRecordingChoice(enabled) {
    setBusy(true);
    setError('');
    setMessage('Starting the live stream…');
    try {
      const result = await api(`${path}/recording-preference`, { method: 'PUT', body: JSON.stringify({ enabled }) });
      setAutoRecord(result.autoRecord);
      setChoosingRecording(false);
      await join();
      setMessage('Live stream started. Students can now join.');
    } catch (requestError) {
      setError(requestError.message);
      setMessage('');
      setBusy(false);
    }
  }

  async function toggleTrack(index) {
    try {
      const track = sessionRef.current?.tracks[index];
      if (!track) return;
      const disabled = index === 0 ? !muted : !cameraOff;
      await track.setEnabled(!disabled);
      if (index === 0) setMuted(disabled);
      else setCameraOff(disabled);
    } catch (trackError) { setError(`Could not change your device: ${trackError.message}`); }
  }

  return <>
    <PageHeader eyebrow="LIVE CLASSROOM" title={tutor ? 'Teach live' : 'Watch live'} description={!statusLoaded ? 'Checking live class status...' : !schedule ? 'No live class has been scheduled for this course.' : !live && tutor ? 'Start the stream when the scheduled class time begins.' : autoRecord ? 'This live class is set to be recorded. Recordings are available for up to seven days.' : 'This live class is not being recorded.'} />
    <Notice>{error}</Notice><Notice tone="success">{message}</Notice>
    <section className="live-classroom-shell">
      <div className="content-card live-stage">
        <div className="live-stage-status">
          <div><span className={`live-status-dot${live ? ' active' : ''}`} /><strong>{connected ? 'Connected' : live ? 'Live now' : schedule ? 'Scheduled' : 'Offline'}</strong></div>
          {live && <span>Live time: <strong>{elapsed(startedAt, now)}</strong>{connected && <> · {viewers} watching</>}</span>}
        </div>
        <div className="live-video-grid">
          {localVideo && <Video track={localVideo} label={screen ? 'Your shared screen' : 'Your camera'} />}
          {remoteVideos.map(item => <Video key={item.uid} track={item.track} label={tutor ? 'Student screen' : 'Live classroom video'} />)}
          {!localVideo && !remoteVideos.length && <div className="live-video live-video-empty" aria-label="Live course video">
            <span>{live ? 'The live video will appear here.' : 'Your classroom video will appear here.'}</span>
          </div>}
          {!tutor && screen && <Video track={screen} label="Your shared screen" />}
        </div>
        <div className="live-actions live-stage-actions">
          {!connected && tutor && <button className="button button-primary" disabled={!statusLoaded || busy || choosingRecording || (!live && !canStart)} onClick={() => tutor && !live ? setChoosingRecording(true) : join(tutor)}>{busy ? 'Connecting…' : live ? 'Rejoin stream' : 'Start stream'}</button>}
          {!connected && !tutor && live && <button className="button button-primary" disabled={busy} onClick={() => join()}>{busy ? 'Joining automatically…' : 'Join now'}</button>}
          {connected && tutor && <button className="button button-secondary" disabled={busy} onClick={() => toggleTrack(0)}>{muted ? 'Unmute microphone' : 'Mute microphone'}</button>}
          {connected && tutor && <button className="button button-secondary" disabled={busy || !!screen} onClick={() => toggleTrack(1)}>{cameraOff ? 'Turn camera on' : 'Turn camera off'}</button>}
          {connected && tutor && !screen && <button className="button button-secondary" disabled={busy} onClick={startSharing}>Share my screen</button>}
          {connected && screen && <button className="button button-secondary" disabled={busy} onClick={stopSharing}>Stop sharing</button>}
          {connected && <button className="button button-primary" disabled={busy} onClick={leave}>{busy ? 'Please wait…' : tutor ? 'End stream' : 'Leave stream'}</button>}
        </div>
        {tutor && <section className="live-attendance-below-video">
          <div className="live-viewers-heading"><h3>Live attendance</h3><span>{attendance.length}</span></div>
          <div className="live-attendance-list">
            {attendance.length ? attendance.map(item => <div key={item.id} className="live-attendance-row">
              <div><strong>{item.full_name}</strong><span>{item.stream_title}</span></div>
              <div><span>Joined {new Date(item.joined_at).toLocaleTimeString()}</span>
                <span>{item.left_at ? `Left ${new Date(item.left_at).toLocaleTimeString()}` : 'Currently connected'}</span></div>
            </div>) : <p>No student attendance recorded yet.</p>}
          </div>
        </section>}
      </div>
      <aside className="live-sidebar">
        {tutor && <section className="content-card live-info-card live-schedule-card">
          <h3>Schedule a live class</h3>
          <CourseSchedule courseId={courseId} editable streamLive={live} starting={busy} onStart={() => startWithRecordingChoice(false)} />
        </section>}
        {!schedule && <div className="content-card live-info-card"><div className="notice" role="status">No stream is set for this course. The instructor must schedule a live class before anyone can join.</div></div>}
        {schedule && !live && <div className="content-card live-countdown" role="status">
          <span className="public-kicker">UPCOMING CLASS</span><strong>{schedule.title}</strong>
          <p>{new Date(schedule.starts_at).getTime() > now
            ? <>Starts in <b>{countdown(schedule.starts_at, now)}</b></>
            : 'The scheduled time has started. Waiting for the instructor to start the stream.'}</p>
          <span>{schedule.duration_minutes} minute session · Students join automatically.</span>
        </div>}
        {tutor && live && !autoRecord && <div className="content-card live-info-card"><p className="muted small-text">This class started without recording. Its earlier video cannot be saved.</p></div>}
      {invited && !tutor && <div className="live-invitation"><p>Your instructor invited you to share your screen. You choose what to share.</p><button className="button button-primary button-small" disabled={busy} onClick={startSharing}>Choose screen to share</button> <button className="button button-secondary button-small" disabled={busy} onClick={decline}>Decline</button></div>}
      {choosingRecording && <div className="live-invitation" role="group" aria-label="Choose whether to record the class">
      <p><strong>Choose recording to start this class</strong></p>
        <p>Recording starts with the class and is available for up to seven days. It requires configured Agora Cloud Recording and Google Cloud Storage.</p>
        <div className="live-actions">
          <button type="button" className="button button-primary" disabled={busy} onClick={() => startWithRecordingChoice(true)}>{busy ? 'Starting…' : 'Record and start'}</button>
          <button type="button" className="button button-secondary" disabled={busy} onClick={() => startWithRecordingChoice(false)}>{busy ? 'Starting…' : 'Start without recording'}</button>
          <button type="button" className="button button-quiet" disabled={busy} onClick={() => setChoosingRecording(false)}>Cancel</button>
        </div>
      </div>}
        {connected && tutor && <div className="content-card live-info-card live-viewers-card">
          <div className="live-viewers-heading"><h3>Students watching</h3><span>{viewers}</span></div>
          {students.length ? <ul>{students.map(student => <li key={student.id}>
            <div><span className="live-viewer-avatar">{student.full_name?.slice(0, 1).toUpperCase()}</span><strong>{student.full_name}</strong></div>
            <button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => invite(student.id)}>Invite to share</button>
          </li>)}</ul> : <p>No students are currently watching.</p>}
          <p className="muted small-text">Names update automatically while students remain connected.</p>
        </div>}
        <section className="content-card live-info-card"><h3>Class recordings</h3><CourseRecordings courseId={courseId} refreshKey={recordingRevision} /></section>
      </aside>
    </section>
  </>;
}
