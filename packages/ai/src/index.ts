// @w4/ai: App AI's shared core. Fetch only (no vendor SDKs), so Electron main and the phones' web view run
// the same code. See docs/plan/ai.

export * from "./types";
export * from "./catalog";
export * from "./stream";
export * from "./client";
export * from "./structured";
export * from "./transcript";
export * from "./lang";
export * from "./ics";
export * from "./tasks";
export * from "./run";
export type { Prompt } from "./prompts/common";
export { GUARD, material } from "./prompts/common";
export { TranslationSchema, type Translation, splitText, TRANSLATE_PART_CHARS } from "./prompts/translate";
export { REWRITE_STYLES, type RewriteStyle, cleanRewrite, spliceRewrite, droppedMentions } from "./prompts/rewrite";
export { ReplyOptionsSchema, type ReplyOptions, usableOptions } from "./prompts/draft-reply";
export { ActionItemsSchema, type ActionItems, usableActionItems } from "./prompts/action-items";
export { chatCompletionsBody } from "./adapters/chat-completions";
export { responsesBody } from "./adapters/responses";
export { messagesBody, ANTHROPIC_VERSION } from "./adapters/messages";
export { apiUrl } from "./adapters/http";
