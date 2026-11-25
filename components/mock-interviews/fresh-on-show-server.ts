// Server-side helpers for <FreshOnShow>: the moment this page was read, which
// the browser compares with its clock to spot a copy shown again from history.
export { FreshOnShow } from "./fresh-on-show";

export function renderedAt(): number {
  return Date.now();
}
