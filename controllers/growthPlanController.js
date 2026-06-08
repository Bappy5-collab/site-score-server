const axios = require('axios');
const supabase = require('../config/supabase');
const { getGrowthScore } = require('../utils/growthScoreCalculator');
const { createNotification } = require('./notificationController');

const VALID_CATEGORIES = ['seo', 'performance', 'authority', 'content', 'security'];
function normalizeCategory(cat) {
  if (!cat || typeof cat !== 'string') return 'seo';
  const c = cat.toLowerCase().trim();
  return VALID_CATEGORIES.includes(c) ? c : 'seo';
}

async function generateGrowthPlanWithAI(userId, scans, weakAreas) {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY === 'your_openai_api_key') {
    return null;
  }
  const scanSummary = scans.slice(0, 10).map((s) => ({
    url: s.url,
    performance: s.performanceScore,
    seo: s.seoScore,
    security: s.securityScore,
    issues: (s.issues || []).slice(0, 5),
  }));
  const prompt = `You are a growth expert. Based on this website scan history, create a prioritized action plan.

Scan summary (latest):
${JSON.stringify(scanSummary, null, 2)}

Weak areas detected: ${weakAreas.join(', ') || 'General improvement'}

Respond with a JSON object only:
{
  "insights": [
    {
      "title": "short title",
      "description": "one sentence description",
      "category": "seo|performance|authority|content|security",
      "priority": 1-10,
      "actions": ["action 1", "action 2"]
    }
  ]
}
Limit to 5 insights and 2-3 actions per insight. Priority 1 = highest.`;

  try {
    const response = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model: 'gpt-3.5-turbo',
        messages: [
          { role: 'system', content: 'You output only valid JSON. No markdown or extra text.' },
          { role: 'user', content: prompt },
        ],
        max_tokens: 800,
        temperature: 0.6,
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
    if (!content) return null;
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
    return null;
  } catch (err) {
    console.error('OpenAI growth plan error:', err.message);
    return null;
  }
}

function buildRuleBasedPlan(scans) {
  const insights = [];
  if (scans.length === 0) {
    insights.push({
      title: 'Run your first scan',
      description: 'Scan your website to get a personalized growth plan.',
      category: 'seo',
      priority: 10,
      actions: ['Add a website URL and run a scan from the dashboard'],
    });
    return { insights };
  }
  const latest = scans[0];
  const avgPerf = scans.slice(0, 5).reduce((s, x) => s + x.performanceScore, 0) / Math.min(5, scans.length);
  const avgSeo = scans.slice(0, 5).reduce((s, x) => s + x.seoScore, 0) / Math.min(5, scans.length);
  const avgSec = scans.slice(0, 5).reduce((s, x) => s + x.securityScore, 0) / Math.min(5, scans.length);

  if (avgSeo < 70) {
    insights.push({
      title: 'Improve SEO fundamentals',
      description: 'Your SEO score is below 70. Focus on meta tags, headings, and structure.',
      category: 'seo',
      priority: 8,
      actions: ['Add or optimize meta descriptions', 'Fix heading hierarchy (one H1 per page)', 'Add structured data (Schema.org)'],
    });
  }
  if (avgPerf < 70) {
    insights.push({
      title: 'Boost performance',
      description: 'Page speed and performance need improvement.',
      category: 'performance',
      priority: 8,
      actions: ['Optimize images (WebP, lazy load)', 'Enable compression (Gzip/Brotli)', 'Minify CSS and JavaScript'],
    });
  }
  if (avgSec < 70 || !(latest.url || '').startsWith('https')) {
    insights.push({
      title: 'Strengthen security and authority',
      description: 'HTTPS and security headers improve trust and rankings.',
      category: 'authority',
      priority: 7,
      actions: ['Use HTTPS everywhere', 'Add security headers (CSP, X-Frame-Options)', 'Enable HSTS'],
    });
  }
  const allIssues = new Set();
  scans.forEach((s) => (s.issues || []).forEach((i) => allIssues.add(i)));
  if (allIssues.size > 0) {
    insights.push({
      title: 'Address content and accessibility',
      description: `Fix ${allIssues.size} recurring issues from your scans.`,
      category: 'content',
      priority: 6,
      actions: Array.from(allIssues).slice(0, 3),
    });
  }
  if (insights.length === 0) {
    insights.push({
      title: 'Maintain and monitor',
      description: 'Scores look good. Keep monitoring and run regular scans.',
      category: 'performance',
      priority: 5,
      actions: ['Schedule weekly scans', 'Review new suggestions after each scan'],
    });
  }
  return { insights };
}

// GET /api/growth-plan
const getGrowthPlan = async (req, res) => {
  try {
    const userId = req.user._id;

    const { data: scansData } = await supabase
      .from('scans')
      .select('_id, url, performanceScore, seoScore, securityScore, issues, aiSuggestions')
      .eq('userId', userId)
      .order('createdAt', { ascending: false })
      .limit(30);
    const scans = scansData || [];

    const weakAreas = [];
    if (scans.length > 0) {
      const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
      const latest5 = scans.slice(0, 5);
      if (avg(latest5.map((s) => s.performanceScore)) < 70) weakAreas.push('Performance');
      if (avg(latest5.map((s) => s.seoScore)) < 70) weakAreas.push('SEO');
      if (avg(latest5.map((s) => s.securityScore)) < 70) weakAreas.push('Security');
    }

    let plan = await generateGrowthPlanWithAI(userId, scans, weakAreas);
    if (!plan || !plan.insights || plan.insights.length === 0) {
      plan = buildRuleBasedPlan(scans);
    }

    const sourceScanIds = scans.slice(0, 5).map((s) => s._id);
    const { data: existingInsights } = await supabase
      .from('growth_insights')
      .select('*')
      .eq('userId', userId);
    const { data: existingActions } = await supabase
      .from('actions')
      .select('*')
      .eq('userId', userId);

    const insightList = existingInsights || [];
    const actionList = existingActions || [];

    // Create any insights that don't already exist (matched by title + category)
    const createdInsights = [];
    for (const inp of (plan.insights || []).slice(0, 8)) {
      const payload = {
        userId,
        title: inp.title,
        description: inp.description || '',
        category: normalizeCategory(inp.category),
        priority: Math.min(10, Math.max(1, inp.priority || 5)),
        status: 'pending',
        sourceScanIds,
      };
      const existing = insightList.find(
        (e) => e.title === payload.title && e.category === payload.category
      );
      if (existing) {
        createdInsights.push(existing);
        continue;
      }
      const { data: ins, error } = await supabase
        .from('growth_insights')
        .insert(payload)
        .select()
        .single();
      if (error) throw error;
      createdInsights.push(ins);
      insightList.push(ins);
    }

    // Create any actions that don't already exist (matched by title)
    const actionsToReturn = [];
    const seenTitles = new Set();
    for (const ins of plan.insights || []) {
      const insightDoc = createdInsights.find((c) => c.title === ins.title);
      const insightId = insightDoc ? insightDoc._id : null;
      for (const title of (ins.actions || []).slice(0, 3)) {
        if (seenTitles.has(title)) continue;
        seenTitles.add(title);
        const existing = actionList.find((a) => a.title === title);
        if (existing) {
          actionsToReturn.push(existing);
          continue;
        }
        const { data: created, error } = await supabase
          .from('actions')
          .insert({
            userId,
            growthInsightId: insightId,
            title,
            description: '',
            category: normalizeCategory(ins.category),
            priority: ins.priority || 5,
            completedAt: null,
          })
          .select()
          .single();
        if (error) throw error;
        actionsToReturn.push(created);
        actionList.push(created);
      }
    }

    const { data: allActions } = await supabase
      .from('actions')
      .select('*')
      .eq('userId', userId)
      .order('priority', { ascending: true })
      .order('createdAt', { ascending: false });
    const { data: allInsights } = await supabase
      .from('growth_insights')
      .select('*')
      .eq('userId', userId)
      .order('priority', { ascending: true })
      .order('createdAt', { ascending: false });
    const score = await getGrowthScore(userId);

    const io = req.app.get('io');
    if (io) {
      io.to(`user-${userId}`).emit('growth-insight-generated', {
        insights: allInsights || [],
        actions: allActions || [],
        score,
      });
    }

    if ((allActions || []).length > 0) {
      const actionTitles = allActions.slice(0, 5).map((a) => a.title).join(', ');
      const more = allActions.length > 5 ? ` +${allActions.length - 5} more` : '';
      await createNotification(
        userId,
        `Growth plan ready: ${allActions.length} action${allActions.length === 1 ? '' : 's'} — ${actionTitles}${more}`,
        'info',
        '/growth',
        io
      );
    }

    res.json({
      insights: allInsights || [],
      actions: allActions || [],
      score,
    });
  } catch (error) {
    console.error('getGrowthPlan error:', error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = { getGrowthPlan };
