// Crop a picture to how W4 shows it: a circle (people) or a rounded square
// (agents). Drag to move, zoom with the slider, the wheel or +/−. Exports a
// 512×512 square image.
import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import { Modal } from "./Modal";

export type CropShape = "circle" | "rounded";

const STAGE = 340;
const FRAME = 260;
const MARGIN = (STAGE - FRAME) / 2;
const OUT = 512;
const MAX_ZOOM = 4;

interface View {
  zoom: number;
  x: number;
  y: number;
}

/** Pure: keeps the image covering the frame at this zoom. */
export function clampView(v: View, w: number, h: number): View {
  const scale = Math.max(FRAME / w, FRAME / h) * v.zoom;
  const minX = MARGIN + FRAME - w * scale;
  const minY = MARGIN + FRAME - h * scale;
  return { zoom: v.zoom, x: Math.min(MARGIN, Math.max(minX, v.x)), y: Math.min(MARGIN, Math.max(minY, v.y)) };
}

/** Pure: the source square (in image pixels) the frame shows. */
export function cropRect(v: View, w: number, h: number): { sx: number; sy: number; size: number } {
  const scale = Math.max(FRAME / w, FRAME / h) * v.zoom;
  return { sx: (MARGIN - v.x) / scale, sy: (MARGIN - v.y) / scale, size: FRAME / scale };
}

function centered(w: number, h: number): View {
  const scale = Math.max(FRAME / w, FRAME / h);
  return { zoom: 1, x: MARGIN + (FRAME - w * scale) / 2, y: MARGIN + (FRAME - h * scale) / 2 };
}

function useImage(file: Blob) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => setImg(el);
    el.src = u;
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return { img, url };
}

async function exportCrop(img: HTMLImageElement, v: View, type: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Can't crop here");
  const r = cropRect(v, img.naturalWidth, img.naturalHeight);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, r.sx, r.sy, r.size, r.size, 0, 0, OUT, OUT);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't crop"))), type, 0.92));
}

function ZoomBar({ zoom, onZoom }: { zoom: number; onZoom: (z: number) => void }) {
  return (
    <div className="mt-4 flex w-[300px] items-center gap-2.5">
      <button type="button" aria-label="Zoom out" onClick={() => onZoom(zoom / 1.15)} className="text-muted hover:text-ink">
        <Minus size={16} />
      </button>
      <input type="range" aria-label="Zoom" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => onZoom(Number(e.target.value))} className="h-1 flex-1 accent-[var(--w4-accent)]" />
      <button type="button" aria-label="Zoom in" onClick={() => onZoom(zoom * 1.15)} className="text-muted hover:text-ink">
        <Plus size={16} />
      </button>
    </div>
  );
}

/** Arrow keys move the picture, +/− zoom. */
function keyAction(e: React.KeyboardEvent, move: (dx: number, dy: number) => void, zoomBy: (k: number) => void): boolean {
  const step = e.shiftKey ? 20 : 6;
  const keys: Record<string, () => void> = {
    ArrowLeft: () => move(step, 0),
    ArrowRight: () => move(-step, 0),
    ArrowUp: () => move(0, step),
    ArrowDown: () => move(0, -step),
    "+": () => zoomBy(1.1),
    "=": () => zoomBy(1.1),
    "-": () => zoomBy(1 / 1.1),
  };
  const fn = keys[e.key];
  fn?.();
  return Boolean(fn);
}

interface Props {
  file: Blob;
  shape: CropShape;
  title?: string;
  onCancel: () => void;
  onCrop: (blob: Blob) => void | Promise<void>;
}

export function ImageCropper({ file, shape, title = "Crop the picture", onCancel, onCrop }: Props) {
  const { img, url } = useImage(file);
  const [view, setView] = useState<View>({ zoom: 1, x: MARGIN, y: MARGIN });
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const w = img?.naturalWidth ?? 1;
  const h = img?.naturalHeight ?? 1;
  useEffect(() => {
    if (img) setView(centered(img.naturalWidth, img.naturalHeight));
  }, [img]);

  /** Zoom around the frame's centre, so what you look at stays put. */
  const zoomTo = (zoom: number) =>
    setView((v) => {
      const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
      const k = z / v.zoom;
      const c = STAGE / 2;
      return clampView({ zoom: z, x: c - (c - v.x) * k, y: c - (c - v.y) * k }, w, h);
    });
  const move = (dx: number, dy: number) => setView((v) => clampView({ ...v, x: v.x + dx, y: v.y + dy }, w, h));
  const scale = Math.max(FRAME / w, FRAME / h) * view.zoom;
  const radius = shape === "circle" ? "9999px" : `${Math.round(FRAME * 0.22)}px`;

  const done = async () => {
    if (!img) return;
    setBusy(true);
    try {
      await onCrop(await exportCrop(img, view, file.type === "image/png" ? "image/png" : "image/jpeg"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={title}
      subtitle="Drag to move it, zoom to fit. It's shown just like this."
      onClose={onCancel}
      width={420}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" loading={busy} disabled={!img} onClick={() => void done()}>
            Use this picture
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center px-6 pt-2 pb-5">
        <div
          role="application"
          aria-label="Crop area: drag to move, plus and minus to zoom"
          tabIndex={0}
          className="relative cursor-grab touch-none overflow-hidden rounded-[12px] bg-stage outline-none select-none focus-visible:shadow-[var(--w4-focus)] active:cursor-grabbing"
          style={{ width: STAGE, height: STAGE }}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) setView((v) => clampView({ ...v, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }, w, h));
          }}
          onPointerUp={() => (drag.current = null)}
          onWheel={(e) => zoomTo(view.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
          onKeyDown={(e) => keyAction(e, move, (k) => zoomTo(view.zoom * k)) && e.preventDefault()}
        >
          {url && img && (
            <img
              src={url}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none"
              style={{ left: view.x, top: view.y, width: w * scale, height: h * scale }}
            />
          )}
          {/* Everything outside the frame is dimmed; the frame has the shape it's shown in. */}
          <div
            className="pointer-events-none absolute border-2 border-white/90"
            style={{ left: MARGIN, top: MARGIN, width: FRAME, height: FRAME, borderRadius: radius, boxShadow: "0 0 0 999px rgba(20, 16, 28, 0.55)" }}
          />
        </div>
        <ZoomBar zoom={view.zoom} onZoom={zoomTo} />
      </div>
    </Modal>
  );
}
