const axios = require('axios');
const supabase = require('../config/supabase');
const { getGrowthScore } = require('../utils/growthScoreCalculator');

// Get the user's growth chat row, creating an empty one if it doesn't exist.
async function getOrCreateGrowthChat(userId) {
  const { data: existing } = await supabase
    .from('growth_chats')
    .select('*')
    .eq('userId', userId)
    .maybeSingle();
  if (existing) return existing;
  const { data: created, error } = await supabase
    .from('growth_chats')
    .insert({ userId, messages: [] })
    .select()
    .single();
  if (error) throw error;
  return created;
}

function buildContext(userId, scans, actions, insights, score) {
  const scanSummary = (scans || []).slice(0, 8).map((s) => ({
    url: s.url,
    performance: s.performanceScore,
    seo: s.seoScore,
    security: s.securityScore,
    issues: (s.issues || []).slice(0, 3),
  }));
  const actionSummary = (actions || []).slice(0, 10).map((a) => ({
    title: a.title,
    completed: !!a.completedAt,
  }));
  const insightSummary = (insights || []).slice(0, 5).map((i) => ({
    title: i.title,
    category: i.category,
    status: i.status,
  }));
  return {
    growthScore: score ? { overall: score.overall, seo: score.seo, performance: score.performance, authority: score.authority, content: score.content } : null,
    recentScans: scanSummary,
    actions: actionSummary,
    insights: insightSummary,
  };
}

async function getOpenAIResponse(userMessage, context, messageHistory) {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY === 'your_openai_api_key') {
    return null;
  }
  const systemPrompt = `You are an AI Growth Copilot for a website owner. Use the following context about their scans, growth score, and action plan to give personalized, actionable advice. Be concise and specific. If they have no scans yet, encourage them to run a scan.`;

  const contextStr = JSON.stringify(context, null, 2);
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `Context about this user (scans, score, actions, insights):\n${contextStr}` },
    { role: 'assistant', content: 'I have the context. How can I help you grow your website today?' },
  ];
  const recent = (messageHistory || []).slice(-12);
  recent.forEach((m) => {
    messages.push({ role: m.role, content: m.content });
  });
  messages.push({ role: 'user', content: userMessage });

  try {
    const response = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model: 'gpt-3.5-turbo',
        messages,
        max_tokens: 600,
        temperature: 0.7,
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        timeout: 15000,
      }
    );
    const content = response.data?.choices?.[0]?.message?.content;
    return content || null;
  } catch (err) {
    console.error('OpenAI growth chat error:', err.message);
    return null;
  }
}

// GET /api/growth-chat
const getChat = async (req, res) => {
  try {
    const chat = await getOrCreateGrowthChat(req.user._id);
    res.json(chat);
  } catch (error) {
    console.error('getGrowthChat error:', error);
    res.status(500).json({ message: error.message });
  }
};

// POST /api/growth-chat — send message, get AI reply
const sendMessage = async (req, res) => {
  try {
    const userId = req.user._id;
    const { message } = req.body;
    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ message: 'Message is required' });
    }

    const chat = await getOrCreateGrowthChat(userId);

    const [{ data: scans }, { data: actions }, { data: insights }] = await Promise.all([
      supabase.from('scans').select('*').eq('userId', userId).order('createdAt', { ascending: false }).limit(10),
      supabase.from('actions').select('*').eq('userId', userId).order('createdAt', { ascending: false }).limit(15),
      supabase.from('growth_insights').select('*').eq('userId', userId).order('priority', { ascending: true }).limit(10),
    ]);
    const score = await getGrowthScore(userId);
    const context = buildContext(userId, scans || [], actions || [], insights || [], score);

    const messages = Array.isArray(chat.messages) ? [...chat.messages] : [];
    messages.push({ role: 'user', content: message.trim(), timestamp: new Date().toISOString() });

    let reply = await getOpenAIResponse(message.trim(), context, messages);
    if (!reply) {
      reply = `Based on your growth score (${score?.overall ?? 0}/100), run more scans and complete actions from your Growth Plan for personalized advice. You can ask: "What should I fix first?" or "How do I improve my SEO score?"`;
    }

    messages.push({ role: 'assistant', content: reply, timestamp: new Date().toISOString() });

    const { data: updated, error } = await supabase
      .from('growth_chats')
      .update({ messages })
      .eq('_id', chat._id)
      .select()
      .single();
    if (error) throw error;

    res.json(updated);
  } catch (error) {
    console.error('sendGrowthMessage error:', error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = { getChat, sendMessage };
