import { AlertCircle, Lock } from "lucide-react";
import { memo } from "react";
import { renderMarkdown } from "@/core/markdown";
import { discardFailed, retry } from "@/core/matrix/messages";
import { useTheme } from "@/core/theme";
import type { MessageItem, UndecryptableItem } from "@/core/types";
import { usePhone } from "@/hooks/usePhone";
import { AttachmentView, isVisual } from "./attachments/AttachmentView";
import { useBubbleContext } from "./bubble-context";
import { ItemHeader } from "./ItemHeader";
import { onContentClick } from "./links";
import { MessageActions } from "./MessageActions";
import { messageMenuItems } from "./message-menu";
import { useMessageSheet } from "./MessageSheet";
import { ConvertingLine } from "./convert-ui";
import { ReactionPill } from "./reactions/ReactionPill";
import { SenderName } from "./SenderName";
import { ThreadChip } from "./thread/ThreadChip";
import { useSession } from "@/stores/session";

function Body({ item }: { item: MessageItem }) {
  const phone = usePhone();
  if (item.redacted) return <p className="text-[15px] text-faint italic">This message was deleted</p>;
  if (item.attachment) return <AttachmentView a={item.attachment} sender={item.senderName} />;
  const html = item.html ?? (item.isAgent ? renderMarkdown(item.body) : null);
  // On a phone, press-and-hold opens the reactions sheet (Copy is in it), so no text selection.
  return (
    <div onClick={onContentClick} className={`${phone ? "[-webkit-touch-callout:none]" : "selectable"} prose-msg text-[16px] leading-[24px] break-words`}>
      {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <p className="whitespace-pre-wrap">{item.body}</p>}
      {item.edited && <span className="ml-1 text-[12px] text-faint">(edited)</span>}
    </div>
  );
}

function ReplyQuote({ item }: { item: MessageItem }) {
  if (!item.replyTo) return null;
  return (
    <div className="mb-2 border-l-2 border-accent-soft pl-2.5 text-[13px] leading-[19px] text-muted">
      <span className="font-medium text-ink-2">{item.replyTo.senderName}</span>
      <span className="line-clamp-2">{item.replyTo.body || "Earlier message"}</span>
    </div>
  );
}

function FailedLine({ roomId, item }: { roomId: string; item: MessageItem }) {
  if (item.status !== "failed") return null;
  return (
    <p className="mt-1 flex items-center justify-end gap-1.5 text-[12px] text-danger">
      <AlertCircle size={13} /> Not sent ·
      <button type="button" className="font-medium underline" onClick={() => retry(roomId, item.key)}>Retry</button>·
      <button type="button" className="underline" onClick={() => discardFailed(roomId, item.key)}>Discard</button>
    </p>
  );
}

function useSheet(roomId: string, item: MessageItem) {
  return useMessageSheet({
    roomId,
    eventId: item.id,
    reactions: item.reactions,
    own: item.isMine,
    items: messageMenuItems(roomId, item),
    enabled: item.status === "sent" && !item.redacted,
  });
}

/** W4 / Dark: WhatsApp-like bubbles, mine on the right. Groups name the sender. */
function BubbleMessage({ roomId, item, showHeader }: { roomId: string; item: MessageItem; showHeader: boolean }) {
  const own = item.isMine;
  const { group } = useBubbleContext();
  const { bind, sheet } = useSheet(roomId, item);
  const reacted = item.reactions.length > 0;
  const time = new Date(item.ts).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className={`flex ${own ? "justify-end pl-[14%]" : "justify-start pr-[14%]"} ${showHeader ? "mt-3" : "mt-1"} ${reacted ? "mb-[18px]" : ""}`}>
      <div className={`flex min-w-0 flex-col ${own ? "items-end" : "items-start"}`}>
        {group && showHeader && !own && <SenderName userId={item.senderId} name={item.senderName} isAgent={item.isAgent} roomId={roomId} />}
        <div {...bind} data-event={item.id} className={`group/msg relative max-w-full ${item.status === "sending" ? "opacity-70" : ""}`}>
          <MessageActions roomId={roomId} item={item} placement="beside" />
          <div
            title={time}
            className={`rounded-[18px] ${isVisual(item.attachment) && !item.redacted ? "p-[4px]" : "px-[15px] py-[9px]"} ${
              own ? "bg-bubble-out text-bubble-out-ink" : "border border-bubble-in-line bg-bubble-in text-ink"
            } ${item.mentionsMe ? "ring-2 ring-accent/35" : ""}`}
          >
            <ReplyQuote item={item} />
            <Body item={item} />
          </div>
          <ReactionPill roomId={roomId} eventId={item.id} reactions={item.reactions} own={own} />
        </div>
        <FailedLine roomId={roomId} item={item} />
        <ConvertingLine item={item} />
        <ThreadChip roomId={roomId} item={item} align={own ? "end" : "start"} />
      </div>
      {sheet}
    </div>
  );
}

/** Classic: full-width cards under a name-and-time header. */
function CardMessage({ roomId, item, showHeader }: { roomId: string; item: MessageItem; showHeader: boolean }) {
  const own = item.isMine;
  const { bind, sheet } = useSheet(roomId, item);
  return (
    <div className={`${own ? "pl-[34px]" : "pr-[16px]"} ${showHeader ? "mt-[18px]" : "mt-1.5"} ${item.reactions.length ? "mb-[18px]" : ""}`}>
      {showHeader && <ItemHeader senderId={item.senderId} name={item.senderName} avatar={item.senderAvatar} isAgent={item.isAgent} isMine={own} ts={item.ts} roomId={roomId} />}
      <div {...bind} data-event={item.id} className={`group/msg relative ${item.status === "sending" ? "opacity-70" : ""}`}>
        <MessageActions roomId={roomId} item={item} placement="top" />
        <div
          className={`rounded-[10px] border ${isVisual(item.attachment) && !item.redacted ? "inline-block p-[5px]" : "px-[15px] py-[10px]"} text-ink ${own ? "border-lavender-line bg-lavender" : "border-line bg-surface"} ${
            item.mentionsMe ? "ring-2 ring-lavender-card-line/70" : ""
          }`}
        >
          <ReplyQuote item={item} />
          <Body item={item} />
        </div>
        <ReactionPill roomId={roomId} eventId={item.id} reactions={item.reactions} own={own} />
      </div>
      <FailedLine roomId={roomId} item={item} />
      <ConvertingLine item={item} />
      <ThreadChip roomId={roomId} item={item} align="start" />
      {sheet}
    </div>
  );
}

export const MessageRow = memo(function MessageRow(props: { roomId: string; item: MessageItem; showHeader: boolean }) {
  const { modern } = useTheme();
  return modern ? <BubbleMessage {...props} /> : <CardMessage {...props} />;
});

export function UndecryptableRow({ item, showHeader }: { item: UndecryptableItem; showHeader: boolean }) {
  const { modern } = useTheme();
  const note = (
    <div className={`flex items-center gap-2 border border-dashed border-line bg-surface/60 px-[15px] py-[10px] text-[14px] text-muted ${modern ? "rounded-[18px]" : "rounded-[10px]"}`}>
      <Lock size={14} className="shrink-0" />
      {item.historical ? (
        <span>
          Sent before this device signed in.{" "}
          {/* Verify this device (another device, or the recovery key): its key backup then unlocks the history. */}
          <button type="button" className="font-medium text-accent underline-offset-2 hover:underline" onClick={() => useSession.getState().set({ phase: "verify-device" })}>
            Unlock older messages
          </button>
        </span>
      ) : (
        "Waiting for this message's key. It will appear once one of your devices shares it."
      )}
    </div>
  );
  if (modern) return <div className={`flex ${item.isMine ? "justify-end pl-[14%]" : "pr-[14%]"} ${showHeader ? "mt-3" : "mt-1"}`}>{note}</div>;
  return (
    <div className={`${item.isMine ? "pl-[34px]" : "pr-[16px]"} ${showHeader ? "mt-[18px]" : "mt-1.5"}`}>
      {showHeader && <ItemHeader senderId={item.senderId} name={item.senderName} avatar={item.senderAvatar} isAgent={item.isAgent} isMine={item.isMine} ts={item.ts} />}
      {note}
    </div>
  );
}
