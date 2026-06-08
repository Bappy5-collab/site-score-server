const WeeklySummary = require('../models/WeeklySummary');
const Scan = require('../models/Scan');

// GET /api/weekly-summary — list user's weekly summaries
const getSummaries = async (req, res) => {
  try {
    const userId = req.user._id;
    const limit = Math.min(parseInt(req.query.limit, 10) || 10, 52);
    const summaries = await WeeklySummary.find({ userId })
      .sort({ weekStart: -1 })
      .limit(limit)
      .lean();
    res.json(summaries);
  } catch (error) {
    console.error('getSummaries error:', error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = { getSummaries };
