import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import { api } from '../../lib/api';
import PasswordStrength from '../../components/PasswordStrength';
import BrandMark from '../../components/BrandMark';

export default function PasswordReset() {
  const { user, completePasswordReset, logout } = useAuth();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');

  if (!user) return <Navigate to="/login" replace />;
  if (!user.must_reset_password) return <Navigate to={`/${user.role}`} replace />;

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') || '');
    const confirmation = String(form.get('confirmation') || '');
    if (password !== confirmation) {
      setError('The passwords do not match.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await completePasswordReset(password, challengeId, String(form.get('code') || ''));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function sendCode() {
    setSaving(true);
    setError('');
    try {
      const result = await api('/auth/password/otp', { method: 'POST' });
      setChallengeId(result.challengeId);
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <BrandMark />
        <p className="eyebrow">ACCOUNT SECURITY</p>
        <h1>Set a new password</h1>
        <p className="muted">An administrator requires you to update your password before continuing.</p>
        <form className="form-stack" onSubmit={submit}>
          <label>
            New password
            <span className="password-field">
              <input name="password" type={passwordVisible ? 'text' : 'password'} minLength="10" maxLength="128" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} required />
              <button className="password-visibility" type="button" onClick={() => setPasswordVisible(visible => !visible)} aria-label={passwordVisible ? 'Hide password' : 'Show password'} title={passwordVisible ? 'Hide password' : 'Show password'}>
                {passwordVisible ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c5.4 0 9 7 9 7a15.7 15.7 0 0 1-3.1 3.8M6.2 6.2C3.9 7.7 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 3-.5" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
                )}
              </button>
            </span>
            <PasswordStrength password={password} />
          </label>
          <label>
            Confirm new password
            <input name="confirmation" type={passwordVisible ? 'text' : 'password'} minLength="10" maxLength="128" autoComplete="new-password" required />
          </label>
          <button type="button" className="button button-secondary button-wide" onClick={sendCode} disabled={saving}>{challengeId ? 'Send a new code' : 'Send verification code'}</button>
          {message && <p role="status">{message}</p>}
          {challengeId && <label>Email verification code<input name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength="6" required /></label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary button-wide" disabled={saving || !challengeId}>
            {saving ? 'Updating…' : 'Update password'}
          </button>
          <button type="button" className="button button-secondary button-wide" onClick={logout} disabled={saving}>
            Sign out
          </button>
        </form>
      </section>
      
      {/* Added the exact same aside block from Login.jsx */}
      <aside className="auth-aside">
        <div className="aside-orbit orbit-one" />
        <div className="aside-orbit orbit-two" />
        <div className="aside-copy">
          <span className="pill pill-light">Learn at your pace</span>
          <h2>Make room for what’s next.</h2>
          <p>One place for your courses, progress, and the people guiding your learning.</p>
        </div>
        <div className="aside-stat"><strong>01</strong><span>Discover a course<br />that moves you forward</span></div>
      </aside>
    </main>
  );
}