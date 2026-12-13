// Where imported things go: logins into the vault, cookies into the W4
// profile's website session (so you're signed in there), the bookmarks bar's
// sites pinned (they sync, 100 at most), every bookmark and visit into ⌘T.
import { importBookmarks } from "../oldweb/bookmarks";
import { importVisits } from "../oldweb/history";
import type { TabManager } from "../oldweb/tabs";
import { webSession } from "../oldweb/web-pages";
import { currentVault } from "../passwords/vault";
import type { ImportSinks } from "./types";
import { brandName } from "../brand";

/** Pinned sites sync as account data "w4.sites", which holds 100. */
const PINNED_MAX = 100;

export function importSinks(tabs: TabManager): ImportSinks {
  return {
    async logins(target, logins, never, source) {
      const store = await currentVault();
      if (!store) throw new Error(`${brandName()} Passwords isn't available (sign in first)`);
      return store.importLogins(target, logins, never, source);
    },
    async cookies(target, cookies) {
      const session = webSession(target);
      let imported = 0;
      let skipped = 0;
      for (const c of cookies) {
        try {
          await session.cookies.set(c);
          imported++;
        } catch {
          skipped++;
        }
      }
      await session.cookies.flushStore();
      return { imported, skipped };
    },
    bookmarks(target, list) {
      let pinned = 0;
      for (const b of list.filter((x) => x.onBar)) {
        if (tabs.pinnedCount() >= PINNED_MAX) break;
        if (tabs.addPinned(b.url, b.title, target)) pinned++;
      }
      return { pinned, indexed: importBookmarks(list) };
    },
    history(visits) {
      return { imported: importVisits(visits) };
    },
  };
}
