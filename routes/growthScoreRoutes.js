const express = require('express');
const router = express.Router();
const { getScore, recalculate } = require('../controllers/growthScoreController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/', getScore);
router.post('/recalculate', recalculate);

module.exports = router;
