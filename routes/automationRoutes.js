const express = require('express');
const router = express.Router();
const { createAutomation, getAutomations, updateAutomation, deleteAutomation } = require('../controllers/automationController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/', getAutomations);
router.post('/', createAutomation);
router.patch('/:id', updateAutomation);
router.delete('/:id', deleteAutomation);

module.exports = router;
