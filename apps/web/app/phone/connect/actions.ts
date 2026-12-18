"use server";

import { headers } from "next/headers";
import { connectLink, oneTimeToken } from "@/lib/phone/session";
import { createSupabase } from "@/lib/supabase/server";

/** The link that signs the Android app in as the person signed in here (spec 10). */
export async function connectPhone(): Promise<{ link: string } | { error: string }> {
  const supabase = await createSupabase();
  if (!supabase) return { error: "Connecting isn't set up on this copy of Shoebox yet." };
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) return { error: "Sign in to Shoebox first, then try again." };
  const token = await oneTimeToken(data.user.email);
  if (typeof token !== "string") return token;
  const head = await headers();
  const host = head.get("x-forwarded-host") ?? head.get("host") ?? "";
  const proto = head.get("x-forwarded-proto") ?? "https";
  return { link: connectLink(`${proto}://${host}`, token) };
}
