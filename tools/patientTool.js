const { DynamicTool } = require("langchain/tools");
const { findPatient } = require("../services/patientService");

const verifyPatientTool = new DynamicTool({
  name: "verify_patient",
  description:
    "Verify a patient's identity by looking them up in the database. Input must be a JSON string with firstName, lastName, and optionally dob (date of birth). Example: {\"firstName\":\"Example\",\"lastName\":\"Example\",\"dob\":\"1987-04-06\"}",
  func: async (input) => {
    try {
      const { firstName, lastName, dob } = JSON.parse(input);

      if (!firstName || !lastName) {
        return "Please provide both first name and last name to verify the patient.";
      }

      const patient = await findPatient(firstName, lastName, dob);

      if (!patient) {
        return `No patient found with name ${firstName} ${lastName}${dob ? ` and date of birth ${dob}` : ""}.`;
      }

      return `Patient verified: ${patient.firstName} ${patient.lastName}, Phone: ${patient.phone || "N/A"}, DOB: ${patient.dob || "N/A"}.`;
    } catch (err) {
      return `Error verifying patient: ${err.message}`;
    }
  },
});

module.exports = { verifyPatientTool };
