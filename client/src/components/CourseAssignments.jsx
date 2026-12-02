import { useCallback, useEffect, useState } from 'react';
import { api, downloadFile, fetchBlobUrl, formatDate } from '../lib/api';
import { Notice } from './shared/Ui';

const typeLabels = { document: 'Word/PDF documents', image: 'Images', video: 'Presentation videos' };

function formatDeadline(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function retentionCountdown(deleteAt, now) {
  const remaining = new Date(deleteAt).getTime() - now;
  if (remaining <= 0) return 'Deletion pending';
  const minutes = Math.ceil(remaining / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const remainingMinutes = minutes % 60;
  return `${days}d ${hours}h ${remainingMinutes}m`;
}

function videoDuration(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const duration = Math.ceil(video.duration);
      URL.revokeObjectURL(url);
      if (!Number.isFinite(duration) || duration <= 0) reject(new Error(`Could not read the duration of "${file.name}".`));
      else resolve(duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not read the video "${file.name}".`));
    };
    video.src = url;
  });
}

function MediaPreview({ kind, url, filename, compact = false }) {
  const [source, setSource] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  useEffect(() => () => { if (source) URL.revokeObjectURL(source); }, [source]);
  async function toggle() {
    if (open) { setOpen(false); return; }
    setPreviewError('');
    if (!source) {
      setLoading(true);
      try { setSource(await fetchBlobUrl(url)); }
      catch (error) { setPreviewError(error.message); }
      finally { setLoading(false); }
    }
    setOpen(true);
  }
  return <span className={`assignment-media-preview${compact ? ' compact' : ''}`}>
    <button type="button" className="text-link" onClick={toggle}>
      {loading ? 'Opening…' : open ? `Hide ${kind}` : `View ${kind}: ${filename}`}
    </button>
    {previewError && <span className="form-error">{previewError}</span>}
    {open && source && (kind === 'image'
      ? <img src={source} alt={filename} />
      : <video src={source} controls preload="metadata">Your browser cannot play this video.</video>)}
  </span>;
}

export default function CourseAssignments({ courseId, editable = false }) {
  const [assignments, setAssignments] = useState([]);
  const [rosters, setRosters] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const path = `/course-assignments/${courseId}`;
  const load = useCallback(async () => {
    const result = await api(path);
    setAssignments(result.assignments);
  }, [path]);

  useEffect(() => {
    api(path).then(result => setAssignments(result.assignments)).catch(loadError => setError(loadError.message));
  }, [path]);

  const completeSubmission = useCallback(async submission => {
    setBusy(true);
    setError('');
    try {
      await api(`${path}/${submission.assignment.id}/submission`, { method: 'POST', body: submission.body });
      submission.form.reset();
      setMessage('Assignment submitted successfully.');
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setPending(null);
      setBusy(false);
    }
  }, [load, path]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!pending || pending.secondsLeft <= 0) return undefined;
    const timer = window.setInterval(() => {
      setPending(current => current ? { ...current, secondsLeft: Math.max(0, current.secondsLeft - 1) } : null);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pending]);

  async function createAssignment(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    const submissionTypes = body.getAll('submissionType');
    if (!submissionTypes.length) {
      setError('Select at least one submission type.');
      return;
    }
    body.delete('submissionType');
    body.set('submissionTypes', JSON.stringify(submissionTypes));
    const due = body.get('dueAt');
    body.set('dueAt', new Date(due).toISOString());
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(path, { method: 'POST', body });
      form.reset();
      setMessage('Assignment added.');
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function beginSubmission(event, assignment) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    const documents = body.getAll('documents').filter(file => file instanceof File && file.size);
    const images = body.getAll('images').filter(file => file instanceof File && file.size);
    const videos = body.getAll('videos').filter(file => file instanceof File && file.size);
    if (!documents.length && !images.length && !videos.length) {
      setError('Choose at least one file to submit.');
      return;
    }
    if (documents.length > 4 || images.length > 5 || videos.length > 4) {
      setError('You can submit up to 4 documents, 5 images and 4 videos.');
      return;
    }
    setError('');
    try {
      const durations = await Promise.all(videos.map(videoDuration));
      const overLimit = durations.find(duration => duration > assignment.video_max_minutes * 60);
      if (overLimit) {
        setError(`Each presentation video must be ${assignment.video_max_minutes} minutes or shorter.`);
        return;
      }
      durations.forEach(duration => body.append('videoDurations', String(duration)));
      setMessage('Submission ready. Review your files below; it will submit automatically in 60 seconds.');
      const submission = { assignment, body, form, secondsLeft: 60 };
      submission.timer = window.setTimeout(() => completeSubmission(submission), 60000);
      setPending(submission);
    } catch (durationError) {
      setError(durationError.message);
    }
  }

  async function showRoster(assignment) {
    setError('');
    try {
      const result = await api(`${path}/${assignment.id}/submissions`);
      setRosters(current => ({ ...current, [assignment.id]: result.submissions }));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function download(url, filename) {
    setError('');
    try { await downloadFile(url, filename); } catch (requestError) { setError(requestError.message); }
  }

  return <div className={`form-stack assignment-workspace${editable ? ' assignment-workspace-editable' : ''}`}>
    <Notice>{error}</Notice><Notice tone="success">{message}</Notice>
    <div className="assignment-list">
      {!assignments.length && <p className="muted small-text assignment-empty">No assignments have been added.</p>}
      {assignments.map(assignment => {
      const overdue = assignment.due_at && new Date(assignment.due_at).getTime() < now;
      const isPending = pending?.assignment.id === assignment.id;
      const acceptedTypes = assignment.submission_types || ['document', 'image', 'video'];
      return <article className="assignment-item" key={assignment.id}>
        <div className="assignment-heading">
          <h4>{assignment.title}</h4>
          {assignment.due_at && <span className={`pill${overdue ? ' danger-pill' : ''}`}>{overdue ? 'Overdue' : 'Due'} {formatDeadline(assignment.due_at)}</span>}
        </div>
        {assignment.instructions && <p>{assignment.instructions}</p>}
        {overdue && assignment.delete_at && <div className="assignment-retention-warning" role="status">
          <strong>Submission closed — automatic deletion in {retentionCountdown(assignment.delete_at, now)}</strong>
          <p>Download any assignment guides or submitted documents you still need. The assignment and all uploaded files will be permanently deleted after this countdown.</p>
        </div>}
        <p className="field-note">Accepted: {acceptedTypes.map(type => typeLabels[type]).join(', ')}. Maximum video duration: {assignment.video_max_minutes || 10} minutes.</p>
        {assignment.document_name && <p><button type="button" className="text-link" onClick={() => download(`${path}/${assignment.id}/file/document`, assignment.document_name)}>Assignment: {assignment.document_name}</button></p>}
        {assignment.video_name && <MediaPreview kind="video" url={`${path}/${assignment.id}/file/video`} filename={assignment.video_name} />}
        {editable ? <>
          <button type="button" className="button button-secondary button-small" onClick={() => showRoster(assignment)}>View student submissions</button>
          {rosters[assignment.id] && <ul className="submission-roster">{rosters[assignment.id].map(student => <li key={student.student_id}>
            <strong>{student.full_name}</strong> ({student.email}{student.registration_number ? `, ${student.registration_number}` : ''}): {' '}
            {student.id ? <div>
              {(student.files?.length ? student.files : [{ filename: student.filename, file_kind: 'document' }]).map(file => <span className="submission-file" key={file.id || file.filename}>
                {['image', 'video'].includes(file.file_kind) && file.id
                  ? <MediaPreview compact kind={file.file_kind} url={`${path}/${assignment.id}/submissions/${student.id}/files/${file.id}`} filename={file.filename} />
                  : file.id ? <button type="button" className="text-link" onClick={() => download(`${path}/${assignment.id}/submissions/${student.id}/files/${file.id}`, file.filename)}>{file.filename}</button>
                    : <button type="button" className="text-link" onClick={() => download(`${path}/${assignment.id}/submissions/${student.id}`, file.filename)}>{file.filename}</button>}
                {file.duration_seconds ? ` (${Math.ceil(file.duration_seconds / 60)} min)` : ''}
              </span>)}
              <span className="muted small-text"> · Submitted {formatDate(student.submitted_at)}</span>
              {student.submission_text && <p>{student.submission_text}</p>}
            </div> : <span>Not submitted</span>}
          </li>)}</ul>}
        </> : <>
          {assignment.submitted_at && <p className="notice notice-success">Submitted {formatDate(assignment.submitted_at)} with {assignment.submission_file_count || 1} file(s). You can replace it before the deadline.</p>}
          {assignment.submission_files?.length > 0 && <div className="student-submission-preview">
            <strong>Your submitted files</strong>
            {assignment.submission_files.map(file => <div className="submission-file" key={file.id}>
              {['image', 'video'].includes(file.file_kind)
                ? <MediaPreview compact kind={file.file_kind} url={`${path}/${assignment.id}/submissions/${assignment.submission_id}/files/${file.id}`} filename={file.filename} />
                : <button type="button" className="text-link" onClick={() => download(`${path}/${assignment.id}/submissions/${assignment.submission_id}/files/${file.id}`, file.filename)}>{file.filename}</button>}
            </div>)}
          </div>}
          {isPending && <div className="submission-confirmation" role="status">
            <strong>Review your submission</strong>
            <p>Submitting automatically in <b>{pending.secondsLeft}</b> seconds. You can still make changes.</p>
            <button type="button" className="button button-secondary button-small" onClick={() => { window.clearTimeout(pending.timer); setPending(null); setMessage('Submission paused. Update your files, then submit again.'); }}>Edit submission</button>
          </div>}
          <form className="form-stack" onSubmit={event => beginSubmission(event, assignment)}>
            <fieldset disabled={Boolean(pending) || busy || overdue}>
              <label>Submission notes<textarea name="text" maxLength="10000" rows="2" /></label>
              {acceptedTypes.includes('document') && <label>Word/PDF documents (up to 4)<input name="documents" type="file" multiple accept=".doc,.docx,.pdf" /></label>}
              {acceptedTypes.includes('image') && <label>Images (up to 5)<input name="images" type="file" multiple accept=".jpg,.jpeg,.png,.webp" /></label>}
              {acceptedTypes.includes('video') && <label>Presentation videos (up to 4, {assignment.video_max_minutes || 10} minutes each)<input name="videos" type="file" multiple accept=".mp4,.webm" capture="user" /></label>}
              <button className="button button-secondary button-small">{overdue ? 'Submission closed' : 'Submit for review'}</button>
            </fieldset>
          </form>
        </>}
      </article>;
      })}
    </div>
    {editable && <form className="form-stack assignment-create" onSubmit={createAssignment}>
      <h4>Add an assignment</h4>
      <label>Title<input name="title" minLength="2" maxLength="160" required /></label>
      <label>Instructions<textarea name="instructions" maxLength="10000" rows="3" /></label>
      <div className="form-grid">
        <label>Submission deadline<input name="dueAt" type="datetime-local" required /></label>
        <label>Maximum video length<select name="videoMaxMinutes" defaultValue="10"><option value="10">10 minutes</option><option value="15">15 minutes</option><option value="20">20 minutes</option><option value="30">30 minutes</option></select></label>
      </div>
      <fieldset><legend>Submission criteria</legend><div className="criteria-grid">
        <label><input type="checkbox" name="submissionType" value="document" defaultChecked />Word/PDF documents</label>
        <label><input type="checkbox" name="submissionType" value="image" defaultChecked />Images</label>
        <label><input type="checkbox" name="submissionType" value="video" defaultChecked />Presentation videos</label>
      </div></fieldset>
      <label>Assignment document (Word/PDF, up to 10 MB)<input type="file" name="document" accept=".doc,.docx,.pdf" /></label>
      <label>MP4 or WebM video guide (up to 50 MB)<input type="file" name="video" accept=".mp4,.webm" /></label>
      <p className="muted small-text">Attach at least one assignment document or video guide.</p>
      <button className="button button-primary button-small" disabled={busy}>{busy ? 'Saving…' : 'Add assignment'}</button>
    </form>}
  </div>;
}
