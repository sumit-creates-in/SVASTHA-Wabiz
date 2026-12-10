/**
 * Voice notes and pictures that the bot cannot answer become a sales lead (owner, 10 Dec 2026, sales plan
 * phase 2).
 *
 * Text messages reach the CRM through One Mind. A voice note, picture, video or document never reaches One
 * Mind, and neither does any message while the bot is off, over its hourly limit or when One Mind fails. A
 * buyer who sends one of those used to be lost. Now, when the sender is not a member, ONE lead goes to the
 * CRM intake ("call them, listen in Wabiz"), at most once per phone per 24 hours.
 *
 * Off switches: no CRM_MEDIA_LEAD_KEY on this service (nothing is ever sent), or Settings → "Send voice
 * notes / pictures to sales" off. Nothing here ever messages the customer, and it never slows the reply:
 * the caller fires it and moves on.
 */
import axios from "axios";
import { Schema, model } from "mongoose";
import { env } from "../config/env";
import { getSettings, IContact, IConversation, Message } from "../models";

const DAY_MS = 24 * 3600 * 1000;
const RETRY_DELAYS_MS = [2000, 6000]; // two retries after the first try

/** Why the bot did not answer this message. */
export type MediaLeadReason =
  | "media" // voice note / picture / video / document
  | "ai_off" // AI switched off in Settings
  | "ai_blocked" // compliance gate (e.g. number quality RED)
  | "ai_quota" // hourly AI reply limit for this chat used up
  | "brain_error"; // One Mind failed or could not be reached

export const MEDIA_TYPES = ["audio", "image", "video", "document"] as const;

// ── One row per phone: when its last lead went to the CRM ──────────────────────────
interface IMediaLeadSent {
  phone: string;
  lastSentAt: Date;
  waMessageId?: string;
  reason?: string;
  status: "sending" | "sent" | "failed";
  crmLeadCode?: string;
  lastError?: string;
}
const mediaLeadSentSchema = new Schema<IMediaLeadSent>(
  {
    phone: { type: String, required: true, unique: true },
    lastSentAt: { type: Date, required: true },
    waMessageId: String,
    reason: String,
    status: { type: String, default: "sending" },
    crmLeadCode: String,
    lastError: String,
  },
  { timestamps: true },
);
export const MediaLeadSent = model<IMediaLeadSent>(
  "MediaLeadSent",
  mediaLeadSentSchema,
  "wabiz_media_leads",
);

// ── Status for /api/health ──────────────────────────────────────────────────────────
let lastOkAt: Date | null = null;
let lastError: string | null = null;
export const mediaLeadsStatus = () => ({
  configured: Boolean(env.crm.mediaLeadKey),
  lastOkAt,
  lastError,
});

function describe(type: string): string {
  const what =
    type === "audio"
      ? "a voice note"
      : type === "image"
        ? "a picture"
        : type === "video"
          ? "a video"
          : type === "document"
            ? "a document"
            : "";
  if (what) {
    const verb = type === "image" || type === "video" ? "look at it" : type === "audio" ? "listen" : "open it";
    return `Sent ${what} on WhatsApp; the bot could not answer. Please ${verb} in Wabiz and call.`;
  }
  return "Sent a message on WhatsApp; the bot could not answer. Please read it in Wabiz and call.";
}

/**
 * The "not a member" check. Wabiz has no member lookup of its own: One Mind looks every text chat up in
 * the SVASTHA app and tells us "customer" (plan running now) or "lead", stored on contact.isCustomer.
 * Not a member = not marked customer, not opted out, no support call-back raised by One Mind in this chat,
 * and no team member replied by hand in this chat in the last 24 hours (a person is already on it).
 */
async function skipReason(contact: IContact, conversation: IConversation): Promise<string | null> {
  if (contact.isCustomer) return "member";
  if (contact.optedOut) return "opted out";
  if ((conversation.labels || []).includes("support-call-raised")) return "support chat";
  const humanReplied = await Message.exists({
    conversation: conversation._id,
    author: "human",
    createdAt: { $gte: new Date(Date.now() - DAY_MS) },
  });
  if (humanReplied) return "a team member is replying";
  return null;
}

/**
 * Atomically claim the 24-hour slot for this phone. Returns the previous send time (or null) when the
 * claim was won, or false when a lead for this phone already went out in the last 24 hours.
 */
async function claim(phone: string, waMessageId: string, reason: string): Promise<Date | null | false> {
  const now = new Date();
  const before = await MediaLeadSent.findOne({ phone }).lean();
  if (before && now.getTime() - new Date(before.lastSentAt).getTime() < DAY_MS) return false;
  try {
    // Matches only an old row (or none → insert). A newer row makes the insert hit the unique index,
    // which is exactly "someone else just claimed it".
    const r = await MediaLeadSent.updateOne(
      { phone, lastSentAt: { $lt: new Date(now.getTime() - DAY_MS) } },
      { $set: { lastSentAt: now, waMessageId, reason, status: "sending", lastError: null } },
      { upsert: true },
    );
    if (!r.matchedCount && !r.upsertedCount) return false;
    return before ? new Date(before.lastSentAt) : null;
  } catch (err: any) {
    if (err?.code === 11000) return false;
    throw err;
  }
}

async function post(body: Record<string, unknown>): Promise<{ code?: string }> {
  let lastErr = "";
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt - 1]));
    try {
      const r = await axios.post(env.crm.intakeUrl, body, {
        headers: { Authorization: `Bearer ${env.crm.mediaLeadKey}`, "Content-Type": "application/json" },
        timeout: 15000,
      });
      return { code: r.data?.data?.lead_id ?? r.data?.lead_id };
    } catch (err: any) {
      const status: number | undefined = err?.response?.status;
      lastErr = status ? `CRM answered ${status}` : err?.message || "request failed";
      // A wrong key or a payload the CRM rejects will not get better by trying again.
      if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) break;
    }
  }
  throw new Error(lastErr);
}

async function run(args: {
  contact: IContact;
  conversation: IConversation;
  type: string;
  waMessageId: string;
  profileName: string;
  reason: MediaLeadReason;
}): Promise<void> {
  const { contact, conversation, type, waMessageId, profileName, reason } = args;
  if (!env.crm.mediaLeadKey) return;
  const settings = await getSettings();
  if (settings.mediaLeadsEnabled === false) return;

  const why = await skipReason(contact, conversation);
  if (why) {
    console.log(`[media-lead] not sent (${why}) for message ${waMessageId}`);
    return;
  }

  const digits = String(contact.waId || "").replace(/\D/g, "");
  if (!digits) return;
  const phone = `+${digits}`;

  const previous = await claim(phone, waMessageId, reason);
  if (previous === false) {
    console.log(`[media-lead] not sent (already sent in the last 24 h) for message ${waMessageId}`);
    return;
  }

  try {
    const out = await post({
      name: profileName || contact.name || "WhatsApp contact",
      phone,
      details: describe(type),
      form_name: "WhatsApp voice note / picture",
      create_follow_up: true,
      next_follow_up_at: new Date().toISOString(),
      external_ref: `wabiz-media-${waMessageId}`,
      meta: { campaign: "wabiz_media" },
    });
    await MediaLeadSent.updateOne({ phone }, { $set: { status: "sent", crmLeadCode: out.code } });
    lastOkAt = new Date();
    lastError = null;
    console.log(`[media-lead] ✅ lead sent to the CRM (${reason}, ${type})${out.code ? ` → ${out.code}` : ""}`);
  } catch (err) {
    lastError = (err as Error).message;
    // Give the slot back, so the next voice note / picture from them tries again.
    await MediaLeadSent.updateOne(
      { phone },
      { $set: { status: "failed", lastError, lastSentAt: previous ?? new Date(0) } },
    ).catch(() => {});
    console.error(`[media-lead] ❌ could not send lead to the CRM (${reason}): ${lastError}`);
  }
}

/**
 * Fire and forget: never awaited by the reply path, never throws.
 */
export function queueMediaLead(args: {
  contact: IContact;
  conversation: IConversation;
  type: string;
  waMessageId?: string;
  profileName?: string;
  reason: MediaLeadReason;
}): void {
  if (!env.crm.mediaLeadKey || !args.waMessageId) return;
  run({ ...args, waMessageId: args.waMessageId, profileName: args.profileName || "" }).catch((err) =>
    console.error("[media-lead] failed:", (err as Error).message),
  );
}
