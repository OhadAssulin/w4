import { AppCallRegistry } from "../app-calls";

/** One registry for the whole app: results can arrive in any room at any time. */
export const appCalls = new AppCallRegistry(30_000);
