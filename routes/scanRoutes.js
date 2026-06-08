const express = require('express');
const router = express.Router();
const {
  createScan,
  getMyScans,
  getStats,
  toggleBookmark,
  getBookmarkedScans,
  runLighthouseAuditHandler,
  getScanById,
} = require('../controllers/scanController');
const { generateReport } = require('../controllers/reportController');
const { protect } = require('../middleware/auth');

// Static routes — must come BEFORE /:id routes
router.post('/', protect, createScan);
router.get('/my-scans', protect, getMyScans);
router.get('/stats', protect, getStats);
router.get('/bookmarked', protect, getBookmarkedScans);

// Lighthouse audit endpoint
// POST /api/scan/lighthouse  { url, deviceType, scanId? }
router.post('/lighthouse', protect, runLighthouseAuditHandler);

// Parameterised routes
router.get('/:id', protect, getScanById);
router.patch('/:id/bookmark', protect, toggleBookmark);
router.get('/:id/report', protect, generateReport);

module.exports = router;
