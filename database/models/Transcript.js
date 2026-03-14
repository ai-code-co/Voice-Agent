const mongoose = require("mongoose");

const transcriptEntrySchema = new mongoose.Schema(
  {
    role: { type: String, required: true, enum: ["user", "agent"] },
    message: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const transcriptSchema = new mongoose.Schema(
  {
    callSid: { type: String, required: true, unique: true },
    transcript: { type: [transcriptEntrySchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Transcript", transcriptSchema);
