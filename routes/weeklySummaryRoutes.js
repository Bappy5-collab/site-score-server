const express = require('express');
const router = express.Router();
const { getSummaries } = require('../controllers/weeklySummaryController');
const { protect } = require('../middleware/auth');

router.get('/', protect, getSummaries);

module.exports = router;
