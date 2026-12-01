// Tiny durable JSON file store with debounced, atomic writes.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export class JsonFile<T extends object> {
  private data: T;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly path: string,
    defaults: T,
    private readonly debounceMs = 250,
  ) {
    this.data = defaults;
    try {
      this.data = { ...defaults, ...(JSON.parse(readFileSync(path, "utf8")) as T) };
    } catch {
      // first run or unreadable: start from defaults
    }
  }

  get value(): T {
    return this.data;
  }

  update(mutate: (draft: T) => void): void {
    mutate(this.data);
    this.schedule();
  }

  private schedule(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), this.debounceMs);
    this.timer.unref?.();
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
    renameSync(tmp, this.path);
  }
}
