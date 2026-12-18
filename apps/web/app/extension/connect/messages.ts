/**
 * The messages between the connect page and the extension's helper on it.
 * The extension uses the same names (apps/extension).
 */
export const CONNECT_MESSAGE = "shoebox:connect";
export const CONNECTED_MESSAGE = "shoebox:connected";

export function isConnectedReply(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { type?: unknown }).type === CONNECTED_MESSAGE
  );
}
