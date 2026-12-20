import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDate, formatKes } from '../../lib/api';
import { Notice } from '../../components/shared/Ui';
import { PublicFooter, PublicHeader } from '../../components/PublicShell';

const BACKEND_URL = (import.meta.env.VITE_API_URL || '').replace(/\/api$/, '') || 'http://localhost:5001';

export default function AllCoursesPage() {
  const [courses, setCourses] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/public/courses')
      .then(result => setCourses(result.courses))
      .catch(requestError => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  const visibleCourses = useMemo(() => {
    const term = search.trim().toLowerCase();
    return courses.filter(course => `${course.title} ${course.category || ''} ${course.level || ''} ${course.description || ''}`
      .toLowerCase().includes(term));
  }, [courses, search]);

  return <div className="public-site">
    <PublicHeader />
    <main className="public-section all-courses-page">
      <div className="public-section-heading">
        <div><span className="public-kicker">LEARN SOMETHING NEW</span><h1>All courses</h1></div>
        <p>Browse every available course and find the learning path that fits your goals.</p>
      </div>
      <Notice>{error}</Notice>
      <label className="public-course-search">Search courses
        <input type="search" value={search} onChange={event => setSearch(event.target.value)}
          placeholder="Search by course, category, level or description…" />
      </label>
      <p className="all-courses-count">{loading ? 'Loading courses…' : `${visibleCourses.length} course${visibleCourses.length === 1 ? '' : 's'} found`}</p>
      <div className="public-course-grid">
        {visibleCourses.map((course, index) => {
          const rawImage = course.image_url || course.imageUrl;
          const imageUrl = rawImage ? (rawImage.startsWith('http') ? rawImage : `${BACKEND_URL}${rawImage}`) : null;
          return <article className={`public-course-card public-course-tone-${index % 3}`} key={course.id}>
            <Link className="public-course-art" to={`/apply/${course.id}`} aria-label={`Apply for ${course.title}`} style={{ padding: imageUrl ? '0' : undefined }}>
              {imageUrl
                ? <img src={imageUrl} alt={course.title} />
                : <><span>{course.category?.slice(0, 1).toUpperCase() || 'L'}</span><i>LISH LEARNING HUB</i></>}
            </Link>
            <div className="public-course-body">
              <div className="public-course-tags"><span>{course.category}</span><span>{course.level || 'Beginner'}</span></div>
              <h3>{course.title}</h3>
              <p>{course.description || 'Build useful skills with guidance from Lish Learning Hub.'}</p>
              <div className="public-course-instructor">Led by {course.tutor_name} · {course.delivery_mode === 'hybrid' ? 'Hybrid learning' : 'Online learning'}</div>
              <div className="public-course-meta"><span>◷ {course.duration || 'Duration not set'}{course.start_date ? ` · ${formatDate(course.start_date)} to ${course.end_date ? formatDate(course.end_date) : 'TBA'}` : ''}</span><strong>{Number(course.price) === 0 ? 'Free' : formatKes(course.price)}</strong></div>
              <Link className="button button-primary button-wide" to={`/apply/${course.id}`}>Apply for this course <span>→</span></Link>
            </div>
          </article>;
        })}
      </div>
      {!loading && !visibleCourses.length && <div className="public-empty">
        <strong>{search ? 'No courses match your search.' : 'New courses are on the way.'}</strong>
        <p>{search ? 'Try a different title, category, or level.' : 'Please check back soon.'}</p>
      </div>}
    </main>
    <PublicFooter />
  </div>;
}
