import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, formatKes } from '../../lib/api';
import { Notice } from '../../components/shared/Ui';
import { PublicFooter, PublicHeader } from '../../components/PublicShell';
import { formatDate } from '../../lib/api';

// Dynamically get the backend URL based on your env variables (stripping out /api)
const BACKEND_URL = (import.meta.env.VITE_API_URL || '').replace(/\/api$/, '') || 'http://localhost:5001';

export default function HomePage() {
  const { hash, key } = useLocation();
  const [courses, setCourses] = useState([]);
  const [homepage, setHomepage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const homepageImage = url => url?.startsWith('/uploads/') ? `${BACKEND_URL}${url}` : url;

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);

  useEffect(() => {
    Promise.all([api('/public/courses'), api('/public/homepage')])
      .then(([courseResult, homepageResult]) => {
        setCourses(courseResult.courses);
        setHomepage(homepageResult);
      })
      .catch(requestError => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="public-site">
      <PublicHeader />

      <main>
        {/* 1. HERO SECTION */}
        <section className="public-hero" id="home">
          <div className="public-hero-copy">
            <span className="public-kicker"><i /> LEARN WITH PURPOSE</span>
            <h1>Build skills.<br /><span>Open new doors.</span></h1>
            <p>Practical, supportive learning to help you take the next step in your career and community.</p>
            <Link className="button button-primary public-hero-button" to="/courses">Explore our courses <span>→</span></Link>
            <div className="public-trust"><span>✓</span> Learn at your pace <span>✓</span> Get real support</div>
          </div>
          <div className="public-hero-art" aria-hidden="true">
            <div className="hero-yellow-orb" />
            <div className="hero-book"><span>YOUR NEXT CHAPTER</span><strong>Knowledge<br />in action.</strong><i>✦</i></div>
            <div className="hero-note">LEARN<br />GROW<br /><b>THRIVE</b></div>
          </div>
        </section>

        {/* 2. STATS & IMPACT BAR */}
        <section className="public-stats-bar" aria-label="Platform statistics">
          {(homepage?.content?.stats || []).map(stat => <div className="stat-item" key={stat.label}>
            <strong>{stat.value}</strong><span>{stat.label}</span>
          </div>)}
        </section>

        {/* 3. COURSES SECTION WITH SKELETON LOADERS */}
        <section className="public-section" id="courses">
          <div className="public-section-heading">
            <div><span className="public-kicker">FIND YOUR NEXT COURSE</span><h2>Explore our courses</h2></div>
            <p>Choose a course that fits your goals. Apply in a few simple steps.</p>
          </div>
          <Notice>{error}</Notice>
          {/* Skeleton Loaders Grid */}
          {loading && (
            <div className="public-course-grid">
              {[1, 2, 3].map(n => (
                <article className="public-course-card skeleton-card" key={n}>
                  <div className="public-course-art skeleton-box" style={{ height: '146px' }} />
                  <div className="public-course-body">
                    <div className="skeleton-line skeleton-tag" />
                    <div className="skeleton-line skeleton-title" />
                    <div className="skeleton-line skeleton-desc" />
                    <div className="skeleton-line skeleton-desc short" />
                    <div className="skeleton-line skeleton-meta" />
                    <div className="skeleton-line skeleton-button" />
                  </div>
                </article>
              ))}
            </div>
          )}

          {!loading && !error && courses.length === 0 && (
            <div className="public-empty"><strong>New courses are on the way.</strong><p>Our team is preparing the next learning opportunities. Please check back soon.</p></div>
          )}

          {!loading && !error && courses.length > 0 && (
            <div className="public-course-grid">
              {courses.slice(0, 6).map((course, index) => {
                const rawImg = course.image_url || course.imageUrl;
                const imageSrc = rawImg ? (rawImg.startsWith('http') ? rawImg : `${BACKEND_URL}${rawImg}`) : null;

                return (
                  <article className={`public-course-card public-course-tone-${index % 3}`} key={course.id}>
                    <Link className="public-course-art" to={`/apply/${course.id}`} aria-label={`Apply for ${course.title}`} style={{ padding: imageSrc ? '0' : undefined, overflow: 'hidden' }}>
                      {imageSrc ? (
                        <img src={imageSrc} alt={course.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <>
                          <span>{course.category?.slice(0, 1).toUpperCase() || 'L'}</span>
                          <i>LISH LEARNING HUB</i>
                        </>
                      )}
                    </Link>
                    <div className="public-course-body">
                      <div className="public-course-tags"><span>{course.category}</span><span>{course.level || 'Beginner'}</span></div>
                      <h3>{course.title}</h3>
                      <p>{course.description || 'Build useful skills with guidance from Lish Learning Hub.'}</p>
                      <div className="public-course-instructor">Led by {course.tutor_name} · {course.delivery_mode === 'hybrid' ? 'Hybrid learning' : 'Online learning'}</div>
                      <div className="public-course-meta"><span>◷ {course.duration || 'Duration not set'}{course.start_date ? ` · ${formatDate(course.start_date)} to ${course.end_date ? formatDate(course.end_date) : 'TBA'}` : ''}</span><strong>{Number(course.price) === 0 ? 'Free' : formatKes(course.price)}</strong></div>
                      <Link className="button button-primary button-wide" to={`/apply/${course.id}`}>Apply for this course <span>→</span></Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {!loading && courses.length > 6 && <div className="view-more-courses">
            <Link className="button button-secondary" to="/courses">View more courses <span>→</span></Link>
          </div>}
        </section>

        {/* 4. WHY CHOOSE LISH */}
        <section className="public-section public-features-section" id="why-lish">
          <div className="public-section-heading">
            <div>
              <span className="public-kicker">BUILT FOR REAL RESULTS</span>
              <h2>{homepage?.content?.why?.title}</h2>
            </div>
            <p>{homepage?.content?.why?.description}</p>
          </div>
          <div className="public-feature-grid">
            {(homepage?.content?.why?.features || []).map(feature => <article className="feature-card" key={feature.title}>
              <div className="feature-image-placeholder"><img src={homepageImage(feature.imageUrl)} alt={feature.title} /></div>
              <div className="feature-card-body"><h3>{feature.title}</h3><p>{feature.description}</p></div>
            </article>)}
          </div>
        </section>

        {/* 5. STUDENT TESTIMONIALS */}
        <section className="public-section public-testimonials" id="stories">
          <div className="public-section-heading">
            <div>
              <span className="public-kicker">SUCCESS STORIES</span>
              <h2>{homepage?.content?.stories?.title}</h2>
            </div>
            <p>{homepage?.content?.stories?.description}</p>
          </div>
          <div className="testimonial-grid">
            {(homepage?.reviews || []).map(review => <blockquote className="testimonial-card" key={review.id}>
              <p>&ldquo;{review.review_text}&rdquo;</p>
              <div className="review-rating" aria-label={`${review.rating} out of 5 stars`}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</div>
              <footer className="testimonial-author">
                {review.profile_image_url
                  ? <img className="testimonial-avatar" src={review.profile_image_url} alt={`${review.full_name}'s profile`} />
                  : <div className="testimonial-avatar initials-avatar">{review.full_name?.slice(0, 1).toUpperCase()}</div>}
                <div><strong>{review.full_name}</strong><cite>{review.course_title}</cite></div>
              </footer>
            </blockquote>)}
            {!homepage?.reviews?.length && <p className="muted">Approved student success stories will appear here.</p>}
          </div>
        </section>

        {/* 6. FAQ */}
        <section className="public-section public-faq" id="faq">
          <div className="public-section-heading">
            <div>
              <span className="public-kicker">GOT QUESTIONS?</span>
              <h2>Frequently asked questions</h2>
            </div>
            <p>Everything you need to know before applying for your next course.</p>
          </div>
          <div className="faq-grid">
            <details className="faq-item" open>
              <summary>How do hybrid and online classes work?</summary>
              <p>Hybrid courses combine interactive online modules with hands-on in-person or live virtual guidance sessions, ensuring you get personal attention and community collaboration.</p>
            </details>
            <details className="faq-item">
              <summary>Do I need prior coding experience?</summary>
              <p>We offer courses tailored for all levels—from absolute beginners taking their first steps to advanced developers looking to master modern architectures.</p>
            </details>
            <details className="faq-item">
              <summary>How do I enroll and pay for a course?</summary>
              <p>Simply click &quot;Apply for this course&quot; on any course card, fill out the quick application steps, and complete payment securely via M-Pesa or supported options.</p>
            </details>
            <details className="faq-item">
              <summary>Will I receive a certificate upon completion?</summary>
              <p>Yes. Every learner who completes the required modules and capstone project receives a verified Lish Learning Hub certificate of completion.</p>
            </details>
          </div>
        </section>

        {/* 7. PRE-FOOTER CTA BANNER */}
        <section className="public-section">
          <div className="public-cta-banner">
            <div className="cta-content">
              <span className="public-kicker">{homepage?.content?.cta?.kicker}</span>
              <h2>{homepage?.content?.cta?.title}</h2>
              <p>{homepage?.content?.cta?.description}</p>
              <a className="button button-primary" href="#courses">{homepage?.content?.cta?.buttonText} <span>→</span></a>
            </div>
            <div className="cta-visual">
              <img src={homepageImage(homepage?.content?.cta?.imageUrl)} alt="Lish Learning Hub community" />
            </div>
          </div>
        </section>
      </main>

      <PublicFooter content={homepage?.content} />
    </div>
  );
}