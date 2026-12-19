/**
 * The CRM "Chats" page sends through here (Phase 2, owner 2026-12-18; CRM docs/CHATS-INBOX-PLAN.md).
 *
 * Key: x-api-key must equal CRM_CHATS_KEY (the same key the chat copy uses). No key set = every call refused.
 * The same rules as a reply typed in the Wabiz inbox apply (services/compliance.ts): free text only inside the
 * 24-hour window, never to someone who opted out or on a disabled / RED number; outside the window only an
 * approved template. Authentication (login code) templates are never offered or sent from here.
 *
 *   GET  /api/crm/templates                       approved templates the team may send
 *   POST /api/crm/conversations/:id/messages      { text, agent_name, pause_minutes }
 *   POST /api/crm/conversations/:id/template      { templateName, language, bodyParams, agent_name, pause_minutes }
 *   POST /api/crm/conversations/:id/bot           { paused_until: ISO | null }  (take over / hand back)
 * Phase 4 (2026-12-19):
 *   GET  /api/crm/media/:messageId                the file of a message (received: from Meta; sent: from its link)
 *   POST /api/crm/conversations/:id/media         { type, url, caption, file_name, agent_name, pause_minutes }
 */
import crypto from "crypto";
import { Router, type Request, type Response, type NextFunction } from "express";
import { env } from "../config/env";
import { Conversation, Message, Template, WabaNumber, getSettings } from "../models";
import { canSendFreeform, insideWindow, recordNumberSend } from "../services/compliance";
import * as wa from "../services/whatsapp";
import { emit } from "../realtime";

export const crmRouter = Router();

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
crmRouter.use((req: Request, res: Response, next: NextFunction) => {
  const key = String(req.headers["x-api-key"] ?? "");
  if (!env.crmChats.key || !same(key, env.crmChats.key)) {
    res.status(401).json({ error: "Invalid CRM key" });
    return;
  }
  next();
});

const agentName = (v: unknown) => String(v ?? "").trim().slice(0, 80) || "SVASTHA team";
const pauseUntil = (minutes: unknown): Date | null => {
  const m = Number(minutes);
  return Number.isFinite(m) && m > 0 ? new Date(Date.now() + Math.min(m, 7 * 1440) * 60_000) : null;
};

crmRouter.get("/templates", async (_req, res) => {
  const items = await Template.find({ status: "APPROVED", category: { $ne: "AUTHENTICATION" } })
    .select("name language category bodyText variableCount")
    .sort({ name: 1 })
    .lean();
  res.json(items);
});

async function load(id: string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  const conv = await Conversation.findById(id).populate("contact");
  if (!conv) return null;
  const number = await WabaNumber.findById(conv.number);
  return number ? { conv, number, contact: conv.contact as any } : null;
}

crmRouter.post("/conversations/:id/messages", async (req, res) => {
  const found = await load(req.params.id);
  if (!found) {
    res.status(404).json({ error: "Chat not found in Wabiz" });
    return;
  }
  const { conv, number, contact } = found;
  const text = String(req.body?.text || "").trim();
  if (!text || text.length > 4096) {
    res.status(400).json({ error: "Write a message (up to 4,096 characters)" });
    return;
  }
  const gate = canSendFreeform(conv, contact, number, await getSettings());
  if (!gate.allowed) {
    res.status(409).json({ error: gate.reason, needsTemplate: !insideWindow(conv) });
    return;
  }
  const result = await wa.sendText(number, contact.waId, text);
  const msg = await Message.create({
    conversation: conv._id, contact: contact._id, number: number._id,
    direction: "out", author: "human", type: "text", text,
    waMessageId: result.waMessageId, status: result.error ? "failed" : "sent", error: result.error,
    sentByName: agentName(req.body?.agent_name),
  });
  if (!result.error) await recordNumberSend(number);
  conv.lastMessageAt = new Date();
  conv.lastMessagePreview = text.slice(0, 120);
  const until = pauseUntil(req.body?.pause_minutes);
  if (until) conv.aiPausedUntil = until;
  await conv.save();
  emit("message:new", { message: msg.toObject(), conversation: conv.toObject() });
  if (result.error) {
    res.status(502).json({ error: `WhatsApp did not accept it: ${result.error}`, id: String(msg._id) });
    return;
  }
  res.json({ id: String(msg._id), status: "sent", sent_at: msg.get("createdAt") });
});

crmRouter.post("/conversations/:id/template", async (req, res) => {
  const found = await load(req.params.id);
  if (!found) {
    res.status(404).json({ error: "Chat not found in Wabiz" });
    return;
  }
  const { conv, number, contact } = found;
  const templateName = String(req.body?.templateName || "");
  const tpl = await Template.findOne({ name: templateName, status: "APPROVED" }).lean();
  if (!tpl || tpl.category === "AUTHENTICATION") {
    res.status(400).json({ error: "That template is not approved for sending from the CRM" });
    return;
  }
  if (contact.optedOut) {
    res.status(409).json({ error: "This person has opted out of messages" });
    return;
  }
  const bodyParams: string[] = Array.isArray(req.body?.bodyParams)
    ? req.body.bodyParams.slice(0, 20).map((p: unknown) => String(p ?? "").slice(0, 500))
    : [];
  const language = String(req.body?.language || tpl.language || "en");
  const result = await wa.sendTemplate(number, contact.waId, tpl.name, language, bodyParams, [], undefined, tpl.category);
  if (result.error) {
    res.status(502).json({ error: `WhatsApp did not accept it: ${result.error}` });
    return;
  }
  await recordNumberSend(number);
  const preview = (tpl.bodyText || tpl.name).replace(
    /\{\{(\d+)\}\}/g, (_m: string, i: string) => bodyParams[Number(i) - 1] ?? `{{${i}}}`,
  );
  const msg = await Message.create({
    conversation: conv._id, contact: contact._id, number: number._id,
    direction: "out", author: "human", type: "template", text: preview,
    waMessageId: result.waMessageId, status: "sent", sentByName: agentName(req.body?.agent_name),
  });
  conv.lastMessageAt = new Date();
  conv.lastMessagePreview = preview.slice(0, 120);
  const until = pauseUntil(req.body?.pause_minutes);
  if (until) conv.aiPausedUntil = until;
  await conv.save();
  emit("message:new", { message: msg.toObject(), conversation: conv.toObject() });
  res.json({ id: String(msg._id), status: "sent", sent_at: msg.get("createdAt"), body: preview });
});

crmRouter.post("/conversations/:id/bot", async (req, res) => {
  const found = await load(req.params.id);
  if (!found) {
    res.status(404).json({ error: "Chat not found in Wabiz" });
    return;
  }
  const raw = req.body?.paused_until;
  const until = raw ? new Date(String(raw)) : null;
  if (until && Number.isNaN(until.getTime())) {
    res.status(400).json({ error: "paused_until must be a date or null" });
    return;
  }
  const conv = await Conversation.findByIdAndUpdate(
    found.conv._id,
    until ? { $set: { aiPausedUntil: until } } : { $unset: { aiPausedUntil: 1 } },
    { new: true },
  ).lean();
  if (conv) emit("conversation:update", conv);
  res.json({ ok: true, bot_state: conv?.aiEnabled === false ? "off" : until ? "paused" : "bot" });
});

const MAX_FILE = 25 * 1024 * 1024;
crmRouter.get("/media/:id", async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
    res.status(404).json({ error: "No such message" });
    return;
  }
  const msg = await Message.findById(req.params.id).lean();
  if (!msg || (!msg.mediaId && !msg.mediaUrl)) {
    res.status(404).json({ error: "This message has no file" });
    return;
  }
  try {
    let file: { data: Buffer; mime: string } | undefined;
    if (msg.mediaId) {
      const number = await WabaNumber.findById(msg.number).lean();
      if (!number) throw new Error("number not found");
      file = await wa.downloadMedia(number as any, msg.mediaId, MAX_FILE);
    } else if (/^https:\/\//.test(String(msg.mediaUrl))) {
      const r = await fetch(String(msg.mediaUrl), { signal: AbortSignal.timeout(60_000) });
      if (r.ok) file = { data: Buffer.from(await r.arrayBuffer()), mime: r.headers.get("content-type") || "application/octet-stream" };
    }
    if (!file) {
      res.status(404).json({ error: "Meta no longer has this file" });
      return;
    }
    if (file.data.length > MAX_FILE) {
      res.status(413).json({ error: "File too big" });
      return;
    }
    res.setHeader("Content-Type", file.mime);
    res.setHeader("Content-Length", String(file.data.length));
    res.end(file.data);
  } catch (err) {
    const big = /maxContentLength/i.test(String((err as Error).message));
    res.status(big ? 413 : 502).json({ error: big ? "File too big" : "Could not download the file from Meta" });
  }
});

const MEDIA_TYPES = new Set(["image", "audio", "video", "document"]);
crmRouter.post("/conversations/:id/media", async (req, res) => {
  const found = await load(req.params.id);
  if (!found) {
    res.status(404).json({ error: "Chat not found in Wabiz" });
    return;
  }
  const { conv, number, contact } = found;
  const type = String(req.body?.type || "");
  const url = String(req.body?.url || "");
  if (!MEDIA_TYPES.has(type) || !/^https:\/\//.test(url)) {
    res.status(400).json({ error: "A file type (image, audio, video, document) and an https link are needed" });
    return;
  }
  const caption = String(req.body?.caption || "").trim().slice(0, 1000);
  const fileName = String(req.body?.file_name || "").trim().slice(0, 100) || undefined;
  const gate = canSendFreeform(conv, contact, number, await getSettings());
  if (!gate.allowed) {
    res.status(409).json({ error: gate.reason, needsTemplate: !insideWindow(conv) });
    return;
  }
  const result = await wa.sendMediaLink(number, contact.waId, type as any, url, caption, fileName);
  const label = type === "image" ? "picture" : type === "audio" ? "voice note" : type;
  const text = caption || `[${label}]`;
  if (result.error) {
    res.status(502).json({ error: `WhatsApp did not accept it: ${result.error}` });
    return;
  }
  const msg = await Message.create({
    conversation: conv._id, contact: contact._id, number: number._id,
    direction: "out", author: "human", type, text, mediaUrl: url,
    waMessageId: result.waMessageId, status: "sent", sentByName: agentName(req.body?.agent_name),
  });
  await recordNumberSend(number);
  conv.lastMessageAt = new Date();
  conv.lastMessagePreview = text.slice(0, 120);
  const until = pauseUntil(req.body?.pause_minutes);
  if (until) conv.aiPausedUntil = until;
  await conv.save();
  emit("message:new", { message: msg.toObject(), conversation: conv.toObject() });
  res.json({ id: String(msg._id), status: "sent", sent_at: msg.get("createdAt") });
});
