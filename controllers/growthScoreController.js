const { getGrowthScore, calculateGrowthScore } = require('../utils/growthScoreCalculator');

// GET /api/growth-score
const getScore = async (req, res) => {
  try {
    const score = await getGrowthScore(req.user._id);
    res.json(score);
  } catch (error) {
    console.error('getScore error:', error);
    res.status(500).json({ message: error.message });
  }
};

// POST /api/growth-score/recalculate — force recalc (e.g. after new scans)
const recalculate = async (req, res) => {
  try {
    const userId = req.user._id;
    const score = await calculateGrowthScore(userId);
    const io = req.app.get('io');
    if (io) {
      io.to(`user-${userId}`).emit('growth-score-updated', { score });
    }
    res.json(score);
  } catch (error) {
    console.error('recalculate error:', error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = { getScore, recalculate };
