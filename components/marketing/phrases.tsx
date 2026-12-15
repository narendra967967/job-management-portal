// Headings that break between phrases, not in the middle of one. Write the text
// with "|" where a break may fall ("Walk in | having done it | once already").
// Each phrase is an inline-block, so the browser moves a whole phrase to the
// next line; a phrase wider than the screen still wraps inside itself instead
// of overflowing.

import { Fragment } from "react";

export function Phrases({ text }: { text: string }) {
  return (
    <>
      {text.split("|").map((p, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          <span className="inline-block">{p.trim()}</span>
        </Fragment>
      ))}
    </>
  );
}
