import { Camera } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { api, ApiError, errorMessage } from "@/core/api";
import { normalizeHandle } from "@/core/handles";
import { setDisplayName, uploadAvatar } from "@/core/matrix/profile";
import { refreshMe } from "@/core/session";
import { handleHint, useHandleAvailability } from "@/hooks/useHandleAvailability";
import { useSession } from "@/stores/session";
import { useUi } from "@/stores/ui";
import { Card, OfflineNote, Section } from "./parts";
import { ImageCropper } from "@/components/common/ImageCropper";
import { useBrand } from "@/core/brand";

function AvatarPicker() {
  const userId = useSession((s) => s.userId) ?? "";
  const name = useSession((s) => s.displayName);
  const avatar = useSession((s) => s.avatarUrl);
  const [busy, setBusy] = useState(false);
  const [raw, setRaw] = useState<File | null>(null);
  const pick = async (file: Blob | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const mxc = await uploadAvatar(file);
      useSession.getState().set({ avatarUrl: mxc });
      await api.updateMe({ avatarUrl: mxc }).catch(() => undefined);
      await refreshMe();
      useUi.getState().toast("Photo updated", "success");
    } catch {
      useUi.getState().toast("Your photo didn't upload. Try a smaller image.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-4 px-4 py-4">
      <Avatar userId={userId} name={name || "You"} url={avatar} size={64} />
      <div className="flex-1">
        <p className="text-[14px] font-medium text-ink">Profile photo</p>
        <p className="text-[13px] text-muted">Shown next to your messages, to friends and agents.</p>
      </div>
      <label className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[7px] border border-line bg-surface px-3 text-[13px] font-medium text-ink hover:bg-lavender-card ${busy ? "opacity-60" : ""}`}>
        <Camera size={14} /> {busy ? "Uploading…" : "Change"}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={busy}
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
          onCrop={async (blob) => {
            setRaw(null);
            await pick(blob);
          }}
        />
      )}
    </div>
  );
}

export function ProfileTab() {
  const me = useSession((s) => s.me);
  const sessionName = useSession((s) => s.displayName);
  const [name, setName] = useState(me?.displayName || sessionName);
  const [handle, setHandle] = useState(me?.handle ?? "");
  const [bio, setBio] = useState(me?.bio ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const availability = useHandleAvailability(handle, me?.handle ?? null);
  const { name: brand } = useBrand();
  const status = availability.status;
  const hint = handleHint(availability, handle);
  const dirty = useMemo(
    () => name.trim() !== (me?.displayName || sessionName) || handle !== (me?.handle ?? "") || bio !== (me?.bio ?? ""),
    [name, handle, bio, me, sessionName],
  );
  const handleOk = !handle || status === "available" || status === "yours" || status === "unknown";
  const canSave = dirty && name.trim().length > 0 && handleOk && !busy;

  const save = async () => {
    setBusy(true);
    setError(null);
    const displayName = name.trim();
    try {
      if (displayName !== sessionName) await setDisplayName(displayName);
      useSession.getState().set({ displayName });
      if (me) {
        await api.updateMe({
          displayName,
          bio,
          ...(handle && handle !== me.handle ? { handle } : {}),
        });
        await refreshMe();
      }
      useUi.getState().toast("Profile saved", "success");
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? "That handle was just taken. Try another." : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!me && <OfflineNote />}
      <Section title="Profile" description={`How friends and agents see you across ${brand}.`}>
        <Card>
          <AvatarPicker />
        </Card>
        <Card className="mt-3 space-y-4 px-4 py-4">
          <TextField label="Name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          <TextField
            label="Handle"
            prefix="@"
            value={handle}
            disabled={!me}
            onChange={(e) => setHandle(normalizeHandle(e.target.value))}
            error={error ?? (hint?.tone === "bad" ? hint.text : null)}
            hint={hint && hint.tone !== "bad" && handle !== (me?.handle ?? "") ? <span className={hint.tone === "ok" ? "text-success" : ""}>{hint.text}</span> : "People can find and add you by your handle."}
          />
          <label className="block">
            <span className="mb-1.5 flex justify-between text-[13px] font-medium text-ink-2">
              Bio <span className={`font-normal ${bio.length > 150 ? "text-danger" : "text-faint"}`}>{bio.length}/160</span>
            </span>
            <textarea
              value={bio}
              disabled={!me}
              maxLength={160}
              rows={2}
              placeholder="A short line about you"
              onChange={(e) => setBio(e.target.value)}
              className="w-full resize-none rounded-[9px] border border-line bg-surface px-3 py-2.5 text-[15px] text-ink outline-none placeholder:text-faint focus:border-lavender-card-line focus:shadow-[var(--w4-focus)] disabled:opacity-60"
            />
          </label>
          <div className="flex justify-end">
            <Button variant="primary" disabled={!canSave} loading={busy} onClick={() => void save()}>
              Save changes
            </Button>
          </div>
        </Card>
      </Section>
    </>
  );
}
