const { DynamicTool } = require("langchain/tools");
const Patient = require("../database/models/Patient");

const checkAppointmentTool = new DynamicTool({
  name: "check_appointment",
  description:
    "Check appointments for a patient by their first and last name. Input must be a JSON string with firstName and lastName. Example: {\"firstName\":\"Example\",\"lastName\":\"Example\"}",
  func: async (input) => {
    try {
      const { firstName, lastName } = JSON.parse(input);

      if (!firstName || !lastName) {
        return "Please provide both first name and last name to check appointments.";
      }

      const patient = await Patient.findOne({ firstName, lastName });

      if (!patient) {
        return `No patient found with name ${firstName} ${lastName}.`;
      }

      if (!patient.appointments || patient.appointments.length === 0) {
        return `${firstName} ${lastName} has no upcoming appointments.`;
      }

      const apptList = patient.appointments
        .map((a) => `- ${a.date} at ${a.time} with ${a.doctor}`)
        .join("\n");

      return `Appointments for ${firstName} ${lastName}:\n${apptList}`;
    } catch (err) {
      return `Error checking appointments: ${err.message}`;
    }
  },
});

module.exports = { checkAppointmentTool };
