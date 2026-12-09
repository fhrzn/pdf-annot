export const zoomPercentOptions = [50, 75, 100, 125, 150, 200, 300, 400];

const biggestZoomStepPerWheelEvent = 0.25;
const zoomPerWheelPixel = 0.01;

export function scaleToPercent(scale: number): number {
  return Math.round(scale * 100);
}

// A mouse wheel sends big steps and a trackpad pinch sends many small ones.
// The step is capped, so one notch of a mouse wheel does not jump the zoom
export function wheelScaleFactor(wheelDeltaY: number): number {
  const wantedStep = -wheelDeltaY * zoomPerWheelPixel;
  const step = Math.max(-biggestZoomStepPerWheelEvent, Math.min(biggestZoomStepPerWheelEvent, wantedStep));
  return Math.exp(step);
}

// Typing a page that does not exist goes to the nearest page that does
export function parsePageNumber(typedText: string, pageCount: number): number | undefined {
  const trimmedText = typedText.trim();
  if (!/^\d+$/.test(trimmedText)) {
    return undefined;
  }
  const typedNumber = Number(trimmedText);
  return Math.max(1, Math.min(pageCount, typedNumber));
}
