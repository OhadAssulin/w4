// Names and pictures you gave people and agents (w4.contacts account data).
import type { Contacts } from "@w4/events";
import { create } from "zustand";

interface ContactsState {
  overrides: Contacts;
  set: (overrides: Contacts) => void;
}

export const useContacts = create<ContactsState>((set) => ({
  overrides: {},
  set: (overrides) => set({ overrides }),
}));
