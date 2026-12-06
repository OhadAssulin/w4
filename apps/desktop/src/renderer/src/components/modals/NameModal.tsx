// Naming something (a new folder, a folder or conversation renamed): one field, Cancel and Save.
import { useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { TextField } from "@/components/common/Fields";
import { Modal } from "@/components/common/Modal";
import { useUi } from "@/stores/ui";

interface Props {
  title: string;
  subtitle?: ReactNode;
  /** The field's accessible name. */
  label: string;
  placeholder?: string;
  initial: string;
  max: number;
  saveLabel?: string;
  /** Saves the trimmed name (and says so); the modal closes once it resolves. */
  onSave: (name: string) => Promise<void>;
  /** What the toast says when saving fails. */
  failure: string;
  onClose: () => void;
}

export function NameModal({ title, subtitle, label, placeholder, initial, max, saveLabel = "Save", onSave, failure, onClose }: Props) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const clean = name.trim();
  const save = async () => {
    if (!clean || busy) return;
    setBusy(true);
    try {
      await onSave(clean);
      onClose();
    } catch {
      useUi.getState().toast(failure, "error");
      setBusy(false);
    }
  };
  return (
    <Modal
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      width={420}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!clean} loading={busy} onClick={() => void save()}>
            {saveLabel}
          </Button>
        </>
      }
    >
      <div className="px-6 pt-1 pb-5">
        <TextField
          aria-label={label}
          placeholder={placeholder}
          value={name}
          maxLength={max}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void save()}
          autoFocus
        />
      </div>
    </Modal>
  );
}
