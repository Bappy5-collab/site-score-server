const express = require('express');
const router = express.Router();
const { generateSuggestions } = require('../controllers/aiController');
const { protect } = require('../middleware/auth');

router.post('/suggestions', protect, generateSuggestions);

module.exports = router;
