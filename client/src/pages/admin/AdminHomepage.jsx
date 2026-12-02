import { useEffect, useState } from 'react';
import { api, formatDate } from '../../lib/api';
import { Notice, PageHeader, RealtimeSearch, StatusBadge } from '../../components/shared/Ui';

export default function AdminHomepage() {
  const [content, setContent] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [contentSearch, setContentSearch] = useState('');
  const [imagePreviews, setImagePreviews] = useState({});
  const [moderatingId, setModeratingId] = useState('');

  useEffect(() => {
    Promise.all([api('/admin/homepage'), api('/admin/reviews')])
      .then(([home, reviewData]) => {
        setContent(home.content);
        setReviews(reviewData.reviews);
      })
      .catch(requestError => setError(requestError.message));
  }, []);

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true); setError(''); setMessage('');
    try {
      const body = new FormData();
      body.append('content', JSON.stringify(content));
      ['logoImage', 'featureImage0', 'featureImage1', 'featureImage2', 'ctaImage'].forEach(name => {
        const file = form.elements.namedItem(name)?.files?.[0];
        if (file) body.append(name, file);
      });
      const result = await api('/admin/homepage', { method: 'PUT', body });
      setContent(result.content);
      setImagePreviews({});
      form.reset();
      setMessage('Homepage updates published successfully.');
    } catch (requestError) { setError(requestError.message); }
    finally { setSaving(false); }
  }

  async function moderate(review, status) {
    setModeratingId(`${review.id}:${status}`);
    setError('');
    setMessage('');
    try {
      await api(`/admin/reviews/${review.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setReviews(current => current.map(item => item.id === review.id ? { ...item, status } : item));
      setMessage(`Review ${status === 'approved' ? 'approved and published' : 'rejected'} successfully.`);
    } catch (requestError) { setError(requestError.message); }
    finally { setModeratingId(''); }
  }

  function previewImage(name, file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImagePreviews(current => {
      if (current[name]) URL.revokeObjectURL(current[name]);
      return { ...current, [name]: url };
    });
  }

  if (!content) return <><PageHeader title="Homepage content" /><Notice>{error}</Notice></>;

  function setPath(path, value) {
    const [section, key] = path;
    if (section === 'stats') {
      setContent(current => ({ ...current, stats: current.stats.map((item, index) => index === key[0] ? { ...item, [key[1]]: value } : item) }));
    } else if (section === 'why' && key[0] === 'features') {
      setContent(current => ({ ...current, why: { ...current.why, features: current.why.features.map((item, index) => index === key[1] ? { ...item, [key[2]]: value } : item) } }));
    } else {
      setContent(current => ({ ...current, [section]: { ...current[section], [key]: value } }));
    }
  }

  function setFooterField(field, value) {
    setContent(current => ({ ...current, footer: { ...current.footer, [field]: value } }));
  }

  function setFooterLink(group, index, field, value) {
    setContent(current => ({
      ...current,
      footer: {
        ...current.footer,
        [group]: current.footer[group].map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item),
      },
    }));
  }

  const filteredReviews = reviews.filter(review =>
    `${review.full_name} ${review.email} ${review.course_title} ${review.review_text} ${review.status}`
      .toLowerCase().includes(search.trim().toLowerCase()));
  const sectionMatches = text => text.toLowerCase().includes(contentSearch.trim().toLowerCase());

  return <>
    <PageHeader eyebrow="PUBLIC WEBSITE" title="Homepage content" description="Manage homepage impact statistics, learning benefits, career call-to-action, and student stories." />
    <Notice>{error}</Notice><Notice tone="success">{message}</Notice>
    <RealtimeSearch value={contentSearch} onChange={setContentSearch} label="Search homepage content" placeholder="Statistics, benefits, stories, CTA or footer…" />
    <form className="course-form" onSubmit={save}>
      <section className="content-card form-card" hidden={!sectionMatches('brand logo icon identity')}>
        <div className="section-heading"><div><p className="eyebrow">BRAND</p><h2>Logo icon</h2></div></div>
        {(imagePreviews.logoImage || content.logoUrl) && <img className="brand-logo-preview" src={imagePreviews.logoImage || (content.logoUrl.startsWith('/uploads/') ? `${(import.meta.env.VITE_API_URL || '').replace(/\/api$/, '') || 'http://localhost:5001'}${content.logoUrl}` : content.logoUrl)} alt="Logo preview" />}
        <label>Replace logo icon (PNG, JPG, JPEG or WebP, up to 5 MB)<input type="file" name="logoImage" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={event => previewImage('logoImage', event.target.files[0])} /></label>
        <p className="field-note">A square image works best. Leave empty to keep the current logo.</p>
      </section>
      <section className="content-card form-card" hidden={!sectionMatches('impact bar platform statistics learners courses completion projects')}>
        <div className="section-heading"><div><p className="eyebrow">IMPACT BAR</p><h2>Platform statistics</h2></div></div>
        <div className="form-grid">{content.stats.map((stat, index) => <div className="form-stack" key={index}>
          <label>Value {index + 1}<input value={stat.value} maxLength="24" required onChange={event => setPath(['stats', [index, 'value']], event.target.value)} /></label>
          <label>Label {index + 1}<input value={stat.label} maxLength="80" required onChange={event => setPath(['stats', [index, 'label']], event.target.value)} /></label>
        </div>)}</div>
      </section>
      <section className="content-card form-card" hidden={!sectionMatches(`why learn lish learning benefits ${content.why.title} ${content.why.description} ${content.why.features.map(feature => `${feature.title} ${feature.description}`).join(' ')}`)}>
        <div className="section-heading"><div><p className="eyebrow">WHY LEARN WITH LISH?</p><h2>Learning benefits</h2></div></div>
        <label>Section title<input value={content.why.title} maxLength="120" required onChange={event => setPath(['why', 'title'], event.target.value)} /></label>
        <label>Section description<textarea rows="2" value={content.why.description} maxLength="400" onChange={event => setPath(['why', 'description'], event.target.value)} /></label>
        <div className="form-grid">{content.why.features.map((feature, index) => <div className="form-stack content-editor-tile" key={index}>
          <label>Benefit {index + 1} title<input value={feature.title} maxLength="100" required onChange={event => setPath(['why', ['features', index, 'title']], event.target.value)} /></label>
          <label>Description<textarea rows="4" value={feature.description} maxLength="500" onChange={event => setPath(['why', ['features', index, 'description']], event.target.value)} /></label>
          {(imagePreviews[`featureImage${index}`] || feature.imageUrl) && <img className="homepage-image-preview" src={imagePreviews[`featureImage${index}`] || (feature.imageUrl.startsWith('/uploads/') ? `${(import.meta.env.VITE_API_URL || '').replace(/\/api$/, '') || 'http://localhost:5001'}${feature.imageUrl}` : feature.imageUrl)} alt={`Preview for ${feature.title}`} />}
          <label>Replace benefit image (PNG, JPEG, JPG or WebP, up to 5 MB)<input type="file" name={`featureImage${index}`} accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={event => previewImage(`featureImage${index}`, event.target.files[0])} /></label>
        </div>)}</div>
      </section>
      <section className="content-card form-card" hidden={!sectionMatches(`success stories student reviews ${content.stories.title} ${content.stories.description}`)}>
        <div className="section-heading"><div><p className="eyebrow">SUCCESS STORIES</p><h2>Stories heading</h2></div></div>
        <div className="form-grid">
          <label>Heading<input value={content.stories.title} maxLength="120" onChange={event => setPath(['stories', 'title'], event.target.value)} /></label>
          <label>Description<textarea rows="2" value={content.stories.description} maxLength="400" onChange={event => setPath(['stories', 'description'], event.target.value)} /></label>
        </div>
      </section>
      <section className="content-card form-card" hidden={!sectionMatches(`career call to action start journey ${content.cta.title} ${content.cta.description} ${content.cta.kicker}`)}>
        <div className="section-heading"><div><p className="eyebrow">CAREER CALL TO ACTION</p><h2>Start your journey</h2></div></div>
        <div className="form-grid">
          <label>Kicker<input value={content.cta.kicker} maxLength="80" onChange={event => setPath(['cta', 'kicker'], event.target.value)} /></label>
          <label>Heading<input value={content.cta.title} maxLength="160" onChange={event => setPath(['cta', 'title'], event.target.value)} /></label>
          <label>Button text<input value={content.cta.buttonText} maxLength="80" onChange={event => setPath(['cta', 'buttonText'], event.target.value)} /></label>
        </div>
        <label>Description<textarea rows="3" value={content.cta.description} maxLength="400" onChange={event => setPath(['cta', 'description'], event.target.value)} /></label>
        {(imagePreviews.ctaImage || content.cta.imageUrl) && <img className="homepage-image-preview homepage-banner-preview" src={imagePreviews.ctaImage || (content.cta.imageUrl.startsWith('/uploads/') ? `${(import.meta.env.VITE_API_URL || '').replace(/\/api$/, '') || 'http://localhost:5001'}${content.cta.imageUrl}` : content.cta.imageUrl)} alt="Career banner preview" />}
        <label>Replace banner image (PNG, JPEG, JPG or WebP, up to 5 MB)<input type="file" name="ctaImage" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={event => previewImage('ctaImage', event.target.files[0])} /></label>
        <button className="button button-primary" disabled={saving}>{saving ? 'Publishing…' : 'Publish homepage updates'}</button>
      </section>
      <section className="content-card form-card" hidden={!sectionMatches(`footer global contact support email location social github linkedin twitter youtube quick links legal policies ${content.footer.bio} ${content.footer.email} ${content.footer.location}`)}>
        <div className="section-heading"><div><p className="eyebrow">GLOBAL FOOTER</p><h2>Footer content and links</h2></div></div>
        <label>Footer description<textarea rows="3" value={content.footer.bio} maxLength="500" onChange={event => setFooterField('bio', event.target.value)} /></label>
        <div className="form-grid">
          <label>Support email<input value={content.footer.email} maxLength="160" onChange={event => setFooterField('email', event.target.value)} /></label>
          <label>Location<input value={content.footer.location} maxLength="200" onChange={event => setFooterField('location', event.target.value)} /></label>
          <label>Portal button text<input value={content.footer.portalText} maxLength="80" onChange={event => setFooterField('portalText', event.target.value)} /></label>
        </div>
        <label>Copyright text<input value={content.footer.copyright} maxLength="200" onChange={event => setFooterField('copyright', event.target.value)} /></label>
        <div className="section-heading"><div><p className="eyebrow">SOCIAL MEDIA</p><h2>Profile links</h2></div></div>
        <div className="form-grid">{Object.entries(content.footer.socials).map(([name, url]) => <label key={name}>{name[0].toUpperCase() + name.slice(1)} URL
          <input type="url" value={url} onChange={event => setContent(current => ({ ...current, footer: { ...current.footer, socials: { ...current.footer.socials, [name]: event.target.value } } }))} />
        </label>)}</div>
        {['quickLinks', 'legalLinks'].map(group => <div key={group} className="footer-links-editor">
          <div className="section-heading"><div><p className="eyebrow">{group === 'quickLinks' ? 'QUICK LINKS' : 'LEGAL & POLICIES'}</p><h2>Footer navigation</h2></div></div>
          <div className="form-grid">{content.footer[group].map((item, index) => <div className="form-stack content-editor-tile" key={index}>
            <label>Label<input value={item.label} maxLength="80" onChange={event => setFooterLink(group, index, 'label', event.target.value)} /></label>
            <label>Link<input value={item.url} placeholder="/courses or https://…" onChange={event => setFooterLink(group, index, 'url', event.target.value)} /></label>
          </div>)}</div>
        </div>)}
        <button className="button button-primary" disabled={saving}>{saving ? 'Saving footer…' : 'Save footer updates'}</button>
      </section>
    </form>
    <section className="section-block">
      <div className="section-heading"><div><p className="eyebrow">STUDENT REVIEWS</p><h2>Moderate success stories</h2></div></div>
      <label className="workspace-search">Search reviews<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Student, course, text or status…" /></label>
      <div className="content-card review-list">{filteredReviews.map(review => <article className="review-card" key={review.id}>
        <div><strong>{review.full_name}</strong><span className="muted small-text"> · {review.email} · {review.course_title} · {formatDate(review.created_at)}</span></div>
        <div className="review-rating">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)} <StatusBadge>{review.status}</StatusBadge></div>
        <p>{review.review_text}</p>
        <div className="form-actions"><button type="button" className="button button-secondary button-small" disabled={Boolean(moderatingId)} onClick={() => moderate(review, 'approved')}>{moderatingId === `${review.id}:approved` ? 'Approving…' : 'Approve'}</button>
          <button type="button" className="button button-quiet button-small danger-text" disabled={Boolean(moderatingId)} onClick={() => moderate(review, 'rejected')}>{moderatingId === `${review.id}:rejected` ? 'Rejecting…' : 'Reject'}</button></div>
      </article>)}{!filteredReviews.length && <p className="table-empty">No reviews match this search.</p>}</div>
    </section>
  </>;
}
