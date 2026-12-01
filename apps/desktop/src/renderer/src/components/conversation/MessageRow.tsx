import { AlertCircle, Lock } from "lucide-react";
import { memo } from "react";
import { discardFailed, retry } from "@/core/matrix/messages";
import type { MessageItem, UndecryptableItem } from "@/core/types";
import { AttachmentView } from "./Attachment";
import { ItemHeader } from "./ItemHeader";
import { onContentClick } from "./links";
import { MessageActions } from "./MessageActions";
import { Reactions } from "./Reactions";
import { renderMarkdown } from "@/core/markdown";

function bubbleClass(own: boolean): string {
  return own
    ? "rounded-[10px] border border-lavender-line bg-lavender"
    : "rounded-[10px] border border-line bg-surface";
}

function Body({ item }: { item: MessageItem }) {
  if (item.redacted) return <p className="text-[15px] text-faint italic">This message was deleted</p>;
  if (item.attachment) return <AttachmentView a={item.attachment} />;
  const html = item.html ?? (item.isAgent ? renderMarkdown(item.body) : null);
  return (
    <div onClick={onContentClick} className="selectable prose-msg text-[16px] leading-[25px] break-words text-ink">
      {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <p className="whitespace-pre-wrap">{item.body}</p>}
      {item.edited && <span className="ml-1 text-[12px] text-faint">(edited)</span>}
    </div>
  );
}

export const MessageRow = memo(function MessageRow({ roomId, item, showHeader }: { roomId: string; item: MessageItem; showHeader: boolean }) {
  const own = item.isMine;
  return (
    <div className={`${own ? "pl-[34px]" : "pr-[16px]"} ${showHeader ? "mt-[18px]" : "mt-1.5"}`}>
      {showHeader && <ItemHeader senderId={item.senderId} name={item.senderName} avatar={item.senderAvatar} isAgent={item.isAgent} isMine={own} ts={item.ts} />}
      <div className={`group/msg relative ${item.status === "sending" ? "opacity-70" : ""}`}>
        <MessageActions roomId={roomId} item={item} />
        <div className={`${bubbleClass(own)} ${item.mentionsMe ? "ring-2 ring-lavender-card-line/70" : ""} px-[15px] py-[10px]`}>
          {item.replyTo && (
            <div className="mb-2 border-l-2 border-lavender-card-line pl-2.5 text-[13px] leading-[19px] text-muted">
              <span className="font-medium text-ink-2">{item.replyTo.senderName}</span>
              <span className="line-clamp-2">{item.replyTo.body || "Earlier message"}</span>
            </div>
          )}
          <Body item={item} />
        </div>
      </div>
      {item.status === "failed" && (
        <p className="mt-1 flex items-center justify-end gap-1.5 text-[12px] text-danger">
          <AlertCircle size={13} /> Not sent ·
          <button type="button" className="font-medium underline" onClick={() => retry(roomId, item.key)}>Retry</button>·
          <button type="button" className="underline" onClick={() => discardFailed(roomId, item.key)}>Discard</button>
        </p>
      )}
      <Reactions roomId={roomId} eventId={item.id} reactions={item.reactions} own={own} />
    </div>
  );
});

export function UndecryptableRow({ item, showHeader }: { item: UndecryptableItem; showHeader: boolean }) {
  return (
    <div className={`${item.isMine ? "pl-[34px]" : "pr-[16px]"} ${showHeader ? "mt-[18px]" : "mt-1.5"}`}>
      {showHeader && <ItemHeader senderId={item.senderId} name={item.senderName} avatar={item.senderAvatar} isAgent={item.isAgent} isMine={item.isMine} ts={item.ts} />}
      <div className="flex items-center gap-2 rounded-[10px] border border-dashed border-line bg-surface/60 px-[15px] py-[10px] text-[14px] text-muted">
        <Lock size={14} />
        Waiting for this message's key. It will appear once one of your devices shares it.
      </div>
    </div>
  );
}
