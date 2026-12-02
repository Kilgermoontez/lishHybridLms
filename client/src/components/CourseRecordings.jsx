import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Notice } from './shared/Ui';

export default function CourseRecordings({ courseId, refreshKey = 0 }) {
  const [recordings, setRecordings] = useState([]);
  const [error, setError] = useState('');
  const [link, setLink] = useState('');
  const path = `/live-courses/${courseId}/recordings`;
  useEffect(() => {
    api(path).then(result => setRecordings(result.recordings)).catch(requestError => setError(requestError.message));
  }, [path, refreshKey]);

  async function open(recording, part) {
    setError('');
    setLink('');
    try {
      const result = await api(`${path}/${recording.id}/${part}`);
      setLink(result.url);
    } catch (requestError) { setError(requestError.message); }
  }

  return <div className="form-stack">
    <Notice>{error}</Notice>
    {!recordings.length && <p className="muted small-text">No available recordings.</p>}
    {recordings.map(recording => <div key={recording.id}>
      <p>Recorded {new Date(recording.started_at).toLocaleString()}{recording.status === 'ready' ? ` · Available until ${new Date(recording.expires_at).toLocaleString()}` : ''}</p>
      {recording.status !== 'ready' && <p>{recording.status === 'failed' ? 'Recording could not be saved. Check the server logs and cloud storage configuration.' : 'Recording is in progress or being finalized.'}</p>}
      {Array.from({ length: recording.parts }, (_, index) => <button key={index} type="button" className="button button-secondary button-small" onClick={() => open(recording, index)}>Open part {index + 1}</button>)}
    </div>)}
    {link && <p><a className="text-link" href={link} target="_blank" rel="noreferrer">Open recording (link expires in one minute)</a></p>}
  </div>;
}
