const express = require('express');
const { authenticateToken } = require('../middlewares/authMiddleware');
const router = express.Router();

router.post('/page-view', authenticateToken, (req, res) => {
  const page = typeof req.body?.page === 'string' ? req.body.page : '';
  if (!/^\/(?:admin|tutor|student|accountant|profile)(?:\/[a-z0-9-]+)*$/i.test(page) || page.length > 200) {
    return res.status(400).json({ error: 'Invalid page.' });
  }
  req.auditPage = page;
  return res.status(204).end();
});

router.post('/logout', authenticateToken, (_req, res) => res.status(204).end());

module.exports = router;
