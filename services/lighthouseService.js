'use strict';

/**
 * lighthouseService.js
 * Runs Google Lighthouse audits using Puppeteer's bundled Chromium.
 * Lighthouse v10+ is ESM-only; we use dynamic import() inside async functions
 * to remain compatible with this CommonJS Express server.
 */

const puppeteer = require('puppeteer');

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

// ─── Device Configs ───────────────────────────────────────────────────────────
const DESKTOP_CONFIG = {
  extends: 'lighthouse:default',
  settings: {
    formFactor: 'desktop',
    throttling: {
      rttMs: 40,
      throughputKbps: 10240,
      cpuSlowdownMultiplier: 1,
      requestLatencyMs: 0,
      downloadThroughputKbps: 0,
      uploadThroughputKbps: 0,
    },
    screenEmulation: {
      mobile: false,
      width: 1350,
      height: 940,
      deviceScaleFactor: 1,
      disabled: false,
    },
    emulatedUserAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
      '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  },
};

const MOBILE_CONFIG = {
  extends: 'lighthouse:default',
  settings: {
    formFactor: 'mobile',
    throttling: {
      rttMs: 150,
      throughputKbps: 1638.4,
      cpuSlowdownMultiplier: 4,
      requestLatencyMs: 562.5,
      downloadThroughputKbps: 1474.56,
      uploadThroughputKbps: 675,
    },
    screenEmulation: {
      mobile: true,
      width: 360,
      height: 640,
      deviceScaleFactor: 2.625,
      disabled: false,
    },
    emulatedUserAgent:
      'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 ' +
      '(KHTML, like Gecko) Chrome/112.0.0.0 Mobile Safari/537.36',
  },
};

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

  let browser = null;

  try {
    // Dynamic import — lighthouse is ESM-only from v10+
    const { default: lighthouse } = await import('lighthouse');

    // Launch Puppeteer's bundled Chromium (no system Chrome required)
    browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--no-first-run',
        '--disable-extensions',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
      ],
      timeout: 30000,
    });

    // Get the remote-debugging port Puppeteer opened
    const wsEndpoint = browser.wsEndpoint(); // e.g. ws://127.0.0.1:9222/devtools/...
    const port = parseInt(new URL(wsEndpoint).port, 10);

    const config = deviceType === 'mobile' ? MOBILE_CONFIG : DESKTOP_CONFIG;

    const runnerResult = await lighthouse(
      url,
      {
        logLevel: 'error',
        output: 'json',
        port,
        onlyCategories: ['performance'],
      },
      config
    );

    if (!runnerResult?.lhr) {
      throw new Error('Lighthouse returned an empty result');
    }

    const result = {
      ...parseMetrics(runnerResult.lhr),
      deviceType,
      auditedAt: new Date().toISOString(),
    };

    setCachedResult(cacheKey, result);
    console.log(`[Lighthouse] Audit complete — ${url} (${deviceType}) → score ${result.lighthouseScore}`);
    return result;

  } catch (err) {
    console.error('[Lighthouse] Audit error:', err.message);
    return null;
  } finally {
    if (browser) {
      try { await browser.close(); } catch (_) { /* ignore */ }
    }
  }
}

module.exports = { runLighthouseAudit };
