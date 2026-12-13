import { ArrowRight, Camera } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { api, ApiError } from "@/core/api";
import { DEFAULT_DISPLAY_NAME } from "@w4/events";
import { handleFromEmail, nameFromEmail, normalizeHandle, suggestHandle } from "@/core/handles";
import { setDisplayName, uploadAvatar } from "@/core/matrix/profile";
import { refreshMe } from "@/core/session";
import { handleHint, useHandleAvailability } from "@/hooks/useHandleAvailability";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { Accent, PreviewStage, StepHeading } from "./OnboardingFrame";
import { ImageCropper } from "@/components/common/ImageCropper";
import { useBrand } from "@/core/brand";

export function ProfilePreview({ name, handle, photo }: { name: string; handle: string; photo: string | null }) {
  const userId = useSession((s) => s.userId) ?? "@you:w4";
  const { name: brand } = useBrand();
  return (
    <PreviewStage>
      <p className="micro text-[10px] text-faint">How you'll appear</p>
      <div className="mt-5 flex h-6 items-center gap-2">
        {photo ? (
          <img src={photo} alt="" className="h-6 w-6 rounded-full object-cover" />
        ) : (
          <Avatar userId={userId} name={name || "You"} size={24} />
        )}
        <span className="text-[13px] font-semibold text-ink-2">{name || "Your name"}</span>
        <span className="flex-1" />
        <span className="text-[13px] text-muted">Now</span>
      </div>
      <div className="mt-[7px] rounded-[10px] border border-lavender-line bg-lavender px-[15px] py-[10px] text-[16px] leading-[25px] text-ink">
        Hi! Just joined {brand} — say hello 👋
      </div>
      <p className="mt-5 text-[13px] text-muted">
        Friends can find you as <span className="font-medium text-ink-2">@{handle || "handle"}</span>
      </p>
    </PreviewStage>
  );
}

export interface ProfileDraft {
  name: string;
  handle: string;
  photo: string | null;
}

/** Your photo: choose one, crop it to the circle it's shown in. */
function PhotoChooser({ photo, onPhoto }: { photo: string | null; onPhoto: (blob: Blob) => void }) {
  const [raw, setRaw] = useState<File | null>(null);
  return (
    <div className="mt-8 flex items-center gap-4">
      <label className="group relative flex h-[72px] w-[72px] shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-dashed border-lavender-card-line bg-lavender-card text-accent-icon transition-colors hover:bg-lavender">
        {photo ? <img src={photo} alt="Your photo" className="h-full w-full object-cover" /> : <Camera size={22} strokeWidth={1.6} />}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label="Choose a profile photo"
          onChange={(e) => {
            setRaw(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </label>
      {raw && (
        <ImageCropper
          file={raw}
          shape="circle"
          title="Your profile photo"
          onCancel={() => setRaw(null)}
          onCrop={(blob) => {
            onPhoto(blob);
            setRaw(null);
          }}
        />
      )}
      <div className="text-[14px] leading-[20px] text-muted">
        <span className="block font-medium text-ink-2">{photo ? "Looking good" : "Add a photo"}</span>
        {photo ? "Click to choose a different one." : "Optional — a face helps friends find you."}
      </div>
    </div>
  );
}

export function StepProfile({ onDone, onPreview }: { onDone: () => void; onPreview: (d: ProfileDraft) => void }) {
  const session = useSession();
  // New email accounts have no name yet (the API shows a placeholder): suggest one from the address.
  const saved = session.me ? session.me.displayName : session.displayName;
  const [name, setName] = useState(saved && saved !== DEFAULT_DISPLAY_NAME ? saved : nameFromEmail(session.me?.email));
  const [handle, setHandle] = useState(session.me?.handle ?? "");
  const [handleTouched, setHandleTouched] = useState(Boolean(session.me?.handle));
  const [file, setFile] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photo = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo)), [photo]);
  useEffect(() => {
    if (!handleTouched) setHandle(suggestHandle(name) || handleFromEmail(session.me?.email));
  }, [name, handleTouched, session.me?.email]);
  useEffect(() => onPreview({ name, handle, photo }), [name, handle, photo, onPreview]);
  const availability = useHandleAvailability(handle, session.me?.handle ?? null);
  const status = availability.status;
  const hint = handleHint(availability, handle);
  const blocked = status === "invalid" || status === "taken" || status === "reserved" || status === "checking" || status === "empty";
  const canContinue = name.trim().length > 0 && !blocked && !busy;

  const submit = async () => {
    if (!canContinue) return;
    setBusy(true);
    setError(null);
    const displayName = name.trim();
    let avatarUrl: string | undefined;
    if (file) {
      try {
        avatarUrl = await uploadAvatar(file);
      } catch {
        useUi.getState().toast("Your photo didn't upload — you can add it later in Settings.", "error");
      }
    }
    await setDisplayName(displayName).catch(() => undefined);
    try {
      await api.updateMe({ displayName, handle, ...(avatarUrl ? { avatarUrl } : {}) });
      await refreshMe();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("That handle was just taken. Try another.");
        setBusy(false);
        return;
      }
      if (err instanceof ApiError && err.status === 400) {
        setError(err.message);
        setBusy(false);
        return;
      }
      // Offline: Matrix has the name; the handle can be set later in Settings.
    }
    useSession.getState().set({ displayName, ...(avatarUrl ? { avatarUrl } : {}) });
    onDone();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <StepHeading lead="This is how friends and agents will see you. You can change it anytime.">
        What should people <Accent>call you?</Accent>
      </StepHeading>
      <PhotoChooser photo={photo} onPhoto={setFile} />
      <TextField className="mt-6" label="Name" autoFocus placeholder="Maya Roth" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      <TextField
        className="mt-4"
        label="Handle"
        prefix="@"
        placeholder="maya"
        value={handle}
        onChange={(e) => {
          setHandleTouched(true);
          setHandle(normalizeHandle(e.target.value));
        }}
        error={error ?? (hint?.tone === "bad" ? hint.text : null)}
        hint={hint && hint.tone !== "bad" ? <span className={hint.tone === "ok" ? "text-success" : ""}>{hint.text}</span> : null}
      />
      <Button type="submit" variant="cta" size="lg" className="mt-7 min-w-[208px] justify-between" disabled={!canContinue} loading={busy} trailing={<ArrowRight size={17} />}>
        Continue
      </Button>
    </form>
  );
}
