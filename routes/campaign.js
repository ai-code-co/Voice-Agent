const express = require("express");
const multer = require("multer");
const csv = require("csv-parser");
const fs = require("fs");
const path = require("path");
const Campaign = require("../database/models/Campaign");
const { startCampaign, stopCampaign, getActiveCampaignId } = require("../services/dialer");
const { DEFAULT_QUESTIONS } = require("../agent/campaignAgent");
const logger = require("../services/logger");

const router = express.Router();

const upload = multer({ dest: path.join(__dirname, "..", "uploads") });

router.post("/upload-csv", upload.single("csvFile"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No CSV file uploaded." });
    }

    const { campaignName } = req.body;
    if (!campaignName) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: "Campaign name is required." });
    }

    const questionList = DEFAULT_QUESTIONS;
    logger.info("CSV-UPLOAD", `Parsing CSV for campaign: ${campaignName}`, {
      file: req.file.originalname,
    });

    const contacts = [];

    await new Promise((resolve, reject) => {
      fs.createReadStream(req.file.path)
        .pipe(csv())
        .on("data", (row) => {
          const firstName = (row.firstname || row.firstName || row.first_name || "").trim();
          const lastName = (row.lastname || row.lastName || row.last_name || "").trim();
          const phone = (row.phone_number || row.phone || row.phoneNumber || "").trim();

          if (firstName && lastName && phone) {
            contacts.push({ firstName, lastName, phone });
          }
        })
        .on("end", resolve)
        .on("error", reject);
    });

    fs.unlinkSync(req.file.path);

    if (contacts.length === 0) {
      logger.warn("CSV-UPLOAD", "No valid contacts found in CSV.");
      return res.status(400).json({ error: "No valid contacts found in CSV." });
    }

    const campaign = await Campaign.create({
      name: campaignName,
      questions: questionList,
      contacts: contacts.map((c) => ({
        ...c,
        connected: false,
        callSid: null,
        transcription: null,
      })),
      status: "pending",
    });

    logger.info("CSV-UPLOAD", `Campaign created: ${campaignName}`, {
      campaignId: campaign._id,
      contactsCount: contacts.length,
      questions: questionList,
    });

    res.json({
      success: true,
      campaignId: campaign._id,
      contactsCount: contacts.length,
    });
  } catch (err) {
    logger.error("CSV-UPLOAD", `Error: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

router.post("/:campaignId/start", async (req, res) => {
  try {
    const { campaignId } = req.params;
    const { webhookBaseUrl } = req.body;

    if (!webhookBaseUrl) {
      return res.status(400).json({ error: "webhookBaseUrl is required." });
    }

    logger.info("CAMPAIGN", `Start requested for campaign: ${campaignId}`);
    const result = await startCampaign(campaignId, webhookBaseUrl);
    res.json(result);
  } catch (err) {
    logger.error("CAMPAIGN", `Start error: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

router.post("/:campaignId/stop", async (req, res) => {
  try {
    const { campaignId } = req.params;
    await stopCampaign(campaignId);
    logger.info("CAMPAIGN", `Stop requested for campaign: ${campaignId}`);
    res.json({ success: true, message: "Campaign stopped." });
  } catch (err) {
    logger.error("CAMPAIGN", `Stop error: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

router.get("/active", async (req, res) => {
  const activeId = getActiveCampaignId();
  res.json({ activeCampaignId: activeId });
});

router.get("/list", async (req, res) => {
  try {
    const campaigns = await Campaign.find()
      .select("name status contacts createdAt")
      .sort({ createdAt: -1 });

    const result = campaigns.map((c) => ({
      _id: c._id,
      name: c.name,
      status: c.status,
      totalContacts: c.contacts.length,
      calledCount: c.contacts.filter((ct) => ct.connected).length,
      pendingCount: c.contacts.filter((ct) => !ct.connected && !ct.error).length,
      createdAt: c.createdAt,
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/:campaignId", async (req, res) => {
  try {
    const campaign = await Campaign.findById(req.params.campaignId);
    if (!campaign) return res.status(404).json({ error: "Campaign not found." });
    res.json(campaign);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/:campaignId/contact/:contactId", async (req, res) => {
  try {
    const campaign = await Campaign.findById(req.params.campaignId);
    if (!campaign) return res.status(404).json({ error: "Campaign not found." });

    const contact = campaign.contacts.id(req.params.contactId);
    if (!contact) return res.status(404).json({ error: "Contact not found." });

    res.json({ campaignName: campaign.name, questions: campaign.questions, contact });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:campaignId/call-status/:contactIndex", async (req, res) => {
  const { campaignId, contactIndex } = req.params;
  const { CallStatus, CallSid } = req.body;

  logger.info("CALL-STATUS", `Call ${CallSid} status: ${CallStatus}`, {
    campaignId,
    contactIndex,
  });

  if (["failed", "busy", "no-answer"].includes(CallStatus)) {
    const campaign = await Campaign.findById(campaignId);
    if (campaign) {
      const contact = campaign.contacts[parseInt(contactIndex)];
      if (contact && !contact.connected) {
        contact.error = `Call ${CallStatus}`;
        await campaign.save();

        logger.warn("CALL-STATUS", `Call ${CallStatus} for contact index ${contactIndex}`, {
          campaignId,
          callSid: CallSid,
        });

        const { dialNext } = require("../services/dialer");
        await dialNext(campaignId);
      }
    }
  }

  res.sendStatus(200);
});

module.exports = router;
