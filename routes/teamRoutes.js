const express = require('express');
const router = express.Router();
const { createTeam, getTeam, inviteMember, acceptInvite } = require('../controllers/teamController');
const { protect } = require('../middleware/auth');

router.post('/', protect, createTeam);
router.get('/', protect, getTeam);
router.post('/invite', protect, inviteMember);
router.post('/accept-invite', protect, acceptInvite);

module.exports = router;
