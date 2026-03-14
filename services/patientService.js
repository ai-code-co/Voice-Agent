const Patient = require("../database/models/Patient");

async function findPatient(firstName, lastName, dob) {
  const query = { firstName, lastName };
  if (dob) query.dob = dob;

  const patient = await Patient.findOne(query);
  return patient;
}

module.exports = { findPatient };
