import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { appEnvironment } from "@shoebox/core/flags";
import { Button } from "@shoebox/ui/components/button";
import { createSupabase } from "@/lib/supabase/server";
import { ImportFlow, type PastImport } from "./import-flow";

export const metadata: Metadata = { title: "Import from Raindrop · Shoebox" };

/**
 * Import from Raindrop (spec 8.0 and 8.1): choose the file, see the dry run,
 * import, then the count check, the spot-check and Undo.
 */
export default async function ImportPage() {
  const supabase = await createSupabase();
  const past = supabase
    ? ((
        await supabase
          .from("imports")
          .select("id, file_name, status, result, created_at")
          .order("created_at", { ascending: false })
          .limit(10)
      ).data ?? [])
    : [];
  const env = appEnvironment(process.env.VERCEL_ENV);
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-space-6 px-gutter py-space-6">
      <header className="flex items-center gap-space-2">
        <Button asChild variant="ghost" size="icon" aria-label="Back to the library">
          <Link href="/">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="type-page">Import from Raindrop</h1>
      </header>
      <ImportFlow past={past as PastImport[]} where={env === "production" ? "live" : "test"} />
    </main>
  );
}
