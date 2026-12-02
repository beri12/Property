import { randomBytes } from 'node:crypto';

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Slug with a short random suffix so it is unique without a lookup loop. */
export function uniqueSlug(input: string): string {
  const base = slugify(input) || 'item';
  return `${base}-${randomBytes(4).toString('hex')}`;
}
