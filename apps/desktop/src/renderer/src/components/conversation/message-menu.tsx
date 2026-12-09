import { Copy, Download, MessagesSquare, Pencil, Reply, Sparkles, Trash2 } from "lucide-react";
import type { MenuItem } from "@/components/common/Menu";
import { redact } from "@/core/matrix/messages";
import type { MessageItem } from "@/core/types";
import { useTimeline } from "@/stores/timeline";
import { useUi } from "@/stores/ui";
import { saveAttachment } from "./attachments/media-src";
import { composerScope, useComposerBus } from "./composer-bus";
import { convertMenuItems } from "./convert-ui";
import { summarizeMessageText } from "@/core/ai/summarize";

/** Your own sent text: not a file, a notice or a topic's opening line (renamed from the layout, not edited as text). */
export const canEdit = (item: MessageItem) => item.isMine && item.status === "sent" && !item.redacted && !item.attachment && !item.notice && !item.topic;

/** Starts editing your last message in the conversation (or that thread): ⌘↑ (Ctrl+↑) in an empty composer. False: none. */
export function editLastMessage(roomId: string, threadRoot?: string): boolean {
  const t = useTimeline.getState().byRoom[roomId];
  const list = (threadRoot ? t?.threads[threadRoot] : t?.items) ?? [];
  const last = list.findLast((i): i is MessageItem => i.kind === "message" && canEdit(i));
  if (last) useComposerBus.getState().edit(composerScope(roomId, threadRoot), last);
  return Boolean(last);
}

/** Deleting removes it for everyone in the room, so it asks first. */
function remove(roomId: string, item: MessageItem) {
  const what = item.attachment ? item.attachment.name : "this message";
  if (!confirm(`Delete ${what} for everyone?`)) return;
  redact(roomId, item.id).catch(() => useUi.getState().toast("Couldn't delete the message. Check your connection.", "error"));
}

/**
 * Reply, copy, convert to UI, edit and delete: the hover menu and right-click on desktop, the long-press sheet on a phone.
 * `ai.summarize`: App AI's Summarize for the whole message (phones, where the sheet takes the place of a selection).
 */
export function messageMenuItems(roomId: string, item: MessageItem, ai?: { summarize: boolean }): MenuItem[] {
  // Replies inside a thread go to the thread's composer.
  const scope = composerScope(roomId, item.threadRoot);
  return [
    { label: "Reply", icon: <Reply size={15} />, onSelect: () => useComposerBus.getState().replyTo(scope, item) },
    ...(item.threadRoot
      ? []
      : [
          {
            label: item.thread ? "Reply in thread" : "Start a thread",
            icon: <MessagesSquare size={15} />,
            onSelect: () => useUi.getState().showThread(roomId, item.id),
          },
        ]),
    ...(item.attachment
      ? [
          {
            label: "Save",
            icon: <Download size={15} />,
            onSelect: () => {
              const a = item.attachment;
              if (a) void saveAttachment(a, a.name).then((ok) => !ok && useUi.getState().toast(`Couldn't save ${a.name}`, "error"));
            },
          },
        ]
      : [
          {
            label: "Copy text",
            icon: <Copy size={15} />,
            onSelect: () => void navigator.clipboard.writeText(item.body).then(() => useUi.getState().toast("Copied")),
          },
          ...(ai?.summarize && item.body.trim()
            ? [{ label: "Summarize", icon: <Sparkles size={15} />, onSelect: () => summarizeMessageText(roomId, item.id, item.body, null, true) }]
            : []),
        ]),
    ...convertMenuItems(roomId, item),
    ...(canEdit(item)
      ? [{ label: "Edit", icon: <Pencil size={15} />, onSelect: () => useComposerBus.getState().edit(scope, item) }]
      : []),
    ...(item.isMine
      ? [{ label: "Delete", icon: <Trash2 size={15} />, danger: true, divider: true, onSelect: () => remove(roomId, item) }]
      : []),
  ];
}
