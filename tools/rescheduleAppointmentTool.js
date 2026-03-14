const { DynamicTool } = require("langchain/tools");
const Patient = require("../database/models/Patient");

const rescheduleAppointmentTool = new DynamicTool({
  name: "reschedule_appointment",
  description:
    'Reschedule an existing appointment for a patient. Input must be a JSON string with firstName, lastName, oldDate, newDate, and newTime. Example: {"firstName":"John","lastName":"Doe","oldDate":"2026-04-10","newDate":"2026-04-15","newTime":"2:00 PM"}',
  func: async (input) => {
    try {
      const { firstName, lastName, oldDate, newDate, newTime } = JSON.parse(input);

      if (!firstName || !lastName || !oldDate || !newDate || !newTime) {
        return "Please provide firstName, lastName, oldDate, newDate, and newTime to reschedule.";
      }

      const patient = await Patient.findOne({ firstName, lastName });

      if (!patient) {
        return `No patient found with name ${firstName} ${lastName}. Please verify the patient first.`;
      }

      const appointment = patient.appointments.find((a) => a.date === oldDate);
      if (!appointment) {
        return `No appointment found on ${oldDate} for ${firstName} ${lastName}.`;
      }

      appointment.date = newDate;
      appointment.time = newTime;
      await patient.save();

      return `Appointment rescheduled for ${firstName} ${lastName} from ${oldDate} to ${newDate} at ${newTime}.`;
    } catch (err) {
      return `Error rescheduling appointment: ${err.message}`;
    }
  },
});

module.exports = { rescheduleAppointmentTool };
