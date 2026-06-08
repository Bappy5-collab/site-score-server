const express = require('express');
const router = express.Router();
const { getSubscription, updateSubscription } = require('../controllers/subscriptionController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/', getSubscription);
router.post('/', updateSubscription);

module.exports = router;
