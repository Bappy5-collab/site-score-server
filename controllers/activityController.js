const supabase = require('../config/supabase');

// @desc    Get user activity timeline
// @route   GET /api/activity
// @access  Private
const getActivity = async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const { data: activities, error } = await supabase
      .from('activity_logs')
      .select('*')
      .eq('userId', req.user._id)
      .order('createdAt', { ascending: false })
      .limit(limit);

    if (error) throw error;
    res.json(activities);
  } catch (error) {
    console.error('Get activity error:', error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = { getActivity };
