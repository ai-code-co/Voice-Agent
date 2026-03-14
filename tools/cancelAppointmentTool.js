const { DynamicTool } = require("langchain/tools");
const Patient = require("../database/models/Patient");

const cancelAppointmentTool = new DynamicTool({
  name: "cancel_appointment",
  description:
    'Cancel an existing appointment for a patient. Input must be a JSON string with firstName, lastName, and date. Example: {"firstName":"John","lastName":"Doe","date":"2026-04-10"}',
  func: async (input) => {
    try {
      const { firstName, lastName, date } = JSON.parse(input);

      if (!firstName || !lastName || !date) {
        return "Please provide firstName, lastName, and date to cancel an appointment.";
      }

      const patient = await Patient.findOne({ firstName, lastName });

      if (!patient) {
        return `No patient found with name ${firstName} ${lastName}. Please verify the patient first.`;
      }

      const appointmentIndex = patient.appointments.findIndex((a) => a.date === date);
      if (appointmentIndex === -1) {
        return `No appointment found on ${date} for ${firstName} ${lastName}.`;
      }

      patient.appointments.splice(appointmentIndex, 1);
      await patient.save();

      return `Appointment on ${date} has been cancelled for ${firstName} ${lastName}.`;
    } catch (err) {
      return `Error cancelling appointment: ${err.message}`;
    }
  },
});

module.exports = { cancelAppointmentTool };
