/**
 * Can a site be shown inside the web app's Page tab (an iframe)?
 * A site says no with the X-Frame-Options header or a Content-Security-Policy frame-ancestors rule.
 */
export function frameVerdict(headers) {
  const get = (n) => (typeof headers.get === "function" ? headers.get(n) : headers[n]) || "";
  const xfo = get("x-frame-options").trim().toLowerCase();
  const csp = get("content-security-policy");
  const fa = /frame-ancestors([^;]*)/i.exec(csp);
  if (fa) {
    const sources = fa[1].trim().split(/\s+/).filter(Boolean);
    // Only a wildcard lets an unrelated site (our app) frame the page.
    if (sources.includes("*")) return { allowed: true, why: "frame-ancestors *" };
    return { allowed: false, why: `frame-ancestors ${sources.join(" ") || "'none'"}` };
  }
  if (xfo === "deny" || xfo === "sameorigin")
    return { allowed: false, why: `X-Frame-Options ${xfo}` };
  return {
    allowed: true,
    why: xfo ? `X-Frame-Options ${xfo} (ignored by browsers)` : "no blocking header",
  };
}

export function postTitleCheck(snapshotText, title) {
  if (!title) return false;
  const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
  return norm(snapshotText).includes(norm(title).slice(0, 60));
}
