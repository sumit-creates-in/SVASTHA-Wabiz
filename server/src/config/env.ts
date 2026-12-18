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
  /**
   * Voice notes / pictures from non-members become a sales lead in the CRM (services/mediaLeads.ts).
   * No CRM_MEDIA_LEAD_KEY = nothing is ever sent (the off switch). The key is issued in the CRM for
   * source "wabiz_media".
   */
  crm: {
    intakeUrl:
      e.CRM_INTAKE_URL || "https://api-production-eb773.up.railway.app/v1/intake/lead",
    mediaLeadKey: e.CRM_MEDIA_LEAD_KEY || "",
  },
  /**
   * Copy of every chat to the CRM "Chats" page (services/crmChats.ts, 2026-12-18). Both empty = off.
   * CRM_CHATS_URL = https://<crm api>/v1/intake/chats ; CRM_CHATS_KEY = the CRM's CHATS_INGEST_KEY.
   */
  crmChats: {
    url: e.CRM_CHATS_URL || "",
    key: e.CRM_CHATS_KEY || "",
    backfillDays: Math.max(0, Math.min(90, parseInt(e.CRM_CHATS_BACKFILL_DAYS || "30", 10) || 30)),
  },
};
