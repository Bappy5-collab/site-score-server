const mongoose = require('mongoose');

const webhookLogSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    webhookId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Webhook',
    },
    method: {
      type: String,
      default: 'POST',
    },
    endpoint: {
      type: String,
      default: '/webhook',
    },
    status: {
      type: Number,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
    },
    error: {
      type: String,
    },
  },
  { timestamps: true }
);

webhookLogSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('WebhookLog', webhookLogSchema);
