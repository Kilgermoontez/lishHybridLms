import { useEffect, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { api } from '../lib/api';
import { Notice, PageHeader } from '../components/shared/Ui';
import IdentityDocuments from '../components/IdentityDocuments';
import PasswordStrength from '../components/PasswordStrength';

export default function Profile() {
  const { user, updateProfile, completePasswordReset } = useAuth();
  const [fullName, setFullName] = useState(user.full_name || '');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const [enrollments, setEnrollments] = useState([]);
  const [password, setPassword] = useState('');
  const [picturePreview, setPicturePreview] = useState('');
  const [application, setApplication] = useState(null);

  useEffect(() => {
    if (user.role === 'student') {
      Promise.all([api('/identity-documents/enrollments'), api('/profile')])
        .then(([result, profile]) => {
          setEnrollments(result.enrollments);
          setApplication(profile.application);
          if (profile.application) {
            setFullName([profile.application.first_name, profile.application.middle_name, profile.application.last_name].filter(Boolean).join(' '));
          }
        })
        .catch(requestError => setError(requestError.message));
    }
  }, [user.role]);

  async function saveProfile(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await updateProfile(new FormData(event.currentTarget));
      setMessage('Profile updated successfully.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    setBusy(true);
    setError('');
    try {
      const result = await api('/auth/password/otp', { method: 'POST' });
      setChallengeId(result.challengeId);
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (data.get('password') !== data.get('confirmation')) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await completePasswordReset(String(data.get('password')), challengeId, String(data.get('code')));
      setChallengeId('');
      setMessage('');
      setPassword('');
      form.reset();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader eyebrow="ACCOUNT" title="My profile" description="Update your details and secure your account." />
      <Notice>{error}</Notice><Notice tone="success">{message}</Notice>
      <section className="content-card form-card">
        <h2>Profile details</h2>
        <form className="form-stack" onSubmit={saveProfile}>
          <label>Full name<input name="fullName" minLength="2" maxLength="120" value={fullName} onChange={event => setFullName(event.target.value)} required /></label>
          <label>Email address<input value={user.email} disabled /></label>
          {(picturePreview || user.profile_image_url) && <img className="profile-image-preview" src={picturePreview || user.profile_image_url} alt="Profile preview" />}
          <label>Profile picture<input name="picture" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
            const file = event.target.files[0];
            setPicturePreview(current => { if (current) URL.revokeObjectURL(current); return file ? URL.createObjectURL(file) : ''; });
          }} /></label>
          <span className="muted small-text">JPEG, PNG or WebP, up to 3 MB.</span>
          {user.role === 'student' && application && <div className="form-stack application-profile-fields">
            <h3>Application details</h3>
            <div className="form-grid">
              <label>First name<input name="firstName" value={application.first_name || ''} onChange={event => setApplication({ ...application, first_name: event.target.value, })} required /></label>
              <label>Middle name<input name="middleName" value={application.middle_name || ''} onChange={event => setApplication({ ...application, middle_name: event.target.value })} /></label>
              <label>Last name<input name="lastName" value={application.last_name || ''} onChange={event => setApplication({ ...application, last_name: event.target.value })} required /></label>
              <label>Phone / WhatsApp<input name="phone" value={application.phone || ''} onChange={event => setApplication({ ...application, phone: event.target.value })} required /></label>
              <label>Country<input name="country" value={application.country || ''} onChange={event => setApplication({ ...application, country: event.target.value })} required /></label>
              <label>County / city<input name="residence" value={application.residence || ''} onChange={event => setApplication({ ...application, residence: event.target.value })} required /></label>
              <label>Gender<select name="gender" value={application.gender || ''} onChange={event => setApplication({ ...application, gender: event.target.value })} required><option value="">Select</option><option>Male</option><option>Female</option><option>Prefer not to say</option></select></label>
              <label>Date of birth<input type="date" name="birthDate" value={application.birth_date ? String(application.birth_date).slice(0, 10) : ''} onChange={event => setApplication({ ...application, birth_date: event.target.value })} required /></label>
              <label>ID / Passport / Refugee ID<input name="identificationNumber" value={application.identification_number || ''} onChange={event => setApplication({ ...application, identification_number: event.target.value })} /></label>
              <label>Education level<select name="educationLevel" value={application.education_level || ''} onChange={event => setApplication({ ...application, education_level: event.target.value })}><option value="secondary">Secondary school</option><option value="certificate">Certificate</option><option value="diploma">Diploma</option><option value="degree">Bachelor’s degree</option><option value="postgraduate">Postgraduate</option><option value="other">Other</option></select></label>
              <label>Computer access<select name="hasLaptop" value={application.has_laptop || 'no'} onChange={event => setApplication({ ...application, has_laptop: event.target.value })}><option value="no">No — lab access</option><option value="yes">Yes</option></select></label>
              {application.has_laptop === 'yes' && <><label>RAM<select name="laptopRam" value={application.laptop_ram || ''} onChange={event => setApplication({ ...application, laptop_ram: event.target.value })}><option value="">Select RAM</option><option>4GB</option><option>8GB</option><option>16GB+</option></select></label>
                <label>Operating system<select name="operatingSystem" value={application.operating_system || ''} onChange={event => setApplication({ ...application, operating_system: event.target.value })}><option value="">Select OS</option><option>Windows</option><option>Linux</option><option>macOS</option></select></label></>}
              <label>Current status<input name="occupation" value={application.occupation || ''} onChange={event => setApplication({ ...application, occupation: event.target.value })} /></label>
              {['Student', 'Industrial attachment'].includes(application.occupation) && <label>Institution<input name="institutionName" value={application.institution_name || ''} onChange={event => setApplication({ ...application, institution_name: event.target.value })} /></label>}
              <label>How you heard about us<input name="heardFrom" value={application.heard_from || ''} onChange={event => setApplication({ ...application, heard_from: event.target.value })} /></label>
            </div>
            <label>Why you chose this course<textarea name="motivation" rows="3" value={application.motivation || ''} onChange={event => setApplication({ ...application, motivation: event.target.value })} /></label>
          </div>}
          <button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
        </form>
      </section>
      {user.role === 'student' && <section className="content-card form-card">
        <h2>Certificate documents</h2>
        {enrollments.length ? enrollments.map(enrollment => <details key={enrollment.id}>
          <summary>{enrollment.title} {enrollment.registration_number && `(${enrollment.registration_number})`}</summary>
          <IdentityDocuments enrollmentId={enrollment.id} />
        </details>) : <p className="muted">Identity documents can be uploaded after a course application is accepted.</p>}
      </section>}
      <section className="content-card form-card">
        <h2>Change password</h2>
        <p>We will email a verification code before changing your password.</p>
        <form className="form-stack" onSubmit={changePassword}>
          <label>New password<input name="password" type="password" minLength="10" maxLength="128" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} required /><PasswordStrength password={password} /></label>
          <label>Confirm password<input name="confirmation" type="password" minLength="10" maxLength="128" autoComplete="new-password" required /></label>
          <button type="button" className="button button-secondary" disabled={busy} onClick={sendCode}>{challengeId ? 'Send a new code' : 'Send verification code'}</button>
          {challengeId && <label>Email verification code<input name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength="6" required /></label>}
          <button className="button button-primary" disabled={busy || !challengeId}>Change password</button>
        </form>
      </section>
    </>
  );
}
