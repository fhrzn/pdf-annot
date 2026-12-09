export type RgbColor = [number, number, number];

// Light colors on purpose: a highlight is drawn over the text, and a dark color would hide it
export const highlightColors: Record<string, RgbColor> = {
  yellow: [1, 0.9, 0.3],
  green: [0.55, 0.9, 0.5],
  blue: [0.4, 0.7, 1],
  pink: [1, 0.6, 0.8],
  orange: [1, 0.7, 0.35],
};

export const highlightColorNames = Object.keys(highlightColors);

export function defaultColorNameForAuthor(author: string): string {
  return author === "claude" ? "blue" : "yellow";
}

export function parseColor(text: string): RgbColor {
  const lowerCaseText = text.toLowerCase();
  if (Object.hasOwn(highlightColors, lowerCaseText)) {
    return highlightColors[lowerCaseText];
  }

  const hexMatch = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text);
  if (hexMatch === null) {
    throw new Error(`unknown color "${text}", use ${highlightColorNames.join(", ")} or #rrggbb`);
  }
  return [parseInt(hexMatch[1], 16) / 255, parseInt(hexMatch[2], 16) / 255, parseInt(hexMatch[3], 16) / 255];
}

export function colorToHex(color: number[]): string {
  if (color.length !== 3) {
    return "";
  }
  const hexParts = color.map((value) => Math.round(value * 255).toString(16).padStart(2, "0"));
  return `#${hexParts.join("")}`;
}

// A PDF stores colors as 32-bit numbers, so a color read back from a file is compared in its 32-bit form
export function colorNameForHex(hex: string): string | undefined {
  return highlightColorNames.find((colorName) => colorToHex(highlightColors[colorName].map(Math.fround)) === hex);
}
