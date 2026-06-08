const express = require('express');
const router = express.Router();
const {
  generateApiKey,
  getApiKeyInfo,
  saveWebhook,
  getWebhook,
  getLogs,
} = require('../controllers/apiWebhooksController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/key', getApiKeyInfo);
router.post('/key', generateApiKey);
router.get('/webhook', getWebhook);
router.post('/webhook', saveWebhook);
router.get('/logs', getLogs);

module.exports = router;
