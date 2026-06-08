const supabase = require('../config/supabase');
const { analyzeWebsite } = require('./scanController');

// Map an analyzeWebsite() result into a scans-table row.
const toScanRow = (url, userId, analysis) => ({
  url,
  userId,
  title: analysis.title || '',
  description: analysis.description || '',
  performanceScore: analysis.performanceScore,
  seoScore: analysis.seoScore,
  securityScore: analysis.securityScore,
  issues: analysis.issues || [],
  aiRecommendations: analysis.aiRecommendations || [],
  aiSummary: analysis.aiSummary || '',
});

// @desc    Compare two websites
// @route   POST /api/compare
// @access  Private
const compareWebsites = async (req, res) => {
  try {
    const { yourUrl, competitorUrl } = req.body;
    const userId = req.user._id;

    if (!yourUrl || !competitorUrl) {
      return res.status(400).json({ message: 'Both URLs are required' });
    }

    // Analyze both websites. Use allSettled so that one site failing (unreachable,
    // bot-blocked, invalid URL) produces a clear message instead of a generic 500.
    const [yourResult, competitorResult] = await Promise.allSettled([
      analyzeWebsite(yourUrl),
      analyzeWebsite(competitorUrl),
    ]);

    const failures = [];
    if (yourResult.status === 'rejected') failures.push(`your site (${yourUrl})`);
    if (competitorResult.status === 'rejected') failures.push(`the competitor site (${competitorUrl})`);

    if (failures.length) {
      return res.status(422).json({
        message:
          `Could not analyze ${failures.join(' and ')}. ` +
          'The site may be unreachable, blocking automated requests, or the URL may be invalid. ' +
          'Make sure to include the full URL (e.g. https://example.com).',
      });
    }

    const yourAnalysis = yourResult.value;
    const competitorAnalysis = competitorResult.value;

    // Persist both as scan records — best-effort. A logging failure here must not
    // break the comparison the user asked for.
    try {
      const { error } = await supabase.from('scans').insert([
        toScanRow(yourUrl, userId, yourAnalysis),
        toScanRow(competitorUrl, userId, competitorAnalysis),
      ]);
      if (error) console.error('Error saving comparison scans:', error.message);
    } catch (persistError) {
      console.error('Error saving comparison scans:', persistError.message);
    }

    const overall = (a) => Math.round((a.performanceScore + a.seoScore + a.securityScore) / 3);

    const comparison = {
      yourSite: {
        url: yourUrl,
        performanceScore: yourAnalysis.performanceScore,
        seoScore: yourAnalysis.seoScore,
        securityScore: yourAnalysis.securityScore,
        overallScore: overall(yourAnalysis),
      },
      competitorSite: {
        url: competitorUrl,
        performanceScore: competitorAnalysis.performanceScore,
        seoScore: competitorAnalysis.seoScore,
        securityScore: competitorAnalysis.securityScore,
        overallScore: overall(competitorAnalysis),
      },
      insights: generateInsights(yourAnalysis, competitorAnalysis),
    };

    res.json(comparison);
  } catch (error) {
    console.error('Error comparing websites:', error);
    res.status(500).json({ message: error.message || 'Server error' });
  }
};


// Helper function to generate insights
const generateInsights = (yourSite, competitorSite) => {
  const insights = [];

  if (yourSite.performanceScore > competitorSite.performanceScore) {
    insights.push(`Your site performs ${(yourSite.performanceScore - competitorSite.performanceScore).toFixed(0)}% better in performance`);
  } else {
    insights.push(`Competitor performs ${(competitorSite.performanceScore - yourSite.performanceScore).toFixed(0)}% better in performance`);
  }

  if (yourSite.seoScore > competitorSite.seoScore) {
    insights.push(`Your SEO is ${(yourSite.seoScore - competitorSite.seoScore).toFixed(0)}% better`);
  } else {
    insights.push(`Competitor's SEO is ${(competitorSite.seoScore - yourSite.seoScore).toFixed(0)}% better`);
  }

  if (yourSite.securityScore > competitorSite.securityScore) {
    insights.push(`Your security is ${(yourSite.securityScore - competitorSite.securityScore).toFixed(0)}% better`);
  } else {
    insights.push(`Competitor's security is ${(competitorSite.securityScore - yourSite.securityScore).toFixed(0)}% better`);
  }

  return insights;
};

module.exports = { compareWebsites };
