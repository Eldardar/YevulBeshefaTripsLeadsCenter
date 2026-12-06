import sanitizeHtml from "sanitize-html";

// Rich text from the website admin is cleaned on save and again on render, so a compromised
// or careless admin account can never inject scripts into the public site.
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "span", "a", "ul", "ol", "li",
    "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "img", "table", "thead", "tbody", "tr", "th", "td",
    "div", "small", "sup", "sub", "iframe",
  ],
  allowedAttributes: {
    "*": ["style", "class", "dir", "lang"],
    a: ["href", "target", "rel", "name"],
    img: ["src", "alt", "width", "height", "loading"],
    iframe: ["src", "width", "height", "allow", "allowfullscreen", "frameborder", "title"],
    td: ["colspan", "rowspan"],
    th: ["colspan", "rowspan"],
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesAppliedToAttributes: ["href", "src"],
  allowProtocolRelative: false,
  allowedIframeHostnames: ["www.youtube.com", "www.youtube-nocookie.com", "player.vimeo.com"],
  allowedStyles: {
    "*": {
      color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^[a-z]+$/i],
      "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^[a-z]+$/i],
      "text-align": [/^(left|right|center|justify)$/],
      "text-decoration": [/^[a-z\s-]+$/i],
      "font-weight": [/^(bold|normal|\d{3})$/],
      "font-size": [/^\d+(\.\d+)?(px|em|rem|%)$/],
    },
  },
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: attribs.target === "_blank" ? { ...attribs, rel: "noopener noreferrer" } : attribs,
    }),
  },
};

export function cleanHtml(html: string | null | undefined): string {
  if (!html) return "";
  return sanitizeHtml(html, OPTIONS);
}

// Plain text (for meta descriptions, card fallbacks)
export function textOf(html: string | null | undefined): string {
  if (!html) return "";
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, " ").trim();
}

// Sanitize every string inside a JSON value whose key looks like rich text, and every URL field
export function cleanDeep<T>(v: T): T {
  if (typeof v === "string") return cleanHtml(v) as T;
  if (Array.isArray(v)) return v.map(cleanDeep) as T;
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) out[k] = typeof val === "string" && !looksLikeHtml(val) ? safeText(k, val) : cleanDeep(val);
    return out as T;
  }
  return v;
}

const looksLikeHtml = (s: string) => /<[a-z][\s\S]*>/i.test(s);

// Non-HTML strings: URLs must be http(s), site-relative or mailto/tel; everything else is plain text
function safeText(key: string, s: string): string {
  if (/(image|url|video|icon|logo|background)$/i.test(key) || /Image$/.test(key)) return safeUrl(s);
  return s;
}

export function safeUrl(u: string | null | undefined): string {
  const s = (u ?? "").trim();
  if (!s) return "";
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  if (s.startsWith("#") || s.startsWith("?")) return s;
  try {
    const url = new URL(s);
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ? s : "";
  } catch {
    return "";
  }
}
