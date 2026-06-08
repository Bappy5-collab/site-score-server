const mongoose = require('mongoose');

const webhookSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    url: {
      type: String,
      required: true,
      trim: true,
    },
    secret: {
      type: String,
      default: '',
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    lastTriggeredAt: {
      type: Date,
    },
    lastStatus: {
      type: Number,
    },
  },
  { timestamps: true }
);

webhookSchema.index({ userId: 1 });

module.exports = mongoose.model('Webhook', webhookSchema);
