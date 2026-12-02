const express = require('express');
const multer = require('multer');
const { authenticateToken } = require('../middlewares/authMiddleware');
const documents = require('../controllers/courseDocumentController');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 1 } });

router.use(authenticateToken);
router.get('/:courseId', documents.list);
router.get('/:courseId/:documentId', documents.download);
router.post('/:courseId', documents.authorizeEditor, (req, res, next) => {
  upload.single('file')(req, res, error => {
    if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Upload one file no larger than 50 MB.' });
    if (error) return next(error);
    return next();
  });
}, documents.upload);
router.delete('/:courseId/:documentId', documents.authorizeEditor, documents.remove);

module.exports = router;
