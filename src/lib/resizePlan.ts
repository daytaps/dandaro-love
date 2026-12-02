export type Size = { width: number; height: number };

const MAX_LONG_EDGE = 1080;

export function computeResize(width: number, height: number): Size {
  const longEdge = Math.max(width, height);
  if (longEdge <= MAX_LONG_EDGE) return { width, height };

  const scale = MAX_LONG_EDGE / longEdge;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
