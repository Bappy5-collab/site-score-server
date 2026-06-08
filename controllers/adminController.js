const User = require('../models/User');
const Scan = require('../models/Scan');

// @desc    Get all users
// @route   GET /api/admin/users
// @access  Private/Admin
const getUsers = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const users = await User.find()
      .select('-password')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await User.countDocuments();

    res.json({
      users,
      total,
      page,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all scans
// @route   GET /api/admin/scans
// @access  Private/Admin
const getScans = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const scans = await Scan.find()
      .populate('userId', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Scan.countDocuments();

    res.json({
      scans,
      total,
      page,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Delete a user
// @route   DELETE /api/admin/user/:id
// @access  Private/Admin
const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    // Don't allow deleting yourself
    if (id === req.user._id.toString()) {
      return res.status(400).json({ message: 'Cannot delete your own account' });
    }

    const user = await User.findById(id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Delete all scans by this user
    await Scan.deleteMany({ userId: id });

    // Delete user
    await User.findByIdAndDelete(id);

    res.json({ message: 'User and associated scans deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get admin dashboard stats
// @route   GET /api/admin/stats
// @access  Private/Admin
const getAdminStats = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalScans = await Scan.countDocuments();
    const totalAdmins = await User.countDocuments({ role: 'admin' });

    // Get scans from last 7 days
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const recentScans = await Scan.countDocuments({ createdAt: { $gte: sevenDaysAgo } });

    // Average scores
    const scans = await Scan.find();
    const avgPerformance = scans.length > 0
      ? Math.round(scans.reduce((sum, s) => sum + s.performanceScore, 0) / scans.length)
      : 0;
    const avgSEO = scans.length > 0
      ? Math.round(scans.reduce((sum, s) => sum + s.seoScore, 0) / scans.length)
      : 0;
    const avgSecurity = scans.length > 0
      ? Math.round(scans.reduce((sum, s) => sum + s.securityScore, 0) / scans.length)
      : 0;

    res.json({
      totalUsers,
      totalScans,
      totalAdmins,
      recentScans,
      avgPerformance,
      avgSEO,
      avgSecurity,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = { getUsers, getScans, deleteUser, getAdminStats };
