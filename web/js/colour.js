/**
 * Colour maths shared by the suggestion rules, the shopping rules and the photo tools.
 *
 * Colours are compared in CIE LCh because it matches how people see them:
 *   L  lightness, 0 (black) to 100 (white)
 *   C  strength, 0 (grey) upwards
 *   h  hue in degrees: about 30 is red, 90 yellow, 150 green, 270 blue
 */

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const channels = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

export const toHex = (rgb) =>
  "#" +
  rgb
    .map((v) =>
      Math.round(clamp(v, 0, 255))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

/** sRGB (0 to 255) to linear light (0 to 1). */
const toLinear = (value) => {
  const v = value / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

const labCurve = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

const known = new Map(); // the same few colours are asked for thousands of times

/** "#rrggbb" to { L, C, h }. */
export function lch(hex) {
  if (known.has(hex)) return known.get(hex);
  const [r, g, b] = channels(hex).map(toLinear);
  const x = labCurve((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = labCurve(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = labCurve((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  const a = 500 * (x - y);
  const bStar = 200 * (y - z);
  const hue = (Math.atan2(bStar, a) * 180) / Math.PI;
  const colour = { L: 116 * y - 16, C: Math.hypot(a, bStar), h: (hue + 360) % 360 };
  known.set(hex, colour);
  return colour;
}

/** Whether dark text or icons are easier to read than white ones on this colour. */
export function isPale(hex) {
  const [r, g, b] = channels(hex);
  return 0.3 * r + 0.59 * g + 0.11 * b > 130;
}

// Ten steps of skin from light to deep. The slider moves smoothly between them.
const SKIN = [
  [251, 229, 214],
  [244, 211, 188],
  [233, 190, 160],
  [218, 166, 130],
  [199, 141, 102],
  [173, 114, 77],
  [143, 88, 58],
  [112, 65, 43],
  [83, 48, 33],
  [57, 34, 26],
];

/** Skin colour at `tone` (0 light to 9 deep). A cool undertone leans pinker, a warm one more golden. */
export function skinAt(tone, undertone) {
  const step = clamp(Math.floor(tone), 0, 8);
  const between = clamp(tone, 0, 9) - step;
  const direction = { cool: 1, warm: -1 }[undertone] || 0;
  const strength = direction * (1 - tone / 14); // undertones show less on deeper skin
  const lean = [0, -2.5 * strength, 7.5 * strength];
  return toHex(SKIN[step].map((v, i) => v + (SKIN[step + 1][i] - v) * between + lean[i]));
}
