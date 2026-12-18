/**
 * Feature switches (architecture pattern 13). Every switch is listed here,
 * with what it changes, its defaults and its Issue. Code checks a switch only
 * through isOn(). Switches are off in live unless the owner turns them on, and can
 * be on in previews and on a developer's computer.
 *
 * Where per-owner switches are stored is decided later (Phase 1, with the
 * settings table). For now a switch depends only on where the app runs.
 */

/** Where the app is running: Vercel's VERCEL_ENV, or "development" locally. */
export type AppEnvironment = "production" | "preview" | "development";

export type Flag = {
  /** What turning it on changes, in plain words. */
  description: string;
  /** The GitHub Issue it belongs to. */
  issue: number;
  /** Value in previews and on a developer's computer. Live is always off. */
  previewDefault: boolean;
};

/** No switches right now. The first one, sampleLibrary, was removed in #5. */
export const flags = {} satisfies Record<string, Flag>;

export type FlagName = keyof typeof flags;

/** Turns VERCEL_ENV (or nothing, locally) into one of the three environments. */
export function appEnvironment(vercelEnv: string | undefined): AppEnvironment {
  if (vercelEnv === "production" || vercelEnv === "preview") return vercelEnv;
  return "development";
}

/** Whether a switch is on where the app is running. */
export function isOn(name: FlagName, env: AppEnvironment): boolean {
  return valueIn(flags[name], env);
}

/** A switch's value: always off in live, its preview default elsewhere. */
export function valueIn(flag: Flag, env: AppEnvironment): boolean {
  if (env === "production") return false;
  return flag.previewDefault;
}
