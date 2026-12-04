import { MAX_PICTURES, type AgentPicture } from "@w4/events";
import { Star, Trash2 } from "lucide-react";
import { IconButton } from "@/components/common/Button";
import { PickImageButton } from "@/components/common/PickImageButton";
import { useMediaUrl } from "@/hooks/useMedia";
import { FieldLabel } from "../DeveloperFields";

function Thumb({ picture, first, onLabel, onFirst, onRemove }: { picture: AgentPicture; first: boolean; onLabel: (l: string) => void; onFirst: () => void; onRemove: () => void }) {
  const src = useMediaUrl(picture.url, 256);
  return (
    <div className="flex w-[112px] flex-col items-center gap-1.5">
      <span className={`relative h-[88px] w-[88px] overflow-hidden rounded-[18px] ${first ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-line"}`}>
        {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <span className="skeleton block h-full w-full" />}
        {first && <span className="absolute top-1 left-1 rounded-full bg-accent px-1.5 text-[10px] font-medium text-white">Default</span>}
      </span>
      <input value={picture.label} maxLength={40} placeholder="Label" aria-label="Picture label" onChange={(e) => onLabel(e.target.value)} className="h-7 w-full rounded-[6px] border border-line bg-surface px-2 text-center text-[12px] text-ink outline-none focus:border-lavender-card-line" />
      <span className="flex">
        {!first && (
          <IconButton label="Make it the default" onClick={onFirst} className="h-7 w-7">
            <Star size={14} />
          </IconButton>
        )}
        <IconButton label="Remove picture" onClick={onRemove} className="h-7 w-7">
          <Trash2 size={14} />
        </IconButton>
      </span>
    </div>
  );
}

/** Profile pictures your agent offers. The first is its face in the store and in chats; people can pick another. */
export function PicturesEditor({ value, onChange }: { value: AgentPicture[]; onChange: (v: AgentPicture[]) => void }) {
  return (
    <div>
      <FieldLabel hint={`${value.length}/${MAX_PICTURES} · cropped to the agent tile`}>Profile pictures</FieldLabel>
      {value.length === 0 && <p className="mb-2 text-[13px] text-muted">None yet: your agent shows its emoji. Add a picture or a few looks people can choose from.</p>}
      <div className="flex flex-wrap gap-3">
        {value.map((p, i) => (
          <Thumb
            key={`${p.url}-${i}`}
            picture={p}
            first={i === 0}
            onLabel={(label) => onChange(value.map((x, j) => (j === i ? { ...x, label } : x)))}
            onFirst={() => onChange([p, ...value.filter((_, j) => j !== i)])}
            onRemove={() => onChange(value.filter((_, j) => j !== i))}
          />
        ))}
      </div>
      {value.length < MAX_PICTURES && (
        <PickImageButton shape="rounded" title="A profile picture for your agent" className="mt-2" onPicked={(url) => onChange([...value, { url, label: "" }])}>
          Add a picture
        </PickImageButton>
      )}
    </div>
  );
}
