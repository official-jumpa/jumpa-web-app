/** A rectangle in CSS pixels or, once mapped, in video-frame pixels. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A video frame's intrinsic size: `videoWidth` × `videoHeight`. */
export interface FrameSize {
  width: number;
  height: number;
}

/**
 * The part of a video frame on screen under `target` when the video fills
 * `element` with `object-fit: cover`, in frame pixels and clipped to the frame.
 * Null until the video has a size, or when the target misses the picture.
 */
export function coverCrop(
  frame: FrameSize,
  element: Box,
  target: Box,
): Box | null {
  if (!frame.width || !frame.height || !element.width || !element.height) {
    return null;
  }

  // Cover scales the frame to fill the element, centred, overflowing one axis.
  const scale = Math.max(
    element.width / frame.width,
    element.height / frame.height,
  );
  const originX = element.left + (element.width - frame.width * scale) / 2;
  const originY = element.top + (element.height - frame.height * scale) / 2;

  const left = Math.max(0, Math.floor((target.left - originX) / scale));
  const top = Math.max(0, Math.floor((target.top - originY) / scale));
  const right = Math.min(
    frame.width,
    Math.ceil((target.left + target.width - originX) / scale),
  );
  const bottom = Math.min(
    frame.height,
    Math.ceil((target.top + target.height - originY) / scale),
  );

  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left, height: bottom - top };
}
