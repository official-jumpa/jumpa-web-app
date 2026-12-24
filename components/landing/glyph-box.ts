export interface GlyphBox {
  /** Centre of the drawn ink. */
  x: number;
  top: number;
  bottom: number;
  width: number;
}

let pen: CanvasRenderingContext2D | null = null;

/**
 * Where one character's ink sits on screen. A DOM range only gives the line box,
 * so the glyph's own height and side bearings come from the font's metrics.
 */
export function glyphBox(el: HTMLElement, index: number): GlyphBox | null {
  pen ??= document.createElement("canvas").getContext("2d");
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = index;
  let node = walker.nextNode() as Text | null;
  while (node && left >= node.data.length) {
    left -= node.data.length;
    node = walker.nextNode() as Text | null;
  }
  if (!pen || !node?.parentElement) return null;

  const range = document.createRange();
  range.setStart(node, left);
  range.setEnd(node, left + 1);
  const box = range.getBoundingClientRect();
  const { fontWeight, fontSize, fontFamily } = getComputedStyle(
    node.parentElement,
  );
  pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
  const ink = pen.measureText(node.data[left]);
  const baseline = box.top + ink.fontBoundingBoxAscent;
  return {
    x: box.left + (ink.actualBoundingBoxRight - ink.actualBoundingBoxLeft) / 2,
    top: baseline - ink.actualBoundingBoxAscent,
    bottom: baseline,
    width: ink.actualBoundingBoxRight + ink.actualBoundingBoxLeft,
  };
}
