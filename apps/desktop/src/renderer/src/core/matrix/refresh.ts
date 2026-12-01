// Small indirection so non-matrix modules can ask the engine to re-render rooms.
let handler: (() => void) | null = null;

export function setRefreshHandler(fn: () => void): void {
  handler = fn;
}

export function markAllRooms(): void {
  handler?.();
}
