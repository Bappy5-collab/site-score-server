const express = require('express');
const router = express.Router();
const { getGrowthPlan } = require('../controllers/growthPlanController');
const { protect } = require('../middleware/auth');

router.get('/', protect, getGrowthPlan);

module.exports = router;
