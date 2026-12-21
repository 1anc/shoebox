import { keepRedditCapture } from "@/lib/reddit/keep-capture";

/** A Reddit post and its comments, read by the phone's hidden browser (spec 3, route 2). */
export async function POST(request: Request) {
  return keepRedditCapture(request, "phone");
}
