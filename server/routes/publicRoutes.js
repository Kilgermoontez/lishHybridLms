const express = require('express');
const controller = require('../controllers/publicController');
const documents = require('../controllers/courseDocumentController');
const homepage = require('../controllers/homeContentController');

const router = express.Router();
router.get('/courses', controller.listCourses);
router.get('/homepage', homepage.getPublicHomepage);
router.get('/courses/:courseId/documents', documents.listPublic);
router.get('/courses/:courseId/documents/:documentId', documents.downloadPublic);
router.post('/courses/:courseId/applications', controller.applyToCourse);

module.exports = router;
