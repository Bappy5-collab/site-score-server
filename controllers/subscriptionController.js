const supabase = require('../config/supabase');
const { getPlanLimit } = require('../utils/activityLogger');

// @desc    Get current subscription and usage
// @route   GET /api/subscription
// @access  Private
const getSubscription = async (req, res) => {
  try {
    const { data: user, error } = await supabase
      .from('users')
      .select('subscriptionPlan, periodStartsAt, scansUsedThisPeriod')
      .eq('_id', req.user._id)
      .single();

    if (error) throw error;

    const plan = user.subscriptionPlan || 'Free';
    const limit = getPlanLimit(plan);
    const used = user.scansUsedThisPeriod || 0;
    const periodStart = user.periodStartsAt || new Date();
    res.json({
      plan,
      scansUsed: used,
      scansLimit: limit,
      periodStartsAt: periodStart,
      remaining: Math.max(0, limit - used),
    });
  } catch (error) {
    console.error('Get subscription error:', error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Upgrade / change plan
// @route   POST /api/subscription
// @access  Private
const updateSubscription = async (req, res) => {
  try {
    const { plan } = req.body;
    if (!['Free', 'Pro', 'Business'].includes(plan)) {
      return res.status(400).json({ message: 'Invalid plan' });
    }

    const { data: user, error } = await supabase
      .from('users')
      .update({ subscriptionPlan: plan })
      .eq('_id', req.user._id)
      .select('subscriptionPlan, scansUsedThisPeriod')
      .single();

    if (error) throw error;

    res.json({
      plan: user.subscriptionPlan,
      scansLimit: getPlanLimit(plan),
      scansUsed: user.scansUsedThisPeriod || 0,
    });
  } catch (error) {
    console.error('Update subscription error:', error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = { getSubscription, updateSubscription };
