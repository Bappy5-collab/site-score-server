const express = require('express');
const router = express.Router();
const { getUsers, getScans, deleteUser, getAdminStats } = require('../controllers/adminController');
const { protect } = require('../middleware/auth');
const { admin } = require('../middleware/admin');

// All admin routes require authentication and admin role
router.use(protect);
router.use(admin);

router.get('/users', getUsers);
router.get('/scans', getScans);
router.get('/stats', getAdminStats);
router.delete('/user/:id', deleteUser);

module.exports = router;
