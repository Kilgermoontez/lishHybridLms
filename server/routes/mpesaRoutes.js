const express = require('express');
const controller = require('../controllers/student/mpesaController');

const router = express.Router();
router.post('/callback', controller.callback);

module.exports = router;
