const mongoose = require('mongoose');

const scanSchema = new mongoose.Schema({
  url: {
    type: String,
    required: [true, 'Please provide a URL'],
    trim: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  title: {
    type: String,
    default: '',
  },
  description: {
    type: String,
    default: '',
  },
  performanceScore: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  seoScore: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  securityScore: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  issues: {
    type: [String],
    default: [],
  },
  aiRecommendations: {
    type: [String],
    default: [],
  },
  aiSummary: {
    type: String,
    default: '',
  },
  aiSuggestions: {
    type: [String],
    default: [],
  },
  screenshotUrl: {
    type: String,
    default: '',
  },
  isBookmarked: {
    type: Boolean,
    default: false,
  },
  schedule: {
    type: String,
    enum: ['none', 'daily', 'weekly', 'monthly'],
    default: 'none',
  },
  nextScanDate: {
    type: Date,
  },

  // ── Lighthouse / Core Web Vitals ─────────────────────────────────────────
  lighthouseScore: {
    type: Number,
    min: 0,
    max: 100,
    default: null,
  },
  lighthouseDeviceType: {
    type: String,
    enum: ['desktop', 'mobile'],
    default: null,
  },
  coreWebVitals: {
    lcp: { type: Number, default: null },   // ms  — Largest Contentful Paint
    cls: { type: Number, default: null },   // 0-1 — Cumulative Layout Shift
    inp: { type: Number, default: null },   // ms  — Interaction to Next Paint
  },
  lighthouseMetrics: {
    fcp: { type: Number, default: null },         // ms  — First Contentful Paint
    tti: { type: Number, default: null },         // ms  — Time to Interactive
    speedIndex: { type: Number, default: null },  // ms  — Speed Index
    tbt: { type: Number, default: null },         // ms  — Total Blocking Time
  },
  lighthouseDisplayValues: {
    lcp: { type: String, default: null },
    cls: { type: String, default: null },
    inp: { type: String, default: null },
    fcp: { type: String, default: null },
    tti: { type: String, default: null },
    speedIndex: { type: String, default: null },
    tbt: { type: String, default: null },
  },
  lighthouseAuditedAt: {
    type: Date,
    default: null,
  },
  // ─────────────────────────────────────────────────────────────────────────

  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('Scan', scanSchema);
