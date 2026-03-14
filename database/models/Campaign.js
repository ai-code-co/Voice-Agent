const mongoose = require("mongoose");

const contactSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    phone: { type: String, required: true },
    connected: { type: Boolean, default: false },
    callSid: { type: String, default: null },
    transcription: {
      type: [
        {
          role: { type: String, enum: ["agent", "user"], required: true },
          message: { type: String, required: true },
          timestamp: { type: Date, default: Date.now },
        },
      ],
      default: null,
    },
    calledAt: { type: Date, default: null },
    error: { type: String, default: null },
  },
  { _id: true }
);

const campaignSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    questions: { type: [String], required: true },
    contacts: { type: [contactSchema], default: [] },
    status: {
      type: String,
      enum: ["pending", "running", "completed", "stopped"],
      default: "pending",
    },
    currentIndex: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Campaign", campaignSchema);
