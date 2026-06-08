const mongoose = require('mongoose');

const actionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    growthInsightId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GrowthInsight',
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
    completedAt: {
      type: Date,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
    },
  },
  { timestamps: true }
);

actionSchema.index({ userId: 1, completedAt: 1 });
actionSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Action', actionSchema);
