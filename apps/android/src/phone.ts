import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

/** What the phone side knows (android/.../ShoeboxPlugin.java). */
export type PhoneState = {
  connected: boolean;
  /** The Shoebox address this app talks to. */
  site: string;
  email: string;
  /** Saves kept on the phone that haven't reached Shoebox yet. */
  waiting: number;
  /** A connect link is being used right now. */
  connecting: boolean;
  /** Why connecting failed, in plain English, or "". */
  error: string;
  /** A bookmark to open once the library shows, from the save sheet's "Already saved" (spec 2.1), or "". */
  open?: string;
};

type ShoeboxPlugin = {
  getState(): Promise<PhoneState>;
  openConnectPage(): Promise<void>;
  addListener(
    event: "stateChange",
    listener: (state: PhoneState) => void,
  ): Promise<PluginListenerHandle>;
};

export const phone = registerPlugin<ShoeboxPlugin>("Shoebox");
