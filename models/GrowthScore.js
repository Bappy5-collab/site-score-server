const mongoose = require('mongoose');

const growthScoreSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    overall: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    seo: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    performance: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    authority: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    content: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    lastCalculatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

growthScoreSchema.index({ userId: 1 });

module.exports = mongoose.model('GrowthScore', growthScoreSchema);
