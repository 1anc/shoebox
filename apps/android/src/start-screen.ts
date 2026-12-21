import type { PhoneState } from "./phone";

/** Which start screen to show (spec 2.1 and 10). "library" opens the web app. */
export type StartView = "connect" | "connecting" | "offline" | "library";

export function startView(state: PhoneState, online: boolean): StartView {
  if (state.connecting) return "connecting";
  if (!state.connected) return "connect";
  return online ? "library" : "offline";
}

/** The line about saves still on the phone, or null when there are none. */
export function waitingLine(waiting: number, connected: boolean): string | null {
  if (waiting <= 0) return null;
  const saves = waiting === 1 ? "1 save is" : `${waiting} saves are`;
  return connected
    ? `${saves} kept on this phone and will upload when you're back online.`
    : `${saves} kept on this phone and will upload once the app is connected.`;
}

/**
 * Where the library opens: Shoebox's address, with the bookmark to show when
 * the owner tapped "Already saved" on the save sheet (the web app's `?open=`).
 */
export function libraryAddress(state: Pick<PhoneState, "site" | "open">): string {
  if (!state.open) return state.site;
  return `${state.site}/?open=${encodeURIComponent(state.open)}`;
}
