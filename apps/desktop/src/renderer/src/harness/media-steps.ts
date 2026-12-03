// Harness steps for photos, videos, files and voice messages.
//   sample-media           makes a photo, a 2 s video and a PDF and puts them in the composer's file input
//   media-counts           how many photos / videos / files / voice messages the open conversation shows
//   notified:<n>           waits until W4 has sent at least n notifications, returns the last one
//   notify-prefs:<json>    changes Settings → Notifications (e.g. {"agents":false})
//   notify-reset           forgets the notifications sent so far
//   quiet:<ms>             waits, then says how many notifications were sent
import { sentNotifications } from "@/core/matrix/notify";
import { usePreferences, type NotifyPrefs } from "@/core/preferences";
import { waitUntil } from "./dom";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function paint(g: CanvasRenderingContext2D, t: number): void {
  const grad = g.createLinearGradient(0, 0, 1200, 800);
  grad.addColorStop(0, "#ff9a6b");
  grad.addColorStop(0.55, "#d9467a");
  grad.addColorStop(1, "#3a1f6b");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1200, 800);
  g.fillStyle = "#ffe8b0";
  g.beginPath();
  g.arc(600 + Math.sin(t) * 220, 520 - t * 40, 150, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#23123f";
  g.fillRect(0, 610, 1200, 190);
}

async function sampleFiles(): Promise<File[]> {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 800;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  paint(g, 0);
  const jpeg = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  const photo = new File([jpeg ?? new Blob()], "sunset.jpg", { type: "image/jpeg" });
  const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: "video/webm" });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.start(200);
  const t0 = performance.now();
  while ((performance.now() - t0) / 1000 < 2.2) {
    paint(g, (performance.now() - t0) / 1000);
    await sleep(33);
  }
  await new Promise<void>((done) => {
    rec.onstop = () => done();
    rec.stop();
  });
  const video = new File(chunks, "sunset-timelapse.webm", { type: "video/webm" });
  const pdf = new File(["%PDF-1.4\n% W4 media test\n"], "Trip plan.pdf", { type: "application/pdf" });
  return [photo, video, pdf];
}

export async function mediaStep(verb: string, arg = ""): Promise<string | null> {
  switch (verb) {
    case "notified": {
      const n = Number(arg) || 1;
      const ok = await waitUntil(() => sentNotifications.length >= n, 90_000);
      return ok ? `ok ${sentNotifications.length}: ${JSON.stringify(sentNotifications.at(-1))}` : `only ${sentNotifications.length} notifications`;
    }
    case "notify-reset":
      sentNotifications.length = 0;
      return "ok";
    case "quiet":
      await sleep(Number(arg) || 5000);
      return `sent ${sentNotifications.length}`;
    case "notify-prefs":
      usePreferences.getState().setNotify(JSON.parse(arg) as Partial<NotifyPrefs>);
      return "ok";
    case "sample-media": {
      const input = document.querySelector<HTMLInputElement>("input[type=file]");
      if (!input) return "no file input";
      const files = await sampleFiles();
      const dt = new DataTransfer();
      files.forEach((f) => dt.items.add(f));
      input.files = dt.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return `staged ${files.map((f) => `${f.name} (${f.size} B)`).join(", ")}`;
    }
    case "media-counts": {
      const n = (sel: string) => document.querySelectorAll(`[data-event] ${sel}`).length;
      return JSON.stringify({
        photos: n("button[aria-label^='Open'] img"),
        videos: n("button[aria-label^='Play sunset'], video"),
        files: n("button[aria-label^='Download']"),
        voice: n("button[aria-label='Play voice message'], button[aria-label='Pause']"),
      });
    }
    default:
      return null;
  }
}
