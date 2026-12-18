/**
 * Runs inside the headless browser, on the loaded page (page.evaluate), so it
 * must not use anything from outside this function. It turns the live page
 * into a script-free copy:
 *   - scripts, frames, plugins, <base> and refresh tags are removed
 *   - event handlers and javascript: links are removed
 *   - styles added by scripts are written out as plain <style> elements
 *   - open shadow roots (web components, such as Reddit's) are kept
 *   - every picture, stylesheet and font address becomes a token,
 *     "shoebox-res:N:", which the job swaps for the file itself (capture.ts)
 * The page is changed in place; it is thrown away afterwards.
 */
export type SerializedPage = {
  html: string;
  title: string;
  textLength: number;
  /** Token number → absolute address, in document order. */
  resources: string[];
  /** Tokens that stand for whole stylesheets (<link rel="stylesheet">). */
  stylesheets: number[];
};

export function serializePage(): SerializedPage {
  const resources: string[] = [];
  const stylesheets: number[] = [];
  const known = new Map<string, number>();

  const absolute = (value: string, base: string): string | null => {
    try {
      const url = new URL(value.trim(), base);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
    } catch {
      return null;
    }
  };
  const token = (url: string): string => {
    let n = known.get(url);
    if (n === undefined) {
      n = resources.length;
      resources.push(url);
      known.set(url, n);
    }
    return `shoebox-res:${n}:`;
  };
  /** Turns url(...) in CSS text into tokens, relative to `base`. */
  const cssUrls = (css: string, base: string): string =>
    css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, _q: string, value: string) => {
      if (value.startsWith("data:") || value.startsWith("#")) return whole;
      const url = absolute(value, base);
      return url ? `url("${token(url)}")` : "url()";
    });
  const rulesText = (sheet: CSSStyleSheet): string => {
    try {
      return Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n");
    } catch {
      return "";
    }
  };

  // Every root to clean: the document and each open shadow root inside it.
  const roots: (Document | ShadowRoot)[] = [document];
  const shadowRoots: ShadowRoot[] = [];
  for (let i = 0; i < roots.length; i++) {
    for (const el of Array.from(roots[i]!.querySelectorAll("*"))) {
      if (el.shadowRoot) {
        roots.push(el.shadowRoot);
        shadowRoots.push(el.shadowRoot);
      }
    }
  }

  const base = document.baseURI;
  const textLength = document.body ? document.body.innerText.trim().length : 0;

  // A big shared sheet adopted by many web components would otherwise be
  // copied into each of them; after the first time only small ones are.
  const adoptedSeen = new Set<CSSStyleSheet>();
  for (const root of roots) {
    // Styles that scripts added through the CSS object model, not as text.
    const adopted = Array.from(root.adoptedStyleSheets ?? [])
      .filter((sheet) => {
        const repeat = adoptedSeen.has(sheet);
        adoptedSeen.add(sheet);
        return !repeat || sheet.cssRules.length < 50;
      })
      .map(rulesText)
      .join("\n");
    if (adopted) {
      const style = document.createElement("style");
      style.textContent = adopted;
      if (root instanceof Document) root.head?.append(style);
      else root.prepend(style);
    }

    for (const el of Array.from(root.querySelectorAll("style"))) {
      const fromRules = el.sheet ? rulesText(el.sheet) : "";
      const text = (el.textContent ?? "").trim() ? (el.textContent ?? "") : fromRules;
      el.textContent = cssUrls(text, base);
    }

    for (const link of Array.from(root.querySelectorAll("link"))) {
      const rel = (link.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
      const href = absolute(link.getAttribute("href") ?? "", base);
      if (rel.includes("stylesheet") && href && !link.disabled) {
        const style = document.createElement("style");
        const media = link.getAttribute("media");
        if (media) style.setAttribute("media", media);
        const t = token(href);
        stylesheets.push(Number(t.split(":")[1]));
        style.textContent = `/*${t}*/`;
        link.replaceWith(style);
      } else {
        link.remove();
      }
    }

    for (const frame of Array.from(root.querySelectorAll("iframe, frame, object, embed"))) {
      const src = absolute(frame.getAttribute("src") ?? frame.getAttribute("data") ?? "", base);
      if (src && frame.tagName === "IFRAME") {
        const a = document.createElement("a");
        a.href = src;
        a.textContent = `Embedded content: ${src}`;
        frame.replaceWith(a);
      } else {
        frame.remove();
      }
    }
    root
      .querySelectorAll("script, noscript, base, meta[http-equiv], meta[charset], frameset, portal")
      .forEach((el) => el.remove());

    for (const img of Array.from(root.querySelectorAll("img"))) {
      const src = img.currentSrc || img.getAttribute("src") || "";
      const url = src.startsWith("data:") ? null : absolute(src, base);
      if (url) img.setAttribute("src", token(url));
      img.removeAttribute("srcset");
      img.removeAttribute("sizes");
      img.removeAttribute("loading");
    }
    root.querySelectorAll("picture source, video source, audio source, track").forEach((el) => {
      el.remove();
    });
    for (const media of Array.from(root.querySelectorAll("video, audio"))) {
      media.removeAttribute("src");
      media.removeAttribute("autoplay");
      const poster = absolute(media.getAttribute("poster") ?? "", base);
      if (poster) media.setAttribute("poster", token(poster));
    }

    for (const el of Array.from(root.querySelectorAll("*"))) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const value = attr.value.trim().toLowerCase();
        if (
          name.startsWith("on") ||
          value.startsWith("javascript:") ||
          value.startsWith("vbscript:")
        ) {
          el.removeAttribute(attr.name);
        } else if (name === "style" && attr.value.includes("url(")) {
          el.setAttribute("style", cssUrls(attr.value, base));
        }
      }
      if (el instanceof HTMLAnchorElement && el.getAttribute("href")) {
        const href = absolute(el.getAttribute("href") ?? "", base);
        if (href) {
          el.setAttribute("href", href);
          el.setAttribute("target", "_blank");
          el.setAttribute("rel", "noopener noreferrer");
        } else if (!(el.getAttribute("href") ?? "").startsWith("#")) {
          el.removeAttribute("href");
        }
      }
      if (el instanceof HTMLFormElement) el.removeAttribute("action");
      if (el instanceof HTMLInputElement && el.type === "password") el.value = "";
    }
  }

  // getHTML gives what is inside <html>, with the shadow roots as templates.
  const top = document.documentElement;
  const attrs = Array.from(
    top.attributes,
    (a) => ` ${a.name}="${a.value.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`,
  ).join("");
  const html = `<!DOCTYPE html>\n<html${attrs}>${top.getHTML({ shadowRoots })}</html>`;
  return { html, title: document.title, textLength, resources, stylesheets };
}
