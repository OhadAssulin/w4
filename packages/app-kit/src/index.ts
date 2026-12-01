// @w4/app-kit — everything an app needs to look and feel native in Web4.
export { W4_APP_CSS } from "./styles/index.js";
export { W4_APP_RUNTIME, MCP_APPS_PROTOCOL_VERSION } from "./runtime/client.js";
export { mergePatch, mergeState, isPlainObject, ME_KEY, type JsonObject } from "./runtime/merge.js";
export {
  buildAppDocument,
  buildCsp,
  byteLength,
  escapeHtml,
  isFullDocument,
  minifyCss,
  sanitizeOrigins,
  scriptSafeJson,
  type AppCspOptions,
  type AppDocumentOptions,
  type AppParticipant,
} from "./document.js";
export * from "./templates/index.js";
export { APP_AUTHORING_GUIDE } from "./guide.js";
