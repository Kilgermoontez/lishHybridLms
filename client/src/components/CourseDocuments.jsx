import { useCallback, useEffect, useState } from 'react';
import { api, downloadFile } from '../lib/api';
import { Notice } from './shared/Ui';

const labels = { syllabus: 'Syllabus', module: 'Module', material: 'Course material', timetable: 'Timetable' };

export default function CourseDocuments({ courseId, modules = [], editable = false, publicOnly = false, onChanged }) {
  const [documents, setDocuments] = useState([]);
  const [section, setSection] = useState('syllabus');
  const [moduleTitle, setModuleTitle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = publicOnly ? `/public/courses/${courseId}/documents` : `/course-documents/${courseId}`;
  const load = useCallback(async () => {
    const result = await api(path);
    setDocuments(result.documents);
  }, [path]);

  useEffect(() => {
    api(path).then(result => setDocuments(result.documents))
      .catch(loadError => setError(loadError.message));
  }, [path]);

  async function upload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await api(path, { method: 'POST', body });
      form.reset();
      setSection('syllabus');
      setModuleTitle('');
      await load();
      if (onChanged) await onChanged();
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(document) {
    if (!window.confirm(`Delete "${document.filename || document.external_url}"?`)) return;
    setError('');
    try {
      await api(`${path}/${document.id}`, { method: 'DELETE' });
      await load();
      if (onChanged) await onChanged();
    } catch (removeError) {
      setError(removeError.message);
    }
  }

  async function download(document) {
    setError('');
    try {
      await downloadFile(`${path}/${document.id}`, document.filename);
    } catch (downloadError) {
      setError(downloadError.message);
    }
  }

  return (
    <div className="course-documents">
      <Notice>{error}</Notice>
      {documents.length ? <ul>
        {documents.map(document => <li key={document.id}>
          {document.external_url
            ? <a className="text-link" href={document.external_url} target="_blank" rel="noreferrer">{document.filename}</a>
            : <button type="button" className="text-link" onClick={() => download(document)}>{document.filename}</button>}
          {' '}<span className="muted small-text">({labels[document.section]}{document.module_title ? `: ${document.module_title}` : ''})</span>
          {editable && <button type="button" className="button button-quiet button-small danger-text" onClick={() => remove(document)}>Delete</button>}
        </li>)}
      </ul> : <p className="muted small-text">No documents uploaded yet.</p>}
      {editable && <form className="form-stack" onSubmit={upload}>
        <label>Document section<select name="section" value={section} onChange={event => setSection(event.target.value)}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {section === 'module' && <label>Module<select name="moduleTitle" value={moduleTitle} onChange={event => setModuleTitle(event.target.value)} required><option value="">Select a module</option>{modules.map((module, index) => <option key={`${module.title}-${index}`} value={module.title}>{module.title}</option>)}</select></label>}
        <label>Word, Excel, PDF, image, MP4 or WebM (up to 50 MB)<input type="file" name="file" accept=".doc,.docx,.xls,.xlsx,.pdf,.jpg,.jpeg,.png,.webp,.mp4,.webm" /></label>
        <label>Syllabus or material link<input type="url" name="externalUrl" placeholder="https://…" /></label>
        <button className="button button-secondary button-small" disabled={busy}>{busy ? 'Uploading…' : 'Add resource'}</button>
        <p className="muted small-text">Add a file, a link, or both in the same submission. They will be saved as separate resources. Syllabus resources are public when this course is published; other resources are available to enrolled students.</p>
      </form>}
    </div>
  );
}
