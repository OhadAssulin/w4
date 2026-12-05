// The native WebTabs plugin (native/WebTabsPlugin.swift, native/android/.../WebTabsPlugin.java),
// registered once: Old Web's tabs and room layouts' website areas both use it.
import { registerPlugin } from "@capacitor/core";

/** Ids from here up are room layouts' website areas; below, Old Web's tabs. */
export const AREA_BASE = 1_000_000;

const plugin = registerPlugin<unknown>("WebTabs");
export const webTabs = <T>() => plugin as T;
