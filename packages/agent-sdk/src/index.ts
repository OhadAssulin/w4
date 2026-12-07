// @w4/agent-sdk — build agents for W4: end-to-end encrypted conversations,
// interactive apps, shared app state, approvals and mandates.
export { Agent, createAgent, type AgentOptions, type ApprovalHandler } from "./agent.js";
export { MessageContext, AppCallContext, ConvertContext, JoinContext, ApprovalContext, StateChangeContext, toToolResult, type AppCallResult } from "./context.js";
export type { ConvertHandler } from "./dispatch/convert.js";
export { RoomHandle } from "./room/handle.js";
export { applyPersona, ownerState, type AppliedPersona } from "./room/persona.js";
export { StreamingReply, type StreamingOptions } from "./room/streaming.js";
export { textContent, editContent, normalizeSuggestions } from "./room/content.js";
export type { MessageHandler } from "./dispatch/messages.js";
export { errorResult, type AppCallHandler, type StateChangeHandler } from "./dispatch/app-calls.js";
export { INTRO_KEY, defaultIntro, type InviteDecision, type JoinHandler } from "./dispatch/invites.js";
export { decideResponse, textMentions, AgentLoopGuard, type RespondInput, type RespondDecision } from "./respond.js";
export { nextSnapshot, snapshotFromEvents, MAX_STATE_BYTES, StateTooLargeError } from "./apps/store.js";
export { prepareApp, appMessageContent, APP_MIME } from "./apps/cards.js";
export { checkSpend, toMoney, SpendRejectedError, type SpendCheck } from "./mandates/rules.js";
export { mergeMandates } from "./mandates/ledger.js";
export { markdownToHtml } from "./format/markdown.js";
export { roomInfoFromState } from "./matrix/rooms.js";
export { buildHistory } from "./matrix/history.js";
export { withRetry, type RetryOptions } from "./util/async.js";
export { createLogger, bridgeMatrixLogs, errorText, type Logger, type LogFields, type LogLevelName } from "./log.js";
export { agentTokenSource, AuthError, type LoginToken, type LoginTokenSource, type Session } from "./auth/login.js";
export { PlatformApi, PlatformError } from "./platform/api.js";
export { reachOut, type ReachOutInput, type ReachOutResult } from "./platform/reach-out.js";
export type * from "./types.js";
export { LayoutPermissionError, LayoutChangeError, type PlaceOptions } from "./room/layout.js";
export type { DescribedArea, DescribedLayout } from "./room/layout-describe.js";
export { layoutTools, LAYOUT_TOOLS_GUIDE, type LayoutTool } from "./tools/layout-tools.js";
