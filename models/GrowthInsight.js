const mongoose = require('mongoose');

const growthInsightSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
    },
    category: {
      type: String,
      enum: ['seo', 'performance', 'authority', 'content', 'security'],
      default: 'seo',
    },
    priority: {
      type: Number,
      min: 1,
      max: 10,
      default: 5,
    },
    status: {
      type: String,
      enum: ['pending', 'in_progress', 'addressed'],
      default: 'pending',
    },
    sourceScanIds: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Scan',
    }],
    metadata: {
      type: mongoose.Schema.Types.Mixed,
    },
  },
  { timestamps: true }
);

growthInsightSchema.index({ userId: 1, createdAt: -1 });
growthInsightSchema.index({ userId: 1, status: 1 });

module.exports = mongoose.model('GrowthInsight', growthInsightSchema);
