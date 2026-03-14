require("dotenv").config();

const twilio = require("twilio");
const Campaign = require("../database/models/Campaign");
const logger = require("./logger");

const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
const twilioNumber = process.env.TWILIO_PHONE_NUMBER || "+15019847265";

let activeCampaignId = null;
let webhookBaseUrl = null;

function setWebhookBaseUrl(url) {
  webhookBaseUrl = url;
  logger.info("DIALER", `Webhook base URL set to: ${url}`);
}

function getActiveCampaignId() {
  return activeCampaignId;
}

async function startCampaign(campaignId, baseUrl) {
  if (activeCampaignId) {
    logger.warn("DIALER", `Campaign already running: ${activeCampaignId}`);
    return { success: false, message: "A campaign is already running." };
  }

  if (baseUrl) setWebhookBaseUrl(baseUrl);

  const campaign = await Campaign.findById(campaignId);
  if (!campaign) {
    logger.error("DIALER", `Campaign not found: ${campaignId}`);
    return { success: false, message: "Campaign not found." };
  }

  activeCampaignId = campaignId;
  campaign.status = "running";
  campaign.currentIndex = 0;
  await campaign.save();

  logger.info("DIALER", `Campaign started: ${campaign.name}`, {
    campaignId,
    totalContacts: campaign.contacts.length,
  });

  await dialNext(campaignId);
  return { success: true, message: "Campaign started." };
}

async function dialNext(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign || campaign.status !== "running") {
    logger.info("DIALER", `Campaign ${campaignId} is not running. Stopping dialer.`);
    activeCampaignId = null;
    return;
  }

  const contactIndex = campaign.contacts.findIndex((c) => !c.connected && !c.error);
  if (contactIndex === -1) {
    campaign.status = "completed";
    await campaign.save();
    activeCampaignId = null;
    logger.info("DIALER", `Campaign completed: ${campaign.name}`, { campaignId });
    return;
  }

  const contact = campaign.contacts[contactIndex];
  campaign.currentIndex = contactIndex;
  await campaign.save();

  logger.info("DIALER", `Dialing contact: ${contact.firstName} ${contact.lastName}`, {
    phone: contact.phone,
    campaignId,
    contactIndex,
  });

  try {
    const call = await client.calls.create({
      to: contact.phone,
      from: twilioNumber,
      url: `${webhookBaseUrl}/voice/campaign/${campaignId}/${contactIndex}`,
      statusCallback: `${webhookBaseUrl}/api/campaign/${campaignId}/call-status/${contactIndex}`,
      statusCallbackEvent: ["completed", "failed", "busy", "no-answer"],
    });

    contact.callSid = call.sid;
    contact.calledAt = new Date();
    await campaign.save();

    logger.info("DIALER", `Call initiated for ${contact.firstName} ${contact.lastName}`, {
      callSid: call.sid,
      phone: contact.phone,
    });
  } catch (err) {
    logger.error("DIALER", `Failed to call ${contact.firstName} ${contact.lastName}: ${err.message}`, {
      phone: contact.phone,
    });

    contact.error = err.message;
    await campaign.save();

    await dialNext(campaignId);
  }
}

async function onCallCompleted(campaignId, contactIndex, transcription) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) return;

  const contact = campaign.contacts[contactIndex];
  if (!contact) return;

  contact.connected = true;
  if (transcription && transcription.length > 0) {
    contact.transcription = transcription;
  }
  await campaign.save();

  logger.info("DIALER", `Call completed for ${contact.firstName} ${contact.lastName}`, {
    campaignId,
    contactIndex,
    transcriptionEntries: transcription ? transcription.length : 0,
  });

  if (campaign.status === "running") {
    logger.info("DIALER", "Moving to next contact...");
    await dialNext(campaignId);
  }
}

async function stopCampaign(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) return;

  campaign.status = "stopped";
  await campaign.save();
  activeCampaignId = null;

  logger.info("DIALER", `Campaign stopped: ${campaign.name}`, { campaignId });
}

module.exports = {
  startCampaign,
  stopCampaign,
  dialNext,
  onCallCompleted,
  getActiveCampaignId,
  setWebhookBaseUrl,
};
