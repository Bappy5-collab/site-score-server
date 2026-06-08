const crypto = require('crypto');
const axios = require('axios');
const supabase = require('../config/supabase');
const { logActivity } = require('../utils/activityLogger');

const PREFIX = 'sk_live_';
const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');

// @desc    Generate new API key
// @route   POST /api/api-webhooks/key
// @access  Private
const generateApiKey = async (req, res) => {
  try {
    await supabase.from('api_keys').delete().eq('userId', req.user._id);

    const raw = PREFIX + crypto.randomBytes(24).toString('hex');
    const keyHash = hashKey(raw);

    const { data: apiKey, error } = await supabase
      .from('api_keys')
      .insert({ userId: req.user._id, keyHash, keyPrefix: PREFIX })
      .select()
      .single();

    if (error) throw error;

    await logActivity(req.user._id, 'api', 'API key regenerated', 'New key created', {}, '/api-webhooks');
    res.status(201).json({
      apiKey: raw,
      id: apiKey._id,
      message: 'Store the key securely; it will not be shown again.',
    });
  } catch (error) {
    console.error('Generate API key error:', error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get current API key prefix (no full key)
// @route   GET /api/api-webhooks/key
// @access  Private
const getApiKeyInfo = async (req, res) => {
  try {
    const { data: key } = await supabase
      .from('api_keys')
      .select('keyPrefix')
      .eq('userId', req.user._id)
      .maybeSingle();

    res.json({ hasKey: !!key, keyPrefix: key ? key.keyPrefix + '...' : null });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Save webhook URL
// @route   POST /api/api-webhooks/webhook
// @access  Private
const saveWebhook = async (req, res) => {
  try {
    const { url, enabled } = req.body;

    const { data: existing } = await supabase
      .from('webhooks')
      .select('*')
      .eq('userId', req.user._id)
      .maybeSingle();

    let webhook;
    if (existing) {
      const { data, error } = await supabase
        .from('webhooks')
        .update({
          url: url || existing.url,
          enabled: enabled !== undefined ? enabled : existing.enabled,
        })
        .eq('_id', existing._id)
        .select()
        .single();
      if (error) throw error;
      webhook = data;
    } else {
      const { data, error } = await supabase
        .from('webhooks')
        .insert({ userId: req.user._id, url: url || '', enabled: true })
        .select()
        .single();
      if (error) throw error;
      webhook = data;
    }

    res.json(webhook);
  } catch (error) {
    console.error('Save webhook error:', error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get webhook
// @route   GET /api/api-webhooks/webhook
// @access  Private
const getWebhook = async (req, res) => {
  try {
    const { data: webhook } = await supabase
      .from('webhooks')
      .select('*')
      .eq('userId', req.user._id)
      .maybeSingle();

    res.json(webhook || { url: '', enabled: false });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get API activity / webhook logs
// @route   GET /api/api-webhooks/logs
// @access  Private
const getLogs = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('webhook_logs')
      .select('*')
      .eq('userId', req.user._id)
      .order('createdAt', { ascending: false })
      .limit(50);

    if (error) throw error;
    res.json(data);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Helper: trigger webhook for user (call after scan complete, etc.)
const triggerWebhook = async (userId, payload) => {
  let webhook = null;
  try {
    const { data } = await supabase
      .from('webhooks')
      .select('*')
      .eq('userId', userId)
      .eq('enabled', true)
      .maybeSingle();
    webhook = data;

    if (!webhook || !webhook.url) return;

    const response = await axios.post(webhook.url, payload, { timeout: 10000 });

    await supabase.from('webhook_logs').insert({
      userId,
      webhookId: webhook._id,
      method: 'POST',
      endpoint: '/webhook',
      status: response.status,
      payload: { event: payload.event || 'scan.completed' },
    });

    await supabase
      .from('webhooks')
      .update({ lastTriggeredAt: new Date().toISOString(), lastStatus: response.status })
      .eq('_id', webhook._id);
  } catch (err) {
    await supabase.from('webhook_logs').insert({
      userId,
      webhookId: webhook ? webhook._id : null,
      method: 'POST',
      endpoint: '/webhook',
      status: err.response?.status || 0,
      error: err.message,
      payload: { event: 'scan.completed' },
    });
  }
};

module.exports = {
  generateApiKey,
  getApiKeyInfo,
  saveWebhook,
  getWebhook,
  getLogs,
  triggerWebhook,
  hashKey,
};
