import { connection } from "next/server";
import { ReviewList } from "@/app/review/review-list";
import { loadIconReview, loadReview } from "@/app/review/load";

/** Review (spec 4.4): AI suggestions wait here until the owner approves or skips them. */
export default async function Review() {
  // Always fresh: suggestions arrive in the background.
  await connection();
  const [items, icons] = await Promise.all([loadReview(), loadIconReview()]);
  return <ReviewList items={items} icons={icons} />;
}
