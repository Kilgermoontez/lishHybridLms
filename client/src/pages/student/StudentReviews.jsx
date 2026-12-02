import { useEffect, useState } from 'react';
import { api, formatDate } from '../../lib/api';
import { Notice, PageHeader, StatusBadge } from '../../components/shared/Ui';

const emptyForm = { courseId: '', rating: '5', reviewText: '' };

export default function StudentReviews() {
  const [courses, setCourses] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([api('/student/learning'), api('/student/reviews')])
      .then(([learning, reviewData]) => {
        setCourses(learning.enrollments.filter(item => item.enrollment_status !== 'pending_payment'));
        setReviews(reviewData.reviews);
      }).catch(requestError => setError(requestError.message));
  }, []);

  async function submit(event) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const result = await api('/student/reviews', { method: 'POST', body: JSON.stringify({ ...form, rating: Number(form.rating) }) });
      const submitted = { ...result.review, course_title: courses.find(course => course.course_id === result.review.course_id)?.title || 'Course' };
      setReviews(current => [submitted, ...current.filter(review => review.course_id !== result.review.course_id)]);
      setForm(emptyForm);
      setMessage('Review submitted for admin approval.');
    } catch (requestError) { setError(requestError.message); }
    finally { setSaving(false); }
  }

  const filtered = reviews.filter(review => `${review.course_title} ${review.review_text} ${review.status}`.toLowerCase().includes(search.toLowerCase()));
  return <>
    <PageHeader eyebrow="YOUR VOICE" title="Course reviews" description="Share your experience. Approved reviews may appear as a success story on the public homepage." />
    <Notice>{error}</Notice><Notice tone="success">{message}</Notice>
    <section className="content-card form-card">
      <form className="course-form" onSubmit={submit}>
        <label>Course<select value={form.courseId} onChange={event => setForm({ ...form, courseId: event.target.value })} required>
          <option value="">Select one of your courses</option>{courses.map(course => <option key={course.course_id} value={course.course_id}>{course.title}</option>)}
        </select></label>
        <label>Rating<select value={form.rating} onChange={event => setForm({ ...form, rating: event.target.value })}>
          {[5, 4, 3, 2, 1].map(rating => <option key={rating} value={rating}>{rating} star{rating === 1 ? '' : 's'}</option>)}
        </select></label>
        <label>Your course review<textarea rows="5" minLength="20" maxLength="1500" value={form.reviewText} onChange={event => setForm({ ...form, reviewText: event.target.value })} placeholder="What did you learn and how did the course help you?" required /></label>
        <button className="button button-primary" disabled={saving}>{saving ? 'Submitting…' : 'Submit review'}</button>
      </form>
    </section>
    <section className="section-block">
      <div className="section-heading"><div><p className="eyebrow">MY SUBMISSIONS</p><h2>Previous reviews</h2></div></div>
      <label className="workspace-search">Search my reviews<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Course, review or status…" /></label>
      <div className="content-card review-list">{filtered.map(review => <article className="review-card" key={review.id}>
        <div><strong>{review.course_title}</strong> <StatusBadge>{review.status}</StatusBadge></div>
        <div className="review-rating">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</div>
        <p>{review.review_text}</p><span className="muted small-text">Submitted {formatDate(review.created_at)}</span>
      </article>)}{!filtered.length && <p className="table-empty">No reviews match this search.</p>}</div>
    </section>
  </>;
}
