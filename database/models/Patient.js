const mongoose = require("mongoose");

const appointmentSchema = new mongoose.Schema(
  {
    doctor: { type: String, required: true },
    date: { type: String, required: true },
    time: { type: String, required: true },
  },
  { _id: false }
);

const patientSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    dob: { type: String },
    phone: { type: String },
    appointments: { type: [appointmentSchema], default: [] },
  },
  { timestamps: true }
);

patientSchema.index({ firstName: 1, lastName: 1 });

module.exports = mongoose.model("Patient", patientSchema);
