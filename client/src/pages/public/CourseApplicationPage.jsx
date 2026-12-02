import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api, formatDate, formatKes } from '../../lib/api';
import { Notice, RealtimeSearch } from '../../components/shared/Ui';
import { PublicFooter, PublicHeader } from '../../components/PublicShell';

const initialApplication = {
  firstName: '',
  middleName: '',
  lastName: '',
  email: '',
  phone: '',
  educationLevel: '',
  hasLaptop: 'no',
  laptopRam: '',
  operatingSystem: '',
  gender: '',
  birthDate: '',
  country: '',
  residence: '',
  identificationNumber: '',
  heardFrom: '',
  occupation: '',
  institutionName: '',
  motivation: '',
  contactConsent: false,
};

const educationOptions = [
  ['secondary', 'Secondary school'],
  ['certificate', 'Certificate'],
  ['diploma', 'Diploma'],
  ['degree', 'Bachelor’s degree'],
  ['postgraduate', 'Postgraduate'],
  ['other', 'Other'],
];

export default function CourseApplicationPage() {
  const { courseId } = useParams();
  const navigate = useNavigate();
  
  const [course, setCourse] = useState(null);
  const [courses, setCourses] = useState([]);
  const [courseSearch, setCourseSearch] = useState('');
  const [application, setApplication] = useState(initialApplication);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [step, setStep] = useState(1);
  const steps = ['Personal', 'Contact', 'Equipment', 'Background', 'Review'];

  useEffect(() => {
    // Fetch the specific course details to verify it exists and show its title
    api('/public/courses')
      .then(result => {
        const foundCourse = result.courses.find(c => c.id === courseId);
        setCourses(result.courses);
        if (foundCourse) {
          setCourse(foundCourse);
        } else {
          setError('Course not found. It may have been removed or unpublished.');
        }
      })
      .catch(requestError => setError(requestError.message))
      .finally(() => setLoading(false));
  }, [courseId]);

  async function submitApplication(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const result = await api(`/public/courses/${courseId}/applications`, {
        method: 'POST',
        body: JSON.stringify(application),
      });
      setSuccess(result.message);
      setApplication(initialApplication);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  function update(field, value) {
    setApplication(current => ({ ...current, [field]: value }));
  }

  function next(event) {
    event.preventDefault();
    const form = event.currentTarget.closest('form');
    const fields = [...form.querySelectorAll('[data-step-field]')];
    if (fields.some(field => !field.reportValidity())) return;
    setStep(current => Math.min(5, current + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (loading) {
    return <div className="public-loading">Loading application details...</div>;
  }

  return (
    <div className="public-site">
      <PublicHeader />

      <main style={{ padding: '60px 20px', maxWidth: '800px', margin: '0 auto' }}>
        <div className="public-apply-copy" style={{ marginBottom: '30px' }}>
          <span className="public-kicker">APPLICATION FORM</span>
          <h2>Apply for {course ? course.title : 'Course'}</h2>
          <p>Tell us a little about yourself. Our admissions team will review your application and email you with the next steps.</p>
          <p>Already a student? Apply using the email address of your existing account.</p>
        </div>

        {error && !course && (
          <div style={{ marginBottom: '20px' }}>
            <Notice>{error}</Notice>
            <button className="button button-secondary" onClick={() => navigate('/')}>Return to Course Catalog</button>
          </div>
        )}

        <div className="course-switcher">
          <RealtimeSearch value={courseSearch} onChange={setCourseSearch} label="Search another course application" placeholder="Course title, category or level…" />
          {courseSearch.trim() && <div className="course-switcher-results">
            {courses.filter(item => `${item.title} ${item.category} ${item.level || ''}`.toLowerCase().includes(courseSearch.trim().toLowerCase())).slice(0, 6)
              .map(item => <button type="button" key={item.id} onClick={() => navigate(`/apply/${item.id}`)}>{item.title}<span>{item.category}</span></button>)}
          </div>}
        </div>

        {course && (
          <section className="content-card public-course-details" aria-label="Course details">
            <h2>About this course</h2>
            <p>{course.description || 'No description has been provided yet.'}</p>
            <p><strong>Fee:</strong> {Number(course.price) === 0 ? 'Free' : formatKes(course.price)}</p>
            <p><strong>Duration:</strong> {course.duration || 'Self-paced'}</p>
            <p><strong>Course dates:</strong> {course.start_date ? formatDate(course.start_date) : 'Not set'} to {course.end_date ? formatDate(course.end_date) : 'Not set'}</p>
            <p><strong>Learning mode:</strong> {course.delivery_mode === 'hybrid' ? 'Hybrid learning' : 'Online learning'}</p>
          </section>
        )}

        {course && (
          <form className="public-application-form" onSubmit={submitApplication}>
            <Notice>{error && !loading ? error : ''}</Notice>
            <Notice tone="success">{success}</Notice>
            {!success && <div className="application-progress">
              <div><strong>Step {step} of 5</strong><span>{steps[step - 1]}</span></div>
              <div className="application-progress-track"><span style={{ width: `${step * 20}%` }} /></div>
            </div>}
            {step === 1 && <div className="application-step">
              <h3>Personal details</h3>
              <div className="public-form-grid">
                <label>First name <span>*</span><input data-step-field value={application.firstName} onChange={event => update('firstName', event.target.value)} minLength="2" maxLength="80" autoComplete="given-name" required /></label>
                <label>Middle name<input data-step-field value={application.middleName} onChange={event => update('middleName', event.target.value)} maxLength="80" autoComplete="additional-name" /></label>
                <label>Last name <span>*</span><input data-step-field value={application.lastName} onChange={event => update('lastName', event.target.value)} minLength="2" maxLength="80" autoComplete="family-name" required /></label>
              </div>
              <label>Gender <span>*</span><select data-step-field value={application.gender} onChange={event => update('gender', event.target.value)} required><option value="">Select gender</option><option>Male</option><option>Female</option><option>Prefer not to say</option></select></label>
              <label>Date of birth <span>*</span><input data-step-field type="date" value={application.birthDate} onChange={event => update('birthDate', event.target.value)} required /></label>
              <label>National ID / Passport / Refugee ID number<input data-step-field value={application.identificationNumber} onChange={event => update('identificationNumber', event.target.value)} maxLength="80" /></label>
            </div>}
            {step === 2 && <div className="application-step">
              <h3>Contact and residence</h3>
              <div className="public-form-grid">
                <label>Email address <span>*</span><input data-step-field type="email" value={application.email} onChange={event => update('email', event.target.value)} maxLength="254" autoComplete="email" required /></label>
                <label>Phone / WhatsApp <span>*</span><input data-step-field type="tel" value={application.phone} onChange={event => update('phone', event.target.value)} minLength="7" maxLength="30" autoComplete="tel" placeholder="+254 7…" required /></label>
                <label>Country <span>*</span><input data-step-field value={application.country} onChange={event => update('country', event.target.value)} maxLength="120" required /></label>
                <label>County / city of residence <span>*</span><input data-step-field value={application.residence} onChange={event => update('residence', event.target.value)} maxLength="160" required /></label>
              </div>
            </div>}
            {step === 3 && <div className="application-step">
              <h3>Computer access</h3>
              <label>Do you own or have daily access to a personal laptop/computer? <span>*</span><select data-step-field value={application.hasLaptop} onChange={event => update('hasLaptop', event.target.value)} required><option value="no">No — I need lab access</option><option value="yes">Yes</option></select></label>
              {application.hasLaptop === 'yes' && <div className="public-form-grid">
                <label>RAM <span>*</span><select data-step-field value={application.laptopRam} onChange={event => update('laptopRam', event.target.value)} required><option value="">Select RAM</option><option>4GB</option><option>8GB</option><option>16GB+</option></select></label>
                <label>Operating system <span>*</span><select data-step-field value={application.operatingSystem} onChange={event => update('operatingSystem', event.target.value)} required><option value="">Select OS</option><option>Windows</option><option>Linux</option><option>macOS</option></select></label>
              </div>}
            </div>}
            {step === 4 && <div className="application-step">
              <h3>Education and background</h3>
              <label>Current status <span>*</span><select data-step-field value={application.occupation} onChange={event => update('occupation', event.target.value)} required><option value="">Select status</option><option>Student</option><option>Industrial attachment</option><option>Employed</option><option>Self-employed</option><option>Unemployed</option><option>Other</option></select></label>
              {['Student', 'Industrial attachment'].includes(application.occupation) && <label>Institution name <span>*</span><input data-step-field value={application.institutionName} onChange={event => update('institutionName', event.target.value)} maxLength="160" required /></label>}
              <label>Highest education level <span>*</span><select data-step-field value={application.educationLevel} onChange={event => update('educationLevel', event.target.value)} required><option value="">Select level</option>{educationOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label>How did you hear about us? <span>*</span><select data-step-field value={application.heardFrom} onChange={event => update('heardFrom', event.target.value)} required><option value="">Select source</option><option>Social Media</option><option>Friend/Alumni Referral</option><option>Website</option><option>Community Partner</option><option>Other</option></select></label>
            </div>}
            {step === 5 && <div className="application-step">
              <h3>Review and submit</h3>
              <p className="application-summary"><strong>{[application.firstName, application.middleName, application.lastName].filter(Boolean).join(' ')}</strong><br />{application.email} · {application.phone}<br />{application.country}, {application.residence}</p>
              <label>Why are you interested in this course? <span>*</span><textarea value={application.motivation} onChange={event => update('motivation', event.target.value)} minLength="20" maxLength="2000" rows="4" required /></label>
              <label className="public-consent"><input type="checkbox" checked={application.contactConsent} onChange={event => update('contactConsent', event.target.checked)} required /><span>I agree that Lish Learning Hub may contact me about this application.</span></label>
            </div>}
            {!success && <div className="application-wizard-actions">
              {step > 1 && <button type="button" className="button button-secondary" onClick={() => setStep(current => current - 1)}>Back</button>}
              {step < 5 && <button type="button" className="button button-primary" onClick={next}>Continue</button>}
              {step === 5 && <button className="button button-primary" disabled={submitting}>{submitting ? 'Sending application…' : 'Submit application'}</button>}
            </div>}
            {success && (
              <button type="button" className="button button-secondary button-wide" onClick={() => navigate('/')}>
                Return to Home
              </button>
            )}
            <small className="public-privacy">Your details are used only to review and follow up on your application.</small>
          </form>
        )}
      </main>
      
      <PublicFooter />
    </div>
  );
}