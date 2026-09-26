import { z } from 'zod';

import type { SiteConfig } from '../types.js';
import { isValidHttpUrl } from './primitives.js';

const publisherIdSchema = z
  .string()
  .regex(/^ca-pub-\d{16}$/, { message: 'Must be a complete AdSense publisher id' })
  .refine((value) => !/^ca-pub-(\d)\1{15}$/.test(value), {
    message: 'Must not be a placeholder publisher id',
  })
  .refine((value) => value !== 'ca-pub-1234567890123456', {
    message: 'Must not be a placeholder publisher id',
  });

const adsTxtLineSchema = z.string().refine(
  (value) => {
    if (value !== value.trim()) return false;
    const fields = value.split(',').map((field) => field.trim());
    if (fields.length < 3 || fields.length > 4) return false;
    const [domain, publisherId, relationship, certificationId] = fields;
    return (
      domain !== undefined &&
      /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(domain) &&
      domain.toLowerCase() !== 'example.com' &&
      publisherId !== undefined &&
      /^pub-\d{16}$/.test(publisherId) &&
      relationship !== undefined &&
      /^(DIRECT|RESELLER)$/i.test(relationship) &&
      (certificationId === undefined || /^[a-f0-9]{16}$/i.test(certificationId))
    );
  },
  { message: 'Must be a complete ads.txt authorization line' },
);

const advertisingSchema = z
  .object({
    publisherId: publisherIdSchema,
    slotId: z
      .string()
      .regex(/^\d{1,32}$/, { message: 'Must be a numeric ad slot id' })
      .refine((value) => !/^0+$/.test(value) && value !== '1234567890', {
        message: 'Must not be a placeholder ad slot id',
      }),
    adsTxt: z.array(adsTxtLineSchema).min(1),
  })
  .strict()
  .superRefine((advertising, context) => {
    const adsTxtPublisherId = advertising.publisherId.slice('ca-'.length);
    if (
      !advertising.adsTxt.some((line) =>
        line.split(',').some((field) => field.trim() === adsTxtPublisherId),
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['adsTxt'],
        message: 'Must authorize the configured publisher id',
      });
    }
  });

const deploymentSchema = z
  .object({
    workerName: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/, { message: 'Must be a path-safe Worker name' }),
    bucket: z
      .string()
      .regex(/^[a-z0-9](?:[a-z0-9.-]{1,61}[a-z0-9])$/, {
        message: 'Must be a valid R2 bucket name',
      })
      .refine((value) => !value.includes('..') && !value.includes('.-') && !value.includes('-.'), {
        message: 'Must not contain a path traversal sequence',
      }),
    objectPrefix: z
      .string()
      .min(1)
      .max(512)
      .refine(
        (value) => {
          if (value.startsWith('/') || value.includes('\\') || value.includes('%')) return false;
          const segments = value.endsWith('/') ? value.slice(0, -1).split('/') : value.split('/');
          return segments.every(
            (segment) =>
              segment.length > 0 &&
              segment !== '.' &&
              segment !== '..' &&
              !segment.includes('..') &&
              /^[A-Za-z0-9._-]+$/.test(segment),
          );
        },
        { message: 'Must be a relative object prefix without traversal segments' },
      ),
  })
  .strict();

function isOrigin(value: string): boolean {
  if (!/^https?:\/\/[^/?#]+\/?$/i.test(value)) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.hostname.length > 0 &&
      url.username.length === 0 &&
      url.password.length === 0 &&
      url.pathname === '/' &&
      url.search.length === 0 &&
      url.hash.length === 0
    );
  } catch {
    return false;
  }
}

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') return true;
  const octets = host.split('.');
  return (
    octets.length === 4 &&
    octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255) &&
    Number(octets[0]) === 127
  );
}

function isValidDatabaseBaseUrl(value: string): boolean {
  if (value !== value.trim() || value.includes('?') || value.includes('#')) return false;
  try {
    const url = new URL(value);
    if (
      url.hostname.length === 0 ||
      url.username.length > 0 ||
      url.password.length > 0 ||
      (url.protocol !== 'https:' && url.protocol !== 'http:')
    ) {
      return false;
    }
    return url.protocol === 'https:' || isLoopbackHostname(url.hostname);
  } catch {
    return false;
  }
}

function isHttpLogoUrl(value: string): boolean {
  if (!isValidHttpUrl(value) || value.includes('#')) return false;
  const address = new URL(value);
  return address.username.length === 0 && address.password.length === 0;
}

const siteSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    name: z.string().refine((value) => value.trim().length > 0, { message: 'Must not be empty' }),
    locale: z.literal('en-US'),
    origin: z
      .string()
      .refine(isOrigin, { message: 'Must be an http(s) origin without a path' })
      .nullable(),
    contactEmail: z.email().nullable(),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    adsEnabled: z.boolean(),
    logoUrl: z
      .string()
      .refine(isHttpLogoUrl, { message: 'Must be a valid http or https URL' })
      .nullable()
      .optional(),
    databaseBaseUrl: z
      .string()
      .refine(isValidDatabaseBaseUrl, {
        message: 'Must use HTTPS or HTTP on a loopback host',
      })
      .nullable()
      .optional(),
    deployment: deploymentSchema.optional(),
    advertising: advertisingSchema.optional(),
  })
  .strict()
  .superRefine((site, context) => {
    if (site.adsEnabled && site.advertising === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['advertising'],
        message: 'Advertising configuration is required when ads are enabled',
      });
    }
  });

export function parseSite(input: unknown): SiteConfig {
  const { logoUrl, databaseBaseUrl, deployment, advertising, ...base } = siteSchema.parse(input);
  return {
    ...base,
    ...(logoUrl === undefined ? {} : { logoUrl }),
    ...(databaseBaseUrl === undefined ? {} : { databaseBaseUrl }),
    ...(deployment === undefined ? {} : { deployment }),
    ...(advertising === undefined ? {} : { advertising }),
  };
}
