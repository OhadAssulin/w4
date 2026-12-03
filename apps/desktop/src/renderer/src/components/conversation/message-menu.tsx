import { Copy, Download, Pencil, Reply, Trash2 } from "lucide-react";
import type { MenuItem } from "@/components/common/Menu";
import { redact } from "@/core/matrix/messages";
import type { MessageItem } from "@/core/types";
import { useUi } from "@/stores/ui";
import { saveAttachment } from "./attachments/media-src";
import { useComposerBus } from "./composer-bus";

/** Reply, copy, edit and delete: the hover menu on desktop, the long-press sheet on a phone. */
export function messageMenuItems(roomId: string, item: MessageItem): MenuItem[] {
  return [
    { label: "Reply", icon: <Reply size={15} />, onSelect: () => useComposerBus.getState().replyTo(roomId, item) },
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
        ]),
    ...(item.isMine && !item.attachment
      ? [{ label: "Edit", icon: <Pencil size={15} />, onSelect: () => useComposerBus.getState().edit(roomId, item) }]
      : []),
    ...(item.isMine
      ? [{ label: "Delete", icon: <Trash2 size={15} />, danger: true, divider: true, onSelect: () => void redact(roomId, item.id) }]
      : []),
  ];
}
