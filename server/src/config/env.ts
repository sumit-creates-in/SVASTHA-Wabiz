import path from "path";
import dotenv from "dotenv";
// In dev, __dirname is src/config — go up 3 levels to reach project root.
// In prod (compiled), __dirname is dist — go up 2 levels.
const envPath = path.resolve(__dirname, "../../../.env");
dotenv.config({ path: envPath });

const e = process.env;

export const env = {
  port: parseInt(e.PORT || "8080", 10),
  nodeEnv: e.NODE_ENV || "development",
  mongoUri: e.MONGODB_URI || "mongodb://localhost:27017/svastha-wabiz",
  jwtSecret: e.JWT_SECRET || "dev-secret-change-me",
  adminEmail: e.ADMIN_EMAIL || "admin@svastha.local",
  adminPassword: e.ADMIN_PASSWORD || "admin123",
  /** Optional shared code that allows self-registration after the first user. */
  signupCode: e.SIGNUP_CODE || "",
  whatsapp: {
    token: e.WHATSAPP_TOKEN || "",
    phoneNumberId: e.WHATSAPP_PHONE_NUMBER_ID || "",
    businessAccountId: e.WHATSAPP_BUSINESS_ACCOUNT_ID || "",
    verifyToken: e.WHATSAPP_VERIFY_TOKEN || "svastha-verify",
    appSecret: e.WHATSAPP_APP_SECRET || "",
    /** Meta Graph API version override, e.g. "v26.0" (blank = the default in services/whatsapp.ts). */
    graphVersion: e.META_GRAPH_VERSION || "",
  },
  // No AI keys here: this app never calls a model. One Mind does (see services/brain.ts).
  /**
   * The shared brain. When url and apiKey are set, identity, voice, guardrails, the
   * programme catalogue, the FAQ and the qualification rules all come from the published
   * brain instead of Settings.systemPrompt and the Knowledge documents — the same version
   * BotPlus and the Instagram bot are running.
   *
   * Leave them blank and nothing changes: the dashboard's own prompt and knowledge base
   * are used exactly as before.
   */
  brain: {
    url: e.BRAIN_URL || "",
    apiKey: e.BRAIN_API_KEY || "",
    channel: e.BRAIN_CHANNEL || "whatsapp_business",
  },
};
