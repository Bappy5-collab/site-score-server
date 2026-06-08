const supabase = require('../config/supabase');
const { logActivity } = require('../utils/activityLogger');
const { runScanForUser } = require('./scanController');

const getNextRun = (schedule) => {
  const d = new Date();
  if (schedule === 'daily') {
    d.setDate(d.getDate() + 1);
    d.setHours(0, 0, 0, 0);
  } else {
    d.setDate(d.getDate() + (7 - d.getDay()));
    d.setHours(0, 0, 0, 0);
  }
  return d;
};

// @desc    Create automation
// @route   POST /api/automation
// @access  Private
const createAutomation = async (req, res) => {
  try {
    const { name, url, schedule } = req.body;
    if (!name || !url) return res.status(400).json({ message: 'Name and URL required' });
    const normalizedSchedule = schedule === 'weekly' ? 'weekly' : 'daily';
    const nextRun = getNextRun(normalizedSchedule);

    const { data: automation, error } = await supabase
      .from('automations')
      .insert({
        userId: req.user._id,
        name,
        url,
        schedule: normalizedSchedule,
        enabled: true,
        nextRunAt: nextRun.toISOString(),
      })
      .select()
      .single();

    if (error) throw error;

    await logActivity(
      req.user._id,
      'automation',
      'Automation created',
      `${schedule || 'daily'} · ${url}`,
      { automationId: automation._id },
      '/automation'
    );
    const io = req.app.get('io');
    if (io) io.to(`user-${req.user._id}`).emit('automation-update', { automation });
    res.status(201).json(automation);
  } catch (error) {
    console.error('Create automation error:', error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get user automations
// @route   GET /api/automation
// @access  Private
const getAutomations = async (req, res) => {
  try {
    const { data: list, error } = await supabase
      .from('automations')
      .select('*')
      .eq('userId', req.user._id)
      .order('createdAt', { ascending: false });

    if (error) throw error;
    res.json(list);
  } catch (error) {
    console.error('Get automations error:', error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update automation (toggle enabled, etc.)
// @route   PATCH /api/automation/:id
// @access  Private
const updateAutomation = async (req, res) => {
  try {
    const { data: existing } = await supabase
      .from('automations')
      .select('_id')
      .eq('_id', req.params.id)
      .eq('userId', req.user._id)
      .maybeSingle();
    if (!existing) return res.status(404).json({ message: 'Automation not found' });

    const updates = {};
    if (req.body.enabled !== undefined) updates.enabled = req.body.enabled;
    if (req.body.name) updates.name = req.body.name;
    if (req.body.url) updates.url = req.body.url;
    if (req.body.schedule) updates.schedule = req.body.schedule === 'weekly' ? 'weekly' : 'daily';

    const { data: automation, error } = await supabase
      .from('automations')
      .update(updates)
      .eq('_id', existing._id)
      .select()
      .single();

    if (error) throw error;
    const io = req.app.get('io');
    if (io) io.to(`user-${req.user._id}`).emit('automation-update', { automation });
    res.json(automation);
  } catch (error) {
    console.error('Update automation error:', error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Delete automation
// @route   DELETE /api/automation/:id
// @access  Private
const deleteAutomation = async (req, res) => {
  try {
    const { data: deleted } = await supabase
      .from('automations')
      .delete()
      .eq('_id', req.params.id)
      .eq('userId', req.user._id)
      .select('_id')
      .maybeSingle();
    if (!deleted) return res.status(404).json({ message: 'Automation not found' });

    const io = req.app.get('io');
    if (io) io.to(`user-${req.user._id}`).emit('automation-removed', { id: req.params.id });
    res.json({ message: 'Deleted' });
  } catch (error) {
    console.error('Delete automation error:', error);
    res.status(500).json({ message: error.message });
  }
};

// Run one scheduled automation (called by cron). Updates automation and emits socket.
const runOne = async (automationId, app) => {
  try {
    const { data: automation } = await supabase
      .from('automations')
      .select('*')
      .eq('_id', automationId)
      .maybeSingle();
    if (!automation || !automation.enabled) return;

    const scan = await runScanForUser(automation.userId, automation.url, app);

    const { data: updated } = await supabase
      .from('automations')
      .update({
        lastRunAt: new Date().toISOString(),
        lastScanId: scan ? scan._id : null,
        nextRunAt: getNextRun(automation.schedule).toISOString(),
      })
      .eq('_id', automation._id)
      .select()
      .single();

    const io = app.get('io');
    if (io && updated) io.to(`user-${automation.userId}`).emit('automation-update', { automation: updated });
  } catch (err) {
    console.error('runOne automation error:', err);
  }
};

module.exports = { createAutomation, getAutomations, updateAutomation, deleteAutomation, getNextRun, runOne };
