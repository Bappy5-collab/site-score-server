const express = require('express');
const router = express.Router();
const { compareWebsites } = require('../controllers/compareController');
const { protect } = require('../middleware/auth');

router.post('/', protect, compareWebsites);

module.exports = router;
