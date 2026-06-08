const mongoose = require('mongoose');

const weeklySummarySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    weekStart: {
      type: Date,
      required: true,
    },
    summary: {
      type: String,
      default: '',
    },
    scanIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Scan',
    }],
    performanceDrop: {
      type: Boolean,
      default: false,
    },
    previousWeekAvg: { type: Number },
    currentWeekAvg: { type: Number },
  },
  { timestamps: true }
);

weeklySummarySchema.index({ userId: 1, weekStart: -1 });

module.exports = mongoose.model('WeeklySummary', weeklySummarySchema);
