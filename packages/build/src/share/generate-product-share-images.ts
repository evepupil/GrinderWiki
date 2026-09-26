import { lstat, mkdir, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { formatFact } from '@wiki-forge/catalog';
import type {
  CategoryDefinition,
  ParameterDefinition,
  PublicProduct,
  SiteConfig,
} from '@wiki-forge/catalog';

const WIDTH = 1200;
const HEIGHT = 630;
const NAVY = '#183657';
const MID_BLUE = '#45627f';
const textSegmenter = new Intl.Segmenter('en-US', { granularity: 'grapheme' });

interface DisplayFact {
  readonly definition: ParameterDefinition;
  readonly value: string;
}

export async function generateProductShareImages(options: {
  readonly site: SiteConfig;
  readonly category: CategoryDefinition;
  readonly products: readonly PublicProduct[];
  readonly outputDirectory: string;
}): Promise<void> {
  const root = path.resolve(options.outputDirectory);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new Error('Built site output must be a regular directory');
  }
  const rootRealPath = await realpath(root);
  const seenSlugs = new Set<string>();
  const productsDirectory = path.join(rootRealPath, 'share', 'products');
  await ensureDirectory(path.dirname(productsDirectory));
  await ensureDirectory(productsDirectory);

  for (const product of options.products) {
    if (!isSafeSlug(product.slug)) throw new Error(`Unsafe product slug: ${product.slug}`);
    if (seenSlugs.has(product.slug)) throw new Error(`Duplicate product slug: ${product.slug}`);
    seenSlugs.add(product.slug);

    const facts = selectDisplayFacts(product, options.category);
    if (facts.length !== 3) {
      throw new Error(`Product ${product.slug} must have three sourced facts for its share image`);
    }
    const imagePath = await findPublicImage(product, rootRealPath);
    const image = await sharp(imagePath)
      .rotate()
      .resize({
        width: 350,
        height: 405,
        fit: 'inside',
        withoutEnlargement: true,
        background: '#ffffff',
      })
      .png()
      .toBuffer();
    const overlay = Buffer.from(createOverlay(options.site.name, product, facts));
    const target = path.join(productsDirectory, `${product.slug}.png`);
    await assertReplaceableFile(target);
    const output = await sharp({
      create: { width: WIDTH, height: HEIGHT, channels: 4, background: '#ffffff' },
    })
      .composite([
        { input: image, left: 56, top: 145 },
        { input: overlay, left: 0, top: 0 },
      ])
      .png()
      .toBuffer();
    await writeFile(target, output);
  }
}

function selectDisplayFacts(product: PublicProduct, category: CategoryDefinition): DisplayFact[] {
  const definitions = new Map(
    category.parameters.map((definition) => [definition.key, definition]),
  );
  const keys = [...category.listFields, ...category.parameters.map(({ key }) => key)];
  const seen = new Set<string>();
  const result: DisplayFact[] = [];
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const definition = definitions.get(key);
    const fact = product.facts[key];
    if (definition === undefined || fact === undefined || fact.sources.length === 0) continue;
    const value = formatFact(fact, definition).primary;
    if (value.trim().length > 0) result.push({ definition, value });
    if (result.length === 3) break;
  }
  return result;
}

async function findPublicImage(product: PublicProduct, root: string): Promise<string> {
  const failures: unknown[] = [];
  for (const image of product.images) {
    const imagePath = await resolvePublicImagePath(root, image.url);
    try {
      const metadata = await sharp(imagePath).metadata();
      if (!['jpeg', 'png', 'webp', 'avif', 'tiff', 'gif'].includes(metadata.format)) {
        throw new Error('Public product image is not a supported raster image');
      }
      if (!metadata.width || !metadata.height) {
        throw new Error('Public product image has no dimensions');
      }
      return imagePath;
    } catch (error) {
      failures.push(error);
    }
  }
  const detail = failures.length > 0 ? `: ${String(failures[0])}` : '';
  throw new Error(
    `Product ${product.slug} has no readable official image in the built site${detail}`,
  );
}

async function resolvePublicImagePath(root: string, value: string): Promise<string> {
  if (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    /[?#]/.test(value)
  ) {
    throw new Error(`Product image must use a local public path: ${value}`);
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    throw new Error(`Product image path has invalid URL encoding: ${value}`);
  }
  const target = path.resolve(root, `.${decoded}`);
  const relative = path.relative(root, target);
  if (relative.length === 0 || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Product image path escapes the built site: ${value}`);
  }
  const info = await lstat(target);
  if (info.isSymbolicLink() || !info.isFile()) {
    throw new Error(`Public image is not a regular file: ${value}`);
  }
  const targetRealPath = await realpath(target);
  const realRelative = path.relative(root, targetRealPath);
  if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) {
    throw new Error(`Public image resolves outside the built site: ${value}`);
  }
  return targetRealPath;
}

function createOverlay(
  siteName: string,
  product: PublicProduct,
  facts: readonly DisplayFact[],
): string {
  const siteFit = fitText(siteName, 1040, 34, 21, 2);
  const siteLineHeight = siteFit.fontSize * 1.16;
  const siteBaseline = 67;
  const headerY = siteBaseline + (siteFit.lines.length - 1) * siteLineHeight + 32;
  const titleFit = fitText(`${product.brand} ${product.model}`, 650, 54, 20, 7);
  const titleTop = Math.max(154, headerY + 36);
  const titleLineHeight = titleFit.fontSize * 1.12;
  const titleHeight = titleFit.lines.length * titleLineHeight;
  const factsTop = Math.max(366, titleTop + titleHeight + 21);
  const siteSvg = linesSvg(
    siteFit.lines,
    60,
    siteBaseline,
    siteFit.fontSize,
    siteLineHeight,
    NAVY,
    700,
  );
  const titleSvg = linesSvg(
    titleFit.lines,
    480,
    titleTop,
    titleFit.fontSize,
    titleLineHeight,
    NAVY,
    700,
  );
  const factSvg = facts
    .map((fact, index) => {
      const rowTop = factsTop + index * 67;
      const labelFit = fitText(fact.definition.label, 640, 15, 12, 2);
      const valueFit = fitText(fact.value, 640, 27, 17, 2);
      return `${linesSvg(labelFit.lines, 482, rowTop, labelFit.fontSize, 17, MID_BLUE, 600)}${linesSvg(valueFit.lines, 482, rowTop + 31, valueFit.fontSize, valueFit.fontSize * 1.1, NAVY, 600)}`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(WIDTH)}" height="${String(HEIGHT)}" viewBox="0 0 ${String(WIDTH)} ${String(HEIGHT)}">
<line x1="60" y1="${String(headerY)}" x2="1140" y2="${String(headerY)}" stroke="#d5e0ea" stroke-width="2"/>
<line x1="440" y1="128" x2="440" y2="575" stroke="#d5e0ea" stroke-width="2"/>
${siteSvg}${titleSvg}${factSvg}
</svg>`;
}

function fitText(
  value: string,
  maxWidth: number,
  startSize: number,
  minimumSize: number,
  maxLines: number,
): { readonly lines: readonly string[]; readonly fontSize: number } {
  const text = value.replace(/\s+/g, ' ').trim();
  for (let fontSize = startSize; fontSize >= minimumSize; fontSize -= 1) {
    const lines = wrapText(text, maxWidth, fontSize);
    if (lines.length <= maxLines) return { lines, fontSize };
  }
  throw new Error(`Share image text cannot fit without truncation: ${value}`);
}

function wrapText(value: string, maxWidth: number, fontSize: number): string[] {
  if (value.length === 0) return [''];
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(' ')) {
    const candidate = line.length === 0 ? word : `${line} ${word}`;
    if (estimatedTextWidth(candidate, fontSize) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line.length > 0) lines.push(line);
    if (estimatedTextWidth(word, fontSize) <= maxWidth) {
      line = word;
      continue;
    }
    const pieces = splitLongWord(word, maxWidth, fontSize);
    lines.push(...pieces.slice(0, -1));
    line = pieces.at(-1) ?? '';
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

function splitLongWord(value: string, maxWidth: number, fontSize: number): string[] {
  const pieces: string[] = [];
  let piece = '';
  for (const character of graphemes(value)) {
    const candidate = piece + character;
    if (piece.length > 0 && estimatedTextWidth(candidate, fontSize) > maxWidth) {
      pieces.push(piece);
      piece = character;
    } else {
      piece = candidate;
    }
  }
  if (piece.length > 0) pieces.push(piece);
  return pieces;
}

function estimatedTextWidth(value: string, fontSize: number): number {
  return graphemes(value).reduce((width, character) => {
    if (/\s/.test(character)) return width + fontSize * 0.3;
    if (/[\u2e80-\u9fff\uf900-\ufaff]/.test(character)) return width + fontSize;
    return width + fontSize * 0.57;
  }, 0);
}

function graphemes(value: string): string[] {
  return Array.from(textSegmenter.segment(value), ({ segment }) => segment);
}

function linesSvg(
  lines: readonly string[],
  x: number,
  y: number,
  fontSize: number,
  lineHeight: number,
  fill: string,
  fontWeight: number,
): string {
  const text = lines
    .map(
      (line, index) =>
        `<tspan x="${String(x)}" y="${String(y + index * lineHeight)}">${xmlEscape(line)}</tspan>`,
    )
    .join('');
  return `<text fill="${fill}" font-family="Arial, Helvetica, sans-serif" font-size="${String(fontSize)}" font-weight="${String(fontWeight)}">${text}</text>`;
}

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

async function ensureDirectory(directory: string): Promise<void> {
  try {
    const info = await lstat(directory);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new Error(`Share image output path is not a regular directory: ${directory}`);
    }
  } catch (error) {
    if (!isMissing(error)) throw error;
    await mkdir(directory);
  }
}

async function assertReplaceableFile(target: string): Promise<void> {
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new Error(`Share image output path is not a regular file: ${target}`);
    }
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

function isSafeSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,95}$/.test(slug);
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
