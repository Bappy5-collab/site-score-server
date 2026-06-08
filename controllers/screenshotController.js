const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs-extra');
const supabase = require('../config/supabase');

// Ensure screenshots directory exists
const screenshotsDir = path.join(__dirname, '../screenshots');
fs.ensureDirSync(screenshotsDir);

// @desc    Capture screenshot of a website
// @route   POST /api/scan/screenshot
// @access  Private
const captureScreenshot = async (req, res) => {
  let browser = null;
  try {
    const { url, scanId } = req.body;

    if (!url) {
      return res.status(400).json({ message: 'Please provide a URL' });
    }

    // Ensure URL has protocol
    let fullUrl = url;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      fullUrl = `https://${url}`;
    }

    // Launch browser
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();
    
    // Set viewport
    await page.setViewport({ width: 1920, height: 1080 });

    // Navigate to URL
    await page.goto(fullUrl, {
      waitUntil: 'networkidle2',
      timeout: 30000,
    });

    // Generate unique filename
    const timestamp = Date.now();
    const filename = `screenshot-${timestamp}-${Math.random().toString(36).substring(7)}.png`;
    const filepath = path.join(screenshotsDir, filename);

    // Take screenshot
    await page.screenshot({
      path: filepath,
      fullPage: true,
    });

    await browser.close();

    // Create relative URL path
    const screenshotUrl = `/screenshots/${filename}`;

    // If scanId provided, update the scan
    if (scanId) {
      await supabase
        .from('scans')
        .update({ screenshotUrl })
        .eq('_id', scanId)
        .eq('userId', req.user._id);
    }

    res.json({
      success: true,
      screenshotUrl,
      message: 'Screenshot captured successfully',
    });
  } catch (error) {
    if (browser) {
      await browser.close();
    }
    console.error('Screenshot error:', error);
    res.status(500).json({ message: `Failed to capture screenshot: ${error.message}` });
  }
};

module.exports = { captureScreenshot };
