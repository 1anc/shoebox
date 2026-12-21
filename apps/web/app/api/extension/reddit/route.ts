import { keepRedditCapture } from "@/lib/reddit/keep-capture";

/** A Reddit post and its comments, read by the extension from the open tab (spec 3, route 1). */
export async function POST(request: Request) {
  return keepRedditCapture(request, "extension");
}
