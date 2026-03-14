require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");
const path = require("path");
const WebSocket = require("ws");

const { VoiceResponse } = require("twilio").twiml;
const { getAIResponse, clearAgentSession } = require("./agent/receptionistAgent.js");
const { getCampaignResponse, clearCampaignSession } = require("./agent/campaignAgent.js");
const { connectDB } = require("./database/mongo.js");
const Transcript = require("./database/models/Transcript.js");
const Campaign = require("./database/models/Campaign.js");
const { createDeepgramSocket, textToSpeech } = require("./services/deepgram.js");
const { onCallCompleted } = require("./services/dialer.js");
const campaignRoutes = require("./routes/campaign.js");
const logger = require("./services/logger.js");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/campaign", campaignRoutes);

const activeCalls = new Map();

// ── Receptionist (inbound) webhook ──
app.post("/voice", async (req, res) => {
  const twiml = new VoiceResponse();
  const connect = twiml.connect();
  connect.stream({ url: `wss://${req.headers.host}/media-stream` });
  res.type("text/xml");
  res.send(twiml.toString());
});

// ── Campaign (outbound) webhook ──
app.post("/voice/campaign/:campaignId/:contactIndex", async (req, res) => {
  const { campaignId, contactIndex } = req.params;
  logger.info("WEBHOOK", `Campaign call webhook hit`, { campaignId, contactIndex });

  const twiml = new VoiceResponse();
  const connect = twiml.connect();
  const stream = connect.stream({ url: `wss://${req.headers.host}/media-stream` });
  stream.parameter({ name: "campaignId", value: campaignId });
  stream.parameter({ name: "contactIndex", value: contactIndex });
  res.type("text/xml");
  res.send(twiml.toString());
});

app.post("/chat", async (req, res) => {
  const { sessionId, message } = req.body;
  const reply = await getAIResponse(sessionId, message);
  res.json({ reply });
});

// ── WebSocket handler (both receptionist and campaign calls) ──
wss.on("connection", (ws) => {
  let streamSid = null;
  let callSid = null;
  let deepgramSocket = null;
  let silenceTimer = null;
  let currentTranscript = "";

  let campaignId = null;
  let contactIndex = null;
  let isCampaignCall = false;
  let campaignData = null;
  let callTranscription = [];
  let isProcessing = false;
  let pendingMessage = null;

  ws.on("message", async (message) => {
    const msg = JSON.parse(message);

    switch (msg.event) {
      case "start": {
        streamSid = msg.start.streamSid;
        callSid = msg.start.callSid;

        const customParams = msg.start.customParameters || {};
        campaignId = customParams.campaignId || null;
        contactIndex = customParams.contactIndex != null ? parseInt(customParams.contactIndex) : null;
        isCampaignCall = !!campaignId;

        if (isCampaignCall) {
          // ── CAMPAIGN CALL ──
          logger.info("CALL", `Campaign call started`, { callSid, campaignId, contactIndex });

          campaignData = await Campaign.findById(campaignId);
          if (!campaignData) {
            logger.error("CALL", `Campaign not found: ${campaignId}`);
            ws.close();
            return;
          }

          const contact = campaignData.contacts[contactIndex];
          const contactName = `${contact.firstName} ${contact.lastName}`;

          const greeting = await getCampaignResponse(
            callSid,
            contactName,
            campaignData.questions,
            "__GREETING__"
          );

          const cleanGreeting = greeting.replace("[END_CALL]", "").trim();
          callTranscription.push({ role: "agent", message: cleanGreeting, timestamp: new Date() });

          logger.info("CALL", `Greeting for ${contactName}: ${cleanGreeting}`, { callSid });

          const audioBuffer = await textToSpeech(cleanGreeting);
          if (audioBuffer) {
            sendAudioToTwilio(ws, streamSid, audioBuffer);
          }

          deepgramSocket = createDeepgramSocket(
            (transcript, isFinal, speechFinal) => {
              handleTranscript(transcript, ws, callSid, streamSid, isFinal, speechFinal);
            },
            { endpointing: 2000, interimResults: true }
          );
        } else {
          // ── RECEPTIONIST CALL (existing logic) ──
          console.log(`Call started: ${callSid}, Stream: ${streamSid}`);

          const greeting = "Hello. Welcome to our clinic. I'm Anna, your AI receptionist. How can I help you today?";

          activeCalls.set(callSid, {
            transcript: [{ role: "agent", message: greeting, timestamp: new Date() }],
          });

          await Transcript.create({
            callSid,
            transcript: [{ role: "agent", message: greeting, timestamp: new Date() }],
          });

          const audioBuffer = await textToSpeech(greeting);
          if (audioBuffer) {
            sendAudioToTwilio(ws, streamSid, audioBuffer);
          }

          deepgramSocket = createDeepgramSocket(
            (transcript, isFinal, speechFinal) => {
              handleTranscript(transcript, ws, callSid, streamSid, isFinal, speechFinal);
            }
          );
        }

        break;
      }

      case "media": {
        if (deepgramSocket && deepgramSocket.readyState === WebSocket.OPEN) {
          const audio = Buffer.from(msg.media.payload, "base64");
          deepgramSocket.send(audio);
        }
        break;
      }

      case "stop": {
        if (isCampaignCall) {
          logger.info("CALL", `Campaign call ended`, { callSid, campaignId, contactIndex });

          clearCampaignSession(callSid);

          await onCallCompleted(campaignId, contactIndex, callTranscription);

          logger.info("CALL", `Transcription saved for contact index ${contactIndex}`, {
            campaignId,
            entries: callTranscription.length,
          });
        } else {
          console.log(`Call ended: ${callSid}`);
          activeCalls.delete(callSid);
          if (callSid) clearAgentSession(callSid);
        }

        if (deepgramSocket) deepgramSocket.close();
        if (silenceTimer) clearTimeout(silenceTimer);
        break;
      }
    }
  });

  function handleTranscript(transcript, ws, callSid, streamSid, isFinal, speechFinal) {
    if (isCampaignCall) {
      if (!isFinal) return;

      if (isProcessing) {
        if (transcript) {
          pendingMessage = pendingMessage
            ? pendingMessage + " " + transcript
            : transcript;
        }
        return;
      }

      if (transcript) {
        currentTranscript += (currentTranscript ? " " : "") + transcript;
      }

      if (speechFinal && currentTranscript.trim()) {
        const userMessage = currentTranscript.trim();
        currentTranscript = "";
        processCampaignMessage(userMessage, ws, callSid, streamSid);
      }
    } else {
      if (silenceTimer) clearTimeout(silenceTimer);
      if (transcript) {
        currentTranscript += (currentTranscript ? " " : "") + transcript;
      }

      silenceTimer = setTimeout(async () => {
        if (!currentTranscript.trim()) return;
        const userMessage = currentTranscript.trim();
        currentTranscript = "";
        await processReceptionistMessage(userMessage, ws, callSid, streamSid);
      }, 1500);
    }
  }

  async function processCampaignMessage(userMessage, ws, callSid, streamSid) {
    isProcessing = true;

    try {
      const contact = campaignData.contacts[contactIndex];
      const contactName = `${contact.firstName} ${contact.lastName}`;

      logger.info("CALL", `User said: ${userMessage}`, { callSid, contactName });
      callTranscription.push({ role: "user", message: userMessage, timestamp: new Date() });

      const rawReply = await getCampaignResponse(callSid, contactName, campaignData.questions, userMessage);
      const shouldEndCall = rawReply.includes("[END_CALL]");
      const reply = rawReply.replace("[END_CALL]", "").trim();

      logger.info("CALL", `Agent reply: ${reply}${shouldEndCall ? " (ending call)" : ""}`, { callSid });
      callTranscription.push({ role: "agent", message: reply, timestamp: new Date() });

      const audioBuffer = await textToSpeech(reply);
      if (audioBuffer) {
        sendAudioToTwilio(ws, streamSid, audioBuffer);
      }

      if (pendingMessage) {
        logger.info("CALL", `Discarding stale buffered speech: "${pendingMessage}"`, { callSid });
        pendingMessage = null;
      }
      if (currentTranscript) {
        logger.info("CALL", `Discarding stale transcript buffer: "${currentTranscript}"`, { callSid });
        currentTranscript = "";
      }

      if (shouldEndCall) {
        logger.info("CALL", `Ending campaign call`, { callSid, campaignId, contactIndex });
        setTimeout(() => {
          if (deepgramSocket) deepgramSocket.close();
          ws.close();
        }, 5000);
        return;
      }
    } finally {
      isProcessing = false;
    }
  }

  async function processReceptionistMessage(userMessage, ws, callSid, streamSid) {
    console.log("User said:", userMessage);

    const callData = activeCalls.get(callSid);
    if (callData) {
      callData.transcript.push({ role: "user", message: userMessage, timestamp: new Date() });
    }

    const rawReply = await getAIResponse(callSid, userMessage);
    const shouldEndCall = rawReply.includes("[END_CALL]");
    const reply = rawReply.replace("[END_CALL]", "").trim();
    console.log("Agent reply:", reply, shouldEndCall ? "(ending call)" : "");

    if (callData) {
      callData.transcript.push({ role: "agent", message: reply, timestamp: new Date() });
    }

    await Transcript.updateOne(
      { callSid },
      {
        $push: {
          transcript: {
            $each: [
              { role: "user", message: userMessage, timestamp: new Date() },
              { role: "agent", message: reply, timestamp: new Date() },
            ],
          },
        },
      }
    );

    const audioBuffer = await textToSpeech(reply);
    if (audioBuffer) {
      sendAudioToTwilio(ws, streamSid, audioBuffer);
    }

    if (shouldEndCall) {
      console.log(`Ending call: ${callSid}`);
      setTimeout(() => {
        if (deepgramSocket) deepgramSocket.close();
        ws.close();
      }, 5000);
    }
  }

  ws.on("close", () => {
    if (deepgramSocket) deepgramSocket.close();
    if (silenceTimer) clearTimeout(silenceTimer);

    if (isCampaignCall) {
      clearCampaignSession(callSid);
      logger.info("CALL", "Campaign WebSocket closed", { callSid });
    } else {
      if (callSid) {
        activeCalls.delete(callSid);
        clearAgentSession(callSid);
      }
      console.log("Twilio WebSocket closed");
    }
  });
});

function sendAudioToTwilio(ws, streamSid, audioBuffer) {
  const CHUNK_SIZE = 320;
  for (let i = 0; i < audioBuffer.length; i += CHUNK_SIZE) {
    const chunk = audioBuffer.slice(i, i + CHUNK_SIZE);
    const payload = chunk.toString("base64");
    ws.send(
      JSON.stringify({
        event: "media",
        streamSid,
        media: { payload },
      })
    );
  }
}

const PORT = process.env.PORT || 3000;

async function startServer() {
  await connectDB();
  server.listen(PORT, () => {
    console.log(`AI server running on port ${PORT}`);
    console.log(`Dashboard: http://localhost:${PORT}`);
  });
}

startServer();
