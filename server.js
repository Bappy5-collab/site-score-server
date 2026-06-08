const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const dotenv = require('dotenv');

// Load env vars
dotenv.config();

// Database is Supabase (Postgres). The client is created in ./config/supabase
// and connects lazily per request — no explicit connect step needed.
require('./config/supabase');

const app = express();
const server = http.createServer(app);

// Initialize Socket.io
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

// Socket.io connection handling
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  // Join user room for notifications
  socket.on('join-user', (userId) => {
    socket.join(`user-${userId}`);
    console.log(`User ${socket.id} joined user-${userId}`);
  });

  // Leave user room
  socket.on('leave-user', (userId) => {
    socket.leave(`user-${userId}`);
    console.log(`User ${socket.id} left user-${userId}`);
  });

  // Join team room
  socket.on('join-team', (teamId) => {
    socket.join(`team-${teamId}`);
    console.log(`User ${socket.id} joined team-${teamId}`);
  });

  // Leave team room
  socket.on('leave-team', (teamId) => {
    socket.leave(`team-${teamId}`);
    console.log(`User ${socket.id} left team-${teamId}`);
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

// Make io available to routes
app.set('io', io);

// node-cron needs an always-on process. Vercel serverless has none, so the
// jobs are only started when running as a normal long-lived server.
if (!process.env.VERCEL) {
  const { startAutomationCron } = require('./cron/automationCron');
  const { startWeeklySummaryCron } = require('./cron/weeklySummaryCron');
  startAutomationCron(app);
  startWeeklySummaryCron(app);
}

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/scan', require('./routes/scanRoutes'));
app.use('/api/ai', require('./routes/aiRoutes'));
app.use('/api/screenshot', require('./routes/screenshotRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/chat', require('./routes/chatRoutes'));
app.use('/api/schedule', require('./routes/scheduleRoutes'));
app.use('/api/compare', require('./routes/compareRoutes'));
app.use('/api/team', require('./routes/teamRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/export', require('./routes/exportRoutes'));
app.use('/api/leaderboard', require('./routes/leaderboardRoutes'));
app.use('/api/insights', require('./routes/insightsRoutes'));
app.use('/api/automation', require('./routes/automationRoutes'));
app.use('/api/api-webhooks', require('./routes/apiWebhooksRoutes'));
app.use('/api/subscription', require('./routes/subscriptionRoutes'));
app.use('/api/activity', require('./routes/activityRoutes'));
app.use('/api/growth-plan', require('./routes/growthPlanRoutes'));
app.use('/api/action', require('./routes/actionRoutes'));
app.use('/api/growth-score', require('./routes/growthScoreRoutes'));
app.use('/api/growth-chat', require('./routes/growthChatRoutes'));
app.use('/api/weekly-summary', require('./routes/weeklySummaryRoutes'));

// Serve static files
const path = require('path');
app.use('/screenshots', express.static(path.join(__dirname, 'screenshots')));
app.use('/exports', express.static(path.join(__dirname, 'exports')));
app.use('/exports', express.static(path.join(__dirname, 'exports')));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ message: 'Server is running' });
});

const PORT = process.env.PORT || 5000;

// On Vercel the app runs as a serverless function — we must NOT call listen(),
// we just export the Express app so Vercel can invoke it per request.
// Locally (and on Render/Railway) we start a normal long-lived server.
if (!process.env.VERCEL) {
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Socket.io server initialized`);
  });
}

module.exports = app;
