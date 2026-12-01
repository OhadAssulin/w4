// Approval, mandate and spend actions behind RoomHandle.
import { W4, remainingBudget, formatMoney, type Mandate, type Spend } from "@w4/events";
import type { AgentCore } from "../core.js";
import type { ApprovalInput, ApprovalOutcome, MandateInput, MandateView, SpendInput } from "../types.js";
import { randomId } from "../util/async.js";
import { SpendRejectedError, checkSpend, toMoney } from "./rules.js";

interface Sender {
  roomId: string;
  sendEvent(type: string, content: Record<string, unknown>): Promise<string>;
}

const DAY = 24 * 60 * 60_000;

export async function requestApproval(room: Sender, core: AgentCore, input: ApprovalInput): Promise<ApprovalOutcome> {
  let approver = input.approver;
  if (!approver && input.mandateId) approver = (await core.ledger.mandate(room.roomId, input.mandateId))?.owner;
  if (!approver) throw new Error("requestApproval needs an approver (or a mandateId whose owner approves)");
  const requestId = randomId("apr_", 9);
  const expiresAt = Date.now() + (input.timeoutMs ?? DAY);
  const amount = input.amount === undefined ? undefined : toMoney(input.amount);
  const waiting = core.approvals.register({ requestId, roomId: room.roomId, approver, kind: input.kind, title: input.title, mandateId: input.mandateId, expiresAt });
  await room.sendEvent(W4.APPROVAL_REQUEST, {
    requestId,
    agent: core.userId,
    approver,
    kind: input.kind,
    title: input.title,
    description: input.description ?? "",
    ...(amount ? { amount } : {}),
    ...(input.mandateId ? { mandateId: input.mandateId } : {}),
    details: input.details ?? [],
    expiresAt,
  });
  core.log.info("approval requested", { room: room.roomId, requestId, kind: input.kind });
  return waiting;
}

export async function proposeMandate(
  room: Sender,
  core: AgentCore,
  input: MandateInput,
): Promise<{ mandate: Mandate; approval: Promise<ApprovalOutcome> }> {
  const currency = input.currency ?? (typeof input.limit === "object" ? input.limit.currency : "USD");
  const mandate: Mandate = {
    mandateId: randomId("mdt_", 9),
    agent: core.userId,
    owner: input.owner,
    title: input.title,
    limit: toMoney(input.limit, currency),
    period: input.period ?? "month",
    rules: input.rules ?? [],
    ...(input.perPurchaseLimit !== undefined ? { perPurchaseLimit: toMoney(input.perPurchaseLimit, currency) } : {}),
    status: "proposed",
    createdAt: Date.now(),
  };
  const where = await core.ledger.publish(room.roomId, mandate);
  core.log.info("mandate proposed", { room: room.roomId, mandateId: mandate.mandateId, storedIn: where });
  const details = [
    { label: "Limit", value: `${formatMoney(mandate.limit)} per ${mandate.period}` },
    ...(mandate.perPurchaseLimit ? [{ label: "Ask me above", value: formatMoney(mandate.perPurchaseLimit) }] : []),
    ...mandate.rules.map((r) => ({ label: "Rule", value: r })),
  ];
  // Activation happens in the agent's approval handler (activateMandate) before
  // this promise resolves, so it also works for answers that arrive after a restart.
  const approval = requestApproval(room, core, {
    approver: mandate.owner,
    kind: "mandate",
    title: mandate.title,
    description: `Allow ${core.displayName} to spend up to ${formatMoney(mandate.limit)} per ${mandate.period}.`,
    amount: mandate.limit,
    mandateId: mandate.mandateId,
    details,
  });
  return { mandate, approval };
}

export async function listMandates(core: AgentCore, roomId: string): Promise<MandateView[]> {
  const [mandates, spends] = await Promise.all([core.ledger.mandates(roomId), core.ledger.spends(roomId)]);
  return mandates.map((m) => {
    const remaining = remainingBudget(m, spends);
    return { ...m, remaining, spent: m.limit.amount - remaining };
  });
}

export async function recordSpend(room: Sender, core: AgentCore, input: SpendInput): Promise<Spend> {
  const mandate = await core.ledger.mandate(room.roomId, input.mandateId);
  const amount = toMoney(input.amount, mandate?.limit.currency ?? "USD");
  const spends = await core.ledger.spends(room.roomId);
  const approved = !!input.approvalRequestId && core.approvals.wasApproved(input.approvalRequestId);
  const check = checkSpend(mandate, spends, amount, { approved });
  if (!check.ok) throw new SpendRejectedError(check);
  const spend: Spend = {
    spendId: randomId("spd_", 9),
    mandateId: input.mandateId,
    agent: core.userId,
    amount,
    description: input.description,
    ...(input.merchant ? { merchant: input.merchant } : {}),
    status: "simulated",
    createdAt: Date.now(),
  };
  await room.sendEvent(W4.SPEND, spend);
  core.ledger.addSpend(room.roomId, spend);
  core.log.info("spend recorded (simulated)", { room: room.roomId, mandateId: spend.mandateId, amount: amount.amount });
  return spend;
}

/** Apply the owner's decision to a proposed mandate. */
export async function activateMandate(core: AgentCore, roomId: string, mandateId: string, outcome: ApprovalOutcome): Promise<void> {
  const mandate = await core.ledger.mandate(roomId, mandateId);
  if (!mandate || mandate.status !== "proposed") return;
  const status = outcome.status === "approved" ? "active" : "revoked";
  await core.ledger.publish(roomId, { ...mandate, status, ...(outcome.responseEventId ? { approvedBy: outcome.responseEventId } : {}) });
  core.log.info("mandate decided", { room: roomId, mandateId, status });
}
