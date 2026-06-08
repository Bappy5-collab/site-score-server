const mongoose = require('mongoose');
const crypto = require('crypto');

const apiKeySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    keyHash: {
      type: String,
      required: true,
    },
    keyPrefix: {
      type: String,
      required: true,
      default: 'sk_live_',
    },
    name: {
      type: String,
      default: 'Default',
    },
    lastUsedAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

apiKeySchema.index({ userId: 1 });
apiKeySchema.index({ keyHash: 1 });

module.exports = mongoose.model('ApiKey', apiKeySchema);
