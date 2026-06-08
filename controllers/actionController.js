const supabase = require('../config/supabase');
const { calculateGrowthScore } = require('../utils/growthScoreCalculator');
const { createNotification } = require('./notificationController');

// PATCH /api/action/:id — mark complete or incomplete
const updateAction = async (req, res) => {
  try {
    const { id } = req.params;
    const { completed } = req.body;
    const userId = req.user._id;

    let { data: action } = await supabase
      .from('actions')
      .select('*')
      .eq('_id', id)
      .eq('userId', userId)
      .maybeSingle();
    if (!action) return res.status(404).json({ message: 'Action not found' });

    if (typeof completed === 'boolean') {
      const { data: updated, error } = await supabase
        .from('actions')
        .update({ completedAt: completed ? new Date().toISOString() : null })
        .eq('_id', id)
        .select()
        .single();
      if (error) throw error;
      action = updated;
    }

    if (action.growthInsightId) {
      const { data: insight } = await supabase
        .from('growth_insights')
        .select('_id')
        .eq('_id', action.growthInsightId)
        .maybeSingle();
      if (insight) {
        const { count: pendingCount } = await supabase
          .from('actions')
          .select('_id', { count: 'exact', head: true })
          .eq('growthInsightId', insight._id)
          .is('completedAt', null);
        await supabase
          .from('growth_insights')
          .update({ status: (pendingCount || 0) === 0 ? 'addressed' : 'in_progress' })
          .eq('_id', insight._id);
      }
    }

    const score = await calculateGrowthScore(userId);
    const io = req.app.get('io');
    if (io) {
      io.to(`user-${userId}`).emit('action-completed', { action, score });
      io.to(`user-${userId}`).emit('growth-score-updated', { score });
    }

    const titleShort = action.title.length > 45 ? action.title.substring(0, 42) + '…' : action.title;
    if (typeof completed === 'boolean') {
      await createNotification(
        userId,
        completed ? `Action completed: ${titleShort}` : `Action reopened: ${titleShort}`,
        completed ? 'success' : 'info',
        '/growth',
        io
      );
    }

    const { data: updatedActions } = await supabase
      .from('actions')
      .select('*')
      .eq('userId', userId)
      .order('priority', { ascending: true })
      .order('createdAt', { ascending: false });

    res.json({ action, score, actions: updatedActions || [] });
  } catch (error) {
    console.error('updateAction error:', error);
    res.status(500).json({ message: error.message });
  }
};

// GET /api/action — list user's actions
const getActions = async (req, res) => {
  try {
    const userId = req.user._id;
    const completedOnly = req.query.completed === 'true';

    let query = supabase.from('actions').select('*').eq('userId', userId);
    if (completedOnly) query = query.not('completedAt', 'is', null);

    const { data: actions, error } = await query
      .order('priority', { ascending: true })
      .order('createdAt', { ascending: false });

    if (error) throw error;
    res.json(actions);
  } catch (error) {
    console.error('getActions error:', error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = { updateAction, getActions };
