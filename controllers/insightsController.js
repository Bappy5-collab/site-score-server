const supabase = require('../config/supabase');

// @desc    Get AI growth insights from scan history
// @route   GET /api/insights
// @access  Private
const getInsights = async (req, res) => {
  try {
    const userId = req.user._id;

    const { data: scansData, error } = await supabase
      .from('scans')
      .select('performanceScore, seoScore, securityScore, createdAt, issues, aiSuggestions')
      .eq('userId', userId)
      .order('createdAt', { ascending: true });

    if (error) throw error;
    const scans = scansData || [];

    if (scans.length === 0) {
      return res.json({
        performanceOverTime: { labels: [], datasets: [] },
        growthSummary: { trend: 0, scansAnalyzed: 0, trendLabel: 'No data yet' },
        suggestions: [],
      });
    }

    const weeks = 6;
    const bucketSize = Math.max(1, Math.floor(scans.length / weeks));
    const labels = [];
    const perfData = [];
    const seoData = [];

    for (let i = 0; i < weeks; i++) {
      const start = i * bucketSize;
      const end = Math.min(start + bucketSize, scans.length);
      const slice = scans.slice(start, end);
      if (slice.length === 0) continue;
      const avgPerf = slice.reduce((s, x) => s + x.performanceScore, 0) / slice.length;
      const avgSeo = slice.reduce((s, x) => s + x.seoScore, 0) / slice.length;
      labels.push(`Week ${i + 1}`);
      perfData.push(Math.round(avgPerf));
      seoData.push(Math.round(avgSeo));
    }

    const firstAvg = (scans[0].performanceScore + scans[0].seoScore + scans[0].securityScore) / 3;
    const lastAvg = scans.length >= 2
      ? (scans[scans.length - 1].performanceScore + scans[scans.length - 1].seoScore + scans[scans.length - 1].securityScore) / 3
      : firstAvg;
    const trend = Math.round(lastAvg - firstAvg);
    const trendLabel = trend > 0 ? 'Upward trend' : trend < 0 ? 'Downward trend' : 'Stable';

    const allSuggestions = [];
    const seen = new Set();
    scans.forEach((s) => {
      (s.aiSuggestions || []).forEach((text) => {
        const key = text.substring(0, 50);
        if (!seen.has(key)) {
          seen.add(key);
          allSuggestions.push({
            id: key,
            title: text,
            impact: text.length > 60 ? 'High' : 'Medium',
            priority: Math.min(95, 50 + Math.floor(Math.random() * 40)),
          });
        }
      });
    });
    if (allSuggestions.length === 0) {
      allSuggestions.push(
        { id: '1', title: 'Add meta descriptions to key pages', impact: 'High', priority: 92 },
        { id: '2', title: 'Optimize images (WebP, lazy load)', impact: 'High', priority: 88 },
        { id: '3', title: 'Enable Gzip/Brotli compression', impact: 'Medium', priority: 75 }
      );
    }

    res.json({
      performanceOverTime: {
        labels,
        datasets: [
          { label: 'Performance Score', data: perfData, borderColor: '#8B5CF6', backgroundColor: 'rgba(139, 92, 246, 0.15)' },
          { label: 'SEO Score', data: seoData, borderColor: '#EC4899', backgroundColor: 'rgba(236, 72, 153, 0.1)' },
        ],
      },
      growthSummary: {
        trend,
        scansAnalyzed: scans.length,
        trendLabel,
        lastScore: Math.round((scans[scans.length - 1].performanceScore + scans[scans.length - 1].seoScore + scans[scans.length - 1].securityScore) / 3),
      },
      suggestions: allSuggestions.slice(0, 8),
    });
  } catch (error) {
    console.error('Error fetching insights:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { getInsights };
