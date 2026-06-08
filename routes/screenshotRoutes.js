const express = require('express');
const router = express.Router();
const { captureScreenshot } = require('../controllers/screenshotController');
const { protect } = require('../middleware/auth');

router.post('/', protect, captureScreenshot);

module.exports = router;
