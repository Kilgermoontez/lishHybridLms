import { useCallback, useEffect, useState } from 'react';
import { api, downloadFile, formatDate } from '../lib/api';
import { Notice } from './shared/Ui';

export default function IdentityDocuments({ enrollmentId, administrator = false }) {
  const [documents, setDocuments] = useState([]);
  const [processedAt, setProcessedAt] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `/identity-documents/${enrollmentId}`;
  const load = useCallback(async () => {
    const result = await api(path);
    setDocuments(result.documents);
    setProcessedAt(result.processedAt);
  }, [path]);

  useEffect(() => {
    api(path).then(result => { setDocuments(result.documents); setProcessedAt(result.processedAt); })
      .catch(loadError => setError(loadError.message));
  }, [path]);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError('');
    try {
      await api(path, { method: 'POST', body: new FormData(form) });
      form.reset();
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function action(document, type) {
    setBusy(true);
    setError('');
    try {
      if (type === 'download') await downloadFile(`${path}/${document.id}`, document.filename);
      if (type === 'delete' && window.confirm('Delete this identity document?')) {
        await api(`${path}/${document.id}`, { method: 'DELETE' });
        await load();
      }
      if (type === 'processed' && window.confirm('Mark certificate processing complete? All identity documents will be deleted after 14 days.')) {
        await api(`${path}/processed`, { method: 'PATCH' });
        await load();
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Notice>{error}</Notice>
      <p className="muted small-text">Identity documents are private. They are deleted 14 days after an administrator marks certificate processing complete.{processedAt && ` Processed ${formatDate(processedAt)}.`}</p>
      {documents.length ? <ul>{documents.map(document => <li key={document.id}>
        <button type="button" className="text-link" disabled={busy} onClick={() => action(document, 'download')}>{document.filename}</button>
        {' '}<span className="muted small-text">{document.processed_at ? `Processed ${formatDate(document.processed_at)}` : 'Awaiting processing'}</span>
        <button type="button" className="button button-quiet button-small danger-text" disabled={busy} onClick={() => action(document, 'delete')}>Delete</button>
      </li>)}</ul> : <p className="muted small-text">No identity documents uploaded.</p>}
      {administrator && !processedAt && documents.length > 0 && <button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => action(null, 'processed')}>Mark certificate processed</button>}
      {!administrator && !processedAt && <form className="form-stack" onSubmit={submit}>
        <label>National ID or passport (PDF, JPEG, PNG or WebP; up to 10 MB)<input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required /></label>
        <label><input type="checkbox" name="consent" value="true" required /> I consent to use of this document for certificate processing.</label>
        <button className="button button-secondary button-small" disabled={busy}>{busy ? 'Uploading…' : 'Upload identity document'}</button>
      </form>}
    </div>
  );
}
