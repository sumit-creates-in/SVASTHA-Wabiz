/**
 * Copy of every WhatsApp chat to the SVASTHA CRM "Chats" page (owner 2026-12-18, CRM docs/CHATS-INBOX-PLAN.md).
 *
 * Read only for the CRM: this never sends anything to a customer. Every 15 seconds it looks for messages created or
 * changed since the last run (by updatedAt, then _id) and posts them, grouped per conversation, to
 * POST {CRM_CHATS_URL} with x-api-key = CRM_CHATS_KEY. The CRM saves each message once (by its id), so posting the
 * same message twice is harmless: a failed post is simply tried again on the next run.
 *
 * Off switch: no CRM_CHATS_URL or no CRM_CHATS_KEY = nothing is sent. The first run (no saved position) starts
 * CRM_CHATS_BACKFILL_DAYS back (default 30), so the CRM page is not empty on day one.
 */
import mongoose, { Types } from "mongoose";
import { env } from "../config/env";
import { Contact, Conversation, Message, User, WabaNumber } from "../models";

const STATE_ID = "crm_chats_cursor";
const BATCH = 400;
const TICK_MS = 15_000;

interface Cursor { t: Date; id: string }

const status = {
  enabled: false,
  lastRunAt: null as Date | null,
  lastOkAt: null as Date | null,
  lastError: null as string | null,
  sent: 0,
};
export const crmChatsStatus = () => ({ ...status });

const configured = () => Boolean(env.crmChats.url && env.crmChats.key);
const stateColl = () => mongoose.connection.collection<{ _id: string; t: Date; id: string }>("crm_chats_state");

async function loadCursor(): Promise<Cursor> {
  const doc = await stateColl().findOne({ _id: STATE_ID });
  if (doc) return { t: doc.t, id: doc.id };
  const days = env.crmChats.backfillDays;
  return { t: new Date(Date.now() - days * 86_400_000), id: "000000000000000000000000" };
}
async function saveCursor(c: Cursor): Promise<void> {
  await stateColl().updateOne({ _id: STATE_ID }, { $set: { t: c.t, id: c.id } }, { upsert: true });
}

const AUTHOR: Record<string, string> = {
  contact: "contact", ai: "bot", human: "human", system: "system", workflow: "workflow", broadcast: "broadcast",
};

function botState(conv: { aiEnabled?: boolean; aiPausedUntil?: Date | null }): { state: string; until: string | null } {
  if (conv.aiEnabled === false) return { state: "off", until: null };
  if (conv.aiPausedUntil && conv.aiPausedUntil.getTime() > Date.now()) {
    return { state: "paused", until: conv.aiPausedUntil.toISOString() };
  }
  return { state: "bot", until: null };
}

async function post(body: unknown): Promise<void> {
  const r = await fetch(env.crmChats.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": env.crmChats.key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) {
    const text = await r.text().catch(() => "");
    throw new Error(`CRM ${r.status}: ${text.slice(0, 200)}`);
  }
}

/** One run: everything changed since the cursor, at most BATCH messages. Returns how many were sent. */
export async function syncOnce(): Promise<number> {
  const cur = await loadCursor();
  const msgs = await Message.find({
    $or: [{ updatedAt: { $gt: cur.t } }, { updatedAt: cur.t, _id: { $gt: new Types.ObjectId(cur.id) } }],
  })
    .sort({ updatedAt: 1, _id: 1 })
    .limit(BATCH)
    .lean<Array<Record<string, any>>>();
  if (!msgs.length) return 0;

  const byConv = new Map<string, Array<Record<string, any>>>();
  for (const m of msgs) {
    const k = String(m.conversation);
    if (!byConv.has(k)) byConv.set(k, []);
    byConv.get(k)!.push(m);
  }

  const convs = await Conversation.find({ _id: { $in: [...byConv.keys()] } }).lean<Array<Record<string, any>>>();
  const convById = new Map(convs.map((c) => [String(c._id), c]));
  const contacts = await Contact.find({ _id: { $in: convs.map((c) => c.contact) } })
    .select("waId name isCustomer").lean<Array<Record<string, any>>>();
  const contactById = new Map(contacts.map((c) => [String(c._id), c]));
  const numbers = await WabaNumber.find({ _id: { $in: convs.map((c) => c.number) } })
    .select("label").lean<Array<Record<string, any>>>();
  const numberById = new Map(numbers.map((n) => [String(n._id), n]));
  const senderIds = [...new Set(msgs.map((m) => m.sentBy).filter(Boolean).map(String))];
  const users = senderIds.length
    ? await User.find({ _id: { $in: senderIds } }).select("name").lean<Array<Record<string, any>>>()
    : [];
  const userById = new Map(users.map((u) => [String(u._id), u.name as string]));

  for (const [convId, list] of byConv) {
    const conv = convById.get(convId);
    if (!conv) continue; // a message whose chat was deleted: nothing to show
    const contact = contactById.get(String(conv.contact));
    const number = numberById.get(String(conv.number));
    const bs = botState(conv);
    await post({
      channel: "whatsapp",
      account_id: String(conv.number),
      account_label: number?.label || "WhatsApp",
      external_id: convId,
      contact: {
        name: contact?.name || null,
        phone: contact?.waId ? `+${String(contact.waId).replace(/\D/g, "")}` : null,
        is_member: Boolean(contact?.isCustomer),
      },
      bot_state: bs.state,
      bot_paused_until: bs.until,
      messages: list.map((m) => ({
        id: String(m._id),
        direction: m.direction,
        author: AUTHOR[m.author] ?? "system",
        author_name: m.sentByName || (m.sentBy ? userById.get(String(m.sentBy)) ?? null : null),
        kind: m.type || "text",
        body: m.text || "",
        status: m.status || null,
        sent_at: new Date(m.createdAt).toISOString(),
        // Phase 4 (2026-12-19): the CRM then fetches the file from GET /api/crm/media/:id
        has_media: Boolean(m.mediaId || m.mediaUrl),
      })),
    });
  }

  const last = msgs[msgs.length - 1]!;
  await saveCursor({ t: new Date(last.updatedAt), id: String(last._id) });
  status.sent += msgs.length;
  return msgs.length;
}

let running = false;
export function startCrmChatsSync(): void {
  if (!configured()) {
    console.log("[crm-chats] off (no CRM_CHATS_URL / CRM_CHATS_KEY)");
    return;
  }
  status.enabled = true;
  let failures = 0;
  const tick = async () => {
    if (running) return;
    running = true;
    status.lastRunAt = new Date();
    try {
      // drain a backlog (the first run copies 30 days) without waiting 15 s between batches
      for (let i = 0; i < 50; i++) {
        const n = await syncOnce();
        if (n < BATCH) break;
      }
      status.lastOkAt = new Date();
      status.lastError = null;
      failures = 0;
    } catch (e) {
      failures++;
      status.lastError = (e as Error).message;
      // a log line on the first failure and then every ~5 minutes, not every 15 s
      if (failures === 1 || failures % 20 === 0) console.error(`[crm-chats] sync failed (${failures}x):`, status.lastError);
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 5_000);
  setInterval(tick, TICK_MS);
  console.log("[crm-chats] on: copying chats to the CRM every 15 s");
}
