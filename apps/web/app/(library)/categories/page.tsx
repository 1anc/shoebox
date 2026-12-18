import type { Metadata } from "next";
import { connection } from "next/server";
import { CategoriesPage } from "@/app/library/categories-page";
import { loadCategoryLastUsed } from "@/app/library/load";

export const metadata: Metadata = { title: "Categories · Shoebox" };

/** The Categories page (spec 4.1). The categories themselves come from the frame. */
export default async function Categories() {
  // Always built per visit, never once at build time: the categories are
  // The owner's own, and the browser tests' made-up ones only exist at run time.
  await connection();
  return <CategoriesPage lastUsed={await loadCategoryLastUsed()} />;
}
