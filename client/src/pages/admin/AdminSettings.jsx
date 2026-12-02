import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Notice, PageHeader } from '../../components/shared/Ui';

const emptySettings = {
  semesterName: '',
  semesterStart: '',
  semesterEnd: '',
  campusName: '',
  campusAddress: '',
  timezone: 'Africa/Nairobi',
};

export default function AdminSettings() {
  const [settings, setSettings] = useState(emptySettings);
  const [mpesa, setMpesa] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api('/admin/settings')
      .then(result => {
        setSettings({ ...emptySettings, ...result.settings });
        setMpesa(result.mpesa);
      })
      .catch(requestError => setError(requestError.message));
  }, []);

  async function saveSettings(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const result = await api('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings({ ...emptySettings, ...result.settings });
      setMpesa(result.mpesa);
      setSuccess('Platform settings saved.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader eyebrow="PLATFORM CONTROL" title="Campus & semester settings" description="Manage the shared details used across course scheduling and hybrid attendance." />
      <Notice>{error}</Notice><Notice tone="success">{success}</Notice>
      <section className="content-card form-card">
        <div className="section-heading"><div><p className="eyebrow">ACADEMIC CALENDAR</p><h2>Semester and campus</h2></div></div>
        <form className="course-form" onSubmit={saveSettings}>
          <label>Semester name<input value={settings.semesterName} maxLength="100" onChange={event => setSettings({ ...settings, semesterName: event.target.value })} placeholder="e.g. January–April 2027" /></label>
          <div className="form-grid">
            <label>Semester starts<input type="date" value={settings.semesterStart} onChange={event => setSettings({ ...settings, semesterStart: event.target.value })} /></label>
            <label>Semester ends<input type="date" value={settings.semesterEnd} onChange={event => setSettings({ ...settings, semesterEnd: event.target.value })} /></label>
            <label>Campus name<input value={settings.campusName} maxLength="120" onChange={event => setSettings({ ...settings, campusName: event.target.value })} placeholder="Main campus" /></label>
            <label>Timezone<input value={settings.timezone} maxLength="80" onChange={event => setSettings({ ...settings, timezone: event.target.value })} placeholder="Africa/Nairobi" /></label>
          </div>
          <label>Campus location<input value={settings.campusAddress} maxLength="300" onChange={event => setSettings({ ...settings, campusAddress: event.target.value })} placeholder="Street, town, and directions" /></label>
          <div className="form-actions"><span className="muted small-text">These settings are visible only to authorized staff.</span><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save platform settings'}</button></div>
        </form>
      </section>
      <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">PAYMENT GATEWAY</p><h2>M-Pesa Daraja</h2></div></div>
        <div className="content-card health-row">
          <div className={`health-mark ${mpesa?.configured ? '' : 'health-mark-warning'}`}>{mpesa?.configured ? '✓' : '!'}</div>
          <div>
            <strong>{mpesa?.configured ? `Credentials configured · ${mpesa.mode}` : 'Configuration incomplete'}</strong>
            <p>{mpesa?.configured
              ? 'Daraja keys are kept on the server and are never shown in this dashboard.'
              : `Add the missing server environment variables: ${(mpesa?.missing || []).join(', ') || 'loading status'}.`}</p>
          </div>
          <span className="health-status">{mpesa?.configured ? 'Server-side only' : 'Action needed'}</span>
        </div>
        <p className="field-note">Never paste consumer keys or passkeys into a browser form. Production STK requests are sent only by the server.</p>
      </section>
    </>
  );
}
