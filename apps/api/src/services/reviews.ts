import { and, desc, eq, sql } from 'drizzle-orm';
import { LOW_RATING_THRESHOLD, googleReviewUrl, type ReviewDto } from '@tableflow/shared';
import type { AppContext, GuestPrincipal } from '../context';
import { schema } from '../db/client';
import { conflict, isUniqueViolation } from '../lib/errors';
import { notify } from '../lib/events';
import { enqueueMessage } from './notifications';
import { toReview } from './serializers';

/**
 * Saves a guest review. Every guest gets the Google link whatever they rated (no review gating,
 * per Google's policy). Low ratings also alert the manager on WhatsApp so they can recover the
 * guest before they leave.
 */
export async function submitReview(
  ctx: AppContext,
  guest: GuestPrincipal,
  input: {
    rating: number;
    compliments: string[];
    comment?: string | undefined;
    guestName?: string | undefined;
  },
): Promise<{ review: ReviewDto; googleReviewUrl: string | null }> {
  const { restaurant, session, deviceId } = guest;

  const [eligible] = await ctx.db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.orders)
    .where(and(eq(schema.orders.sessionId, session.id), eq(schema.orders.status, 'SERVED')));
  if (!eligible?.n && session.status !== 'PAID') {
    throw conflict('REVIEW_TOO_EARLY', 'You can leave a review once your food has been served.');
  }

  try {
    const review = await ctx.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(schema.reviews)
        .values({
          restaurantId: restaurant.id,
          sessionId: session.id,
          deviceId,
          rating: input.rating,
          compliments: input.compliments,
          comment: input.comment || null,
          guestName: input.guestName || null,
        })
        .returning();

      if (input.rating <= LOW_RATING_THRESHOLD && restaurant.whatsappTo) {
        const [table] = await tx
          .select({ label: schema.diningTables.label })
          .from(schema.diningTables)
          .where(eq(schema.diningTables.id, session.tableId));
        const stars = '★'.repeat(input.rating) + '☆'.repeat(5 - input.rating);
        const text = [
          `⚠️ ${restaurant.name}: ${stars} rating from table ${table?.label ?? '?'}`,
          input.comment ? `"${input.comment}"` : 'No comment left.',
          'The guest may still be seated. A quick visit can turn this around.',
        ].join('\n');
        await enqueueMessage(tx, {
          restaurantId: restaurant.id,
          recipient: restaurant.whatsappTo,
          payload: { kind: 'low_rating', text },
        });
      }
      await notify(tx, {
        type: 'review.created',
        restaurantId: restaurant.id,
        sessionId: session.id,
        entityId: created!.id,
      });
      return created!;
    });
    return {
      review: toReview(review),
      googleReviewUrl: restaurant.googlePlaceId ? googleReviewUrl(restaurant.googlePlaceId) : null,
    };
  } catch (err) {
    if (isUniqueViolation(err, 'reviews_one_per_guest_session')) {
      throw conflict('ALREADY_REVIEWED', 'Thanks! You already reviewed this visit.');
    }
    throw err;
  }
}

/** Public reputation block shown on the restaurant's guest pages. */
export async function publicReviews(ctx: AppContext, restaurantId: string) {
  const [agg] = await ctx.db
    .select({
      avg: sql<string | null>`round(avg(${schema.reviews.rating})::numeric, 1)`,
      n: sql<number>`count(*)::int`,
    })
    .from(schema.reviews)
    .where(and(eq(schema.reviews.restaurantId, restaurantId), eq(schema.reviews.isPublic, true)));
  const recent = await ctx.db
    .select()
    .from(schema.reviews)
    .where(
      and(
        eq(schema.reviews.restaurantId, restaurantId),
        eq(schema.reviews.isPublic, true),
        sql`${schema.reviews.rating} >= 4`,
        sql`(${schema.reviews.comment} is not null or cardinality(${schema.reviews.compliments}) > 0)`,
      ),
    )
    .orderBy(desc(schema.reviews.createdAt))
    .limit(10);
  return {
    average: agg?.avg ? Number(agg.avg) : null,
    count: agg?.n ?? 0,
    reviews: recent.map((r) => {
      // Public pages never show device ids or full names.
      const { guestName, ...rest } = toReview(r);
      return { ...rest, guestName: guestName ? guestName.split(' ')[0]! : null };
    }),
  };
}
