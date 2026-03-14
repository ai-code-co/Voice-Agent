const { DynamicTool } = require("langchain/tools");
const Patient = require("../database/models/Patient");

const registerPatientTool = new DynamicTool({
  name: "register_patient",
  description:
    'Register a new patient in the system. Input must be a JSON string with firstName, lastName, dob, and phone. Example: {"firstName":"John","lastName":"Doe","dob":"1990-01-15","phone":"9876543210"}',
  func: async (input) => {
    try {
      const { firstName, lastName, dob, phone } = JSON.parse(input);

      if (!firstName || !lastName || !dob || !phone) {
        return "Please provide firstName, lastName, dob, and phone to register a patient.";
      }

      const existing = await Patient.findOne({ firstName, lastName, dob });
      if (existing) {
        return `A patient named ${firstName} ${lastName} with that date of birth already exists in our system.`;
      }

      await Patient.create({ firstName, lastName, dob, phone, appointments: [] });

      return `Patient ${firstName} ${lastName} has been successfully registered.`;
    } catch (err) {
      return `Error registering patient: ${err.message}`;
    }
  },
});

module.exports = { registerPatientTool };
