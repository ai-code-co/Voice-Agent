// const { findPatient } = require("./services/patientService.js");

// async function test() {
//   const patient = await findPatient("Rahul", "Singh");
//   console.log(patient);
// }

// test();

// const { findPatient } = require("./services/patientService");

// async function run() {
//   const patient = await findPatient("Rahul", "Singh", "1997-04-16");

//   if (patient) {
//     console.log("Patient Verified");
//     console.log("Appointments:", patient.appointments);
//   } else {
//     console.log("Patient not found");
//   }
// }

// run();

// const { getAIResponse } = require("./agent/receptionistAgent.js");

// async function run() {

//   const reply = await getAIResponse(
//     "Hello I want to check my appointment"
//   );

//   console.log("AI:", reply);

// }

// run();

// const { getAIResponse } = require("./agent/receptionistAgent.js");

// async function run() {

//   const reply = await getAIResponse(
//     "My name is Rahul Singh and my DOB is 1997-04-16"
//   );

//   console.log("AI:", reply);

// }

// run();

const { getAIResponse } = require("./agent/receptionistAgent.js");

async function run() {

  const session = "user123";

  console.log(await getAIResponse(session, "Rahul Singh"));

  console.log(await getAIResponse(session, "1997-04-16"));

}

run();