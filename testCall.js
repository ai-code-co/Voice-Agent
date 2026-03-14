require("dotenv").config();
const twilio = require("twilio");

const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;

console.log(accountSid, authToken);
const client = twilio(accountSid, authToken);

const twilioNumber = "+15019847265";   // Twilio-purchased number (use as 'from')
const toNumber = "+918791473624";       // Your verified number (use as 'to')

// Replace with your actual ngrok URL once it's running
const webhookUrl = "https://e228-2405-201-4021-1052-6043-a21b-4d19-3d6b.ngrok-free.app/voice";

async function testAgentCall() {
  try {
    const call = await client.calls.create({
      to: toNumber,        // calls your personal phone
      from: twilioNumber,  // from your Twilio number
      url: webhookUrl,
    });
    console.log("Test call initiated. Call SID:", call.sid);
  } catch (err) {
    console.error("Error initiating test call:", err);
  }
}

testAgentCall();
