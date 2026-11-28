const BAND = 3;
const MIN_CONTRAST = 40 * 40 * 3;
const MIN_ALPHA = 0.04;
const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function backgroundDistance(figure: Uint8Array, width: number, height: number): Uint8Array {
  const distance = new Uint8Array(figure.length).fill(255);
  const queue = new Int32Array(figure.length);
  let head = 0;
  let tail = 0;
  for (let pixel = 0; pixel < figure.length; pixel++) {
    if (figure[pixel]) continue;
    distance[pixel] = 0;
    queue[tail++] = pixel;
  }
  while (head < tail) {
    const pixel = queue[head++] ?? 0;
    const next = (distance[pixel] ?? 0) + 1;
    if (next > BAND + 1) continue;
    const x = pixel % width;
    const y = (pixel - x) / width;
    for (const [dx, dy] of STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const neighbour = ny * width + nx;
      if ((distance[neighbour] ?? 0) <= next) continue;
      distance[neighbour] = next;
      queue[tail++] = neighbour;
    }
  }
  return distance;
}

function interiorColors(
  figure: Uint8Array,
  distance: Uint8Array,
  width: number,
  height: number,
): Int32Array {
  const source = new Int32Array(figure.length).fill(-1);
  const queue = new Int32Array(figure.length);
  let head = 0;
  let tail = 0;
  for (let pixel = 0; pixel < figure.length; pixel++) {
    if (!figure[pixel] || (distance[pixel] ?? 0) <= BAND) continue;
    source[pixel] = pixel;
    queue[tail++] = pixel;
  }
  while (head < tail) {
    const pixel = queue[head++] ?? 0;
    const x = pixel % width;
    const y = (pixel - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const neighbour = ny * width + nx;
        if (!figure[neighbour] || (source[neighbour] ?? -1) >= 0) continue;
        source[neighbour] = source[pixel] ?? -1;
        queue[tail++] = neighbour;
      }
    }
  }
  return source;
}

export function matteEdges(
  rgb: Uint8Array,
  figure: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const distance = backgroundDistance(figure, width, height);
  const source = interiorColors(figure, distance, width, height);
  const rgba = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < figure.length; pixel++) {
    if (!figure[pixel]) continue;
    const r = rgb[pixel * 3] ?? 0;
    const g = rgb[pixel * 3 + 1] ?? 0;
    const b = rgb[pixel * 3 + 2] ?? 0;
    rgba[pixel * 4] = r;
    rgba[pixel * 4 + 1] = g;
    rgba[pixel * 4 + 2] = b;
    rgba[pixel * 4 + 3] = 255;
    const y = Math.floor(pixel / width);
    const inner = source[pixel] ?? -1;
    if ((distance[pixel] ?? 255) > BAND || y === height - 1 || inner < 0) continue;

    const fr = 255 - (rgb[inner * 3] ?? 0);
    const fg = 255 - (rgb[inner * 3 + 1] ?? 0);
    const fb = 255 - (rgb[inner * 3 + 2] ?? 0);
    const contrast = fr * fr + fg * fg + fb * fb;
    if (contrast < MIN_CONTRAST) continue;
    const alpha = ((255 - r) * fr + (255 - g) * fg + (255 - b) * fb) / contrast;
    if (alpha >= 1) continue;
    if (alpha < MIN_ALPHA) {
      rgba[pixel * 4 + 3] = 0;
      continue;
    }
    rgba[pixel * 4] = Math.max(0, Math.min(255, Math.round(255 - (255 - r) / alpha)));
    rgba[pixel * 4 + 1] = Math.max(0, Math.min(255, Math.round(255 - (255 - g) / alpha)));
    rgba[pixel * 4 + 2] = Math.max(0, Math.min(255, Math.round(255 - (255 - b) / alpha)));
    rgba[pixel * 4 + 3] = Math.round(alpha * 255);
  }
  return rgba;
}
