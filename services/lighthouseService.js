'use strict';

/**
 * lighthouseService.js
 * Runs Google Lighthouse audits via the Google PageSpeed Insights (PSI) API.
 *
 * PSI runs Lighthouse on Google's own infrastructure and returns the standard
 * Lighthouse Result (lhr) JSON. This keeps the backend fully serverless — no
 * Puppeteer/Chromium binary, no 250MB function-size or cold-start problems on
 * Vercel. Set PAGESPEED_API_KEY for higher rate limits (works without one too).
 */

const axios = require('axios');

const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

// ─── In-memory result cache ───────────────────────────────────────────────────
// Avoids re-running a 20-30s audit for the same URL+device within 10 minutes.
const auditCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function getCachedResult(key) {
  const entry = auditCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    auditCache.delete(key);
    return null;
  }
  return entry.result;
}

function setCachedResult(key, result) {
  auditCache.set(key, { result, timestamp: Date.now() });
}

// Prune stale cache entries every 15 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of auditCache.entries()) {
    if (now - entry.timestamp > CACHE_TTL_MS) auditCache.delete(key);
  }
}, 15 * 60 * 1000).unref(); // .unref() so it doesn't keep the process alive

// ─── Metric Parser ────────────────────────────────────────────────────────────
/**
 * Extract the metrics we care about from a raw Lighthouse Result (lhr) object.
 */
function parseMetrics(lhr) {
  const auditVal = (id) => lhr.audits?.[id]?.numericValue ?? null;
  const auditDisplay = (id) => lhr.audits?.[id]?.displayValue ?? null;

  const lighthouseScore = Math.round((lhr.categories?.performance?.score ?? 0) * 100);

  // Core Web Vitals
  const lcp = auditVal('largest-contentful-paint');   // ms
  const cls = auditVal('cumulative-layout-shift');    // unitless (e.g. 0.045)
  // INP is the successor to FID; fall back to max-potential-fid for older audits
  const inp = auditVal('interaction-to-next-paint') ?? auditVal('max-potential-fid');

  // Additional metrics
  const fcp = auditVal('first-contentful-paint');     // ms
  const tti = auditVal('interactive');                // ms
  const speedIndex = auditVal('speed-index');         // ms
  const tbt = auditVal('total-blocking-time');        // ms

  return {
    lighthouseScore,
    coreWebVitals: {
      lcp: lcp !== null ? Math.round(lcp) : null,
      cls: cls !== null ? parseFloat(cls.toFixed(3)) : null,
      inp: inp !== null ? Math.round(inp) : null,
    },
    metrics: {
      fcp: fcp !== null ? Math.round(fcp) : null,
      tti: tti !== null ? Math.round(tti) : null,
      speedIndex: speedIndex !== null ? Math.round(speedIndex) : null,
      tbt: tbt !== null ? Math.round(tbt) : null,
    },
    displayValues: {
      lcp: auditDisplay('largest-contentful-paint'),
      cls: auditDisplay('cumulative-layout-shift'),
      inp: auditDisplay('interaction-to-next-paint') ?? auditDisplay('max-potential-fid'),
      fcp: auditDisplay('first-contentful-paint'),
      tti: auditDisplay('interactive'),
      speedIndex: auditDisplay('speed-index'),
      tbt: auditDisplay('total-blocking-time'),
    },
  };
}

// ─── Main Audit Function ──────────────────────────────────────────────────────
/**
 * Run a Lighthouse performance audit on a URL.
 *
 * @param {string} url          - Full URL including protocol (https://...)
 * @param {'desktop'|'mobile'} deviceType
 * @returns {Promise<object|null>} Parsed metrics object, or null if audit failed
 */
async function runLighthouseAudit(url, deviceType = 'desktop') {
  if (!['desktop', 'mobile'].includes(deviceType)) {
    throw new Error('deviceType must be "desktop" or "mobile"');
  }

  const cacheKey = `${url}|${deviceType}`;
  const cached = getCachedResult(cacheKey);
  if (cached) {
    console.log(`[Lighthouse] Cache hit — ${cacheKey}`);
    return cached;
  }

  try {
    // PSI 'strategy' accepts 'desktop' | 'mobile' and applies Google's standard
    // throttling/emulation for that form factor server-side.
    const params = {
      url,
      strategy: deviceType,
      category: 'performance',
    };
    if (process.env.PAGESPEED_API_KEY) {
      params.key = process.env.PAGESPEED_API_KEY;
    }

    const { data } = await axios.get(PSI_ENDPOINT, { params, timeout: 60000 });

    const lhr = data?.lighthouseResult;
    if (!lhr) {
      throw new Error('PageSpeed Insights returned no lighthouseResult');
    }

    const result = {
      ...parseMetrics(lhr),
      deviceType,
      auditedAt: new Date().toISOString(),
    };

    setCachedResult(cacheKey, result);
    console.log(`[Lighthouse] Audit complete — ${url} (${deviceType}) → score ${result.lighthouseScore}`);
    return result;

  } catch (err) {
    const apiMsg = err.response?.data?.error?.message;
    console.error('[Lighthouse/PSI] Audit error:', apiMsg || err.message);
    return null;
  }
}

module.exports = { runLighthouseAudit };
