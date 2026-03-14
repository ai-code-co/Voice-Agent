const { ChatMessageHistory } = require("langchain/stores/message/in_memory");
const { BufferMemory } = require("langchain/memory");

const sessions = new Map();

function getMemory(sessionId) {
  if (!sessions.has(sessionId)) {
    const chatHistory = new ChatMessageHistory();
    const memory = new BufferMemory({
      memoryKey: "chat_history",
      chatHistory,
      returnMessages: true,
    });
    sessions.set(sessionId, memory);
  }
  return sessions.get(sessionId);
}

function clearSession(sessionId) {
  sessions.delete(sessionId);
}

module.exports = { getMemory, clearSession };
