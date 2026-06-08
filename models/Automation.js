const mongoose = require('mongoose');

const automationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    url: {
      type: String,
      required: true,
      trim: true,
    },
    schedule: {
      type: String,
      enum: ['daily', 'weekly'],
      default: 'daily',
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    lastRunAt: {
      type: Date,
    },
    nextRunAt: {
      type: Date,
    },
    lastScanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Scan',
    },
  },
  { timestamps: true }
);

automationSchema.index({ userId: 1 });
automationSchema.index({ nextRunAt: 1, enabled: 1 });

module.exports = mongoose.model('Automation', automationSchema);
