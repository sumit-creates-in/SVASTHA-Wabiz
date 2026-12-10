export interface WabaNumber {
  _id: string;
  label: string;
  businessAccountId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  purpose: "marketing" | "support" | "otp" | "mixed";
  enabled: boolean;
  aiEnabled: boolean;
  systemPromptOverride?: string;
  status: string;
  qualityRating: string;
  messagingLimit: string;
  nameStatus: string;
  throughputLevel: string;
  lastSyncAt?: string;
  lastSyncError?: string;
  lastWebhookAt?: string;
  sentToday: number;
  conversations?: number;
  unread?: number;
}

export interface SubscribedApp {
  id: string;
  name: string;
  link?: string;
}

export interface SubscriptionStatus {
  appId: string | null;
  apps: SubscribedApp[];
  otherApps: SubscribedApp[];
  subscribed: boolean;
  error?: string;
}

export interface DiscoveredNumber {
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  qualityRating: string;
  messagingLimit: string;
  nameStatus: string;
  alreadyAdded: boolean;
}

export interface Contact {
  _id: string;
  waId: string;
  name: string;
  email?: string;
  tags: string[];
  optedOut: boolean;
  lastSeenAt?: string;
  createdAt?: string;
  /** True when this viewer only sees masked digits. */
  masked?: boolean;
  isCustomer?: boolean;
  externalId?: string;
  customerData?: Record<string, string>;
  attributes?: Record<string, string>;
  source?: string;
  notes?: string;
  importBatch?: string;
  updatedAt?: string;
  referral?: {
    sourceId?: string;
    sourceType?: string;
    headline?: string;
    body?: string;
    capturedAt?: string;
  };
}

export interface Agent {
  _id: string;
  name: string;
  email: string;
  role: string;
}

export interface Me {
  id: string;
  name: string;
  email: string;
  role: "admin" | "manager" | "agent";
  permissions: string[];
  maskPhoneNumbers: boolean;
  allowedNumbers: string[];
}

export interface PermissionDef {
  key: string;
  label: string;
  group: string;
  description: string;
}

export interface TeamMember {
  _id: string;
  name: string;
  email: string;
  role: "admin" | "manager" | "agent";
  active: boolean;
  permissions: string[];
  effectivePermissions: string[];
  allowedNumbers: { _id: string; label: string; displayPhoneNumber: string }[];
  maskPhoneNumbers: boolean;
  lastLoginAt?: string;
  createdAt: string;
}

export interface ActionField {
  key: string;
  label: string;
  description: string;
  type: "string" | "number" | "date" | "enum" | "boolean";
  options?: string[];
  required: boolean;
}

export interface AiAction {
  _id: string;
  name: string;
  displayName: string;
  description: string;
  triggerExamples: string[];
  audience: "any" | "lead" | "customer";
  enabled: boolean;
  numbers: { _id: string; label: string }[] | string[];
  fields: ActionField[];
  webhookUrl: string;
  webhookMethod: "POST" | "PUT";
  webhookSecret?: string;
  payloadTemplate?: string;
  confirmationMessage: string;
  addTags: string[];
  addLabels: string[];
  createsLead: boolean;
  createsTicket: boolean;
  handoffAfter: boolean;
  stats: { triggered: number; succeeded: number; failed: number };
}

export interface ActionRun {
  _id: string;
  actionName: string;
  contact?: { name: string; waId: string };
  input: Record<string, string>;
  status: "pending" | "succeeded" | "failed";
  responseStatus?: number;
  error?: string;
  createdAt: string;
}

export interface FollowUpStep {
  afterMinutes: number;
  mode: "ai" | "text" | "template";
  text?: string;
  templateName?: string;
  templateLanguage?: string;
  templateParams?: string[];
  note?: string;
}

export interface FollowUpSequence {
  _id: string;
  name: string;
  enabled: boolean;
  numbers: { _id: string; label: string }[] | string[];
  audience: "any" | "lead" | "customer";
  steps: FollowUpStep[];
  stopLabels: string[];
  skipWhenAiOff: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  timezone: string;
  stats: { scheduled: number; sent: number; skipped: number; replied: number };
}

export interface FollowUpJob {
  _id: string;
  contact?: { name: string; waId: string; masked?: boolean };
  stepIndex: number;
  runAt: string;
  status: "pending" | "sent" | "cancelled" | "skipped" | "failed";
  reason?: string;
  sentText?: string;
  createdAt: string;
}

export interface Lead {
  _id: string;
  contact: Contact;
  interest: string;
  source: string;
  qualification: Record<string, string>;
  score: number;
  status: "new" | "qualified" | "call_booked" | "converted" | "lost";
  assignedTo?: { _id: string; name: string };
  number?: { label: string };
  note: string;
  createdAt: string;
}

export interface Ticket {
  _id: string;
  contact: Contact;
  reference: string;
  subject: string;
  detail: string;
  category: string;
  priority: "low" | "normal" | "high" | "urgent";
  status: "open" | "in_progress" | "resolved" | "closed";
  assignedTo?: { _id: string; name: string };
  createdAt: string;
}

export interface Conversation {
  _id: string;
  contact: Contact;
  number: Pick<WabaNumber, "_id" | "label" | "displayPhoneNumber" | "verifiedName" | "qualityRating">;
  status: "open" | "pending" | "closed";
  aiEnabled: boolean;
  botPaused: boolean;
  aiPausedUntil?: string;
  labels: string[];
  note: string;
  unreadCount: number;
  lastMessageAt: string;
  lastInboundAt?: string;
  lastMessagePreview: string;
  assignedTo?: Agent;
  insideWindow?: boolean;
  windowRemainingMs?: number;
}

export interface Message {
  _id: string;
  conversation: string;
  direction: "in" | "out";
  author: "contact" | "ai" | "human" | "system" | "workflow" | "broadcast";
  type: string;
  text: string;
  status: string;
  error?: string;
  createdAt: string;
}

export interface Template {
  _id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  bodyText: string;
  headerText?: string;
  variableCount: number;
  components?: any[];
}

export interface BroadcastVariable {
  source: "static" | "name" | "firstName" | "phone" | "email" | "attribute";
  value: string;
  fallback: string;
}

export interface BroadcastAudience {
  includeTags: string[];
  tagMatch: "any" | "all";
  excludeTags: string[];
  contactType: "" | "lead" | "customer" | "fromAd";
  activeWithinDays: number;
  skipRecentlyBroadcastDays: number;
  contactIds: string[];
  retargetBroadcast?: string | { _id: string; name: string };
  retargetStatuses: string[];
}

export interface BroadcastStats {
  total: number;
  pending: number;
  sent: number;
  delivered: number;
  read: number;
  replied: number;
  failed: number;
  skipped: number;
}

export type BroadcastStatus =
  | "draft"
  | "scheduled"
  | "preparing"
  | "running"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

export interface Broadcast {
  _id: string;
  name: string;
  description?: string;
  number?: { _id: string; label: string; displayPhoneNumber: string; messagingLimit?: string; qualityRating?: string } | string;
  templateName: string;
  templateLanguage: string;
  templateCategory?: string;
  bodyParams: string[];
  bodyVariables: BroadcastVariable[];
  headerVariables: BroadcastVariable[];
  buttonVariable?: BroadcastVariable;
  headerMedia?: { type: "image" | "video" | "document"; link: string; filename?: string };
  audienceTags: string[];
  audience: BroadcastAudience;
  speed: "safe" | "normal" | "fast";
  scheduledAt?: string;
  startedAt?: string;
  completedAt?: string;
  status: BroadcastStatus;
  lastError?: string;
  createdBy?: { name: string };
  stats: BroadcastStats;
  createdAt: string;
}

export interface AudienceEstimate {
  total: number;
  excludedOptedOut: number;
  excludedInvalid: number;
  excludedRecent: number;
  warnings: string[];
}

export interface BroadcastRecipient {
  _id: string;
  waId: string;
  name?: string;
  status: string;
  error?: string;
  sentAt?: string;
  deliveredAt?: string;
  readAt?: string;
  repliedAt?: string;
}

export interface Workflow {
  _id: string;
  name: string;
  description: string;
  key: string;
  secret: string;
  number: { _id: string; label: string; displayPhoneNumber: string } | string;
  templateName: string;
  templateLanguage: string;
  headerParams: string[];
  bodyParams: string[];
  phoneField: string;
  nameField: string;
  addTags: string[];
  addLabels: string[];
  dedupe: "none" | "once_per_contact" | "once_per_day";
  delayMinutes: number;
  enabled: boolean;
  verified: boolean;
  lastFiredAt?: string;
  lastError?: string;
  stats: {
    targeted: number;
    processed: number;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    skipped: number;
  };
}

export interface WorkflowEvent {
  _id: string;
  waId: string;
  status: string;
  error?: string;
  createdAt: string;
  workflow?: { name: string };
}

export interface KnowledgeDoc {
  _id: string;
  title: string;
  content: string;
  enabled: boolean;
}

export interface Settings {
  businessName: string;
  aiProvider: "claude" | "openai";
  aiModel: string;
  systemPrompt: string;
  aiGlobalEnabled: boolean;
  aiMaxTokens: number;
  handoffKeywords: string[];
  optOutKeywords: string[];
  optOutReply: string;
  outsideHoursMessage: string;
  businessHours: { start: string; end: string; timezone: string; enabled: boolean };
  maxAiRepliesPerHour: number;
  maxReplyChars: number;
  maxMarketingPerContactPerDay: number;
  pauseAiAfterHumanReplyMinutes: number;
  blockSendOnRedQuality: boolean;
  escalateWhenUnsure: boolean;
  frustrationAutoHandoff: boolean;
  blockPromoWhenNotAsked: boolean;
  maxLinksPerReply: number;
  conservativeOnYellowQuality: boolean;
  autoPauseMarketingOnDegrade: boolean;
  mediaLeadsEnabled: boolean;
  escalationMessage: string;
  customerLookupEnabled: boolean;
  customerLookupUrl: string;
  customerLookupMethod: "GET" | "POST";
  customerLookupHeaders: Record<string, string>;
  customerLookupCacheMinutes: number;
  customerFoundPath: string;
  customerDataPath: string;
}

export interface Alert {
  _id: string;
  level: "info" | "warning" | "critical";
  title: string;
  detail: string;
  acknowledged: boolean;
  createdAt: string;
  number?: { label: string; displayPhoneNumber: string };
}

export interface QualitySnapshot {
  _id: string;
  qualityRating: string;
  messagingLimit: string;
  status: string;
  changed: boolean;
  createdAt: string;
}

export interface AnalyticsOverview {
  contacts: number;
  openConvs: number;
  msgIn: number;
  msgOut: number;
  aiReplies: number;
  automationRate: number;
  optedOut: number;
  needsHuman: number;
  numbers: WabaNumber[];
  byDay: { _id: { day: string; direction: "in" | "out" }; count: number }[];
  errors: { code?: number; message: string; count: number }[];
  alerts: number;
  escalations: number;
  atRisk: number;
}
