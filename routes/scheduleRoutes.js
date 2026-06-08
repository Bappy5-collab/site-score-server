const express = require('express');
const router = express.Router();
const { updateSchedule, getScheduledScans } = require('../controllers/scheduleController');
const { protect } = require('../middleware/auth');

router.patch('/scan/:id/schedule', protect, updateSchedule);
router.get('/scheduled', protect, getScheduledScans);

module.exports = router;
