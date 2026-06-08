const Scan = require('../models/Scan');
const cron = require('node-cron');

// @desc    Update scan schedule
// @route   PATCH /api/scan/:id/schedule
// @access  Private
const updateSchedule = async (req, res) => {
  try {
    const { id } = req.params;
    const { schedule } = req.body;
    const userId = req.user._id;

    if (!['none', 'daily', 'weekly', 'monthly'].includes(schedule)) {
      return res.status(400).json({ message: 'Invalid schedule type' });
    }

    const scan = await Scan.findOne({ _id: id, userId });
    if (!scan) {
      return res.status(404).json({ message: 'Scan not found' });
    }

    scan.schedule = schedule;
    
    if (schedule !== 'none') {
      scan.nextScanDate = calculateNextScanDate(schedule);
    } else {
      scan.nextScanDate = null;
    }

    await scan.save();

    res.json({ message: 'Schedule updated successfully', scan });
  } catch (error) {
    console.error('Error updating schedule:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get scheduled scans
// @route   GET /api/scan/scheduled
// @access  Private
const getScheduledScans = async (req, res) => {
  try {
    const userId = req.user._id;
    const scans = await Scan.find({
      userId,
      schedule: { $ne: 'none' },
    }).select('url schedule nextScanDate');

    res.json(scans);
  } catch (error) {
    console.error('Error getting scheduled scans:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// Helper function to calculate next scan date
const calculateNextScanDate = (schedule) => {
  const now = new Date();
  const nextDate = new Date(now);

  switch (schedule) {
    case 'daily':
      nextDate.setDate(nextDate.getDate() + 1);
      break;
    case 'weekly':
      nextDate.setDate(nextDate.getDate() + 7);
      break;
    case 'monthly':
      nextDate.setMonth(nextDate.getMonth() + 1);
      break;
    default:
      return null;
  }

  return nextDate;
};

// Cron job to run scheduled scans
const runScheduledScans = async () => {
  try {
    const now = new Date();
    const scans = await Scan.find({
      schedule: { $ne: 'none' },
      nextScanDate: { $lte: now },
    }).populate('userId');

    // Import analyzeWebsite dynamically to avoid circular dependency
    const { analyzeWebsite } = require('./scanController');
    
    for (const scan of scans) {
      try {
        console.log(`Running scheduled scan for ${scan.url}`);
        
        // Re-analyze website
        const analysis = await analyzeWebsite(scan.url);
        
        // Update scan with new analysis
        scan.title = analysis.title;
        scan.description = analysis.description;
        scan.performanceScore = analysis.performanceScore;
        scan.seoScore = analysis.seoScore;
        scan.securityScore = analysis.securityScore;
        scan.issues = analysis.issues;
        scan.aiRecommendations = analysis.aiRecommendations || [];
        scan.aiSummary = analysis.aiSummary || '';
        scan.nextScanDate = calculateNextScanDate(scan.schedule);
        
        await scan.save();
        console.log(`Scheduled scan completed for ${scan.url}`);
      } catch (error) {
        console.error(`Error running scheduled scan for ${scan.url}:`, error);
        // Still update next scan date even if analysis fails
        scan.nextScanDate = calculateNextScanDate(scan.schedule);
        await scan.save();
      }
    }
  } catch (error) {
    console.error('Error running scheduled scans:', error);
  }
};

// Schedule cron job to run every hour
cron.schedule('0 * * * *', runScheduledScans);

module.exports = { updateSchedule, getScheduledScans };
