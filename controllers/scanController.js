const supabase = require('../config/supabase');
const axios = require('axios');
const cheerio = require('cheerio');
const { createNotification } = require('./notificationController');
const { logActivity, getPlanLimit } = require('../utils/activityLogger');
const { triggerWebhook } = require('./apiWebhooksController');
const { runLighthouseAudit } = require('../services/lighthouseService');

// Column lists for list endpoints (supabase-js needs explicit includes, it has
// no "exclude" syntax like Mongoose .select('-field')).
const SCAN_LIST_FIELDS =
  '_id, url, userId, title, description, performanceScore, seoScore, securityScore, ' +
  'aiSuggestions, screenshotUrl, isBookmarked, schedule, nextScanDate, lighthouseScore, ' +
  'lighthouseDeviceType, coreWebVitals, lighthouseMetrics, lighthouseDisplayValues, ' +
  'lighthouseAuditedAt, createdAt, updatedAt';

const SCAN_BOOKMARK_FIELDS =
  '_id, url, userId, title, description, performanceScore, seoScore, securityScore, ' +
  'screenshotUrl, isBookmarked, schedule, nextScanDate, lighthouseScore, ' +
  'lighthouseDeviceType, coreWebVitals, lighthouseMetrics, lighthouseDisplayValues, ' +
  'lighthouseAuditedAt, createdAt, updatedAt';

// Helper function to calculate performance score
const calculatePerformanceScore = (responseTime, pageSize, imageCount, hasMinifiedAssets) => {
  let score = 100;

  // Response time scoring (0-3 seconds = 100, 3-5 = 80, 5-10 = 60, >10 = 40)
  if (responseTime > 10000) score -= 40;
  else if (responseTime > 5000) score -= 20;
  else if (responseTime > 3000) score -= 10;

  // Page size scoring (smaller is better)
  if (pageSize > 5000000) score -= 20; // >5MB
  else if (pageSize > 3000000) score -= 15; // >3MB
  else if (pageSize > 2000000) score -= 10; // >2MB
  else if (pageSize > 1000000) score -= 5; // >1MB

  // Image count (too many images = slower)
  if (imageCount > 50) score -= 10;
  else if (imageCount > 30) score -= 5;

  // Minified assets
  if (!hasMinifiedAssets) score -= 5;

  return Math.max(0, Math.min(100, score));
};

// Helper function to calculate SEO score
const calculateSEOScore = (title, metaDescription, h1Count, hasCanonical, hasRobots, hasOpenGraph, hasSchema) => {
  let score = 100;

  // Title check
  if (!title || title.length === 0) score -= 20;
  else if (title.length < 30) score -= 10;
  else if (title.length > 60) score -= 10;

  // Meta description check
  if (!metaDescription || metaDescription.length === 0) score -= 20;
  else if (metaDescription.length < 120) score -= 10;
  else if (metaDescription.length > 160) score -= 10;

  // H1 check (should have exactly 1)
  if (h1Count === 0) score -= 15;
  else if (h1Count > 1) score -= 10;

  // Canonical URL
  if (!hasCanonical) score -= 5;

  // Robots meta
  if (!hasRobots) score -= 5;

  // Open Graph tags
  if (!hasOpenGraph) score -= 10;

  // Schema markup
  if (!hasSchema) score -= 10;

  return Math.max(0, Math.min(100, score));
};

// Helper function to calculate security score
const calculateSecurityScore = (isHttps, hasSecurityHeaders, hasCSP, hasXFrameOptions) => {
  let score = 100;

  // HTTPS check
  if (!isHttps) score -= 50;

  // Security headers
  if (!hasSecurityHeaders) score -= 20;

  // Content Security Policy
  if (!hasCSP) score -= 15;

  // X-Frame-Options
  if (!hasXFrameOptions) score -= 15;

  return Math.max(0, Math.min(100, score));
};

// Helper function to get AI-generated analysis
const getAIAnalysis = async (url, websiteData) => {
  try {
    if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY === 'your_openai_api_key') {
      console.log('OpenAI API key not configured, skipping AI analysis');
      return null;
    }

    const prompt = `Analyze this website and provide a comprehensive report:

Website URL: ${url}
Title: ${websiteData.title}
Description: ${websiteData.description}
Performance Score: ${websiteData.performanceScore}/100
SEO Score: ${websiteData.seoScore}/100
Security Score: ${websiteData.securityScore}/100
Issues Found: ${websiteData.issues.join(', ')}

Please provide:
1. A brief summary (2-3 sentences) of the website's overall health
2. Top 3-5 specific actionable recommendations for improvement

Format the response as a JSON object with:
{
  "summary": "brief summary text",
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3"]
}`;

    const response = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'system',
            content: 'You are a website analysis expert. Provide concise, actionable recommendations. Always respond with valid JSON only.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        max_tokens: 500,
        temperature: 0.7,
      },
      {
        headers: {
          'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      }
    );

    if (response.data && response.data.choices && response.data.choices[0] && response.data.choices[0].message) {
      const aiContent = response.data.choices[0].message.content;

      // Try to parse JSON from the response
      try {
        const jsonMatch = aiContent.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          return {
            summary: parsed.summary || 'AI analysis generated',
            recommendations: parsed.recommendations || [],
          };
        }
      } catch (e) {
        console.error('Error parsing AI JSON response:', e);
      }

      // Fallback: extract recommendations from text
      const lines = aiContent.split('\n').filter(line => line.trim());
      const recommendations = lines
        .filter(line => line.trim().match(/^[-•*]\s|^\d+\.\s/))
        .map(line => line.replace(/^[-•*]\s|^\d+\.\s/, '').trim())
        .slice(0, 5);

      return {
        summary: lines[0] || 'AI analysis generated',
        recommendations: recommendations.length > 0 ? recommendations : ['Review performance metrics', 'Optimize SEO elements', 'Enhance security headers'],
      };
    }

    return null;
  } catch (error) {
    console.error('Error getting AI analysis:', error.response?.data?.error?.message || error.message);
    return null;
  }
};

// Helper function to analyze website
const analyzeWebsite = async (url) => {
  try {
    // Ensure URL has protocol
    let fullUrl = url;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      fullUrl = `https://${url}`;
    }

    const startTime = Date.now();

    // Fetch website content. Send full browser-like headers and keep the body as
    // raw text so large/bot-protected sites are still analyzable. Accept any
    // status < 500 (e.g. 403/login walls) instead of throwing, so we can still
    // score whatever HTML the site returns.
    const response = await axios.get(fullUrl, {
      timeout: 20000,
      maxRedirects: 5,
      responseType: 'text',
      transformResponse: [(data) => data],
      decompress: true,
      validateStatus: (status) => status >= 200 && status < 500,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Upgrade-Insecure-Requests': '1',
      },
    });

    const responseTime = Date.now() - startTime;
    const html = typeof response.data === 'string' ? response.data : String(response.data ?? '');
    const pageSize = Buffer.byteLength(html, 'utf8');
    const isHttps = fullUrl.startsWith('https://');

    const $ = cheerio.load(html);

    // Extract basic info
    const title = $('title').text().trim() || 'No title found';
    const metaDescription = $('meta[name="description"]').attr('content') || 'No description found';
    const images = $('img');
    const imageCount = images.length;

    // Check for missing alt tags
    let missingAltCount = 0;
    images.each((i, elem) => {
      if (!$(elem).attr('alt') || $(elem).attr('alt').trim() === '') {
        missingAltCount++;
      }
    });

    // SEO checks
    const h1Count = $('h1').length;
    const hasCanonical = $('link[rel="canonical"]').length > 0;
    const hasRobots = $('meta[name="robots"]').length > 0;
    const hasOpenGraph = $('meta[property^="og:"]').length > 0;
    const hasSchema = $('script[type="application/ld+json"]').length > 0;

    // Security checks
    const securityHeaders = response.headers;
    const hasCSP = securityHeaders['content-security-policy'] || securityHeaders['x-content-security-policy'];
    const hasXFrameOptions = securityHeaders['x-frame-options'];
    const hasSecurityHeaders = hasCSP || hasXFrameOptions || securityHeaders['strict-transport-security'];

    // Performance checks
    const scripts = $('script[src]');
    const styles = $('link[rel="stylesheet"]');
    let hasMinifiedAssets = false;
    scripts.each((i, elem) => {
      const src = $(elem).attr('src') || '';
      if (src.includes('.min.') || src.includes('minified')) {
        hasMinifiedAssets = true;
      }
    });

    // Calculate real scores
    const performanceScore = calculatePerformanceScore(responseTime, pageSize, imageCount, hasMinifiedAssets);
    const seoScore = calculateSEOScore(title, metaDescription, h1Count, hasCanonical, hasRobots, hasOpenGraph, hasSchema);
    const securityScore = calculateSecurityScore(isHttps, hasSecurityHeaders, hasCSP, hasXFrameOptions);

    // Generate issues based on real analysis
    const issues = [];
    if (missingAltCount > 0) {
      issues.push(`${missingAltCount} images missing alt tags`);
    }
    if (!metaDescription || metaDescription === 'No description found') {
      issues.push('Missing meta description');
    }
    if (title.length < 30 || title.length > 60) {
      issues.push('Title length is not optimal (should be 30-60 characters)');
    }
    if (h1Count === 0) {
      issues.push('Missing H1 heading');
    } else if (h1Count > 1) {
      issues.push(`Multiple H1 headings found (${h1Count}) - should have only one`);
    }
    if (!isHttps) {
      issues.push('Website is not using HTTPS');
    }
    if (!hasCSP) {
      issues.push('Missing Content Security Policy header');
    }
    if (!hasXFrameOptions) {
      issues.push('Missing X-Frame-Options header');
    }
    if (responseTime > 5000) {
      issues.push(`Slow response time: ${(responseTime / 1000).toFixed(2)}s`);
    }
    if (pageSize > 3000000) {
      issues.push(`Large page size: ${(pageSize / 1024 / 1024).toFixed(2)}MB`);
    }
    if (!hasOpenGraph) {
      issues.push('Missing Open Graph meta tags for social sharing');
    }
    if (!hasSchema) {
      issues.push('Missing structured data (Schema.org markup)');
    }

    // Get AI-generated analysis
    const websiteData = {
      title,
      description: metaDescription,
      performanceScore,
      seoScore,
      securityScore,
      issues,
    };

    const aiAnalysis = await getAIAnalysis(fullUrl, websiteData);

    // Add AI recommendations to issues if available
    if (aiAnalysis && aiAnalysis.recommendations) {
      websiteData.aiRecommendations = aiAnalysis.recommendations;
      websiteData.aiSummary = aiAnalysis.summary;
    }

    return websiteData;
  } catch (error) {
    console.error('Error analyzing website:', error.message);
    throw new Error(`Failed to analyze website: ${error.message}. Please check if the URL is valid and accessible.`);
  }
};

// Reset a user's scan period if more than 30 days have elapsed.
// Returns the (possibly updated) { scansUsedThisPeriod, periodStartsAt }.
const ensureCurrentPeriod = async (user) => {
  const periodStart = user.periodStartsAt ? new Date(user.periodStartsAt) : new Date();
  const now = new Date();
  if ((now - periodStart) / (1000 * 60 * 60 * 24) > 30) {
    await supabase
      .from('users')
      .update({ periodStartsAt: now.toISOString(), scansUsedThisPeriod: 0 })
      .eq('_id', user._id);
    return { scansUsedThisPeriod: 0, periodStartsAt: now };
  }
  return {
    scansUsedThisPeriod: user.scansUsedThisPeriod || 0,
    periodStartsAt: periodStart,
  };
};

// @desc    Create a new scan
// @route   POST /api/scan
// @access  Private
const createScan = async (req, res) => {
  try {
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({ message: 'Please provide a URL' });
    }

    const { data: user } = await supabase
      .from('users')
      .select('_id, subscriptionPlan, periodStartsAt, scansUsedThisPeriod')
      .eq('_id', req.user._id)
      .maybeSingle();
    if (!user) return res.status(401).json({ message: 'User not found' });

    const plan = user.subscriptionPlan || 'Free';
    const limit = getPlanLimit(plan);
    const { scansUsedThisPeriod } = await ensureCurrentPeriod(user);

    if (scansUsedThisPeriod >= limit) {
      return res.status(403).json({ message: `Scan limit reached for ${plan} plan (${limit}/month). Upgrade to get more scans.` });
    }

    const analysis = await analyzeWebsite(url);

    const { data: scan, error } = await supabase
      .from('scans')
      .insert({
        url,
        userId: req.user._id,
        title: analysis.title,
        description: analysis.description,
        performanceScore: analysis.performanceScore,
        seoScore: analysis.seoScore,
        securityScore: analysis.securityScore,
        issues: analysis.issues,
        aiRecommendations: analysis.aiRecommendations || [],
        aiSummary: analysis.aiSummary || '',
      })
      .select()
      .single();

    if (error) throw error;

    await supabase
      .from('users')
      .update({ scansUsedThisPeriod: scansUsedThisPeriod + 1 })
      .eq('_id', req.user._id);

    await logActivity(req.user._id, 'scan', 'Scan completed', url, { scanId: scan._id }, `/analyzer?scanId=${scan._id}`);

    triggerWebhook(req.user._id, {
      event: 'scan.completed',
      scanId: scan._id,
      url,
      scores: { performance: analysis.performanceScore, seo: analysis.seoScore, security: analysis.securityScore },
    }).catch(() => {});

    const io = req.app.get('io');
    const displayUrl = url.length > 45 ? url.substring(0, 42) + '…' : url;
    const avgScore = Math.round((analysis.performanceScore + analysis.seoScore + analysis.securityScore) / 3);
    await createNotification(
      req.user._id,
      `Scan completed: ${displayUrl} — Overall score ${avgScore}/100`,
      avgScore >= 80 ? 'success' : avgScore >= 50 ? 'warning' : 'info',
      `/analyzer?scanId=${scan._id}`,
      io
    );

    res.status(201).json(scan);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Run a scan for a user programmatically (e.g. from cron/scheduled automation). Returns scan or null if over limit.
const runScanForUser = async (userId, url, app) => {
  try {
    const { data: user } = await supabase
      .from('users')
      .select('_id, subscriptionPlan, periodStartsAt, scansUsedThisPeriod')
      .eq('_id', userId)
      .maybeSingle();
    if (!user) return null;

    const plan = user.subscriptionPlan || 'Free';
    const limit = getPlanLimit(plan);
    const { scansUsedThisPeriod } = await ensureCurrentPeriod(user);

    if (scansUsedThisPeriod >= limit) return null;

    const analysis = await analyzeWebsite(url);
    const { data: scan, error } = await supabase
      .from('scans')
      .insert({
        url,
        userId,
        title: analysis.title,
        description: analysis.description,
        performanceScore: analysis.performanceScore,
        seoScore: analysis.seoScore,
        securityScore: analysis.securityScore,
        issues: analysis.issues,
        aiRecommendations: analysis.aiRecommendations || [],
        aiSummary: analysis.aiSummary || '',
      })
      .select()
      .single();

    if (error) throw error;

    await supabase
      .from('users')
      .update({ scansUsedThisPeriod: scansUsedThisPeriod + 1 })
      .eq('_id', userId);

    await logActivity(userId, 'scan', 'Scan completed (scheduled)', url, { scanId: scan._id }, `/analyzer?scanId=${scan._id}`);
    triggerWebhook(userId, {
      event: 'scan.completed',
      scanId: scan._id,
      url,
      scores: { performance: analysis.performanceScore, seo: analysis.seoScore, security: analysis.securityScore },
    }).catch(() => {});

    const io = app.get('io');
    const displayUrl = url.length > 45 ? url.substring(0, 42) + '…' : url;
    const avgScore = Math.round((analysis.performanceScore + analysis.seoScore + analysis.securityScore) / 3);
    await createNotification(
      userId,
      `Scan completed: ${displayUrl} — Overall score ${avgScore}/100`,
      avgScore >= 80 ? 'success' : avgScore >= 50 ? 'warning' : 'info',
      `/analyzer?scanId=${scan._id}`,
      io
    );
    return scan;
  } catch (err) {
    console.error('runScanForUser error:', err);
    return null;
  }
};

// @desc    Get user's scans
// @route   GET /api/scan/my-scans
// @access  Private
const getMyScans = async (req, res) => {
  try {
    const { data: scans, error } = await supabase
      .from('scans')
      .select(SCAN_LIST_FIELDS)
      .eq('userId', req.user._id)
      .order('createdAt', { ascending: false });

    if (error) throw error;
    res.json(scans);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get dashboard stats
// @route   GET /api/scan/stats
// @access  Private
const getStats = async (req, res) => {
  try {
    const { data: scans, error } = await supabase
      .from('scans')
      .select('performanceScore, seoScore, securityScore')
      .eq('userId', req.user._id);

    if (error) throw error;

    const totalScans = scans.length;

    if (totalScans === 0) {
      return res.json({
        totalScans: 0,
        avgPerformanceScore: 0,
        avgSeoScore: 0,
        avgSecurityScore: 0,
      });
    }

    const avgPerformanceScore = Math.round(
      scans.reduce((sum, scan) => sum + scan.performanceScore, 0) / totalScans
    );
    const avgSeoScore = Math.round(
      scans.reduce((sum, scan) => sum + scan.seoScore, 0) / totalScans
    );
    const avgSecurityScore = Math.round(
      scans.reduce((sum, scan) => sum + scan.securityScore, 0) / totalScans
    );

    res.json({
      totalScans,
      avgPerformanceScore,
      avgSeoScore,
      avgSecurityScore,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Toggle bookmark for a scan
// @route   PATCH /api/scan/:id/bookmark
// @access  Private
const toggleBookmark = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: scan } = await supabase
      .from('scans')
      .select('_id, url, title, isBookmarked')
      .eq('_id', id)
      .eq('userId', req.user._id)
      .maybeSingle();

    if (!scan) {
      return res.status(404).json({ message: 'Scan not found' });
    }

    const isBookmarked = !scan.isBookmarked;
    const { error } = await supabase
      .from('scans')
      .update({ isBookmarked })
      .eq('_id', id);
    if (error) throw error;

    const io = req.app.get('io');
    if (io) {
      await createNotification(
        req.user._id,
        isBookmarked ? `Scan bookmarked: ${(scan.title || scan.url).substring(0, 40)}${(scan.title || scan.url).length > 40 ? '…' : ''}` : 'Bookmark removed',
        'info',
        isBookmarked ? `/my-scans` : null,
        io
      );
    }

    res.json({
      _id: scan._id,
      isBookmarked,
      message: isBookmarked ? 'Scan bookmarked' : 'Bookmark removed',
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get bookmarked scans
// @route   GET /api/scan/bookmarked
// @access  Private
const getBookmarkedScans = async (req, res) => {
  try {
    const { data: scans, error } = await supabase
      .from('scans')
      .select(SCAN_BOOKMARK_FIELDS)
      .eq('userId', req.user._id)
      .eq('isBookmarked', true)
      .order('createdAt', { ascending: false });

    if (error) throw error;
    res.json(scans);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Lighthouse Score Thresholds (for issue generation) ──────────────────────
function cwvRating(metric, value) {
  const thresholds = {
    lcp: [2500, 4000],        // ms
    inp: [200, 500],          // ms
    fcp: [1800, 3000],        // ms
    tti: [3800, 7300],        // ms
    speedIndex: [3400, 5800], // ms
    tbt: [200, 600],          // ms
  };
  if (metric === 'cls') {
    if (value < 0.1) return 'good';
    if (value < 0.25) return 'needs-improvement';
    return 'poor';
  }
  const [good, poor] = thresholds[metric] || [0, 0];
  if (value < good) return 'good';
  if (value < poor) return 'needs-improvement';
  return 'poor';
}

// @desc    Run a Lighthouse audit (separate from the basic scan)
// @route   POST /api/scan/lighthouse
// @access  Private
const runLighthouseAuditHandler = async (req, res) => {
  try {
    const { url, deviceType = 'desktop', scanId } = req.body;

    if (!url) {
      return res.status(400).json({ message: 'URL is required' });
    }
    if (!['desktop', 'mobile'].includes(deviceType)) {
      return res.status(400).json({ message: 'deviceType must be "desktop" or "mobile"' });
    }

    let fullUrl = url.trim();
    if (!fullUrl.startsWith('http://') && !fullUrl.startsWith('https://')) {
      fullUrl = `https://${fullUrl}`;
    }

    const auditResult = await runLighthouseAudit(fullUrl, deviceType);

    if (!auditResult) {
      return res.status(422).json({
        message:
          'Lighthouse audit failed. The URL may be inaccessible, blocked, or the audit timed out. Try again or check the URL.',
      });
    }

    // Build extra issues from CWV
    const lighthouseIssues = [];
    const { coreWebVitals, metrics } = auditResult;

    if (coreWebVitals.lcp !== null && cwvRating('lcp', coreWebVitals.lcp) !== 'good') {
      lighthouseIssues.push(
        `LCP is ${auditResult.displayValues.lcp ?? `${coreWebVitals.lcp}ms`} — should be under 2.5 s`
      );
    }
    if (coreWebVitals.cls !== null && cwvRating('cls', coreWebVitals.cls) !== 'good') {
      lighthouseIssues.push(
        `CLS is ${auditResult.displayValues.cls ?? coreWebVitals.cls} — should be under 0.1`
      );
    }
    if (coreWebVitals.inp !== null && cwvRating('inp', coreWebVitals.inp) !== 'good') {
      lighthouseIssues.push(
        `INP is ${auditResult.displayValues.inp ?? `${coreWebVitals.inp}ms`} — should be under 200 ms`
      );
    }
    if (metrics.tbt !== null && cwvRating('tbt', metrics.tbt) !== 'good') {
      lighthouseIssues.push(
        `Total Blocking Time is ${auditResult.displayValues.tbt ?? `${metrics.tbt}ms`} — indicates render-blocking scripts`
      );
    }
    if (metrics.tti !== null && cwvRating('tti', metrics.tti) !== 'good') {
      lighthouseIssues.push(
        `Time to Interactive is ${auditResult.displayValues.tti ?? `${metrics.tti}ms`} — page is slow to become interactive`
      );
    }

    // If a scanId was provided, persist results and merge the performance score
    if (scanId) {
      const { data: scan } = await supabase
        .from('scans')
        .select('_id, performanceScore, issues')
        .eq('_id', scanId)
        .eq('userId', req.user._id)
        .maybeSingle();

      if (scan) {
        const lighthouseScore = auditResult.lighthouseScore;

        // Merge: Lighthouse carries 70% weight (real browser), basic check 30%
        const basicScore = lighthouseScore
          ? Math.round((scan.performanceScore - lighthouseScore * 0.7) / 0.3) // undo previous merge
          : scan.performanceScore;
        const performanceScore = Math.round(lighthouseScore * 0.7 + basicScore * 0.3);

        // Append Lighthouse-specific issues (avoid duplicates)
        const issues = Array.isArray(scan.issues) ? [...scan.issues] : [];
        for (const issue of lighthouseIssues) {
          if (!issues.includes(issue)) issues.push(issue);
        }

        await supabase
          .from('scans')
          .update({
            lighthouseScore,
            lighthouseDeviceType: auditResult.deviceType,
            coreWebVitals: auditResult.coreWebVitals,
            lighthouseMetrics: auditResult.metrics,
            lighthouseDisplayValues: auditResult.displayValues,
            lighthouseAuditedAt: new Date(auditResult.auditedAt).toISOString(),
            performanceScore,
            issues,
          })
          .eq('_id', scanId);
      }
    }

    res.json({
      ...auditResult,
      lighthouseIssues,
    });
  } catch (error) {
    console.error('[runLighthouseAuditHandler]', error.message);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get a single scan by id (for lighthouse result re-hydration)
// @route   GET /api/scan/:id
// @access  Private
const getScanById = async (req, res) => {
  try {
    const { data: scan } = await supabase
      .from('scans')
      .select('*')
      .eq('_id', req.params.id)
      .eq('userId', req.user._id)
      .maybeSingle();

    if (!scan) return res.status(404).json({ message: 'Scan not found' });
    res.json(scan);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  createScan,
  getMyScans,
  getStats,
  toggleBookmark,
  getBookmarkedScans,
  analyzeWebsite,
  runScanForUser,
  runLighthouseAuditHandler,
  getScanById,
};
