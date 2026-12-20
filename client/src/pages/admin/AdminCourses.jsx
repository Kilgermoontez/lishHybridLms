import { useCallback, useEffect, useState } from 'react';
import { api, formatDate, formatKes } from '../../lib/api';
import { CourseModuleList, EmptyState, Notice, PageHeader, RealtimeSearch, StatusBadge } from '../../components/shared/Ui';
import SemesterTimetable from '../../components/SemesterTimetable';
import CourseDocuments from '../../components/CourseDocuments';

// Dynamically get the backend URL based on your env variables (stripping out /api)
const BACKEND_URL = (import.meta.env.VITE_API_URL || '').replace(/\/api$/, '') || 'http://localhost:5001';

const emptyForm = {
  title: '',
  category: '',
  level: 'Beginner',
  duration: '6 months',
  startDate: '',
  endDate: '',
  applicationDeadline: '',
  completionAt: '',
  price: '0',
  description: '',
  content: '',
  deliveryMode: 'online',
  department: '',
  modulesText: '',
  schedule: [],
  status: 'draft',
  imageFile: null,
};

export default function AdminCourses() {
  const [courses, setCourses] = useState([]);
  const [tutors, setTutors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [actionId, setActionId] = useState('');

  const loadCourses = useCallback(async () => {
    try {
      const result = await api('/admin/courses');
      setCourses(result.courses);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  useEffect(() => {
    Promise.all([api('/admin/courses'), api('/admin/users'), api('/admin/departments')])
      .then(([courseResult, userResult, departmentResult]) => {
        setCourses(courseResult.courses);
        setTutors(userResult.users.filter(user => user.role === 'tutor' && user.is_active));
        setDepartments(departmentResult.departments);
      })
      .catch(requestError => setError(requestError.message));
  }, []);

  function editCourse(course) {
    setEditingId(course.id);
    setForm({
      title: course.title,
      category: course.category,
      level: course.level || 'Beginner',
      duration: course.duration || '6 months',
      startDate: course.start_date ? String(course.start_date).slice(0, 10) : '',
      endDate: course.end_date ? String(course.end_date).slice(0, 10) : '',
      applicationDeadline: course.application_deadline ? new Date(course.application_deadline).toLocaleString('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(' ', 'T') : '',
      completionAt: course.completion_at ? new Date(course.completion_at).toLocaleString('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(' ', 'T') : '',
      price: String(course.price),
      description: course.description || '',
      content: course.content || '',
      deliveryMode: course.delivery_mode || 'online',
      department: course.department || '',
      modulesText: (course.modules || []).map(module => module.title).join('\n'),
      schedule: course.schedule || [],
      status: course.status,
      imageFile: null,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetForm() {
    setEditingId('');
    setForm(emptyForm);
    setImagePreview('');
  }

  function calculateEndDate(startDate, duration) {
    if (!startDate) return '';
    const [amount, unit] = String(duration).split(' ');
    const date = new Date(`${startDate}T00:00:00`);
    const count = Number(amount);
    if (!Number.isFinite(count)) return '';
    date.setMonth(date.getMonth() + count * (unit?.startsWith('year') ? 12 : 1));
    return date.toISOString().slice(0, 10);
  }

  function updateCourseDates(field, value) {
    setForm(current => {
      const next = { ...current, [field]: value };
      if (next.startDate) next.endDate = calculateEndDate(next.startDate, next.duration);
      next.completionAt = next.endDate ? `${next.endDate}T23:59` : '';
      return next;
    });
  }

  async function saveCourse(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const formData = new FormData();
      
      Object.keys(form).forEach(key => {
        if (!['modulesText', 'schedule', 'imageFile'].includes(key)) {
          formData.append(key, ['completionAt', 'applicationDeadline'].includes(key) && form[key] ? new Date(form[key]).toISOString() : form[key]);
        }
      });

      const previousModules = courses.find(course => course.id === editingId)?.modules || [];
      const modules = form.modulesText.split(/\r?\n/).map(title => title.trim()).filter(Boolean)
        .map(title => previousModules.find(module => module.title === title) || { title, content: '', materials: [], assignment: '' });
      const schedule = form.schedule;
      
      formData.append('modules', JSON.stringify(modules));
      formData.append('schedule', JSON.stringify(schedule));

      if (form.imageFile) {
        formData.append('image', form.imageFile);
      }

      await api(editingId ? `/admin/courses/${editingId}` : '/admin/courses', {
        method: editingId ? 'PATCH' : 'POST',
        body: formData,
      });

      setSuccess(editingId ? 'Course updated.' : 'Course created.');
      resetForm();
      await loadCourses();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function setPayment(course, enabled) {
    setError('');
    setSuccess('');
    try {
      await api(`/admin/courses/${course.id}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      setSuccess(`M-Pesa payment turned ${enabled ? 'on' : 'off'} for ${course.title}.`);
      await loadCourses();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function removeCourse(course) {
    if (!window.confirm(`Delete "${course.title}"? Applications and enrollments for this course will also be removed.`)) return;
    setError('');
    try {
      await api(`/admin/courses/${course.id}`, { method: 'DELETE' });
      setSuccess('Course deleted.');
      if (editingId === course.id) resetForm();
      await loadCourses();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function changeStatus(course) {
    const status = course.status === 'published' ? 'draft' : 'published';
    setError('');
    setActionId(`status:${course.id}`);
    try {
      await api(`/admin/courses/${course.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setSuccess(`Course ${status === 'published' ? 'published' : 'moved to drafts'}.`);
      await loadCourses();
    } catch (requestError) {
      setError(requestError.message);
    } finally { setActionId(''); }
  }

  async function approveCourse(course) {
    setError('');
    setSuccess('');
    setActionId(`approve:${course.id}`);
    try {
      await api(`/admin/courses/${course.id}/approve`, {
        method: 'POST', body: JSON.stringify({ reviewVersion: course.review_version }),
      });
      setSuccess('Course approved. Review the details and use Publish when ready.');
      await loadCourses();
    } catch (requestError) {
      await loadCourses();
      setError(requestError.message);
    } finally { setActionId(''); }
  }

  async function assignTutor(courseId, tutorId) {
    if (!tutorId) return;
    setError('');
    try {
      await api(`/admin/courses/${courseId}/tutor`, {
        method: 'PATCH',
        body: JSON.stringify({ tutorId }),
      });
      setSuccess('Course tutor assigned.');
      await loadCourses();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  const matchesSearch = course => `${course.title} ${course.category} ${course.description || ''} ${course.level} ${course.tutor_name || ''} ${course.status}`
    .toLowerCase().includes(search.trim().toLowerCase());

  return (
    <>
      <PageHeader eyebrow="COURSE MANAGEMENT" title="Publish learning opportunities" description="Create courses for the public catalog and manage their availability." />
      <Notice>{error}</Notice><Notice tone="success">{success}</Notice>
      <section className="content-card form-card">
        <div className="section-heading"><div><p className="eyebrow">{editingId ? 'EDIT COURSE' : 'NEW COURSE'}</p><h2>{editingId ? 'Update course details' : 'Create a course'}</h2></div></div>
        <form className="course-form" onSubmit={saveCourse}>
          <label>Course title<input value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} minLength="3" maxLength="160" placeholder="e.g. Digital Marketing Essentials" required /></label>
          <div className="form-grid">
            <label>Category<input value={form.category} onChange={event => setForm({ ...form, category: event.target.value })} maxLength="80" placeholder="e.g. Business" required /></label>
            <label>Level<select value={form.level} onChange={event => setForm({ ...form, level: event.target.value })}><option>Beginner</option><option>Intermediate</option><option>Advanced</option><option>All levels</option></select></label>
            <label>Course duration<select value={form.duration} onChange={event => updateCourseDates('duration', event.target.value)}>
              <option>1 month</option><option>2 months</option><option>3 months</option><option>6 months</option><option>8 months</option><option>12 months</option><option>1 year</option><option>2 years</option><option>3 years</option>
            </select></label>
            <label>Course start date<input type="date" value={form.startDate} onChange={event => updateCourseDates('startDate', event.target.value)} required /></label>
            <label>Calculated end date<input type="date" value={form.endDate} readOnly required /><span className="field-note">Calculated automatically from the selected duration.</span></label>
            <label>Application deadline<input type="datetime-local" value={form.applicationDeadline} onChange={event => setForm({ ...form, applicationDeadline: event.target.value })} /><span className="field-note">After this time the course is automatically removed from public course listings.</span></label>
            <label>Automatic completion time<input type="datetime-local" value={form.completionAt} onChange={event => setForm({ ...form, completionAt: event.target.value })} /><span className="field-note">Defaults to 23:59 on the calculated end date.</span></label>
            <label>Price (KES)<input type="number" min="0" step="1" value={form.price} onChange={event => setForm({ ...form, price: event.target.value })} required /><span className="field-note">Changes update unpaid student fees; paid fees stay unchanged. Pending M-Pesa requests must be resolved first.</span></label>
            <label>Publication status<select value={form.status} onChange={event => setForm({ ...form, status: event.target.value })}><option value="draft">Save as draft</option><option value="published" disabled={courses.find(course => course.id === editingId)?.review_status === 'pending'}>Publish now</option></select></label>
            <label>Learning format<select value={form.deliveryMode} onChange={event => setForm({ ...form, deliveryMode: event.target.value })}><option value="online">Online only</option><option value="hybrid">Hybrid campus + online</option></select></label>
            <label>Department<select value={form.department} onChange={event => setForm({ ...form, department: event.target.value })}>
              <option value="">No department</option>
              {form.department && !departments.some(department => department.name === form.department) && <option value={form.department}>{form.department}</option>}
              {departments.map(department => <option key={department.id} value={department.name}>{department.name}</option>)}
            </select></label>
            <label>Upload Course Image
              <input 
                type="file" 
                accept="image/png, image/jpeg, image/webp" 
                onChange={event => {
                  const file = event.target.files[0];
                  setImagePreview(current => { if (current) URL.revokeObjectURL(current); return file ? URL.createObjectURL(file) : ''; });
                  setForm({ ...form, imageFile: file });
                }} 
              />
              {imagePreview && <img className="homepage-image-preview" src={imagePreview} alt="Selected course preview" />}
              {editingId && !form.imageFile && <span className="muted small-text">Leave blank to keep existing image.</span>}
            </label>
          </div>
          <label>Course description<textarea rows="3" maxLength="1500" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="What will learners take away?" /></label>
          <label>Modules / syllabus<textarea rows="4" value={form.modulesText} onChange={event => setForm({ ...form, modulesText: event.target.value })} placeholder={'One module title per line\nIntroduction\nCore concepts'} /></label>
          <div><strong>Semester timetable</strong><SemesterTimetable schedule={form.schedule} onChange={schedule => setForm({ ...form, schedule })} startDate={form.startDate} endDate={form.endDate} /></div>
          <label>Course materials<textarea rows="5" maxLength="30000" value={form.content} onChange={event => setForm({ ...form, content: event.target.value })} placeholder="Add lesson notes, instructions, or links to learning materials." /></label>
          <div className="form-actions"><span className="muted small-text">Published courses appear on the public homepage.</span><div className="welcome-actions"><button type="button" className="button button-secondary" onClick={resetForm}>Clear</button><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create course'}</button></div></div>
        </form>
      </section>
      {courses.some(course => course.review_status === 'pending') && <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">ADMIN REVIEW</p><h2>Suggested courses <span className="count-chip">{courses.filter(course => course.review_status === 'pending').length}</span></h2></div></div>
        <p className="field-note">Review each suggestion before approving. Approval does not publish it; use Publish in the catalog when ready.</p>
        <div className="course-grid">{courses.filter(course => course.review_status === 'pending' && matchesSearch(course)).map(course => <article className="course-card" key={course.id}>
          <div className="course-card-top"><span className="course-category">{course.category}</span><StatusBadge>pending</StatusBadge></div>
          <h3>{course.title}</h3>
          <p>{course.description || 'No description provided.'}</p>
          <div className="course-card-meta"><strong>{Number(course.price) === 0 ? 'Free' : formatKes(course.price)}</strong><span>{course.level} · {course.duration} · {course.delivery_mode}</span></div>
          <p className="field-note">{course.start_date ? formatDate(course.start_date) : 'Start date not set'} → {course.end_date ? formatDate(course.end_date) : 'End date not set'}</p>
          <p className="field-note">Applications close: {course.application_deadline ? new Date(course.application_deadline).toLocaleString() : 'No deadline set'}</p>
          <p className="field-note">Instructor: {course.tutor_name}</p>
          {course.modules?.length > 0 && <CourseModuleList modules={course.modules} />}
          <div className="course-card-actions"><button className="button button-primary button-small" disabled={Boolean(actionId)} onClick={() => approveCourse(course)}>{actionId === `approve:${course.id}` ? 'Approving…' : 'Approve'}</button><button className="button button-secondary button-small" onClick={() => editCourse(course)}>Review / edit</button></div>
        </article>)}</div>
      </section>}
      <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">COURSE CATALOG</p><h2>All courses <span className="count-chip">{courses.length}</span></h2></div></div>
        <RealtimeSearch value={search} onChange={setSearch} label="Search courses" placeholder="Title, category, tutor, level or status…" />
        <div className="course-grid">
          {courses.filter(matchesSearch).map(course => {
            // Apply the same backend URL fix here for the admin view
            const rawImg = course.image_url || course.imageUrl;
            const imageSrc = rawImg ? (rawImg.startsWith('http') ? rawImg : `${BACKEND_URL}${rawImg}`) : null;

            return (
              <article className="course-card" key={course.id}>
                <div className="course-art" style={{ padding: imageSrc ? '0' : undefined, overflow: 'hidden', height: '120px', marginBottom: '15px' }}>
                  {imageSrc ? (
                    <img src={imageSrc} alt={course.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <>
                      <span>{course.category?.slice(0, 1).toUpperCase() || 'L'}</span>
                      <i>LISH LEARNING HUB</i>
                    </>
                  )}
                </div>
                <div className="course-card-top"><span className="course-category">{course.category}</span><StatusBadge>{course.status}</StatusBadge></div>
                <p className="field-note">Admin review: {course.review_status === 'approved' ? 'Approved' : 'Awaiting review'}</p>
                <h3>{course.title}</h3>
                <p>{course.description || 'No description added yet.'}</p>
                <div className="course-card-meta"><strong>{Number(course.price) === 0 ? 'Free' : formatKes(course.price)}</strong><span>{course.level} · {course.delivery_mode || 'online'}</span></div>
                <p className="field-note">Completion: {course.completion_at ? new Date(course.completion_at).toLocaleString() : 'Not scheduled'}</p>
                <p className="field-note">Course dates: {course.start_date ? formatDate(course.start_date) : 'Not set'} → {course.end_date ? formatDate(course.end_date) : 'Not set'}</p>
                {Number(course.price) > 0 && (
                  <label className="course-payment-toggle">
                    <input type="checkbox" checked={Boolean(course.payment_enabled)} onChange={event => setPayment(course, event.target.checked)} />
                    <span>M-Pesa payment {course.payment_enabled ? 'on: new students pay after acceptance' : 'off: new students get free access'}</span>
                  </label>
                )}
                <details><summary>Course documents</summary><CourseDocuments courseId={course.id} modules={course.modules} editable /></details>
                <div className="course-card-actions">
                  <button className="button button-secondary button-small" disabled={course.review_status !== 'approved' || Boolean(actionId)} onClick={() => changeStatus(course)}>{actionId === `status:${course.id}` ? 'Saving…' : course.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                  <button className="button button-quiet button-small" onClick={() => editCourse(course)}>Edit</button>
                  <button className="button button-quiet button-small danger-text" onClick={() => removeCourse(course)}>Delete</button>
                </div>
                <label className="course-tutor-assignment">Assigned tutor
                  <select value={course.tutor_id || ''} onChange={event => assignTutor(course.id, event.target.value)}>
                    <option value="">Select a tutor</option>
                    {tutors.map(tutor => <option key={tutor.id} value={tutor.id}>{tutor.full_name} {tutor.department ? `· ${tutor.department}` : ''}</option>)}
                  </select>
                </label>
              </article>
            );
          })}
          {courses.length === 0 && <div className="content-card course-empty"><EmptyState title="No courses yet">Create a course above, then publish it to the homepage.</EmptyState></div>}
          {courses.length > 0 && !courses.some(matchesSearch) && <div className="content-card course-empty"><EmptyState title="No matching courses">Try a different title, tutor, category, or status.</EmptyState></div>}
        </div>
      </section>
    </>
  );
}