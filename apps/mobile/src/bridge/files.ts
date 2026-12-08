// Saving a file on a phone: a web view has no downloads, so W4 writes it to the
// app's cache and opens the system share sheet (Save to Files, Downloads, AirDrop,
// another app). Used for attachments and the recovery key.
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

function base64(data: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the file"));
    reader.readAsDataURL(data);
  });
}

/** A name the file system takes (no slashes, colons or control characters), keeping the extension. */
const safeName = (name: string) =>
  [...name].map((c) => (c.charCodeAt(0) < 32 || "/\\:".includes(c) ? "_" : c)).join("").slice(-120) || "file";

export async function saveFile({ name, data }: { name: string; data: Blob }): Promise<boolean> {
  const { uri } = await Filesystem.writeFile({ path: `shared/${safeName(name)}`, data: await base64(data), directory: Directory.Cache, recursive: true });
  try {
    await Share.share({ title: name, files: [uri] });
    return true;
  } catch {
    // Closed without choosing anything.
    return false;
  }
}
