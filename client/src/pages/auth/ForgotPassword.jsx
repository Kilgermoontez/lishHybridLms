import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { Notice } from '../../components/shared/Ui';
import PasswordStrength from '../../components/PasswordStrength';
import BrandMark from '../../components/BrandMark';

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [stage, setStage] = useState('email'); // 'email', 'otp', 'password'
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  
  // Secure tokens from the backend
  const [challengeId, setChallengeId] = useState('');
  const [resetToken, setResetToken] = useState('');
  
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordValue, setPasswordValue] = useState('');

  // Stage 1: Request OTP
  async function handleRequestOtp(event) {
    event.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const result = await api('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setChallengeId(result.challengeId); // Save the challenge ID required to verify the OTP
      setSuccess(result.message || `A 6-digit verification code has been sent to ${email}.`);
      setStage('otp');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  // Stage 2: Verify OTP
  async function handleVerifyOtp(event) {
    event.preventDefault();
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const result = await api('/auth/verify-reset-otp', {
        method: 'POST',
        body: JSON.stringify({ challengeId, code: otp }), // Send challengeId instead of email
      });
      setResetToken(result.resetToken); // Save the strict temporary reset token
      setSuccess(result.message || 'Code verified. Please set your new password.');
      setStage('password');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  // Stage 3: Set New Password
  async function handleResetPassword(event) {
    event.preventDefault();
    setError('');
    setSuccess('');
    
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') || '');
    const confirmation = String(form.get('confirmation') || '');
    
    if (password !== confirmation) {
      setError('The passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ resetToken, newPassword: password }), // Send the reset token to authorize the change
      });
      
      navigate('/login', { state: { message: 'Your password has been reset successfully. You can now sign in.' } });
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
        <p className="eyebrow">ACCOUNT RECOVERY</p>
        
        {stage === 'email' && <h1>Reset your password</h1>}
        {stage === 'otp' && <h1>Check your email</h1>}
        {stage === 'password' && <h1>Create new password</h1>}

        <p className="muted">
          {stage === 'email' && 'Enter the email address associated with your account and we will send you a verification code.'}
          {stage === 'otp' && 'Enter the 6-digit code we just sent to your email address. It expires in 10 minutes.'}
          {stage === 'password' && 'Your identity has been verified. Please choose a new, secure password.'}
        </p>

        <Notice>{error}</Notice>
        <Notice tone="success">{success}</Notice>

        {/* STAGE 1: EMAIL ENTRY */}
        {stage === 'email' && (
          <form className="form-stack" onSubmit={handleRequestOtp}>
            <label>
              Email address
              <input 
                type="email" 
                value={email} 
                onChange={e => setEmail(e.target.value)} 
                autoComplete="email" 
                required 
                autoFocus 
              />
            </label>
            <button className="button button-primary button-wide" disabled={submitting}>
              {submitting ? 'Sending code…' : 'Send verification code'}
            </button>
            <p className="auth-switch">
              Remember your password? <Link to="/login">Back to sign in</Link>
            </p>
          </form>
        )}

        {/* STAGE 2: OTP ENTRY */}
        {stage === 'otp' && (
          <form className="form-stack" onSubmit={handleVerifyOtp}>
            <label>
              Verification code
              <input 
                type="text" 
                value={otp} 
                onChange={e => setOtp(e.target.value)} 
                inputMode="numeric" 
                autoComplete="one-time-code" 
                pattern="[0-9]{6}" 
                maxLength="6" 
                placeholder="000000" 
                required 
                autoFocus 
              />
            </label>
            <button className="button button-primary button-wide" disabled={submitting}>
              {submitting ? 'Verifying…' : 'Verify code'}
            </button>
            <p className="auth-switch">
              <button type="button" className="auth-back-button" onClick={() => { setStage('email'); setError(''); setSuccess(''); }}>
                Use a different email
              </button>
            </p>
          </form>
        )}

        {/* STAGE 3: NEW PASSWORD ENTRY */}
        {stage === 'password' && (
          <form className="form-stack" onSubmit={handleResetPassword}>
            <label>
              New password
              <span className="password-field">
                <input name="password" type={passwordVisible ? 'text' : 'password'} minLength="10" maxLength="128" autoComplete="new-password" value={passwordValue} onChange={event => setPasswordValue(event.target.value)} required autoFocus />
                <button className="password-visibility" type="button" onClick={() => setPasswordVisible(visible => !visible)} aria-label={passwordVisible ? 'Hide password' : 'Show password'} title={passwordVisible ? 'Hide password' : 'Show password'}>
                  {passwordVisible ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c5.4 0 9 7 9 7a15.7 15.7 0 0 1-3.1 3.8M6.2 6.2C3.9 7.7 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 3-.5" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>
                  )}
                </button>
              </span>
              <PasswordStrength password={passwordValue} />
            </label>
            <label>
              Confirm new password
              <input name="confirmation" type={passwordVisible ? 'text' : 'password'} minLength="10" maxLength="128" autoComplete="new-password" required />
            </label>
            <button className="button button-primary button-wide" disabled={submitting}>
              {submitting ? 'Updating password…' : 'Reset password'}
            </button>
          </form>
        )}
      </section>
      
      {/* Visual Side Banner (Matches Login) */}
      <aside className="auth-aside">
        <div className="aside-orbit orbit-one" />
        <div className="aside-orbit orbit-two" />
        <div className="aside-copy">
          <span className="pill pill-light">Secure your account</span>
          <h2>Protect your learning journey.</h2>
          <p>We ensure your progress, credentials, and information are always kept safe.</p>
        </div>
        <div className="aside-stat"><strong>🔒</strong><span>Account Recovery<br />Powered by Lish</span></div>
      </aside>
    </main>
  );
}