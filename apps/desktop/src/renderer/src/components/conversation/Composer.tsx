import type { Suggestion } from "@w4/events";
import { ArrowUp, AtSign, Mic, Paperclip } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { sendText } from "@/core/matrix/messages";
import { useTheme } from "@/core/theme";
import { latestSuggestions } from "@/core/timeline-model";
import type { RoomSummary, RoomTimeline } from "@/core/types";
import { useComposerBus } from "./composer-bus";
import { ComposerField } from "./ComposerField";
import { StagedTray } from "./composer/StagedTray";
import { useStagedMedia } from "./composer/useStagedMedia";
import { useVoiceMessage } from "./composer/useVoiceMessage";
import { VoiceBar } from "./composer/VoiceBar";
import { SuggestionChips } from "./SuggestionChips";
import { TypingLine } from "./TypingLine";
import { useComposerState } from "./useComposerState";

/** ⌘K "Attach a file" reaches the hidden file input through the composer bus. */
function useAttachRequests(roomId: string, fileRef: React.RefObject<HTMLInputElement | null>) {
  const attach = useComposerBus((b) => b.attach);
  useEffect(() => {
    if (attach?.roomId === roomId) fileRef.current?.click();
  }, [attach, roomId, fileRef]);
}

/** Everything the composer can send: text, staged files, a voice message. */
function useComposer(room: RoomSummary) {
  const s = useComposerState(room);
  const staged = useStagedMedia(room.roomId);
  const voice = useVoiceMessage(room.roomId);
  const fileRef = useRef<HTMLInputElement>(null);
  useAttachRequests(room.roomId, fileRef);

  useLayoutEffect(() => {
    const el = s.inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(220, Math.max(48, el.scrollHeight))}px`;
  }, [s.text, s.inputRef, voice.state.kind]);

  const hasFiles = staged.items.length > 0;
  const canSend = (s.text.trim().length > 0 || hasFiles) && !staged.sending;
  const submit = () => {
    if (staged.sending) return;
    if (!hasFiles) return void s.send();
    const { caption, replyTo } = s.takeCaption();
    void staged.sendAll(caption, replyTo);
  };
  const recordingBar =
    voice.state.kind === "idle" ? undefined : (
      <VoiceBar state={voice.state} recorder={voice.recorder} onCancel={voice.cancel} onStop={() => void voice.review()} onSend={() => void voice.send(s.takeCaption().replyTo)} />
    );
  const field = {
    room,
    s,
    onFiles: staged.add,
    onSubmit: submit,
    tray: <StagedTray items={staged.items} onRemove={staged.remove} busy={staged.sending} />,
    replace: recordingBar,
    captioning: hasFiles,
  };
  const fileInput = (
    <input
      ref={fileRef}
      type="file"
      multiple
      hidden
      onChange={(e) => {
        if (e.target.files?.length) staged.add(e.target.files);
        e.target.value = "";
      }}
    />
  );
  return { s, field, fileInput, fileRef, canSend, submit, showMic: !canSend && !hasFiles && voice.supported && !s.editing, startVoice: () => void voice.start() };
}

type ComposerModel = ReturnType<typeof useComposer>;

function AttachButton({ c, className }: { c: ComposerModel; className: string }) {
  return (
    <button type="button" aria-label="Attach photos, videos or files" title="Attach" onClick={() => c.fileRef.current?.click()} className={className}>
      <Paperclip size={18} strokeWidth={1.6} />
    </button>
  );
}

/** Send when there's something to send, otherwise record a voice message. */
function SendOrMic({ c, className, on, off, size }: { c: ComposerModel; className: string; on: string; off: string; size: number }) {
  if (c.showMic) {
    return (
      <button type="button" aria-label="Record a voice message" title="Voice message" onClick={c.startVoice} className={`${className} ${off} hover:bg-hover hover:text-ink`}>
        <Mic size={size} strokeWidth={1.8} />
      </button>
    );
  }
  return (
    <button type="button" aria-label="Send" disabled={!c.canSend} onClick={c.submit} className={`${className} ${c.canSend ? on : off}`}>
      <ArrowUp size={size} strokeWidth={1.9} />
    </button>
  );
}

function QuietComposer({ c, width }: { c: ComposerModel; width: string }) {
  return (
    <div className="shrink-0 px-5 pt-2 pb-4 max-[700px]:px-3 max-[700px]:pb-2">
      <div className={width}>
        <ComposerField
          {...c.field}
          inline
          className="relative rounded-[14px] border border-line bg-surface transition-shadow focus-within:border-accent/45 focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--w4-accent)_10%,transparent)]"
          textareaClass="py-3 pl-1"
          leading={<AttachButton c={c} className="m-[6px] mr-0 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-hover hover:text-ink" />}
        >
          <SendOrMic c={c} size={19} className="m-[6px] flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors" on="bg-accent text-surface hover:bg-accent-strong" off="text-muted" />
          {c.fileInput}
        </ComposerField>
      </div>
    </div>
  );
}

function ClassicComposer({ c, width, suggestions }: { c: ComposerModel; width: string; suggestions: ReactNode }) {
  const tool = "flex h-8 w-8 items-center justify-center rounded-[7px] text-muted hover:bg-hover hover:text-ink";
  return (
    <div className="shrink-0 border-t border-line-soft px-[22px] pt-3 pb-2.5">
      <div className={width}>
        {suggestions}
        <ComposerField
          {...c.field}
          className="relative rounded-[10px] border border-lavender-line bg-surface transition-shadow focus-within:border-lavender-card-line focus-within:shadow-[0_0_0_3px_rgba(113,83,154,0.08)]"
          textareaClass="px-[14px] pt-[13px]"
        >
          <div className="flex items-center gap-1 px-[18px] pt-1 pb-2">
            <AttachButton c={c} className={tool} />
            <button type="button" aria-label="Mention someone" title="Mention" onClick={c.s.startMention} className={`ml-1.5 ${tool}`}>
              <AtSign size={18} strokeWidth={1.6} />
            </button>
            <span className="flex-1" />
            <SendOrMic c={c} size={17} className="flex h-[34px] w-[34px] items-center justify-center rounded-[8px] transition-colors" on="bg-accent text-white hover:bg-accent-strong" off="bg-send text-white" />
          </div>
          {c.fileInput}
        </ComposerField>
        <TypingLine />
      </div>
    </div>
  );
}

export function Composer({ room, timeline, narrow = true }: { room: RoomSummary; timeline: RoomTimeline; narrow?: boolean }) {
  const c = useComposer(room);
  const { modern } = useTheme();
  const suggestions = latestSuggestions(timeline.items);
  // W4 / Dark: as wide as the conversation, its edges in line with the bubbles' (Timeline).
  const width = narrow || modern ? "" : "mx-auto max-w-[760px] px-2.5";
  if (modern) return <QuietComposer c={c} width={width} />;

  const pickSuggestion = (sug: Suggestion) => {
    const mention = sug.mention ? room.members.find((m) => m.userId === sug.mention) : undefined;
    const prompt = sug.prompt ?? sug.label;
    const text = mention && !prompt.includes(`@${mention.name}`) ? `@${mention.name} ${prompt}` : prompt;
    void sendText(room.roomId, text, mention ? [{ userId: mention.userId, name: mention.name, isAgent: mention.isAgent }] : []);
  };
  const chips = suggestions && !c.s.text ? <SuggestionChips suggestions={suggestions.suggestions} onPick={pickSuggestion} /> : null;
  return <ClassicComposer c={c} width={width} suggestions={chips} />;
}
