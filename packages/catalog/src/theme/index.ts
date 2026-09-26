const LIGHT_SURFACE = '#ffffff';
const DARK_SURFACE = '#111820';
const LIGHT_FOREGROUND = '#ffffff';
const DARK_FOREGROUND = '#111820';
const TEXT_CONTRAST = 4.5;
const FOCUS_LUMINANCE = 0.24;

type Rgb = readonly [number, number, number];

function parseHex(hex: string): Rgb {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) {
    throw new Error('Accent color must be a six-digit hex value');
  }
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex([red, green, blue]: Rgb): string {
  return `#${[red, green, blue]
    .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
    .join('')}`;
}

function mix(color: Rgb, target: Rgb, amount: number): Rgb {
  return [
    color[0] + (target[0] - color[0]) * amount,
    color[1] + (target[1] - color[1]) * amount,
    color[2] + (target[2] - color[2]) * amount,
  ];
}

function linearChannel(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const [red, green, blue] = parseHex(hex);
  return 0.2126 * linearChannel(red) + 0.7152 * linearChannel(green) + 0.0722 * linearChannel(blue);
}

/** Calculate the WCAG relative-luminance contrast ratio of two six-digit hex colors. */
export function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

function withContrast(hex: string, background: string, target: string): string {
  if (contrastRatio(hex, background) >= TEXT_CONTRAST) return hex;

  const start = parseHex(hex);
  const endpoint = parseHex(target);
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 28; iteration += 1) {
    const middle = (low + high) / 2;
    const candidate = toHex(mix(start, endpoint, middle));
    if (contrastRatio(candidate, background) >= TEXT_CONTRAST) high = middle;
    else low = middle;
  }
  return toHex(mix(start, endpoint, high));
}

function withTargetLuminance(hex: string, target: number): string {
  const start = parseHex(hex);
  const current = relativeLuminance(hex);
  if (Math.abs(current - target) < 0.0001) return hex;

  const endpoint = parseHex(current > target ? '#000000' : '#ffffff');
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 28; iteration += 1) {
    const middle = (low + high) / 2;
    const candidate = toHex(mix(start, endpoint, middle));
    const luminance = relativeLuminance(candidate);
    if ((current > target && luminance > target) || (current < target && luminance < target)) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return toHex(mix(start, endpoint, high));
}

function variant(hex: string, background: string, amount: number, endpoint: string): string {
  return withContrast(toHex(mix(parseHex(hex), parseHex(endpoint), amount)), background, endpoint);
}

/** Create accessible accent values for the light and dark theme token sets. */
export function createAccentTheme(hex: string): Record<string, string> {
  const input = toHex(parseHex(hex));
  const light = withContrast(input, LIGHT_SURFACE, '#000000');
  const dark = withContrast(input, DARK_SURFACE, '#ffffff');
  const lightHover = variant(light, LIGHT_SURFACE, 0.08, '#000000');
  const lightActive = variant(light, LIGHT_SURFACE, 0.16, '#000000');
  const darkHover = variant(dark, DARK_SURFACE, 0.08, '#ffffff');
  const darkActive = variant(dark, DARK_SURFACE, 0.16, '#ffffff');
  const focus = withTargetLuminance(input, FOCUS_LUMINANCE);

  return {
    '--site-accent-light': light,
    '--site-accent-dark': dark,
    '--site-accent-hover': lightHover,
    '--site-accent-active': lightActive,
    '--site-accent-focus': focus,
    '--site-accent-light-hover': lightHover,
    '--site-accent-light-active': lightActive,
    '--site-accent-light-focus': withContrast(input, LIGHT_SURFACE, '#000000'),
    '--site-accent-light-foreground': LIGHT_FOREGROUND,
    '--site-accent-dark-hover': darkHover,
    '--site-accent-dark-active': darkActive,
    '--site-accent-dark-focus': withTargetLuminance(dark, FOCUS_LUMINANCE),
    '--site-accent-dark-foreground': DARK_FOREGROUND,
    '--color-accent': light,
    '--color-accent-fg': LIGHT_FOREGROUND,
    '--color-accent-hover': lightHover,
    '--color-accent-active': lightActive,
    '--color-focus': focus,
  };
}
