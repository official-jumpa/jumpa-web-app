import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { coverCrop } from "./camera-crop";

const screen = { left: 0, top: 0, width: 393, height: 852 };
// The viewfinder: 232 × 232, centred across, 200px down.
const box = { left: 80.5, top: 200, width: 232, height: 232 };

describe("coverCrop", () => {
  test("maps straight through when the frame already has the element's shape", () => {
    assert.deepEqual(
      coverCrop({ width: 786, height: 1704 }, screen, {
        left: 100,
        top: 200,
        width: 50,
        height: 60,
      }),
      { left: 200, top: 400, width: 100, height: 120 },
    );
  });

  test("a portrait phone feed overflowing sideways keeps the box centred", () => {
    // 1080 × 1920 scaled to 852 tall is 479 wide, so 43px hangs off each side.
    const crop = coverCrop({ width: 1080, height: 1920 }, screen, box);
    assert.ok(crop);
    assert.equal(Math.round(crop.left + crop.width / 2), 540);
    assert.equal(crop.top, Math.floor(200 / (852 / 1920)));
    assert.equal(crop.width, crop.height);
    assert.ok(Math.abs(crop.width - 232 / (852 / 1920)) <= 2);
  });

  test("a landscape webcam feed is cut down to the middle", () => {
    const crop = coverCrop({ width: 1280, height: 720 }, screen, box);
    assert.ok(crop);
    assert.equal(Math.round(crop.left + crop.width / 2), 640);
    assert.ok(
      crop.width < 1280 / 4,
      "only the boxed part is read, not the whole feed",
    );
  });

  test("an element offset on the page is accounted for", () => {
    const shifted = { ...screen, left: 40, top: 30 };
    const moved = { ...box, left: box.left + 40, top: box.top + 30 };
    assert.deepEqual(
      coverCrop({ width: 1080, height: 1920 }, shifted, moved),
      coverCrop({ width: 1080, height: 1920 }, screen, box),
    );
  });

  test("a box hanging off the picture is clipped to the frame", () => {
    assert.deepEqual(
      coverCrop({ width: 786, height: 1704 }, screen, {
        left: -20,
        top: 800,
        width: 100,
        height: 100,
      }),
      { left: 0, top: 1600, width: 160, height: 104 },
    );
  });

  test("nothing to read before the video has a size, or off the picture", () => {
    assert.equal(coverCrop({ width: 0, height: 0 }, screen, box), null);
    assert.equal(
      coverCrop({ width: 786, height: 1704 }, screen, {
        left: 500,
        top: 0,
        width: 50,
        height: 50,
      }),
      null,
    );
  });
});
