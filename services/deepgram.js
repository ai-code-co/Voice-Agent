const WebSocket = require("ws");

function createDeepgramSocket(onTranscript, options = {}) {
  const interimResults = options.interimResults || false;
  const endpointingMs = options.endpointing != null ? options.endpointing : 10;

  let url = `wss://api.deepgram.com/v1/listen?encoding=mulaw&sample_rate=8000&channels=1&punctuate=true&interim_results=${interimResults}`;
  if (endpointingMs === false) {
    url += "&endpointing=false";
  } else {
    url += `&endpointing=${endpointingMs}`;
  }

  const ws = new WebSocket(url, {
    headers: {
      Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`,
    },
  });

  ws.on("open", () => {
    console.log("Deepgram STT WebSocket connected");
  });

  ws.on("message", (data) => {
    const response = JSON.parse(data);
    const transcript = response?.channel?.alternatives?.[0]?.transcript;
    const isFinal = response?.is_final || false;
    const speechFinal = response?.speech_final || false;

    if (transcript && transcript.trim().length > 0) {
      console.log("Deepgram:", transcript, isFinal ? "[final]" : "[interim]", speechFinal ? "[speech_final]" : "");
      onTranscript(transcript, isFinal, speechFinal);
    } else if (speechFinal) {
      onTranscript("", true, true);
    }
  });

  ws.on("error", (err) => {
    console.error("Deepgram STT WebSocket error:", err.message);
  });

  ws.on("close", () => {
    console.log("Deepgram STT WebSocket closed");
  });

  return ws;
}

async function textToSpeech(text) {
  try {
    const response = await fetch(
      "https://api.deepgram.com/v1/speak?model=aura-asteria-en&encoding=mulaw&sample_rate=8000",
      {
        method: "POST",
        headers: {
          Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ text }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error("Deepgram TTS error:", response.status, errText);
      return null;
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (err) {
    console.error("Deepgram TTS error:", err.message);
    return null;
  }
}

module.exports = { createDeepgramSocket, textToSpeech };
