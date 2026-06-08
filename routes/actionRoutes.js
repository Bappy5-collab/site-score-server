const express = require('express');
const router = express.Router();
const { updateAction, getActions } = require('../controllers/actionController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/', getActions);
router.patch('/:id', updateAction);

module.exports = router;
