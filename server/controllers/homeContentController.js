const { query } = require('../config/db');
const PlatformSettingsModel = require('../models/PlatformSettingsModel');
const cache = require('../services/memoryCache');

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const defaults = {
  logoUrl: '',
  stats: [
    { value: '500+', label: 'Active Learners' },
    { value: '15+', label: 'Practical Courses' },
    { value: '94%', label: 'Completion Rate' },
    { value: '100%', label: 'Hands-on Projects' },
  ],
  why: {
    title: 'Why learn with Lish?',
    description: 'We combine modern curriculum with localized, practical support to ensure you succeed.',
    features: [
      { title: 'Project-Based Learning', description: 'Build real-world applications that you can proudly showcase in your portfolio.', imageUrl: 'https://placehold.co/600x340/1e3a8a/ffffff?text=Project-Based+Learning' },
      { title: 'Expert Mentorship', description: 'Learn directly from experienced instructors who guide you through complex challenges.', imageUrl: 'https://placehold.co/600x340/ea580c/ffffff?text=Expert+Mentorship' },
      { title: 'Flexible Delivery', description: 'Choose online sessions or hybrid learning environments tailored to your schedule.', imageUrl: 'https://placehold.co/600x340/0f172a/ffffff?text=Flexible+Delivery' },
    ],
  },
  stories: {
    title: 'What our students say',
    description: 'Hear from learners who transformed their technical skills and career paths.',
  },
  cta: {
    kicker: 'START YOUR JOURNEY TODAY',
    title: 'Ready to take the next step in your career?',
    description: 'Explore our active courses and join a vibrant community of builders and creators.',
    buttonText: 'Browse Available Courses',
    imageUrl: 'https://placehold.co/560x360/1e293b/f97316?text=Lish+Learning+Community',
  },
  footer: {
    bio: 'Empowering communities with practical tech education, expert mentorship, and hands-on professional skills.',
    email: 'support@lishlearning.hub',
    location: 'Nairobi & Kakuma, Kenya',
    portalText: 'Student Portal',
    copyright: 'Lish Learning Hub. All rights reserved.',
    socials: { github: 'https://github.com', linkedin: 'https://linkedin.com', twitter: 'https://twitter.com', youtube: 'https://youtube.com' },
    quickLinks: [
      { label: 'Explore Courses', url: '/courses' },
      { label: 'Why Choose Us', url: '/#why-lish' },
      { label: 'Student Success', url: '/#stories' },
      { label: 'Help & FAQ', url: '/#faq' },
    ],
    legalLinks: [
      { label: 'Privacy Policy', url: '/#privacy' },
      { label: 'Terms & Conditions', url: '/#terms' },
      { label: 'Cookie Policy', url: '/#cookies' },
      { label: 'Security Safeguards', url: '/#security' },
    ],
  },
};

function cleanText(value, max, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback;
}

function cleanUrl(value, fallback = '') {
  if (!value) return fallback;
  if (typeof value === 'string' && /^\/uploads\/[a-z0-9_.-]+$/i.test(value)) return value;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : fallback;
  } catch { return fallback; }
}

function normalizeHome(value = {}) {
  return {
    logoUrl: cleanUrl(value.logoUrl, ''),
    stats: defaults.stats.map((item, index) => ({
      value: cleanText(value.stats?.[index]?.value, 24, item.value),
      label: cleanText(value.stats?.[index]?.label, 80, item.label),
    })),
    why: {
      title: cleanText(value.why?.title, 120, defaults.why.title),
      description: cleanText(value.why?.description, 400, defaults.why.description),
      features: defaults.why.features.map((item, index) => ({
        title: cleanText(value.why?.features?.[index]?.title, 100, item.title),
        description: cleanText(value.why?.features?.[index]?.description, 500, item.description),
        imageUrl: cleanUrl(value.why?.features?.[index]?.imageUrl, item.imageUrl),
      })),
    },
    stories: {
      title: cleanText(value.stories?.title, 120, defaults.stories.title),
      description: cleanText(value.stories?.description, 400, defaults.stories.description),
    },
    cta: {
      kicker: cleanText(value.cta?.kicker, 80, defaults.cta.kicker),
      title: cleanText(value.cta?.title, 160, defaults.cta.title),
      description: cleanText(value.cta?.description, 400, defaults.cta.description),
      buttonText: cleanText(value.cta?.buttonText, 80, defaults.cta.buttonText),
      imageUrl: cleanUrl(value.cta?.imageUrl, defaults.cta.imageUrl),
    },
    footer: {
      bio: cleanText(value.footer?.bio, 500, defaults.footer.bio),
      email: cleanText(value.footer?.email, 160, defaults.footer.email),
      location: cleanText(value.footer?.location, 200, defaults.footer.location),
      portalText: cleanText(value.footer?.portalText, 80, defaults.footer.portalText),
      copyright: cleanText(value.footer?.copyright, 200, defaults.footer.copyright),
      socials: Object.fromEntries(Object.keys(defaults.footer.socials).map(key => [key, cleanUrl(value.footer?.socials?.[key], defaults.footer.socials[key])])),
      quickLinks: defaults.footer.quickLinks.map((item, index) => ({
        label: cleanText(value.footer?.quickLinks?.[index]?.label, 80, item.label),
        url: cleanLink(value.footer?.quickLinks?.[index]?.url, item.url),
      })),
      legalLinks: defaults.footer.legalLinks.map((item, index) => ({
        label: cleanText(value.footer?.legalLinks?.[index]?.label, 80, item.label),
        url: cleanLink(value.footer?.legalLinks?.[index]?.url, item.url),
      })),
    },
  };
}

function cleanLink(value, fallback) {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const text = value.trim();
  if (text.startsWith('/') || text.startsWith('#')) return text.slice(0, 500);
  return cleanUrl(text, fallback);
}

async function getPublicHomepage(_req, res) {
  const payload = await cache.get('public:homepage', 60_000, async () => {
    const [stored, reviews] = await Promise.all([
      PlatformSettingsModel.getHomepage(),
      query(`SELECT r.id, r.rating, r.review_text, r.created_at, u.full_name, c.title AS course_title,
      CASE WHEN u.profile_image IS NOT NULL
        THEN 'data:' || u.profile_image_type || ';base64,' || replace(encode(u.profile_image, 'base64'), E'\\n', '')
        ELSE NULL END AS profile_image_url
      FROM course_reviews r JOIN users u ON u.id = r.student_id JOIN courses c ON c.id = r.course_id
      WHERE r.status = 'approved' ORDER BY r.created_at DESC LIMIT 12`),
    ]);
    return { content: normalizeHome(stored.setting_value), reviews: reviews.rows };
  });
  res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  return res.json(payload);
}

async function getAdminHomepage(_req, res) {
  const record = await PlatformSettingsModel.getHomepage();
  return res.json({ content: normalizeHome(record.setting_value), updatedAt: record.updated_at });
}

async function updateAdminHomepage(req, res) {
  let submitted = {};
  try {
    submitted = typeof req.body.content === 'string' ? JSON.parse(req.body.content) : req.body.content || {};
  } catch {
    return res.status(400).json({ error: 'Homepage content is invalid.' });
  }
  submitted.why ||= {};
  submitted.why.features ||= defaults.why.features.map(item => ({ ...item }));
  submitted.cta ||= {};
  for (let index = 0; index < 3; index += 1) {
    const file = req.files?.[`featureImage${index}`]?.[0];
    if (file) {
      submitted.why.features[index] ||= {};
      submitted.why.features[index].imageUrl = `/uploads/${file.filename}`;
    }
  }
  const ctaImage = req.files?.ctaImage?.[0];
  if (ctaImage) submitted.cta.imageUrl = `/uploads/${ctaImage.filename}`;
  const logoImage = req.files?.logoImage?.[0];
  if (logoImage) submitted.logoUrl = `/uploads/${logoImage.filename}`;
  const content = normalizeHome(submitted);
  const record = await PlatformSettingsModel.saveHomepage(content, req.user.id);
  cache.clear('public:homepage');
  return res.json({ content: record.setting_value });
}

async function listReviews(_req, res) {
  const result = await query(`SELECT r.*, u.full_name, u.email, c.title AS course_title
    FROM course_reviews r JOIN users u ON u.id = r.student_id JOIN courses c ON c.id = r.course_id
    ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC`);
  return res.json({ reviews: result.rows });
}

async function moderateReview(req, res) {
  const { status } = req.body;
  if (!uuid.test(req.params.reviewId) || !['approved', 'rejected', 'pending'].includes(status)) {
    return res.status(400).json({ error: 'Choose a valid review action.' });
  }
  const result = await query(
    `UPDATE course_reviews SET status = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [req.params.reviewId, status]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Review not found.' });
  cache.clear('public:homepage');
  return res.json({ review: result.rows[0] });
}

async function listStudentReviews(req, res) {
  const result = await query(
    `SELECT r.*, c.title AS course_title FROM course_reviews r JOIN courses c ON c.id = r.course_id
     WHERE r.student_id = $1 ORDER BY r.created_at DESC`, [req.user.id]);
  return res.json({ reviews: result.rows });
}

async function submitReview(req, res) {
  const rating = Number(req.body.rating);
  const reviewText = typeof req.body.reviewText === 'string' ? req.body.reviewText.trim() : '';
  if (!uuid.test(req.body.courseId) || !Number.isInteger(rating) || rating < 1 || rating > 5
    || reviewText.length < 20 || reviewText.length > 1500) {
    return res.status(400).json({ error: 'Choose a course, rating, and review between 20 and 1,500 characters.' });
  }
  const result = await query(
    `INSERT INTO course_reviews (course_id, student_id, rating, review_text)
     SELECT e.course_id, e.student_id, $3, $4 FROM enrollments e
     WHERE e.course_id = $1 AND e.student_id = $2 AND e.status IN ('active', 'completed')
     ON CONFLICT (course_id, student_id) DO UPDATE SET
       rating = EXCLUDED.rating, review_text = EXCLUDED.review_text, status = 'pending', updated_at = NOW()
     RETURNING *`,
    [req.body.courseId, req.user.id, rating, reviewText]
  );
  if (!result.rowCount) return res.status(403).json({ error: 'You can only review a course you are enrolled in.' });
  if (result.rows[0].status === 'approved') cache.clear('public:homepage');
  return res.status(201).json({ review: result.rows[0] });
}

module.exports = {
  defaults, normalizeHome, getPublicHomepage, getAdminHomepage, updateAdminHomepage,
  listReviews, moderateReview, listStudentReviews, submitReview,
};
