const express = require('express');
const router = express.Router();
const { exportPDF, exportJSON, exportCSV } = require('../controllers/exportController');
const { protect } = require('../middleware/auth');

router.get('/pdf/:scanId', protect, exportPDF);
router.get('/json/:scanId', protect, exportJSON);
router.get('/csv/:scanId', protect, exportCSV);

module.exports = router;
