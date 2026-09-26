import type { ComparisonCard } from './types.js';

export interface ComparisonSvgOptions {
  readonly siteName?: string;
  readonly productNamePlural?: string;
}

const WIDTH = 1200;
const HEIGHT = 630;
const NAVY = '#142a43';
const BLUE = '#2454b8';
const INK = '#172b40';
const MUTED = '#647387';
const BORDER = '#dce3eb';
const PANEL = '#f4f7fa';
const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]*={0,2}$/;

function removeXmlControls(value: string): string {
  return Array.from(value)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return !(
        (code >= 0 && code <= 8) ||
        code === 11 ||
        code === 12 ||
        (code >= 14 && code <= 31) ||
        code === 65534 ||
        code === 65535
      );
    })
    .join('');
}

function escapeXml(value: string): string {
  return removeXmlControls(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fitLine(value: string, maxChars: number): string {
  const chars = Array.from(value);
  if (chars.length <= maxChars) return value;
  return `${chars.slice(0, Math.max(0, maxChars - 3)).join('')}...`;
}

function wrapLines(value: string, maxChars: number, maxLines: number): readonly string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  let remaining = [...words];

  while (remaining.length > 0 && lines.length < maxLines) {
    const word = remaining.shift();
    if (word === undefined) break;

    if (word.length > maxChars) {
      const chunks = word.match(new RegExp(`.{1,${String(maxChars)}}`, 'gu')) ?? [word];
      const first = chunks.shift() ?? word;
      remaining = [...chunks, ...remaining];
      if (line.length > 0) {
        lines.push(line);
        line = '';
        remaining.unshift(first);
      } else {
        line = first;
      }
      continue;
    }

    const next = line.length === 0 ? word : `${line} ${word}`;
    if (next.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }

  if (line.length > 0 && lines.length < maxLines) lines.push(line);
  const hasRemainder = remaining.length > 0;
  if (hasRemainder && lines.length > 0) {
    const last = lines.length - 1;
    lines[last] = fitLine(lines[last] ?? '', maxChars);
  }
  return lines;
}

function textElement(
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = 400,
): string {
  return `<text x="${String(x)}" y="${String(y)}" fill="${color}" font-family="IBM Plex Mono, monospace" font-size="${String(size)}" font-weight="${String(weight)}">${escapeXml(value)}</text>`;
}

function imageElement(
  card: ComparisonCard,
  x: number,
  y: number,
  width: number,
  height: number,
): string {
  if (!IMAGE_DATA_URL.test(card.imageDataUrl)) {
    return textElement('IMAGE UNAVAILABLE', x + width / 2 - 56, y + height / 2, 10, MUTED);
  }
  return `<image href="${escapeXml(card.imageDataUrl)}" x="${String(x)}" y="${String(y)}" width="${String(width)}" height="${String(height)}" preserveAspectRatio="xMidYMid meet"/>`;
}

export function buildComparisonSvg(
  products: readonly ComparisonCard[],
  options: ComparisonSvgOptions = {},
): string {
  const count = Math.max(2, Math.min(4, products.length));
  const selected = products.slice(0, count);
  const siteName = fitLine(options.siteName ?? 'Product Index', 28).toUpperCase();
  const productNamePlural = fitLine(options.productNamePlural ?? 'products', 18);
  const margin = 42;
  const gap = 18;
  const cardY = 150;
  const cardHeight = 440;
  const cardWidth = (WIDTH - margin * 2 - gap * (count - 1)) / count;
  const cards = selected
    .map((card, index) => {
      const x = margin + index * (cardWidth + gap);
      const innerX = x + 16;
      const innerWidth = cardWidth - 32;
      const titleChars = Math.max(12, Math.floor(innerWidth / (16 * 0.64)));
      const brandChars = Math.max(12, Math.floor(innerWidth / (13 * 0.64)));
      const brandLines = wrapLines(card.brand, brandChars, 1);
      const modelLines = wrapLines(card.model, titleChars, 2);
      const title = [
        ...brandLines.map((line, lineIndex) =>
          textElement(line, innerX, 176 + lineIndex * 16, 13, BLUE, 600),
        ),
        ...modelLines.map((line, lineIndex) =>
          textElement(line, innerX, 204 + lineIndex * 19, 16, INK, 600),
        ),
      ].join('');
      const imageY = 242;
      const imageHeight = 158;
      const image = imageElement(card, innerX, imageY, innerWidth, imageHeight);
      const facts = card.facts
        .slice(0, 3)
        .map((fact, factIndex) => {
          const y = 416 + factIndex * 52;
          const maxValueChars = Math.max(12, Math.floor(innerWidth / (12 * 0.62)));
          const value = fitLine(fact.value, maxValueChars);
          return [
            `<line x1="${String(innerX)}" y1="${String(y)}" x2="${String(innerX + innerWidth)}" y2="${String(y)}" stroke="${BORDER}"/>`,
            textElement(fact.label.toUpperCase(), innerX, y + 15, 9, MUTED, 500),
            textElement(value, innerX, y + 36, 12, INK, 500),
          ].join('');
        })
        .join('');

      return `<g><rect x="${String(x)}" y="${String(cardY)}" width="${String(cardWidth)}" height="${String(cardHeight)}" rx="4" fill="#ffffff" stroke="${BORDER}"/>${title}<rect x="${String(innerX)}" y="${String(imageY)}" width="${String(innerWidth)}" height="${String(imageHeight)}" rx="3" fill="${PANEL}"/>${image}${facts}</g>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(WIDTH)}" height="${String(HEIGHT)}" viewBox="0 0 ${String(WIDTH)} ${String(HEIGHT)}"><rect width="${String(WIDTH)}" height="${String(HEIGHT)}" fill="#ffffff"/><rect width="${String(WIDTH)}" height="122" fill="${NAVY}"/><rect x="42" y="32" width="5" height="54" rx="2" fill="${BLUE}"/>${textElement(siteName, 62, 48, 12, '#a9c5ff', 600)}${textElement(`Compare ${productNamePlural}`, 62, 83, 26, '#ffffff', 600)}${textElement(`${String(count)} ${productNamePlural.toUpperCase()}`, 1012, 68, 12, '#d7e1ef', 500)}<rect y="122" width="${String(WIDTH)}" height="${String(HEIGHT - 122)}" fill="${PANEL}"/>${cards}</svg>`;
}
