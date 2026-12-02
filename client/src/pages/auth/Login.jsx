import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/useAuth';
import BrandMark from '../../components/BrandMark';

export default function Login() {
  const { user, login, verifyLoginOtp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [challenge, setChallenge] = useState(null);

  if (user) return <Navigate to={`/${user.role}`} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    const data = new FormData(event.currentTarget);
    const credentials = Object.fromEntries(data.entries());
    try {
      if (challenge) {
        const currentUser = await verifyLoginOtp({
          challengeId: challenge.challengeId,
          code: credentials.code,
        });
        navigate(`/${currentUser.role}`, { replace: true });
        return;
      }

      const currentUser = await login(credentials);
      if (currentUser.requiresOtp) {
        setChallenge(currentUser);
        return;
      }
      navigate(`/${currentUser.role}`, { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <BrandMark />
        <p className="eyebrow">LISH LEARNING HUB</p>
        <h1>{challenge ? 'Check your email' : 'Welcome back'}</h1>
        <p className="muted">{challenge
          ? `Enter the six-digit sign-in code we sent to ${challenge.email}. It expires in 10 minutes.`
          : 'Sign in to continue to your learning space.'}</p>
        {location.state?.message && <p role="status" className="form-success">{location.state.message}</p>}
        <form className="form-stack" onSubmit={handleSubmit}>
          {challenge && (
            <label>
              Email verification code
              <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" placeholder="000000" required autoFocus />
            </label>
          )}
          {!challenge && <>
            <label>
              Email address
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Password</span>
                <Link to="/forgot-password" style={{ fontSize: '0.85em', textDecoration: 'none' }}>
                  Forgot password?
                </Link>
              </div>
              <span className="password-field">
                <input name="password" type={passwordVisible ? 'text' : 'password'} autoComplete="current-password" required />
                <button className="password-visibility" type="button" onClick={() => setPasswordVisible(visible => !visible)} aria-label={passwordVisible ? 'Hide password' : 'Show password'} title={passwordVisible ? 'Hide password' : 'Show password'}>
                  {passwordVisible ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c5.4 0 9 7 9 7a15.7 15.7 0 0 1-3.1 3.8M6.2 6.2C3.9 7.7 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 3-.5" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
                  )}
                </button>
              </span>
            </label>
          </>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary button-wide" disabled={submitting}>
            {submitting ? 'Please wait…' : challenge ? 'Verify and sign in' : 'Continue'}
          </button>
        </form>
        {challenge && <p className="auth-switch"><button type="button" className="auth-back-button" onClick={() => { setChallenge(null); setError(''); }}>Back to sign in</button></p>}
      </section>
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