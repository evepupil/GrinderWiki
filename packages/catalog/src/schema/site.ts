import { z } from 'zod';

import type { SiteConfig } from '../types.js';
import { isValidHttpUrl } from './primitives.js';

const siteSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    name: z.string().refine((value) => value.trim().length > 0, { message: 'Must not be empty' }),
    locale: z.literal('en-US'),
    origin: z
      .string()
      .refine(isValidHttpUrl, { message: 'Must be a valid http or https URL' })
      .nullable(),
    contactEmail: z.email().nullable(),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    adsEnabled: z.boolean(),
  })
  .strict();

export function parseSite(input: unknown): SiteConfig {
  return siteSchema.parse(input);
}
