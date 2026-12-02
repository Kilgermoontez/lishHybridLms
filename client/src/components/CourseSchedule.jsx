import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Notice } from './shared/Ui';

function scheduleCountdown(startsAt, now) {
  const seconds = Math.max(0, Math.ceil((new Date(startsAt).getTime() - now) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

export default function CourseSchedule({ courseId, editable = false, onStart, streamLive = false, starting = false }) {
  const [schedules, setSchedules] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const path = `/course-schedules/${courseId}`;
  const load = useCallback(async () => {
    const result = await api(path);
    setSchedules(result.schedules);
  }, [path]);

  useEffect(() => {
    api(path).then(result => setSchedules(result.schedules)).catch(loadError => setError(loadError.message));
    const timer = window.setInterval(() => {
      setNow(Date.now());
      load().catch(loadError => setError(loadError.message));
    }, 10000);
    return () => window.clearInterval(timer);
  }, [load, path]);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    setMessage('');
    try {
      data.startsAt = new Date(data.startsAt).toISOString();
      const result = await api(path, { method: 'POST', body: JSON.stringify(data) });
      form.reset();
      setMessage(`Class scheduled. Emails are being sent to ${result.recipients} eligible student(s).`);
      await load();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  return <div className="form-stack">
    <Notice>{error}</Notice><Notice tone="success">{message}</Notice>
    {schedules.length ? <ul className="live-schedule-list">{schedules.map(schedule => {
      const starts = new Date(schedule.starts_at).getTime();
      const ends = starts + Number(schedule.duration_minutes) * 60000;
      const ready = now >= starts && now < ends;
      return <li key={schedule.id} className={ready ? 'live-schedule-ready' : ''}>
        <div><strong>{schedule.title}</strong><span>{new Date(schedule.starts_at).toLocaleString()} · {schedule.duration_minutes} minutes</span></div>
        {editable && <span className="muted small-text">{schedule.emailed}/{schedule.recipients} emails sent{schedule.failed ? `; ${schedule.failed} awaiting retry` : ''}</span>}
        {editable && (ready
          ? <button type="button" className="button button-primary button-small" disabled={streamLive || busy || starting} onClick={() => onStart?.(schedule)}>
              {streamLive ? 'Stream live' : starting ? 'Starting…' : 'Start stream'}
            </button>
          : ends > now && <span className="schedule-timer">Starts in {scheduleCountdown(schedule.starts_at, now)}</span>)}
        {editable && ends <= now && <span className="schedule-ended">Completed · History retained</span>}
      </li>;
    })}</ul> : <p className="muted small-text">No live classes scheduled.</p>}
    {editable && <form className="form-stack" onSubmit={submit}>
      <label>Live class title<input name="title" minLength="2" maxLength="160" required /></label>
      <div className="form-grid">
        <label>Starts (your local time)<input type="datetime-local" name="startsAt" required /></label>
        <label>Duration (minutes)<input type="number" name="durationMinutes" min="1" max="480" step="1" defaultValue="60" required /></label>
      </div>
      <button className="button button-secondary button-small" disabled={busy}>{busy ? 'Scheduling and notifying…' : 'Schedule and notify students'}</button>
      <p className="muted small-text">Students are emailed when the server processes the queue. Start the class from the live classroom.</p>
    </form>}
  </div>;
}
