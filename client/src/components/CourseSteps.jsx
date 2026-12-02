import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Notice } from './shared/Ui';

export default function CourseSteps({ courseId, editable = false }) {
  const [steps, setSteps] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const path = `/course-steps/${courseId}`;
  const load = useCallback(async () => {
    const result = await api(path);
    setSteps(result.steps);
  }, [path]);

  useEffect(() => {
    api(path).then(result => setSteps(result.steps)).catch(loadError => setError(loadError.message));
  }, [path]);

  async function add(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    try {
      await api(editing ? `${path}/${editing.id}` : path, { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(data) });
      form.reset();
      setEditing(null);
      await load();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function update(step, completed) {
    setBusy(true);
    setError('');
    try {
      await api(`${path}/${step.id}/progress`, { method: 'PUT', body: JSON.stringify({ completed }) });
      await load();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function remove(step) {
    if (!window.confirm(`Delete "${step.title}" and its completion records?`)) return;
    setBusy(true);
    setError('');
    try {
      await api(`${path}/${step.id}`, { method: 'DELETE' });
      await load();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  const remaining = steps.filter(step => !step.completed_at).reduce((sum, step) => sum + Number(step.estimated_hours), 0);
  return <div className="form-stack">
    <Notice>{error}</Notice>
    {!editable && steps.length > 0 && <p>Estimated study time remaining: <strong>{remaining.toFixed(1)} hours</strong> ({steps.filter(step => step.completed_at).length} of {steps.length} steps completed).</p>}
    {steps.length ? <ol>{steps.map(step => <li key={step.id}>
      {!editable && <input type="checkbox" aria-label={`Mark ${step.title} complete`} checked={!!step.completed_at} disabled={busy} onChange={event => update(step, event.target.checked)} />}
      {' '}<strong>{step.position}. {step.title}</strong> · {Number(step.estimated_hours)} hours
      {step.instructions && <p>{step.instructions}</p>}
      {editable && <><button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => setEditing(step)}>Edit step</button> <button type="button" className="button button-quiet button-small danger-text" disabled={busy} onClick={() => remove(step)}>Delete step</button></>}
    </li>)}</ol> : <p className="muted small-text">No learning steps have been added yet.</p>}
    {editable && <form key={editing?.id || 'new'} className="form-stack" onSubmit={add}>
      <label>Step title<input name="title" minLength="2" maxLength="160" defaultValue={editing?.title || ''} required /></label>
      <label>Instructions<textarea name="instructions" maxLength="10000" rows="3" defaultValue={editing?.instructions || ''} /></label>
      <label>Step number<input name="position" type="number" min="1" max="1000" defaultValue={editing?.position || steps.length + 1} required /></label>
      <label>Estimated study hours<input name="estimatedHours" type="number" min="0.01" max="10000" step="0.01" defaultValue={editing?.estimated_hours || ''} required /></label>
      <button className="button button-secondary button-small" disabled={busy}>{editing ? 'Save learning step' : 'Add learning step'}</button>
      {editing && <button type="button" className="button button-quiet button-small" onClick={() => setEditing(null)}>Cancel editing</button>}
    </form>}
  </div>;
}
