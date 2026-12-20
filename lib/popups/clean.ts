// What HTML a popup may hold (docs/popups/plan.md, decision 1: no JavaScript).
// Allow-lists, as for guides (lib/guide-html.ts). The editor runs it too, so its
// preview shows what will really be kept; the server's run is the one that counts.

import sanitizeHtml from "sanitize-html";

const external = (href: string) => /^https?:\/\//i.test(href);

const COMMON: sanitizeHtml.IOptions = {
  allowedSchemes: ["https", "http", "mailto", "tel"],
  allowedSchemesByTag: { img: ["https"] },
  allowProtocolRelative: false, // no "//evil.com"
  // Their text goes with them, not just the tags.
  nonTextTags: ["script", "style", "textarea", "option", "noscript", "title"],
};

const BODY: sanitizeHtml.IOptions = {
  ...COMMON,
  allowedTags: ["h2", "h3", "h4", "p", "br", "hr", "div", "span", "strong", "b", "em", "i", "u", "s", "mark", "small", "sub", "sup", "blockquote", "code", "ul", "ol", "li", "a", "img"],
  allowedAttributes: { a: ["href", "title", "target", "rel"], img: ["src", "alt", "title", "width", "height"], ol: ["start"] },
  transformTags: {
    a: (tagName, { target: _t, rel: _r, ...rest }) => {
      void _t;
      void _r;
      return { tagName, attribs: external(rest.href ?? "") ? { ...rest, target: "_blank", rel: "noopener noreferrer" } : rest };
    },
  },
};

/** The text written in the editor. */
export const cleanBody = (html: string) => sanitizeHtml(html, BODY).trim();

const SHAPES = ["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "linearGradient", "radialGradient", "stop"];
const SHAPE_ATTRIBUTES = ["viewBox", "xmlns", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "opacity", "transform", "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "x2", "y1", "y2", "points", "offset", "stop-color", "stop-opacity", "gradientUnits"];

const OWN: sanitizeHtml.IOptions = {
  ...COMMON,
  // <style> is fine here: the popup's frame keeps it away from the rest of the page.
  allowVulnerableTags: true,
  nonTextTags: ["script", "textarea", "option", "noscript", "title"],
  parser: { lowerCaseTags: false, lowerCaseAttributeNames: false },
  parseStyleAttributes: false,
  allowedTags: [
    ...(BODY.allowedTags as string[]),
    ...["style", "h1", "h5", "h6", "section", "article", "header", "footer", "main", "nav", "aside", "figure", "figcaption", "picture", "dl", "dt", "dd", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "del", "ins", "kbd", "center", "font"],
    ...SHAPES,
  ],
  allowedAttributes: {
    "*": ["class", "id", "style", "title", "role", "dir", "lang", "aria-*", "width", "height", "align", "valign", "bgcolor", "color", ...SHAPE_ATTRIBUTES],
    a: ["href", "target", "rel"],
    img: ["src", "alt"],
    th: ["colspan", "rowspan", "scope"],
    td: ["colspan", "rowspan"],
    ol: ["start", "type"],
    font: ["size", "face"],
  },
  transformTags: {
    a: (tagName, { target: _t, rel: _r, ...rest }) => {
      void _t;
      void _r;
      const href = rest.href ?? "";
      return { tagName, attribs: external(href) ? { ...rest, target: "_blank", rel: "noopener noreferrer" } : { ...rest, target: "_top" } };
    },
  },
};

/** A pasted design. It still goes into a closed frame; this is the first of two locks. */
export const cleanOwn = (html: string) => sanitizeHtml(html, OWN).trim();

/**
 * CSS that can't leave its <style> tag. Cutting "</style>" out isn't enough: what's
 * left around the cut can spell it again. So after dropping the tags someone pasted
 * along, every "<" is written as its CSS escape, which means the same and can't
 * end anything. (@import is refused by the frame's own policy.)
 */
export const cleanCss = (css: string) => css.replace(/<\/?style[^>]*>/gi, "").replace(/</g, "\\3c ").trim();

/** Whether someone pasted code that won't run here, so the editor can say so. */
export const hasScript = (html: string) => /<script\b|<[^>]*\son[a-z]+\s*=|(?:href|src)\s*=\s*["']?\s*javascript:/i.test(html);
