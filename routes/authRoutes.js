const express = require('express');
const router = express.Router();
const { signup, login, getMe, updateProfile, updatePassword } = require('../controllers/authController');
const { googleStart, googleCallback, microsoftStart, microsoftCallback } = require('../controllers/oauthController');
const { protect } = require('../middleware/auth');

router.post('/signup', signup);
router.post('/login', login);

// OAuth (Google + Microsoft)
router.get('/google', googleStart);
router.get('/google/callback', googleCallback);
router.get('/microsoft', microsoftStart);
router.get('/microsoft/callback', microsoftCallback);

router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfile);
router.put('/password', protect, updatePassword);

module.exports = router;
