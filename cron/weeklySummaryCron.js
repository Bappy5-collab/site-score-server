const cron = require('node-cron');
const axios = require('axios');
const Scan = require('../models/Scan');
const WeeklySummary = require('../models/WeeklySummary');
const { createNotification } = require('../controllers/notificationController');

function getWeekStart(d) {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(date.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  return monday;
}

async function generateAISummary(userId, scanSummary, performanceDrop, previousAvg, currentAvg) {
  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY === 'your_openai_api_key') {
    const dropText = performanceDrop ? ` Performance dropped from ${previousAvg} to ${currentAvg}. Focus on speed and optimization.` : '';
    return `Weekly snapshot: ${scanSummary.length} scan(s) analyzed.${dropText} Review your Growth Plan for next steps.`;
  }
  try {
    const response = await axios.post(
      'https://api.openai.com/v1/chat/completions',
      {
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'user',
            content: `Write a 2-3 sentence weekly growth summary for a website owner. Scans this week: ${JSON.stringify(scanSummary)}. ${performanceDrop ? `Performance dropped (${previousAvg} -> ${currentAvg}). Mention it.` : 'No major drop.'} Be concise and actionable.`,
          },
        ],
        max_tokens: 150,
        temperature: 0.5,
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      }
    );
    const content = response.data?.choices?.[0]?.message?.content;
    return content || `Weekly summary: ${scanSummary.length} scans. ${performanceDrop ? 'Performance dropped; check your Growth Plan.' : ''}`;
  } catch (err) {
    console.error('OpenAI weekly summary error:', err.message);
    return `Weekly snapshot: ${scanSummary.length} scan(s). ${performanceDrop ? 'Performance drop detected.' : ''}`;
  }
}

function startWeeklySummaryCron(app) {
  cron.schedule('0 9 * * 1', async () => {
    try {
      const now = new Date();
      const thisWeekStart = getWeekStart(now);
      const lastWeekStart = new Date(thisWeekStart);
      lastWeekStart.setDate(lastWeekStart.getDate() - 7);

      const userIds = await Scan.distinct('userId', {
        createdAt: { $gte: lastWeekStart },
      });

      const io = app.get('io');
      for (const userId of userIds) {
        try {
          const scansLastTwoWeeks = await Scan.find({
            userId,
            createdAt: { $gte: lastWeekStart },
          })
            .sort({ createdAt: 1 })
            .select('performanceScore seoScore securityScore createdAt')
            .lean();

          const previousWeek = scansLastTwoWeeks.filter(
            (s) => new Date(s.createdAt) >= lastWeekStart && new Date(s.createdAt) < thisWeekStart
          );
          const thisWeek = scansLastTwoWeeks.filter((s) => new Date(s.createdAt) >= thisWeekStart);

          const prevAvg = previousWeek.length
            ? previousWeek.reduce((s, x) => s + (x.performanceScore + x.seoScore + x.securityScore) / 3, 0) / previousWeek.length
            : 0;
          const currAvg = thisWeek.length
            ? thisWeek.reduce((s, x) => s + (x.performanceScore + x.seoScore + x.securityScore) / 3, 0) / thisWeek.length
            : 0;

          const performanceDrop = previousWeek.length >= 1 && thisWeek.length >= 1 && currAvg < prevAvg - 5;
          const scanSummary = thisWeek.length ? thisWeek.map((s) => ({ score: (s.performanceScore + s.seoScore + s.securityScore) / 3 })) : [{ score: 0 }];

          const summaryText = await generateAISummary(userId, scanSummary, performanceDrop, Math.round(prevAvg), Math.round(currAvg));

          await WeeklySummary.create({
            userId,
            weekStart: thisWeekStart,
            summary: summaryText,
            scanIds: thisWeek.map((s) => s._id),
            performanceDrop,
            previousWeekAvg: previousWeek.length ? Math.round(prevAvg) : null,
            currentWeekAvg: thisWeek.length ? Math.round(currAvg) : null,
          });

          if (performanceDrop) {
            await createNotification(
              userId,
              `Weekly check: Your site performance dropped (${Math.round(prevAvg)} → ${Math.round(currAvg)}). Review your Growth Plan.`,
              'warning',
              '/growth-plan',
              io
            );
          }
          if (io) {
            io.to(`user-${userId}`).emit('weekly-summary-ready', { weekStart: thisWeekStart });
          }
        } catch (userErr) {
          console.error('Weekly summary for user', userId, userErr);
        }
      }
      console.log('Weekly summary cron finished');
    } catch (err) {
      console.error('Weekly summary cron error:', err);
    }
  });
  console.log('Weekly summary cron started (Mondays 09:00)');
}

module.exports = { startWeeklySummaryCron };
