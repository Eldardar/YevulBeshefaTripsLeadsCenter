import { createElement } from "react";
import { cleanHtml } from "@/lib/site/sanitize";

// Renders admin-edited rich text. Always sanitized at render time as well as on save.
export function Html({ html, as = "div", className, style }: { html: string | null | undefined; as?: string; className?: string; style?: React.CSSProperties }) {
  return createElement(as, { className, style, dangerouslySetInnerHTML: { __html: cleanHtml(html) } });
}

// The WordPress editor wraps single lines in <p>; some theme slots (h1, h6…) expect that inner markup.
export const hasContent = (html: string | null | undefined) => !!html && html.replace(/<[^>]+>|&nbsp;|\s/g, "") !== "";

export function bgStyle(url: string | null | undefined): React.CSSProperties | undefined {
  return url ? { backgroundImage: `url("${encodeURI(url).replace(/"/g, "%22")}")` } : undefined;
}

export function shadeCss(selector: string, shade: { color: string; opacity: number }, deg = 360) {
  const hex = /^#[0-9a-f]{6}$/i.test(shade.color) ? shade.color : "#000000";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = Math.min(1, Math.max(0, Number(shade.opacity) || 0));
  return `body ${selector} {background: linear-gradient(${deg}deg,rgba(${r},${g},${b},${a}) 0%,rgba(0,0,0,0) 150%) !important;}`;
}
