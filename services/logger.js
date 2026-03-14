const fs = require("fs");
const path = require("path");

const LOG_FILE = path.join(__dirname, "..", "outbound.log");

function log(level, category, message, data = {}) {
  const timestamp = new Date().toISOString();
  const dataStr = Object.keys(data).length > 0 ? ` | ${JSON.stringify(data)}` : "";
  const line = `[${timestamp}] [${level}] [${category}] ${message}${dataStr}\n`;

  fs.appendFileSync(LOG_FILE, line);

  const consoleMsg = `[${category}] ${message}`;
  if (level === "ERROR") {
    console.error(consoleMsg);
  } else {
    console.log(consoleMsg);
  }
}

const logger = {
  info: (category, message, data) => log("INFO", category, message, data),
  error: (category, message, data) => log("ERROR", category, message, data),
  warn: (category, message, data) => log("WARN", category, message, data),
};

module.exports = logger;
