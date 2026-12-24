/**
 * The card illustrations, cut into the parts that move. At rest the parts stack
 * back into the design's flat picture; positions are px on that picture, so
 * they hold at any size it is drawn. How each part enters (`.reveal-*`) and
 * idles (`.float-*`, `.trade-*`…) is in `landing-motion.css`.
 */

export interface ArtLayer {
  /** File in `public/images/landing/art`, without the extension. */
  file: string;
  /** x, y, width, height on the canvas. */
  box: readonly [number, number, number, number];
  /** Entrance class, and its place in the run. */
  enter?: string;
  step?: number;
  /** Idle loop class, with any custom properties it reads. */
  idle?: string;
  vars?: Readonly<Record<`--${string}`, string>>;
}

export interface CardArt {
  /** Size of the flat picture the parts were cut from. */
  canvas: readonly [number, number];
  /** Width it is drawn at, in design px. */
  width: number;
  /** Bottom to top. */
  layers: readonly ArtLayer[];
}

/** Stand to stand on the Swap card, in widths of the box that carries it. */
const COIN_GAP = { "--gap": "176.84%" };

/** The phone frame draws Swap from the same parts, shifted. */
function shift(
  layers: readonly ArtLayer[],
  dx: number,
  dy: number,
): readonly ArtLayer[] {
  return layers.map((layer) => {
    const [x, y, w, h] = layer.box;
    return { ...layer, box: [x + dx, y + dy, w, h] };
  });
}

const SWAP_LAYERS: readonly ArtLayer[] = [
  { file: "swap-stands", box: [76, 670, 606, 266], enter: "reveal" },
  {
    file: "swap-shadow-naira",
    box: [144, 848, 136, 26],
    enter: "reveal-pop",
    step: 4,
    idle: "trade-shadow",
  },
  {
    file: "swap-shadow-btc",
    box: [480, 848, 136, 26],
    enter: "reveal-pop",
    step: 6,
    idle: "trade-shadow",
  },
  {
    file: "swap-arrow-over",
    box: [304, 654, 136, 42],
    enter: "reveal-wipe wipe-right",
    step: 10,
  },
  {
    file: "swap-arrow-under",
    box: [312, 816, 136, 42],
    enter: "reveal-wipe wipe-left",
    step: 14,
  },
  {
    file: "swap-btc",
    box: [452, 674, 190, 192],
    enter: "reveal-drop",
    step: 4,
    idle: "trade-btc",
    vars: COIN_GAP,
  },
  {
    file: "swap-naira",
    box: [116, 674, 190, 192],
    enter: "reveal-drop",
    step: 2,
    idle: "trade-naira",
    vars: COIN_GAP,
  },
];

/** An extra coin for the drop, starting above the open jar. */
function saveLayers(
  jar: ArtLayer,
  dx: number,
  dy: number,
): readonly ArtLayer[] {
  return [
    {
      file: "save-coin",
      box: [383 + dx, 520 + dy, 86, 90],
      idle: "save-coin",
      vars: { "--fall": "270%" },
    },
    jar,
    {
      file: "save-coin",
      box: [506 + dx, 814 + dy, 86, 90],
      enter: "reveal-drop",
      step: 5,
    },
    {
      file: "save-lid",
      box: [330 + dx, 590 + dy, 192, 52],
      enter: "reveal-drop",
      step: 3,
      idle: "save-lid",
    },
  ];
}

export const FEATURE_ART = {
  send: {
    desktop: {
      canvas: [1480, 916],
      width: 740,
      layers: [
        { file: "send-phone", box: [550, 380, 650, 516], enter: "reveal" },
        {
          file: "send-bank",
          box: [1196, 104, 204, 196],
          enter: "reveal-pop",
          step: 5,
          idle: "float-a",
        },
        {
          file: "send-user",
          box: [1276, 370, 174, 200],
          enter: "reveal-pop",
          step: 8,
          idle: "float-b",
        },
        {
          file: "send-wallet",
          box: [1248, 644, 198, 206],
          enter: "reveal-pop",
          step: 11,
          idle: "float-c",
        },
        {
          file: "send-arrow-bank",
          box: [1122, 274, 68, 122],
          enter: "reveal-wipe wipe-up",
          step: 4,
        },
        {
          file: "send-arrow-user",
          box: [1194, 440, 78, 38],
          enter: "reveal-wipe wipe-right",
          step: 7,
        },
        {
          file: "send-arrow-wallet",
          box: [1158, 578, 86, 116],
          enter: "reveal-wipe wipe-down",
          step: 10,
        },
      ],
    },
    mobile: {
      canvas: [724, 864],
      width: 362,
      layers: [
        { file: "send-m-phone", box: [142, 412, 542, 412], enter: "reveal" },
        {
          file: "send-m-bank",
          box: [106, 470, 120, 124],
          enter: "reveal-pop",
          step: 5,
          idle: "float-a",
        },
        {
          file: "send-m-user",
          box: [122, 728, 86, 112],
          enter: "reveal-pop",
          step: 8,
          idle: "float-b",
        },
        {
          file: "send-m-wallet",
          box: [576, 596, 114, 124],
          enter: "reveal-pop",
          step: 11,
          idle: "float-c",
        },
        {
          file: "send-m-arrow-bank",
          box: [226, 496, 74, 32],
          enter: "reveal-wipe wipe-left",
          step: 4,
        },
        {
          file: "send-m-arrow-user",
          box: [84, 648, 36, 78],
          enter: "reveal-wipe wipe-down",
          step: 7,
        },
        {
          file: "send-m-arrow-wallet",
          box: [506, 686, 70, 36],
          enter: "reveal-wipe wipe-right",
          step: 10,
        },
      ],
    },
  },
  receive: {
    desktop: {
      canvas: [932, 916],
      width: 466,
      layers: [
        {
          file: "receive-line",
          box: [716, 240, 152, 300],
          enter: "reveal-wipe wipe-down",
          step: 8,
        },
        { file: "receive-phone", box: [2, 376, 922, 540], enter: "reveal" },
        {
          file: "receive-note",
          box: [602, 204, 124, 96],
          enter: "reveal-pop",
          step: 6,
          idle: "float-b",
        },
        {
          file: "receive-coin",
          box: [770, 258, 104, 104],
          enter: "reveal-pop",
          step: 11,
          idle: "float-a",
        },
      ],
    },
    mobile: {
      canvas: [724, 864],
      width: 362,
      layers: [
        {
          file: "receive-line",
          box: [559.8, 239.1, 133.1, 262.7],
          enter: "reveal-wipe wipe-down",
          step: 8,
        },
        { file: "receive-m-phone", box: [14, 4, 686, 860], enter: "reveal" },
        {
          file: "receive-note",
          box: [460, 207.6, 108.6, 84.1],
          enter: "reveal-pop",
          step: 6,
          idle: "float-b",
        },
        {
          file: "receive-coin",
          box: [607.1, 254.8, 91.1, 91.1],
          enter: "reveal-pop",
          step: 11,
          idle: "float-a",
        },
      ],
    },
  },
  swap: {
    desktop: { canvas: [791, 944], width: 395.5, layers: SWAP_LAYERS },
    mobile: {
      canvas: [724, 864],
      width: 362,
      layers: shift(SWAP_LAYERS, -18, -90),
    },
  },
  save: {
    desktop: {
      canvas: [791, 944],
      width: 395.5,
      layers: saveLayers(
        { file: "save-jar", box: [0, 592, 791, 352], enter: "reveal" },
        0,
        0,
      ),
    },
    mobile: {
      canvas: [724, 864],
      width: 362,
      layers: saveLayers(
        { file: "save-m-jar", box: [0, 488, 724, 376], enter: "reveal" },
        -37,
        -104,
      ),
    },
  },
  spend: {
    desktop: {
      canvas: [791, 944],
      width: 395.5,
      layers: [
        { file: "spend-stage", box: [80, 608, 711, 336] },
        {
          file: "spend-card",
          box: [202, 594, 450, 268],
          enter: "reveal-deal card-sheen",
          step: 1,
          idle: "float-c",
        },
      ],
    },
    mobile: {
      canvas: [724, 864],
      width: 362,
      layers: [
        { file: "spend-m-stage", box: [0, 4, 724, 860] },
        {
          file: "spend-card",
          box: [116.3, 509.2, 428.4, 255.1],
          enter: "reveal-deal card-sheen",
          step: 1,
          idle: "float-c",
        },
      ],
    },
  },
} satisfies Record<string, Record<"desktop" | "mobile", CardArt>>;

const ACCESS_LAYERS: readonly ArtLayer[] = [
  { file: "access-stage", box: [0, 0, 553, 466] },
  {
    file: "access-code",
    box: [202, 0, 150, 118],
    enter: "reveal-pop",
    step: 7,
    idle: "float-a",
  },
  {
    file: "access-arrow-a",
    box: [392, 96, 112, 134],
    enter: "reveal-wipe wipe-down",
    step: 9,
  },
  {
    file: "access-apple",
    box: [394, 278, 118, 112],
    enter: "reveal-pop",
    step: 11,
    idle: "float-b",
  },
  {
    file: "access-arrow-b",
    box: [218, 398, 126, 34],
    enter: "reveal-wipe wipe-left",
    step: 13,
  },
  {
    file: "access-google",
    box: [32, 278, 116, 112],
    enter: "reveal-pop",
    step: 15,
    idle: "float-c",
  },
  {
    file: "access-arrow-c",
    box: [48, 112, 104, 112],
    enter: "reveal-wipe wipe-up",
    step: 17,
  },
  {
    file: "access-lock",
    box: [214, 148, 134, 176],
    enter: "reveal-drop",
    step: 1,
  },
  {
    file: "access-tick",
    box: [304, 254, 62, 62],
    enter: "reveal-pop",
    step: 20,
  },
];

const REVIEW_LAYERS: readonly ArtLayer[] = [
  { file: "review-stage", box: [0, 0, 628, 502] },
  {
    file: "review-glass",
    box: [414, 122, 196, 196],
    enter: "reveal-sweep",
    step: 3,
    idle: "float-b",
  },
  {
    file: "review-lens",
    box: [470, 174, 86, 94],
    enter: "reveal-sweep",
    step: 3,
    idle: "float-b",
  },
];

export const SECURITY_ART = {
  access: {
    desktop: { canvas: [553, 466], width: 276.5, layers: ACCESS_LAYERS },
    mobile: { canvas: [553, 466], width: 231, layers: ACCESS_LAYERS },
  },
  review: {
    desktop: { canvas: [628, 502], width: 314, layers: REVIEW_LAYERS },
    mobile: { canvas: [628, 502], width: 256, layers: REVIEW_LAYERS },
  },
  ndpc: {
    desktop: {
      canvas: [2452, 636],
      width: 1226,
      layers: [
        { file: "ndpc-stage", box: [0, 0, 2452, 636] },
        {
          file: "ndpc-seal",
          box: [286, 112, 260, 340],
          enter: "reveal-drop",
          step: 2,
          idle: "float-c",
        },
      ],
    },
  },
} satisfies Record<string, Partial<Record<"desktop" | "mobile", CardArt>>>;
