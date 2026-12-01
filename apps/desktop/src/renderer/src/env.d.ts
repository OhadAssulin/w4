import type { W4Bridge } from "../../shared/ipc";

declare global {
  interface Window {
    w4: W4Bridge;
    __w4harness?: { ready(): boolean; run(step: string): Promise<string> };
  }
}
export {};
