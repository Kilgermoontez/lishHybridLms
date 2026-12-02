import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import CourseAssignments from '../components/CourseAssignments';
import CourseDocuments from '../components/CourseDocuments';
import PracticalSessions from '../components/PracticalSessions';
import { EmptyState, Notice, PageHeader } from '../components/shared/Ui';

export default function CourseWorkspace({ role, area }) {
  const [courses, setCourses] = useState([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const isAssignments = area === 'assignments';
  const isPractical = area === 'practical';
  const editable = role === 'tutor';

  useEffect(() => {
    const path = editable ? '/tutor/courses' : '/student/learning';
    api(path).then(result => {
      const list = editable ? result.courses : result.enrollments
        .filter(enrollment => enrollment.enrollment_status !== 'pending_payment')
        .map(enrollment => ({ ...enrollment, id: enrollment.course_id }));
      setCourses(list);
    }).catch(requestError => setError(requestError.message));
  }, [editable]);

  return <>
    <PageHeader
      eyebrow={isPractical ? 'ONSITE LEARNING' : isAssignments ? 'COURSEWORK' : 'LEARNING RESOURCES'}
      title={isPractical ? 'Practical sessions' : isAssignments ? 'Assignments' : 'Syllabus & resources'}
      description={isPractical ? 'Schedule and attend onsite practical sessions, groups, and approved reschedules.'
        : isAssignments
        ? editable ? 'Create assignments, set deadlines and review student submissions.' : 'View requirements, upload your work and track submission deadlines.'
        : editable ? 'Share syllabus links, documents, spreadsheets and videos with your classes.' : 'Open syllabus files, course links and learning resources.'}
    />
    <Notice>{error}</Notice>
    <label className="workspace-search">Search courses
      <input type="search" value={search} onChange={event => setSearch(event.target.value)}
        placeholder="Search by course title or category…" />
    </label>
    <div className="course-grid workspace-grid">
      {courses.filter(course => `${course.title} ${course.category || ''}`.toLowerCase().includes(search.trim().toLowerCase())).map(course => <article className="course-card resource-course-card" key={course.id}>
        <div className="course-card-top"><span className="course-category">{course.category || 'Course'}</span><span className="course-duration">{editable ? course.status : course.enrollment_status}</span></div>
        <h3>{course.title}</h3>
        {isPractical ? <PracticalSessions courseId={course.id} editable={editable} />
          : isAssignments ? <CourseAssignments courseId={course.id} editable={editable} />
          : <CourseDocuments courseId={course.id} modules={course.modules} editable={editable} />}
        {!isAssignments && !editable && <Link className="text-link" to={`/student/live/${course.id}`}>Open live classroom</Link>}
      </article>)}
      {!courses.length && !error && <div className="content-card course-empty">
        <EmptyState title={isAssignments ? 'No courses to show' : 'No syllabus resources yet'}>
          {editable ? 'Create or select a course from My courses to get started.' : 'Course resources will appear after you are enrolled.'}
        </EmptyState>
      </div>}
      {courses.length > 0 && !courses.some(course => `${course.title} ${course.category || ''}`.toLowerCase().includes(search.trim().toLowerCase())) &&
        <div className="content-card course-empty"><EmptyState title="No matching courses">Try another course title or category.</EmptyState></div>}
    </div>
  </>;
}
