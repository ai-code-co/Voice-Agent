const mongoose = require("mongoose");

const mongoUrl = process.env.MONGO_URL;

async function connectDB() {
  try {
    await mongoose.connect(mongoUrl, { dbName: "voice-agent" });
    console.log("Connected to MongoDB");
  } catch (error) {
    console.error("MongoDB connection error:", error);
    throw error;
  }
}

module.exports = { connectDB };
