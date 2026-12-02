import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDate, formatKes } from '../../lib/api';
import { CourseDescription, CourseModuleList, EmptyState, Notice, PageHeader, RealtimeSearch, StatusBadge } from '../../components/shared/Ui';
import SemesterTimetable from '../../components/SemesterTimetable';
import CourseDocuments from '../../components/CourseDocuments';
import CourseSteps from '../../components/CourseSteps';
import CourseAssignments from '../../components/CourseAssignments';
import CourseSchedule from '../../components/CourseSchedule';
import CourseRecordings from '../../components/CourseRecordings';

const emptyForm = {
  title: '',
  category: '',
  level: 'Beginner',
  duration: 'Self-paced',
  description: '',
  content: '',
  price: '0',
  deliveryMode: 'online',
  department: '',
  modulesText: '',
  schedule: [],
};

function TutorTimetable({ course, onSaved }) {
  const [schedule, setSchedule] = useState(course.schedule || []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api(`/tutor/courses/${course.id}`, { method: 'PATCH', body: JSON.stringify({ schedule }) });
      await onSaved();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return <form className="form-stack" onSubmit={save}>
    <Notice>{error}</Notice>
    <SemesterTimetable schedule={schedule} onChange={setSchedule} startDate={course.start_date} endDate={course.end_date} />
    <button className="button button-secondary button-small" disabled={saving}>{saving ? 'Saving…' : 'Save timetable'}</button>
  </form>;
}

export default function TutorDashboard() {
  const [courses, setCourses] = useState([]);
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState('');
  const [search, setSearch] = useState('');

  const loadCourses = useCallback(async () => {
    try {
      const result = await api('/tutor/courses');
      setCourses(result.courses);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  useEffect(() => {
    Promise.all([api('/tutor/courses'), api('/tutor/students')])
      .then(([courseResult, studentResult]) => {
        setCourses(courseResult.courses);
        setStudents(studentResult.students);
      })
      .catch(requestError => setError(requestError.message));
  }, []);

  function editCourse(course) {
    setEditingId(course.id);
    setForm({
      title: course.title, category: course.category || '', description: course.description || '',
      level: course.level || 'Beginner', duration: course.duration || '6 months',
      content: course.content || '', price: String(course.price), deliveryMode: course.delivery_mode || 'online',
      department: course.department || '', modulesText: (course.modules || []).map(module => module.title).join('\n'),
      schedule: course.schedule || [],
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveCourse(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const previousModules = courses.find(course => course.id === editingId)?.modules || [];
      const modules = form.modulesText.split(/\r?\n/).map(title => title.trim()).filter(Boolean)
        .map(title => previousModules.find(module => module.title === title) || { title, content: '', materials: [], assignment: '' });
      await api(editingId ? `/tutor/courses/${editingId}` : '/tutor/courses', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...form,
          modules,
          schedule: form.schedule,
        }),
      });
      setForm(emptyForm);
      setSuccess(editingId ? 'Course updated and sent for admin review. It is not publicly listed until approved and published.' : 'Course suggested for admin review.');
      setEditingId('');
      await loadCourses();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteCourse(course) {
    if (!window.confirm(`Delete "${course.title}"? Enrollments for this course will also be removed.`)) return;
    try {
      await api(`/tutor/courses/${course.id}`, { method: 'DELETE' });
      setSuccess('Course deleted.');
      await loadCourses();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <>
      <PageHeader eyebrow="TUTOR STUDIO" title="Build something meaningful." description="Create courses, share your materials, and follow your students’ progress." />
      <div className="tutor-dashboard-sections">
      <Notice>{error}</Notice><Notice tone="success">{success}</Notice>
      <section className="stats-grid stats-grid-compact">
        <article className="stat-card"><div className="stat-icon blue">▦</div><div><p className="stat-label">My courses</p><strong className="stat-value">{courses.length}</strong><span className="stat-note">Across your department</span></div></article>
        <article className="stat-card"><div className="stat-icon green">◎</div><div><p className="stat-label">Learners</p><strong className="stat-value">{students.length}</strong><span className="stat-note">Enrolled across your courses</span></div></article>
        <article className="stat-card"><div className="stat-icon orange">◷</div><div><p className="stat-label">Hybrid courses</p><strong className="stat-value">{courses.filter(course => course.delivery_mode === 'hybrid').length}</strong><span className="stat-note">With campus sessions</span></div></article>
      </section>
      <section className="content-card form-card tutor-course-builder">
        <div className="section-heading"><div><p className="eyebrow">COURSE BUILDER</p><h2>{editingId ? 'Edit course' : 'Suggest a course'}</h2></div><span className="pill">Course details</span></div>
        <form className="course-form" onSubmit={saveCourse}>
          <label>Course title<input value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} minLength="3" maxLength="160" placeholder="e.g. Introduction to Data Analysis" required /></label>
          <div className="form-grid">
            <label>Category<input value={form.category} onChange={event => setForm({ ...form, category: event.target.value })} placeholder="e.g. Business" /></label>
            <label>Level<select value={form.level} onChange={event => setForm({ ...form, level: event.target.value })}><option>Beginner</option><option>Intermediate</option><option>Advanced</option><option>All levels</option></select></label>
            <label>Duration<select value={form.duration} disabled title="Only administrators can set duration dates"><option>{form.duration}</option></select><span className="field-note">Course duration and dates are managed by the administrator.</span></label>
            <label>Price (KES)<input type="number" min="0" step="1" value={form.price} onChange={event => setForm({ ...form, price: event.target.value })} required /></label>
            <label>Delivery format<select value={form.deliveryMode} onChange={event => setForm({ ...form, deliveryMode: event.target.value })}><option value="online">Online only</option><option value="hybrid">Hybrid campus + online</option></select></label>
            <label>Department<input value={form.department} maxLength="120" onChange={event => setForm({ ...form, department: event.target.value })} placeholder="e.g. Business" /></label>
          </div>
          <label>Short description<textarea rows="2" maxLength="1500" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="What will learners take away?" /></label>
          <label>Course syllabus<textarea rows="4" value={form.modulesText} onChange={event => setForm({ ...form, modulesText: event.target.value })} placeholder={'One module title per line\nIntroduction\nCore concepts'} /></label>
          <div><strong>Semester timetable</strong><SemesterTimetable schedule={form.schedule} onChange={schedule => setForm({ ...form, schedule })} /></div>
          <label>Course materials<textarea rows="5" maxLength="30000" value={form.content} onChange={event => setForm({ ...form, content: event.target.value })} placeholder="Add lesson notes, instructions, or links to learning materials." /></label>
          <div className="form-actions"><span className="muted small-text">Saving course details or its timetable removes it from the public catalog until an admin approves and publishes it again. Existing enrollments remain.</span><div>{editingId && <button type="button" className="button button-secondary" onClick={() => { setEditingId(''); setForm(emptyForm); }}>Cancel</button>} <button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save and submit for review' : 'Suggest course'}</button></div></div>
        </form>
      </section>
      <section className="section-block tutor-library">
        <div className="section-heading"><div><p className="eyebrow">YOUR LIBRARY</p><h2>Courses <span className="count-chip">{courses.length}</span></h2></div></div>
        <RealtimeSearch value={search} onChange={setSearch} label="Search your courses" placeholder="Title, category, department or status…" />
        <div className="course-grid">
          {courses.filter(course => `${course.title} ${course.category} ${course.department || ''} ${course.status} ${course.description || ''}`.toLowerCase().includes(search.trim().toLowerCase())).map(course => (
            <article className="course-card" key={course.id}>
              <div className="course-card-top"><span className="course-category">{course.category}</span><StatusBadge>{course.status}</StatusBadge></div>
              <p className="field-note">Admin review: {course.review_status === 'approved' ? 'Approved' : 'Awaiting review'}</p>
              <h3>{course.title}</h3>
              <CourseDescription text={course.description} fallback="Add a description to help learners find this course." />
              <div className="course-card-meta"><strong>{Number(course.price) === 0 ? 'Free' : formatKes(course.price)}</strong><span>{course.delivery_mode || 'online'} · Updated {new Date(course.updated_at).toLocaleDateString()}</span></div>
              <p className="field-note">Admin-set completion: {course.completion_at ? new Date(course.completion_at).toLocaleString() : 'Not scheduled'}</p>
              <p className="field-note">Course dates: {course.start_date ? formatDate(course.start_date) : 'Not set'} → {course.end_date ? formatDate(course.end_date) : 'Not set'}</p>
              {course.modules?.length > 0 && <CourseModuleList modules={course.modules} />}
              <details><summary>Semester timetable · {course.start_date ? formatDate(course.start_date) : 'No start'} to {course.end_date ? formatDate(course.end_date) : 'No end'}</summary><TutorTimetable course={course} onSaved={loadCourses} /></details>
              <details><summary>Course documents</summary><p className="field-note">Changing syllabus documents sends this course for review and removes it from the public catalog.</p><CourseDocuments courseId={course.id} modules={course.modules} editable onChanged={loadCourses} /></details>
              <details><summary>Learning steps and estimated hours</summary><CourseSteps courseId={course.id} editable /></details>
              <details><summary>Assignments and submissions</summary><CourseAssignments courseId={course.id} editable /></details>
              <details><summary>Scheduled live classes</summary><CourseSchedule courseId={course.id} editable /></details>
              <details><summary>Class recordings</summary><CourseRecordings courseId={course.id} /></details>
              <div className="course-card-actions">
                <span className="course-duration">Public catalog publishing is managed by an administrator.</span>
                <Link className="button button-secondary button-small" to={`/tutor/live/${course.id}`}>Live classroom</Link>
                <button className="button button-secondary button-small" onClick={() => editCourse(course)}>Edit course</button>
                <button className="button button-quiet button-small danger-text" onClick={() => deleteCourse(course)}>Delete</button>
              </div>
            </article>
          ))}
          {courses.length === 0 && <div className="content-card course-empty"><EmptyState title="Your first course starts here" >Use the course builder above to publish your first class.</EmptyState></div>}
          {courses.length > 0 && !courses.some(course => `${course.title} ${course.category} ${course.department || ''} ${course.status} ${course.description || ''}`.toLowerCase().includes(search.trim().toLowerCase())) &&
            <div className="content-card course-empty"><EmptyState title="No matching courses">Try another search.</EmptyState></div>}
        </div>
      </section>
      </div>
    </>
  );
}
