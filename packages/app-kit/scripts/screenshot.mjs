// Screenshots showcase/*.html with Electron offscreen rendering (light, mobile, optional dark).
//   <electron> packages/app-kit/scripts/screenshot.mjs [name ...] [--dark]
import { app, BrowserWindow, nativeTheme } from "electron";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "../showcase");
const only = process.argv.slice(2).filter((a) => !a.startsWith("-") && !a.endsWith(".mjs"));
const files = readdirSync(dir).filter((f) => f.endsWith(".html") && (!only.length || only.includes(f.replace(".html", ""))));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function load(win, file) {
  for (let i = 0; ; i++) {
    try { return await win.loadFile(join(dir, file)); } catch (e) { if (i >= 3) throw e; await sleep(300); }
  }
}

async function capture(file, width, suffix, theme = "light") {
  nativeTheme.themeSource = theme;
  const win = new BrowserWindow({ show: false, width, height: 1000, webPreferences: { offscreen: true } });
  await load(win, file);
  await win.webContents.executeJavaScript("document.fonts.ready.then(() => true)");
  await sleep(400);
  const height = await win.webContents.executeJavaScript("Math.ceil(document.documentElement.getBoundingClientRect().height)");
  win.setContentSize(width, Math.min(height, 6000));
  await sleep(500);
  const image = await win.webContents.capturePage();
  const out = join(dir, file.replace(".html", `${suffix}.png`));
  writeFileSync(out, image.toPNG());
  console.log(`${out} ${width}x${height}`);
  win.destroy();
}

/** Interaction scripts run inside the app frame when loaded through host.html (--interact). */
const INTERACTIONS = {
  shortlist: [
    "document.querySelectorAll('.option-actions .btn')[2].click()",
    "document.querySelectorAll('.option-foot .link')[1].click()",
    "document.querySelectorAll('.chip')[0].click()",
  ],
  poll: ["document.querySelectorAll('.option-foot .chip')[2].click()"],
  briefing: ["document.querySelectorAll('#prefs .chip')[0].click()"],
  "shortlist-compare": ["document.querySelectorAll('.tab')[1].click()"],
};

async function interact(name, steps, suffix) {
  const html = readFileSync(join(dir, `${name}.html`), "utf8");
  const boot = JSON.parse(html.match(/window\.__W4_BOOT__=(.*?);<\/script>/)[1]);
  nativeTheme.themeSource = "light";
  const win = new BrowserWindow({ show: false, width: 680, height: 1000, webPreferences: { offscreen: true } });
  await win.loadFile(join(import.meta.dirname, "host.html"));
  await win.webContents.executeJavaScript(`loadApp(${JSON.stringify(html)}, ${JSON.stringify(boot.state)}, ${JSON.stringify(boot.me)}, ${JSON.stringify(boot.participants)})`);
  await sleep(1200);
  const frame = win.webContents.mainFrame.frames[0];
  for (const step of steps) { await frame.executeJavaScript(step); await sleep(300); }
  const calls = await win.webContents.executeJavaScript("JSON.stringify(window.calls)");
  const height = await win.webContents.executeJavaScript("document.body.scrollHeight");
  win.setContentSize(680, Math.min(height, 6000));
  await sleep(500);
  const out = join(dir, `${name}${suffix}.png`);
  writeFileSync(out, (await win.webContents.capturePage()).toPNG());
  console.log(`${out} 680x${height} calls=${calls}`);
  win.destroy();
}

app.disableHardwareAcceleration();
app.on("window-all-closed", () => {});
app.whenReady().then(async () => {
  if (process.argv.includes("--interact")) {
    for (const f of files) {
      const name = f.replace(".html", "");
      await interact(name, INTERACTIONS[name] ?? [], "-live");
      if (INTERACTIONS[`${name}-compare`]) await interact(name, INTERACTIONS[`${name}-compare`], "-compare");
    }
    app.quit();
    return;
  }
  for (const f of files) {
    await capture(f, 680, "");
    await capture(f, 390, "-mobile");
    if (process.argv.includes("--dark")) await capture(f, 680, "-dark", "dark");
  }
  app.quit();
});
