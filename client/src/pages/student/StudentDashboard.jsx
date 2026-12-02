import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatKes } from '../../lib/api';
import { CourseDescription, CourseModuleList, EmptyState, Notice, PageHeader, RealtimeSearch, StatusBadge } from '../../components/shared/Ui';

export default function StudentDashboard() {
  const [courses, setCourses] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    Promise.all([api('/student/courses'), api('/student/learning')])
      .then(([courseResult, learningResult]) => {
        setCourses(courseResult.courses);
        setEnrollments(learningResult.enrollments);
      })
      .catch(requestError => setError(requestError.message));
  }, []);

  const enrolledIds = new Set(enrollments.map(enrollment => enrollment.course_id));

  return (
    <>
      <PageHeader eyebrow="YOUR LEARNING SPACE" title="Find your next course." description="Explore classes created by your tutors and build a learning path that works for you." action={<Link className="button button-secondary" to="/student/learning">My learning <span>→</span></Link>} />
      <Notice>{error}</Notice>
      {enrollments.length > 0 && (
        <section className="content-card continue-card">
          <div className="continue-icon">↗</div><div><p className="eyebrow">KEEP THE MOMENTUM</p><h2>You’re learning in {enrollments.length} course{enrollments.length === 1 ? '' : 's'}.</h2><p>Pick up where you left off and keep moving forward.</p></div>
          <Link className="text-link" to="/student/learning">Continue learning <span>→</span></Link>
        </section>
      )}
      <section className="section-block">
        <div className="section-heading"><div><p className="eyebrow">COURSE CATALOG</p><h2>Explore courses <span className="count-chip">{courses.length}</span></h2></div></div>
        <RealtimeSearch value={search} onChange={setSearch} label="Search courses" placeholder="Title, category, level or tutor…" />
        <div className="course-grid">
          {courses.filter(course => `${course.title} ${course.category} ${course.level || ''} ${course.tutor_name || ''} ${course.description || ''}`.toLowerCase().includes(search.trim().toLowerCase())).map(course => {
            const enrolled = enrolledIds.has(course.id);
            return (
              <article className="course-card" key={course.id}>
                <div className="course-card-top"><span className="course-category">{course.category}</span><span className="course-duration">On demand</span></div>
                <div className="course-art"><span>{course.category?.slice(0, 1).toUpperCase() || 'L'}</span><i>LEARN / GROW</i></div>
                <h3>{course.title}</h3>
                <CourseDescription text={course.description} fallback="A new course from your learning community." />
                {course.modules?.length > 0 && <CourseModuleList modules={course.modules} />}
                <div className="tutor-line"><span className="avatar avatar-mini">{course.tutor_name?.slice(0, 1).toUpperCase()}</span><span>{course.tutor_name}</span></div>
                <div className="course-card-meta"><strong>{Number(course.price) === 0 ? 'Free' : formatKes(course.price)}</strong><span>{enrolled ? <StatusBadge>enrolled</StatusBadge> : 'Self-paced'}</span></div>
                {enrolled
                  ? <button className="button button-secondary button-wide" disabled>Already enrolled</button>
                  : <Link className="button button-primary button-wide" to={`/apply/${course.id}`}>Apply for this course</Link>}
              </article>
            );
          })}
          {courses.length === 0 && <div className="content-card course-empty"><EmptyState title="New courses are on the way">Published courses from your tutors will show up here.</EmptyState></div>}
          {courses.length > 0 && !courses.some(course => `${course.title} ${course.category} ${course.level || ''} ${course.tutor_name || ''} ${course.description || ''}`.toLowerCase().includes(search.trim().toLowerCase())) &&
            <div className="content-card course-empty"><EmptyState title="No matching courses">Try another title, category, level, or tutor.</EmptyState></div>}
        </div>
      </section>
    </>
  );
}
