const Scan = require('../models/Scan');
const User = require('../models/User');

// @desc    Get leaderboard
// @route   GET /api/leaderboard
// @access  Private
const getLeaderboard = async (req, res) => {
  try {
    const { limit = 50 } = req.query;

    // Get all users with their scans
    const users = await User.find().select('name email');

    // Calculate average scores for each user
    const leaderboard = await Promise.all(
      users.map(async (user) => {
        const scans = await Scan.find({ userId: user._id });

        if (scans.length === 0) {
          return {
            user: {
              _id: user._id,
              name: user.name,
              email: user.email,
            },
            totalScans: 0,
            averageScore: 0,
            averagePerformance: 0,
            averageSEO: 0,
            averageSecurity: 0,
          };
        }

        const totalScans = scans.length;
        const avgPerformance = scans.reduce((sum, s) => sum + s.performanceScore, 0) / totalScans;
        const avgSEO = scans.reduce((sum, s) => sum + s.seoScore, 0) / totalScans;
        const avgSecurity = scans.reduce((sum, s) => sum + s.securityScore, 0) / totalScans;
        const averageScore = (avgPerformance + avgSEO + avgSecurity) / 3;

        return {
          user: {
            _id: user._id,
            name: user.name,
            email: user.email,
          },
          totalScans,
          averageScore: Math.round(averageScore * 100) / 100,
          averagePerformance: Math.round(avgPerformance * 100) / 100,
          averageSEO: Math.round(avgSEO * 100) / 100,
          averageSecurity: Math.round(avgSecurity * 100) / 100,
        };
      })
    );

    // Sort by average score (descending)
    leaderboard.sort((a, b) => b.averageScore - a.averageScore);

    // Filter out users with no scans and limit results
    const filtered = leaderboard
      .filter(item => item.totalScans > 0)
      .slice(0, parseInt(limit));

    res.json(filtered);
  } catch (error) {
    console.error('Error getting leaderboard:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { getLeaderboard };
