const { DynamicTool } = require("langchain/tools");
const Patient = require("../database/models/Patient");

const bookAppointmentTool = new DynamicTool({
  name: "book_appointment",
  description:
    'Book a new appointment for a verified patient. Input must be a JSON string with firstName, lastName, doctor, date, and time. Example: {"firstName":"John","lastName":"Doe","doctor":"Dr. Smith","date":"2026-04-10","time":"10:00 AM"}',
  func: async (input) => {
    try {
      const { firstName, lastName, doctor, date, time } = JSON.parse(input);

      if (!firstName || !lastName || !doctor || !date || !time) {
        return "Please provide firstName, lastName, doctor, date, and time to book an appointment.";
      }

      const patient = await Patient.findOne({ firstName, lastName });

      if (!patient) {
        return `No patient found with name ${firstName} ${lastName}. Please verify the patient first.`;
      }

      patient.appointments.push({ doctor, date, time });
      await patient.save();

      return `Appointment booked for ${firstName} ${lastName} with ${doctor} on ${date} at ${time}.`;
    } catch (err) {
      return `Error booking appointment: ${err.message}`;
    }
  },
});

module.exports = { bookAppointmentTool };
