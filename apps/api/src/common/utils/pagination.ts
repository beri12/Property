import { BadRequestException } from '@nestjs/common';

/** Opaque cursors: base64url JSON so their shape can evolve without breaking clients. */
export function encodeCursor(value: Record<string, string | number>): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function decodeCursor<T extends Record<string, string | number>>(cursor: string | undefined): T | undefined {
  if (!cursor) return undefined;
  try {
    const v = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown;
    if (v && typeof v === 'object') return v as T;
  } catch {
    /* fallthrough */
  }
  throw new BadRequestException({ code: 'INVALID_CURSOR', message: 'Invalid pagination cursor' });
}

/** Fetch `limit + 1` rows, then call this to split into a page + next cursor. */
export function toPage<T, C extends Record<string, string | number>>(
  rows: T[],
  limit: number,
  cursorOf: (last: T) => C,
): { items: T[]; nextCursor: string | null } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return { items, nextCursor: hasMore && last ? encodeCursor(cursorOf(last)) : null };
}
