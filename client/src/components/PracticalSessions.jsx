import { useCallback, useEffect, useState } from 'react';
import { api, formatDate } from '../lib/api';
import { Notice } from './shared/Ui';

export default function PracticalSessions({ courseId, editable = false }) {
  const [sessions, setSessions] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const path = `/practical-sessions/${courseId}`;

  const load = useCallback(() => api(path).then(result => {
    setSessions(result.sessions);
    setAttendance(result.attendance);
  }), [path]);
  useEffect(() => { load().catch(loadError => setError(loadError.message)); }, [load]);

  async function create(event) {
    event.preventDefault(); const form = event.currentTarget; const raw = Object.fromEntries(new FormData(form));
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api(path, { method: 'POST', body: JSON.stringify({
        title: raw.title, location: raw.location, startsAt: new Date(raw.startsAt).toISOString(),
        durationMinutes: Number(raw.durationMinutes), audience: raw.audience,
        groups: String(raw.groups || '').split(',').map(value => value.trim()).filter(Boolean),
      }) });
      form.reset(); setMessage(`Practical session scheduled for ${result.session.title}. Students are being emailed.`); await load();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function action(url, body, success, method = 'POST') {
    setBusy(true); setError(''); setMessage('');
    try { await api(url, { method, body: JSON.stringify(body || {}) }); setMessage(success); await load(); }
    catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function markAttendance(session, student, attended) {
    setBusy(true); setError('');
    try {
      await api(`${path}/${session.id}/attendance/${student.student_id}`, { method: 'PATCH', body: JSON.stringify({ attended }) });
      setMessage(attended ? `${student.full_name} marked present.` : `${student.full_name} marked absent.`); await load();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  return <div className="practical-sessions">
    <Notice>{error}</Notice><Notice tone="success">{message}</Notice>
    {editable && <form className="form-stack practical-create" onSubmit={create}>
      <h4>Schedule onsite practical session</h4>
      <label>Session title<input name="title" minLength="2" maxLength="160" required /></label>
      <label>Onsite location<input name="location" minLength="2" maxLength="240" placeholder="Campus, room or venue" required /></label>
      <div className="form-grid">
        <label>Date and time<input type="datetime-local" name="startsAt" required /></label>
        <label>Duration (minutes)<input type="number" name="durationMinutes" min="15" max="1440" defaultValue="120" required /></label>
      </div>
      <label>Who attends?<select name="audience"><option value="all">All students</option><option value="groups">Students select a group</option></select></label>
      <label>Group names (comma-separated)<input name="groups" placeholder="Group A, Group B, Morning group" /></label>
      <button className="button button-primary button-small" disabled={busy}>{busy ? 'Scheduling…' : 'Schedule and email students'}</button>
    </form>}
    <div className="practical-list">{sessions.map(session => {
      const mine = attendance.find(item => item.session_id === session.id);
      const people = attendance.filter(item => item.session_id === session.id);
      return <article className="practical-card" key={session.id}>
        <div className="course-card-top"><h4>{session.title}</h4><span className="pill">{session.audience === 'all' ? 'All students' : 'Student groups'}</span></div>
        <p><strong>{formatDate(session.starts_at)}</strong> · {new Date(session.starts_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {session.duration_minutes} minutes</p>
        <p>Onsite: <strong>{session.location}</strong></p>
        {!editable && session.audience === 'groups' && <label>Select your group
          <select value={mine?.group_name || ''} disabled={busy} onChange={event => action(`${path}/${session.id}/group`, { group: event.target.value }, 'Group selected.')}>
            <option value="">Choose a group</option>{session.groups.map(group => <option key={group}>{group}</option>)}
          </select>
        </label>}
        {!editable && <form className="form-stack" onSubmit={event => {
          event.preventDefault(); const excuse = new FormData(event.currentTarget).get('excuse'); action(`${path}/${session.id}/excuse`, { excuse }, 'Excuse and reschedule request submitted.');
        }}>
          {mine?.attended ? <span className="notice-inline-success">Attendance marked present.</span> : <>
            <label>Cannot attend? Submit an excuse<textarea name="excuse" rows="2" minLength="10" maxLength="1500" defaultValue={mine?.excuse || ''} required /></label>
            <button className="button button-secondary button-small" disabled={busy}>Request rescheduled session</button>
          </>}
          {mine?.reschedule_status === 'approved' && <p className="notice notice-success">Rescheduled for {new Date(mine.rescheduled_at).toLocaleString()}.</p>}
          {mine?.reschedule_status === 'declined' && <p className="notice">Your reschedule request was declined.</p>}
          {mine?.reschedule_status === 'requested' && <p className="muted small-text">Your request is awaiting tutor review.</p>}
        </form>}
        {editable && <div className="practical-attendance">
          <h5>Attendance and absence requests</h5>
          {people.map(person => <div className="practical-person" key={person.id || person.student_id}>
            <div><strong>{person.full_name}</strong><span>{person.group_name || 'All students'} · {person.attended ? 'Present' : 'Not marked'}</span></div>
            <button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => markAttendance(session, person, !person.attended)}>{person.attended ? 'Undo present' : 'Mark present'}</button>
            {person.reschedule_status === 'requested' && <form className="practical-reschedule" onSubmit={event => {
              event.preventDefault(); const formData = new FormData(event.currentTarget);
              action(`${path}/${session.id}/reschedule/${person.student_id}`, { approved: true, rescheduledAt: new Date(formData.get('rescheduledAt')).toISOString() }, 'Reschedule approved.', 'PATCH');
            }}>
              <p>{person.excuse}</p><input type="datetime-local" name="rescheduledAt" required />
              <button className="button button-primary button-small">Approve</button>
              <button type="button" className="button button-quiet button-small danger-text" disabled={busy} onClick={() => action(`${path}/${session.id}/reschedule/${person.student_id}`, { approved: false }, 'Reschedule request declined.', 'PATCH')}>Decline</button>
            </form>}
          </div>)}
        </div>}
      </article>;
    })}{!sessions.length && <p className="muted small-text">No onsite practical sessions scheduled.</p>}</div>
  </div>;
}
