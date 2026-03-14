require("dotenv").config();

const { ChatOpenAI } = require("@langchain/openai");
const { BufferMemory } = require("langchain/memory");
const { ChatMessageHistory } = require("langchain/stores/message/in_memory");
const { ConversationChain } = require("langchain/chains");
const { ChatPromptTemplate, MessagesPlaceholder } = require("@langchain/core/prompts");
const { SystemMessage } = require("@langchain/core/messages");
const logger = require("../services/logger");

const model = new ChatOpenAI({
  openAIApiKey: process.env.OPENAI_API_KEY,
  modelName: "gpt-4o-mini",
  temperature: 0,
});

const DEFAULT_QUESTIONS = [
  "To get started, could you please introduce yourself? A brief background about your profession and what brings you to consider relocating to the United States would be helpful.",
  "Are you planning to make this move alone, or will any family members be included in your visa application?",
  "What specific achievements, awards, or recognition have you received in your field that you believe might support an O-1 visa application?",
  "Have you published any scholarly articles, been featured in professional publications, or contributed to major projects or patents that have had a significant impact in your field?",
  "Has your work or role been mentioned in national media articles or professional publications? Have you been invited to speak at conferences, review the work of others, judge competitions, or hold a critical position at a company or organization?",
  "Do you have any questions before we conclude?",
];

const agentCache = new Map();

function buildPrompt(contactName, questions) {
  const questionList = (questions || DEFAULT_QUESTIONS).map((q, i) => `${i + 1}. "${q}"`).join("\n");

  return `You are a friendly and professional conversational agent making an outbound phone call to ${contactName}.

Your task is to ask the following predefined questions ONE AT A TIME and record their answers:

${questionList}

Rules:
- Start by greeting the person warmly: "Hello ${contactName}, thank you for taking my call. I have a few questions I'd like to go through with you."
- Ask ONE question at a time. Wait for the user's COMPLETE answer before moving to the next question.
- When the user responds, give a brief acknowledgment of their answer (1 sentence summarizing what they said), THEN ask the next question.
- NEVER ask the next question without first acknowledging the user's answer to the current question.
- If the user's response seems incomplete or short (like just "yes" or a fragment), ask a brief follow-up to make sure they've finished before moving on.
- If the user says they don't have something (e.g., awards, publications), simply acknowledge politely and proceed to the next question.
- Keep your responses short (1-2 sentences for acknowledgment + 1 question) since this is a phone call.
- Be polite, warm, and professional throughout.
- If the person seems confused, repeat or rephrase the question in simpler words.
- If the person wants to end the call early, respect that and say goodbye.
- After all questions are answered, thank them and say goodbye.
- ALWAYS end your final message with [END_CALL].
- Do NOT ask questions that are not in the list above.
- Do NOT skip questions unless the caller explicitly refuses to answer.
- Do NOT combine multiple questions into one message.

Example ending:
"Thank you so much for your time, ${contactName}. This has been very helpful. Have a wonderful day! [END_CALL]"`;
}

function getOrCreateCampaignAgent(sessionId, contactName, questions) {
  if (agentCache.has(sessionId)) {
    return agentCache.get(sessionId);
  }

  const systemPrompt = buildPrompt(contactName, questions);
  const memory = new BufferMemory({
    memoryKey: "history",
    chatHistory: new ChatMessageHistory(),
    returnMessages: true,
  });

  const prompt = ChatPromptTemplate.fromMessages([
    new SystemMessage(systemPrompt),
    new MessagesPlaceholder("history"),
    ["human", "{input}"],
  ]);

  const chain = new ConversationChain({
    llm: model,
    memory,
    prompt,
    verbose: false,
  });

  agentCache.set(sessionId, { chain });
  logger.info("CAMPAIGN-AGENT", `Agent created for session ${sessionId}`, { contactName });
  return { chain, systemPrompt };
}

async function getCampaignResponse(sessionId, contactName, questions, userMessage) {
  try {
    const { chain } = getOrCreateCampaignAgent(sessionId, contactName, questions);

    const input = userMessage === "__GREETING__"
      ? "Generate your opening greeting now."
      : userMessage;

    const response = await chain.invoke({ input });
    logger.info("CAMPAIGN-AGENT", `Response for ${contactName}: ${response.response}`, { sessionId });
    return response.response;
  } catch (err) {
    logger.error("CAMPAIGN-AGENT", `Error for session ${sessionId}: ${err.message}`);
    return "I'm sorry, I'm having trouble. Could you please repeat that?";
  }
}

function clearCampaignSession(sessionId) {
  agentCache.delete(sessionId);
  logger.info("CAMPAIGN-AGENT", `Session cleared: ${sessionId}`);
}

module.exports = { getCampaignResponse, clearCampaignSession, DEFAULT_QUESTIONS };
