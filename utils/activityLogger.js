const supabase = require('../config/supabase');

const PLAN_LIMITS = { Free: 5, Pro: 100, Business: 99999 };

const logActivity = async (userId, type, title, detail = '', metadata = {}, link = '') => {
  try {
    const { error } = await supabase
      .from('activity_logs')
      .insert({ userId, type, title, detail, metadata, link });
    if (error) throw error;
  } catch (err) {
    console.error('Activity log error:', err);
  }
};

const getPlanLimit = (plan) => PLAN_LIMITS[plan] ?? 5;

module.exports = { logActivity, getPlanLimit, PLAN_LIMITS };
