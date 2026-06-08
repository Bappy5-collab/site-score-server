const supabase = require('../config/supabase');

const WEIGHTS = { seo: 0.3, performance: 0.3, authority: 0.2, content: 0.2 };

const clamp = (v) => Math.min(100, Math.max(0, v));

/**
 * Compute GrowthScore from user's scans and completed actions.
 * - SEO / Performance: from latest scans (avg or latest scan).
 * - Authority: derived from security score and HTTPS usage in scans.
 * - Content: derived from scan issues/suggestions and completion of content-related actions.
 */
async function calculateGrowthScore(userId) {
  const { data: scans } = await supabase
    .from('scans')
    .select('performanceScore, seoScore, securityScore, issues, aiSuggestions, url')
    .eq('userId', userId)
    .order('createdAt', { ascending: false })
    .limit(30);

  const list = scans || [];

  let seo = 0;
  let performance = 0;
  let authority = 0;
  let content = 0;

  if (list.length > 0) {
    const latest = list.slice(0, 5);
    seo = Math.round(latest.reduce((s, x) => s + x.seoScore, 0) / latest.length);
    performance = Math.round(latest.reduce((s, x) => s + x.performanceScore, 0) / latest.length);
    const securityAvg = latest.reduce((s, x) => s + x.securityScore, 0) / latest.length;
    const httpsRatio = latest.filter((x) => x.url && x.url.startsWith('https')).length / latest.length;
    authority = Math.min(100, Math.round(securityAvg * 0.7 + httpsRatio * 100 * 0.3));

    const allIssues = new Set();
    list.forEach((s) => (s.issues || []).forEach((i) => allIssues.add(i)));
    const suggestionCount = list.reduce((s, x) => s + (x.aiSuggestions || []).length, 0);
    content = Math.min(100, Math.max(0, 100 - allIssues.size * 5 - suggestionCount * 2));
  }

  const { count: completedActions } = await supabase
    .from('actions')
    .select('_id', { count: 'exact', head: true })
    .eq('userId', userId)
    .not('completedAt', 'is', null);
  const { count: totalActions } = await supabase
    .from('actions')
    .select('_id', { count: 'exact', head: true })
    .eq('userId', userId);

  const completionBonus =
    (totalActions || 0) > 0 ? Math.round(((completedActions || 0) / totalActions) * 15) : 0;
  content = Math.min(100, content + completionBonus);

  const overall = Math.round(
    seo * WEIGHTS.seo +
      performance * WEIGHTS.performance +
      authority * WEIGHTS.authority +
      content * WEIGHTS.content
  );

  const { data: doc, error } = await supabase
    .from('growth_scores')
    .upsert(
      {
        userId,
        overall: clamp(overall),
        seo: clamp(seo),
        performance: clamp(performance),
        authority: clamp(authority),
        content: clamp(content),
        lastCalculatedAt: new Date().toISOString(),
      },
      { onConflict: 'userId' }
    )
    .select()
    .single();

  if (error) throw error;
  return doc;
}

async function getGrowthScore(userId) {
  const { data: doc } = await supabase
    .from('growth_scores')
    .select('*')
    .eq('userId', userId)
    .maybeSingle();
  if (doc) return doc;
  return calculateGrowthScore(userId);
}

module.exports = { calculateGrowthScore, getGrowthScore, WEIGHTS };
