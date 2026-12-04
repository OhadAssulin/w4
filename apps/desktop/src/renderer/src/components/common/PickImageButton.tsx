import { ImagePlus } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { uploadPlain } from "@/core/matrix/media";
import { useUi } from "@/stores/ui";
import { Button } from "./Button";
import { ImageCropper, type CropShape } from "./ImageCropper";

const MAX_BYTES = 15 * 1024 * 1024;

/** Choose a photo, crop it to how it's shown, upload it. Calls `onPicked` with the mxc:// URL (or the cropped blob when `upload` is false). */
export function PickImageButton({
  shape,
  onPicked,
  onCropped,
  children = "Upload a photo",
  title,
  className = "",
  variant = "secondary",
}: {
  shape: CropShape;
  onPicked?: (mxc: string) => void | Promise<void>;
  /** Get the cropped image instead of uploading it here. */
  onCropped?: (blob: Blob) => void | Promise<void>;
  children?: ReactNode;
  title?: string;
  className?: string;
  variant?: "secondary" | "ghost" | "soft";
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const choose = (f: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) return useUi.getState().toast("Choose an image file.", "error");
    if (f.size > MAX_BYTES) return useUi.getState().toast("That image is over 15 MB.", "error");
    setFile(f);
  };
  const crop = async (blob: Blob) => {
    try {
      if (onCropped) await onCropped(blob);
      else if (onPicked) await onPicked(await uploadPlain(blob, blob.type === "image/png" ? "picture.png" : "picture.jpg"));
      setFile(null);
    } catch {
      useUi.getState().toast("The picture didn't upload. Try again.", "error");
    }
  };
  return (
    <>
      <Button type="button" size="sm" variant={variant} className={className} icon={<ImagePlus size={14} />} onClick={() => input.current?.click()}>
        {children}
      </Button>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => choose(e.target.files?.[0])} />
      {file && <ImageCropper file={file} shape={shape} title={title} onCancel={() => setFile(null)} onCrop={crop} />}
    </>
  );
}
