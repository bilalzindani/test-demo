import { z } from 'zod';

/** Parses with a Zod schema; a ZodError becomes a 400 VALIDATION_ERROR in the error handler. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  return schema.parse(data);
}

export const idParams = z.object({ id: z.uuid() });
export const slugParams = z.object({ slug: z.string().regex(/^[a-z0-9-]{2,60}$/) });
