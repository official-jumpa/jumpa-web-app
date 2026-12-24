import { Fragment } from "react";
import { revealStep } from "@/components/landing/reveal";

/**
 * Splits a section heading into words that rise into place one after another
 * once its `.reveal-words` parent is revealed. Whole words in normal flow, so
 * the line breaks where it always did and a screen reader still reads a sentence.
 */
export function HeadlineWords({
  text,
  start = 0,
}: {
  text: string;
  /** Where this run begins, when a heading is split across elements. */
  start?: number;
}) {
  let next = start;
  return text
    .trim()
    .split(/\s+/)
    .map((word) => {
      const at = next++;
      return (
        <Fragment key={`${at}-${word}`}>
          {at > start && " "}
          <span style={revealStep(at)} className="word inline-block">
            {word}
          </span>
        </Fragment>
      );
    });
}
