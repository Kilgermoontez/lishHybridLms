import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import AiAssistant from './AiAssistant';
import BrandMark from './BrandMark';

const icons = {
  github: <svg viewBox="0 0 24 24"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22" /></svg>,
  linkedin: <svg viewBox="0 0 24 24"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" /><rect x="2" y="9" width="4" height="12" /><circle cx="4" cy="4" r="2" /></svg>,
  twitter: <svg viewBox="0 0 24 24"><path d="M23 3a10.9 10.9 0 0 1-3.14 1.53 4.48 4.48 0 0 0-7.86 3v1A10.66 10.66 0 0 1 3 4s-4 9 5 13a11.64 11.64 0 0 1-7 2c9 5 20 0 20-11.5a4.5 4.5 0 0 0-.08-.83A7.72 7.72 0 0 0 23 3z" /></svg>,
  youtube: <svg viewBox="0 0 24 24"><path d="M22.54 6.42a2.78 2.78 0 0 0-1.95-1.96C18.88 4 12 4 12 4s-6.88 0-8.59.46a2.78 2.78 0 0 0-1.95 1.96A29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58 2.78 2.78 0 0 0 1.95 1.96C5.12 20 12 20 12 20s6.88 0 8.59-.46a2.78 2.78 0 0 0 1.95-1.96A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58z" /><polygon points="9.75 15.02 15.5 12 9.75 8.98 9.75 15.02" /></svg>,
};

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [searchContent, setSearchContent] = useState([]);
  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setOpen(false);
        setSearchOpen(false);
      }
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);
  const links = [
    { to: '/courses', label: 'Explore courses' },
    { to: '/courses', label: 'Explore categories' },
    { to: '/#why-lish', label: 'Why Lish' },
    { to: '/#stories', label: 'Student success stories' },
    { to: '/#faq', label: 'Help & FAQ' },
  ];
  async function openSearch() {
    setSearchOpen(value => !value);
    if (searchOpen || searchContent.length) return;
    try {
      const [courseData, homeData] = await Promise.all([api('/public/courses'), api('/public/homepage')]);
      const items = [
        ...courseData.courses.map(course => ({ title: course.title, detail: `${course.category || ''} ${course.level || ''} ${course.description || ''}`, to: `/apply/${course.id}` })),
        ...(homeData.content.why.features || []).map(feature => ({ title: feature.title, detail: feature.description, to: '/#why-lish' })),
        ...(homeData.reviews || []).map(review => ({ title: `Success story: ${review.full_name}`, detail: `${review.course_title} ${review.review_text}`, to: '/#stories' })),
        { title: homeData.content.why.title, detail: homeData.content.why.description, to: '/#why-lish' },
        { title: homeData.content.cta.title, detail: homeData.content.cta.description, to: '/#courses' },
        { title: 'Frequently asked questions', detail: 'Hybrid classes, experience, enrollment, payment and certificates', to: '/#faq' },
      ];
      setSearchContent(items);
    } catch {
      setSearchContent([]);
    }
  }
  const results = search.trim()
    ? searchContent.filter(item => `${item.title} ${item.detail}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8)
    : [];
  return <><header className={`public-header${open ? ' public-header-menu-open' : ''}`}>
    <button className={`public-menu-toggle${open ? ' public-menu-toggle-open' : ''}`} type="button" aria-label={open ? 'Close navigation' : 'Open navigation'}
      aria-expanded={open} aria-controls="public-navigation" onClick={() => { setOpen(value => !value); setSearchOpen(false); }}>
      {open ? <b aria-hidden="true">×</b> : <><span /><span /><span /></>}
    </button>
    <Link className="public-brand" to="/" onClick={() => setOpen(false)}>
      <BrandMark /><span><strong>Lish</strong><small>LEARNING HUB</small></span>
    </Link>
    {open && <button className="public-nav-backdrop" type="button" aria-label="Close navigation" onClick={() => setOpen(false)} />}
    <nav id="public-navigation" className={`public-nav${open ? ' public-nav-open' : ''}`} aria-label="Main navigation">
      <div className="public-mobile-brand"><span>Menu</span></div>
      <div className="public-nav-links">
        {links.map(link => <Link key={link.label} to={link.to} onClick={() => setOpen(false)}><span>{link.label}</span><b aria-hidden="true">›</b></Link>)}
      </div>
      <div className="public-nav-actions">
        <Link className="button button-primary" to="/courses" onClick={() => setOpen(false)}>Join us</Link>
        <Link className="button button-secondary" to="/login" onClick={() => setOpen(false)}>Log In</Link>
      </div>
      <Link className="public-desktop-signin button button-secondary" to="/login" onClick={() => setOpen(false)}>Sign in</Link>
    </nav>
    <div className="public-header-actions">
      <button className="public-search-toggle" type="button" aria-label="Search website" aria-expanded={searchOpen} onClick={openSearch}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m16 16 5 5" /></svg>
      </button>
      <Link className="button public-join-button" to="/courses">Join us</Link>
    </div>
    {searchOpen && <div className="public-header-search" role="search">
      <label><span className="sr-only">Search all website content</span>
        <input type="search" autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="Search courses and homepage content…" />
      </label>
      <div className="public-search-results">
        {!search.trim() && <p>Start typing to search courses, success stories, benefits, and homepage sections.</p>}
        {search.trim() && !results.length && <p>No matching content found.</p>}
        {results.map((result, index) => <Link key={`${result.title}-${index}`} to={result.to} onClick={() => setSearchOpen(false)}>
          <strong>{result.title}</strong><span>{result.detail}</span>
        </Link>)}
      </div>
    </div>}
  </header><AiAssistant /></>;
}

function FooterLink({ item }) {
  if (!item?.url) return null;
  return item.url.startsWith('http')
    ? <a href={item.url} target="_blank" rel="noreferrer">{item.label}</a>
    : <Link to={item.url}>{item.label}</Link>;
}

export function PublicFooter({ content }) {
  const [loaded, setLoaded] = useState(content?.footer || null);
  useEffect(() => {
    if (content?.footer) return;
    api('/public/homepage').then(result => setLoaded(result.content.footer))
      .catch(() => setLoaded(null));
  }, [content?.footer]);
  const footer = content?.footer || loaded;
  if (!footer) return null;
  return <footer className="public-footer-extended" id="about">
    <div className="footer-container">
      <div className="footer-col-brand">
        <Link className="public-brand footer-brand-link" to="/"><BrandMark /><span><strong>Lish</strong><small>LEARNING HUB</small></span></Link>
        <p className="footer-bio">{footer.bio}</p>
        <div className="footer-socials" aria-label="Social media links">{Object.entries(footer.socials).filter(([, url]) => url).map(([name, url]) =>
          <a key={name} href={url} target="_blank" rel="noreferrer" aria-label={name} className="social-icon-link">{icons[name]}</a>)}</div>
      </div>
      <div className="footer-col"><h4>Quick Links</h4><ul>{footer.quickLinks.map((item, index) => <li key={index}><FooterLink item={item} /></li>)}</ul></div>
      <div className="footer-col"><h4>Legal &amp; Policies</h4><ul>{footer.legalLinks.map((item, index) => <li key={index}><FooterLink item={item} /></li>)}</ul></div>
      <div className="footer-col"><h4>Contact &amp; Support</h4><p className="footer-contact-info"><span>Email: {footer.email}</span><span>Location: {footer.location}</span></p>
        <Link className="button button-primary footer-portal-btn" to="/login">{footer.portalText}</Link></div>
    </div>
    <div className="footer-bottom-bar"><p>© {new Date().getFullYear()} {footer.copyright}</p><div className="footer-bottom-links">
      {footer.legalLinks.slice(0, 3).map((item, index) => <span key={index}><FooterLink item={item} /></span>)}
    </div></div>
  </footer>;
}
