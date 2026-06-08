const express = require('express');
const router = express.Router();
const { getChat, sendMessage } = require('../controllers/growthChatController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/', getChat);
router.post('/', sendMessage);

module.exports = router;
