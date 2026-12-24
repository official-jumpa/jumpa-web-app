/**
 * Tells the `.scene` under the mouse where the pointer is, as `--px` and `--py`
 * from -1 to 1, so its `.depth` parts can lean towards it. Touch has no hover
 * and never triggers it.
 */
export function leanToPointer(doc: Document): () => void {
  const view = doc.defaultView;
  if (!view?.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    return () => {};
  }
  let scene: HTMLElement | null = null;
  let frame = 0;

  const lean = (el: HTMLElement, x: number, y: number) => {
    el.style.setProperty("--px", x.toFixed(3));
    el.style.setProperty("--py", y.toFixed(3));
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || frame) return;
    frame = view.requestAnimationFrame(() => {
      frame = 0;
      const over = (event.target as Element | null)?.closest<HTMLElement>(
        ".scene",
      );
      if (scene && scene !== over) lean(scene, 0, 0);
      scene = over ?? null;
      if (!scene) return;
      const box = scene.getBoundingClientRect();
      lean(
        scene,
        ((event.clientX - box.left) / box.width) * 2 - 1,
        ((event.clientY - box.top) / box.height) * 2 - 1,
      );
    });
  };

  doc.addEventListener("pointermove", onMove, { passive: true });
  return () => {
    doc.removeEventListener("pointermove", onMove);
    view.cancelAnimationFrame(frame);
  };
}
