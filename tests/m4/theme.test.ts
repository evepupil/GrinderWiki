import { describe, expect, it } from 'vitest';
import { createAccentTheme } from '../../packages/catalog/src/index.js';

const LIGHT_SURFACE = '#ffffff';
const DARK_SURFACE = '#111820';

function relativeLuminance(hex: string): number {
  const channels = hex.slice(1).match(/.{2}/g);
  if (channels?.length !== 3) throw new Error(`Invalid color: ${hex}`);
  const [red = '', green = '', blue = ''] = channels;
  const linear = [red, green, blue].map((channel) => {
    const value = Number.parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0);
}

function measuredContrast(first: string, second: string): number {
  const firstLuminance = relativeLuminance(first);
  const secondLuminance = relativeLuminance(second);
  return (
    (Math.max(firstLuminance, secondLuminance) + 0.05) /
    (Math.min(firstLuminance, secondLuminance) + 0.05)
  );
}

function token(theme: Record<string, string>, name: string): string {
  const value = theme[name];
  if (value === undefined) throw new Error(`Missing theme token ${name}`);
  return value;
}

describe('M4 accent theme contrast contract', () => {
  it.each(['#2454B8', '#000000', '#FFFFFF', '#FFFF00'])(
    'keeps generated text, state and focus colors measurable for %s',
    (accent) => {
      const theme = createAccentTheme(accent);
      for (const [name, value] of Object.entries(theme)) {
        expect(value, name).toMatch(/^#[0-9a-f]{6}$/i);
        expect(Number.isNaN(relativeLuminance(value)), name).toBe(false);
      }

      const lightLink = token(theme, '--site-accent-light');
      const darkLink = token(theme, '--site-accent-dark');
      expect(measuredContrast(lightLink, LIGHT_SURFACE)).toBeGreaterThanOrEqual(4.5);
      expect(measuredContrast(darkLink, DARK_SURFACE)).toBeGreaterThanOrEqual(4.5);

      for (const state of ['hover', 'active']) {
        expect(
          measuredContrast(token(theme, `--site-accent-light-${state}`), LIGHT_SURFACE),
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          measuredContrast(token(theme, `--site-accent-dark-${state}`), DARK_SURFACE),
        ).toBeGreaterThanOrEqual(4.5);
      }

      expect(
        measuredContrast(
          token(theme, '--site-accent-light-foreground'),
          token(theme, '--site-accent-light'),
        ),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        measuredContrast(
          token(theme, '--site-accent-dark-foreground'),
          token(theme, '--site-accent-dark'),
        ),
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        measuredContrast(token(theme, '--site-accent-focus'), LIGHT_SURFACE),
      ).toBeGreaterThanOrEqual(3);
      expect(measuredContrast(token(theme, '--color-focus'), LIGHT_SURFACE)).toBeGreaterThanOrEqual(
        3,
      );
      expect(
        measuredContrast(token(theme, '--site-accent-light-focus'), LIGHT_SURFACE),
      ).toBeGreaterThanOrEqual(3);
      expect(
        measuredContrast(token(theme, '--site-accent-dark-focus'), DARK_SURFACE),
      ).toBeGreaterThanOrEqual(3);
    },
  );
});
