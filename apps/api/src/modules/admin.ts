import { and, asc, desc, eq, lt, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  analyticsQuerySchema,
  canManageRole,
  categoryPatchSchema,
  categorySchema,
  itemPatchSchema,
  itemSchema,
  localClock,
  resetPasswordSchema,
  reviewPatchSchema,
  settingsSchema,
  staffCreateSchema,
  staffPatchSchema,
  tablePatchSchema,
  tableSchema,
  type AuditLogDto,
  type OutboxMessageDto,
} from '@tableflow/shared';
import type { Tx } from '../db/client';
import { schema } from '../db/client';
import { requireStaff, staffOf } from '../lib/auth';
import { base62Token, hashPassword } from '../lib/crypto';
import { badRequest, conflict, forbidden, isUniqueViolation, notFound } from '../lib/errors';
import { notify } from '../lib/events';
import { idParams, parse } from '../lib/validate';
import { computeAnalytics, exportOrdersCsv } from '../services/analytics';
import { audit, changedFields } from '../services/audit';
import { loadAdminMenu } from '../services/menu';
import { enqueueDailyReport } from '../services/reports';
import { toAdminTable, toReview, toSettings, toStaffUser } from '../services/serializers';

type GroupsInput = NonNullable<z.output<typeof itemSchema>['modifierGroups']>;

async function replaceModifierGroups(tx: Tx, itemId: string, groups: GroupsInput) {
  await tx.delete(schema.modifierGroups).where(eq(schema.modifierGroups.itemId, itemId));
  for (const [gi, g] of groups.entries()) {
    const [group] = await tx
      .insert(schema.modifierGroups)
      .values({ itemId, name: g.name, minSelect: g.minSelect, maxSelect: g.maxSelect, sortOrder: gi })
      .returning({ id: schema.modifierGroups.id });
    await tx.insert(schema.modifierOptions).values(
      g.options.map((o, oi) => ({
        groupId: group!.id,
        name: o.name,
        priceDelta: o.priceDelta,
        isAvailable: o.isAvailable,
        sortOrder: oi,
      })),
    );
  }
}

/**
 * True when the submitted option groups match what is stored. The editor always sends the full set;
 * rebuilding unchanged groups would mint new option ids and invalidate carts that hold the old ones.
 */
async function sameModifierGroups(tx: Tx, itemId: string, groups: GroupsInput): Promise<boolean> {
  const stored = await tx
    .select({
      groupId: schema.modifierGroups.id,
      name: schema.modifierGroups.name,
      minSelect: schema.modifierGroups.minSelect,
      maxSelect: schema.modifierGroups.maxSelect,
      option: schema.modifierOptions.name,
      priceDelta: schema.modifierOptions.priceDelta,
      isAvailable: schema.modifierOptions.isAvailable,
    })
    .from(schema.modifierGroups)
    .leftJoin(schema.modifierOptions, eq(schema.modifierOptions.groupId, schema.modifierGroups.id))
    .where(eq(schema.modifierGroups.itemId, itemId))
    .orderBy(
      asc(schema.modifierGroups.sortOrder),
      asc(schema.modifierGroups.id),
      asc(schema.modifierOptions.sortOrder),
      asc(schema.modifierOptions.id),
    );
  const current: GroupsInput = [];
  let lastGroup: string | null = null;
  for (const row of stored) {
    if (row.groupId !== lastGroup) {
      current.push({ name: row.name, minSelect: row.minSelect, maxSelect: row.maxSelect, options: [] });
      lastGroup = row.groupId;
    }
    if (row.option !== null)
      current.at(-1)!.options.push({
        name: row.option,
        priceDelta: row.priceDelta ?? 0,
        isAvailable: row.isAvailable ?? true,
      });
  }
  const shape = (gs: GroupsInput) =>
    JSON.stringify(
      gs.map((g) => [
        g.name,
        g.minSelect,
        g.maxSelect,
        g.options.map((o) => [o.name, o.priceDelta, o.isAvailable]),
      ]),
    );
  return shape(current) === shape(groups);
}

async function assertCategory(tx: Tx, restaurantId: string, categoryId: string) {
  const [c] = await tx
    .select({ id: schema.menuCategories.id })
    .from(schema.menuCategories)
    .where(
      and(eq(schema.menuCategories.id, categoryId), eq(schema.menuCategories.restaurantId, restaurantId)),
    );
  if (!c) throw badRequest('CATEGORY_NOT_FOUND', 'Choose a valid category.');
}

export async function adminRoutes(app: FastifyInstance) {
  const { ctx } = app;
  const menuMgr = requireStaff('menu.manage');
  const tableMgr = requireStaff('tables.manage');
  const staffMgr = requireStaff('staff.manage');

  // ── Menu ─────────────────────────────────────────────────────────────────────
  app.get('/admin/menu', { preHandler: requireStaff('menu.availability') }, async (req) =>
    loadAdminMenu(ctx.db, staffOf(req).restaurant.id),
  );

  app.post('/admin/categories', { preHandler: menuMgr }, async (req, reply) => {
    const body = parse(categorySchema, req.body);
    const { restaurant, user } = staffOf(req);
    const category = await ctx.db.transaction(async (tx) => {
      const [c] = await tx
        .insert(schema.menuCategories)
        .values({
          ...body,
          availableFrom: body.availableFrom ?? null,
          availableTo: body.availableTo ?? null,
          restaurantId: restaurant.id,
        })
        .returning();
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'menu_category.created',
        entityType: 'menu_category',
        entityId: c!.id,
        data: { name: c!.name },
      });
      await notify(tx, { type: 'menu.updated', restaurantId: restaurant.id, entityId: c!.id });
      return c!;
    });
    reply.code(201);
    return { category };
  });

  app.patch('/admin/categories/:id', { preHandler: menuMgr }, async (req) => {
    const { id } = parse(idParams, req.params);
    const body = parse(categoryPatchSchema, req.body);
    const { restaurant, user } = staffOf(req);
    const category = await ctx.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(schema.menuCategories)
        .where(and(eq(schema.menuCategories.id, id), eq(schema.menuCategories.restaurantId, restaurant.id)));
      if (!before) throw notFound('Category');
      const [c] = await tx
        .update(schema.menuCategories)
        .set(body)
        .where(eq(schema.menuCategories.id, id))
        .returning();
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'menu_category.updated',
        entityType: 'menu_category',
        entityId: id,
        data: changedFields(before, body),
      });
      await notify(tx, { type: 'menu.updated', restaurantId: restaurant.id, entityId: id });
      return c!;
    });
    return { category };
  });

  app.delete('/admin/categories/:id', { preHandler: menuMgr }, async (req, reply) => {
    const { id } = parse(idParams, req.params);
    const { restaurant, user } = staffOf(req);
    await ctx.db.transaction(async (tx) => {
      const [{ n } = { n: 0 }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.menuItems)
        .where(eq(schema.menuItems.categoryId, id));
      if (n > 0)
        throw conflict(
          'CATEGORY_NOT_EMPTY',
          'Move or archive this category’s items first, or hide the category instead.',
        );
      const deleted = await tx
        .delete(schema.menuCategories)
        .where(and(eq(schema.menuCategories.id, id), eq(schema.menuCategories.restaurantId, restaurant.id)))
        .returning({ name: schema.menuCategories.name });
      if (!deleted.length) throw notFound('Category');
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'menu_category.deleted',
        entityType: 'menu_category',
        entityId: id,
        data: { name: deleted[0]!.name },
      });
      await notify(tx, { type: 'menu.updated', restaurantId: restaurant.id, entityId: id });
    });
    reply.code(204);
  });

  app.post('/admin/items', { preHandler: menuMgr }, async (req, reply) => {
    const { modifierGroups, ...body } = parse(itemSchema, req.body);
    const { restaurant, user } = staffOf(req);
    const item = await ctx.db.transaction(async (tx) => {
      await assertCategory(tx, restaurant.id, body.categoryId);
      const [i] = await tx
        .insert(schema.menuItems)
        .values({
          ...body,
          description: body.description ?? null,
          imageUrl: body.imageUrl ?? null,
          restaurantId: restaurant.id,
        })
        .returning();
      if (modifierGroups?.length) await replaceModifierGroups(tx, i!.id, modifierGroups);
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'menu_item.created',
        entityType: 'menu_item',
        entityId: i!.id,
        data: { name: i!.name, price: i!.price },
      });
      await notify(tx, { type: 'menu.updated', restaurantId: restaurant.id, entityId: i!.id });
      return i!;
    });
    reply.code(201);
    return { item };
  });

  app.patch('/admin/items/:id', { preHandler: menuMgr }, async (req) => {
    const { id } = parse(idParams, req.params);
    const { modifierGroups, ...body } = parse(itemPatchSchema, req.body);
    const { restaurant, user } = staffOf(req);
    const item = await ctx.db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(schema.menuItems)
        .where(and(eq(schema.menuItems.id, id), eq(schema.menuItems.restaurantId, restaurant.id)))
        .for('update');
      if (!before) throw notFound('Menu item');
      if (body.categoryId) await assertCategory(tx, restaurant.id, body.categoryId);
      const [i] = await tx
        .update(schema.menuItems)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(schema.menuItems.id, id))
        .returning();
      const groupsChanged = modifierGroups ? !(await sameModifierGroups(tx, id, modifierGroups)) : false;
      if (groupsChanged) await replaceModifierGroups(tx, id, modifierGroups!);
      const changes = changedFields(before, body);
      if (body.price !== undefined && body.price !== before.price) {
        delete changes.price; // recorded as its own, easier-to-find entry
        await audit(tx, {
          restaurantId: restaurant.id,
          userId: user.id,
          action: 'menu_item.price_changed',
          entityType: 'menu_item',
          entityId: id,
          data: { name: before.name, from: before.price, to: body.price },
        });
      }
      if (Object.keys(changes).length || groupsChanged) {
        await audit(tx, {
          restaurantId: restaurant.id,
          userId: user.id,
          action: 'menu_item.updated',
          entityType: 'menu_item',
          entityId: id,
          data: { name: i!.name, changes, modifiersReplaced: groupsChanged },
        });
      }
      await notify(tx, { type: 'menu.updated', restaurantId: restaurant.id, entityId: id });
      return i!;
    });
    return { item };
  });

  /** Items are archived, never hard-deleted: past orders still reference them. */
  app.delete('/admin/items/:id', { preHandler: menuMgr }, async (req, reply) => {
    const { id } = parse(idParams, req.params);
    const { restaurant, user } = staffOf(req);
    await ctx.db.transaction(async (tx) => {
      const [i] = await tx
        .update(schema.menuItems)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(schema.menuItems.id, id), eq(schema.menuItems.restaurantId, restaurant.id)))
        .returning({ name: schema.menuItems.name });
      if (!i) throw notFound('Menu item');
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'menu_item.archived',
        entityType: 'menu_item',
        entityId: id,
        data: { name: i.name },
      });
      await notify(tx, { type: 'menu.updated', restaurantId: restaurant.id, entityId: id });
    });
    reply.code(204);
  });

  // ── Tables ───────────────────────────────────────────────────────────────────
  app.get('/admin/tables', { preHandler: tableMgr }, async (req) => {
    const rows = await ctx.db
      .select()
      .from(schema.diningTables)
      .where(eq(schema.diningTables.restaurantId, staffOf(req).restaurant.id))
      .orderBy(asc(schema.diningTables.sortOrder), asc(schema.diningTables.label));
    return { tables: rows.map(toAdminTable) };
  });

  app.post('/admin/tables', { preHandler: tableMgr }, async (req, reply) => {
    const body = parse(tableSchema, req.body);
    const { restaurant, user } = staffOf(req);
    try {
      const table = await ctx.db.transaction(async (tx) => {
        const [t] = await tx
          .insert(schema.diningTables)
          .values({ ...body, area: body.area ?? null, restaurantId: restaurant.id, qrToken: base62Token() })
          .returning();
        await audit(tx, {
          restaurantId: restaurant.id,
          userId: user.id,
          action: 'table.created',
          entityType: 'table',
          entityId: t!.id,
          data: { label: t!.label },
        });
        await notify(tx, { type: 'table.updated', restaurantId: restaurant.id, entityId: t!.id });
        return t!;
      });
      reply.code(201);
      return { table: toAdminTable(table) };
    } catch (err) {
      if (isUniqueViolation(err, 'dining_tables_label_unique'))
        throw conflict('TABLE_LABEL_TAKEN', `A table called "${body.label}" already exists.`);
      throw err;
    }
  });

  app.patch('/admin/tables/:id', { preHandler: tableMgr }, async (req) => {
    const { id } = parse(idParams, req.params);
    const body = parse(tablePatchSchema, req.body);
    const { restaurant, user } = staffOf(req);
    try {
      const table = await ctx.db.transaction(async (tx) => {
        const [before] = await tx
          .select()
          .from(schema.diningTables)
          .where(and(eq(schema.diningTables.id, id), eq(schema.diningTables.restaurantId, restaurant.id)));
        if (!before) throw notFound('Table');
        const [t] = await tx
          .update(schema.diningTables)
          .set(body)
          .where(eq(schema.diningTables.id, id))
          .returning();
        await audit(tx, {
          restaurantId: restaurant.id,
          userId: user.id,
          action: 'table.updated',
          entityType: 'table',
          entityId: id,
          data: changedFields(before, body),
        });
        await notify(tx, { type: 'table.updated', restaurantId: restaurant.id, entityId: id });
        return t!;
      });
      return { table: toAdminTable(table) };
    } catch (err) {
      if (isUniqueViolation(err, 'dining_tables_label_unique'))
        throw conflict('TABLE_LABEL_TAKEN', 'Another table already has that label.');
      throw err;
    }
  });

  /** Issues a new QR token. The old printed code stops working immediately. */
  app.post('/admin/tables/:id/rotate-qr', { preHandler: tableMgr }, async (req) => {
    const { id } = parse(idParams, req.params);
    const { restaurant, user } = staffOf(req);
    const table = await ctx.db.transaction(async (tx) => {
      const [t] = await tx
        .update(schema.diningTables)
        .set({ qrToken: base62Token() })
        .where(and(eq(schema.diningTables.id, id), eq(schema.diningTables.restaurantId, restaurant.id)))
        .returning();
      if (!t) throw notFound('Table');
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'table.qr_rotated',
        entityType: 'table',
        entityId: id,
        data: { label: t.label },
      });
      return t;
    });
    return { table: toAdminTable(table) };
  });

  // ── Staff ────────────────────────────────────────────────────────────────────
  app.get('/admin/staff', { preHandler: staffMgr }, async (req) => {
    const rows = await ctx.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.restaurantId, staffOf(req).restaurant.id))
      .orderBy(asc(schema.users.role), asc(schema.users.name));
    return { staff: rows.map(toStaffUser) };
  });

  app.post('/admin/staff', { preHandler: staffMgr }, async (req, reply) => {
    const body = parse(staffCreateSchema, req.body);
    const { restaurant, user } = staffOf(req);
    if (!canManageRole(user.role, body.role)) throw forbidden('Managers cannot create owner accounts.');
    try {
      const created = await ctx.db.transaction(async (tx) => {
        const [u] = await tx
          .insert(schema.users)
          .values({
            restaurantId: restaurant.id,
            name: body.name,
            email: body.email.toLowerCase(),
            role: body.role,
            passwordHash: await hashPassword(body.password),
          })
          .returning();
        await audit(tx, {
          restaurantId: restaurant.id,
          userId: user.id,
          action: 'staff.created',
          entityType: 'user',
          entityId: u!.id,
          data: { name: u!.name, role: u!.role },
        });
        return u!;
      });
      reply.code(201);
      return { user: toStaffUser(created) };
    } catch (err) {
      if (isUniqueViolation(err, 'users_email_unique'))
        throw conflict('EMAIL_TAKEN', 'That email is already in use.');
      throw err;
    }
  });

  const loadManageable = async (
    tx: Tx,
    actor: { id: string; role: (typeof schema.users.$inferSelect)['role'] },
    restaurantId: string,
    id: string,
  ) => {
    const [target] = await tx
      .select()
      .from(schema.users)
      .where(and(eq(schema.users.id, id), eq(schema.users.restaurantId, restaurantId)))
      .for('update');
    if (!target) throw notFound('Staff member');
    if (!canManageRole(actor.role, target.role)) throw forbidden('Managers cannot change owner accounts.');
    return target;
  };

  app.patch('/admin/staff/:id', { preHandler: staffMgr }, async (req) => {
    const { id } = parse(idParams, req.params);
    const body = parse(staffPatchSchema, req.body);
    const { restaurant, user } = staffOf(req);
    const updated = await ctx.db.transaction(async (tx) => {
      const target = await loadManageable(tx, user, restaurant.id, id);
      if (body.role && !canManageRole(user.role, body.role))
        throw forbidden('Managers cannot promote anyone to owner.');
      if (target.id === user.id && (body.isActive === false || (body.role && body.role !== user.role))) {
        throw badRequest('SELF_CHANGE', 'You cannot deactivate yourself or change your own role.');
      }
      const losesOwner =
        target.role === 'OWNER' && (body.isActive === false || (body.role && body.role !== 'OWNER'));
      if (losesOwner) {
        const [{ n } = { n: 0 }] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(schema.users)
          .where(
            and(
              eq(schema.users.restaurantId, restaurant.id),
              eq(schema.users.role, 'OWNER'),
              eq(schema.users.isActive, true),
              ne(schema.users.id, target.id),
            ),
          );
        if (n === 0) throw conflict('LAST_OWNER', 'A restaurant needs at least one active owner.');
      }
      const [u] = await tx.update(schema.users).set(body).where(eq(schema.users.id, id)).returning();
      if (body.isActive === false)
        await tx.delete(schema.authSessions).where(eq(schema.authSessions.userId, id));
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'staff.updated',
        entityType: 'user',
        entityId: id,
        data: changedFields(target, body),
      });
      return u!;
    });
    return { user: toStaffUser(updated) };
  });

  app.post('/admin/staff/:id/reset-password', { preHandler: staffMgr }, async (req, reply) => {
    const { id } = parse(idParams, req.params);
    const { password } = parse(resetPasswordSchema, req.body);
    const { restaurant, user } = staffOf(req);
    await ctx.db.transaction(async (tx) => {
      await loadManageable(tx, user, restaurant.id, id);
      await tx
        .update(schema.users)
        .set({ passwordHash: await hashPassword(password) })
        .where(eq(schema.users.id, id));
      // Sign the account out everywhere.
      await tx.delete(schema.authSessions).where(eq(schema.authSessions.userId, id));
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'staff.password_reset',
        entityType: 'user',
        entityId: id,
      });
    });
    reply.code(204);
  });

  // ── Settings ─────────────────────────────────────────────────────────────────
  app.get('/admin/settings', { preHandler: requireStaff('settings.view') }, async (req) => ({
    restaurant: toSettings(staffOf(req).restaurant, ctx),
  }));

  app.patch('/admin/settings', { preHandler: requireStaff('settings.manage') }, async (req) => {
    const body = parse(settingsSchema, req.body);
    const { restaurant, user } = staffOf(req);
    const updated = await ctx.db.transaction(async (tx) => {
      const [r] = await tx
        .update(schema.restaurants)
        .set({ ...body, updatedAt: new Date() })
        .where(eq(schema.restaurants.id, restaurant.id))
        .returning();
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: 'settings.updated',
        entityType: 'restaurant',
        entityId: restaurant.id,
        data: changedFields(restaurant, body, ['wifiPassword']),
      });
      await notify(tx, { type: 'menu.updated', restaurantId: restaurant.id });
      return r!;
    });
    return { restaurant: toSettings(updated, ctx) };
  });

  // ── Reviews ──────────────────────────────────────────────────────────────────
  app.get('/admin/reviews', { preHandler: requireStaff('reviews.manage') }, async (req) => {
    const q = parse(z.object({ rating: z.coerce.number().int().min(1).max(5).optional() }), req.query);
    const { restaurant } = staffOf(req);
    const rows = await ctx.db
      .select({ review: schema.reviews, label: schema.diningTables.label })
      .from(schema.reviews)
      .innerJoin(schema.diningSessions, eq(schema.diningSessions.id, schema.reviews.sessionId))
      .innerJoin(schema.diningTables, eq(schema.diningTables.id, schema.diningSessions.tableId))
      .where(
        and(
          eq(schema.reviews.restaurantId, restaurant.id),
          q.rating ? eq(schema.reviews.rating, q.rating) : undefined,
        ),
      )
      .orderBy(desc(schema.reviews.createdAt))
      .limit(200);
    return { reviews: rows.map((r) => toReview(r.review, r.label)) };
  });

  app.patch('/admin/reviews/:id', { preHandler: requireStaff('reviews.manage') }, async (req) => {
    const { id } = parse(idParams, req.params);
    const { isPublic } = parse(reviewPatchSchema, req.body);
    const { restaurant, user } = staffOf(req);
    const review = await ctx.db.transaction(async (tx) => {
      const [r] = await tx
        .update(schema.reviews)
        .set({ isPublic })
        .where(and(eq(schema.reviews.id, id), eq(schema.reviews.restaurantId, restaurant.id)))
        .returning();
      if (!r) throw notFound('Review');
      await audit(tx, {
        restaurantId: restaurant.id,
        userId: user.id,
        action: isPublic ? 'review.shown' : 'review.hidden',
        entityType: 'review',
        entityId: id,
        data: { rating: r.rating },
      });
      return r;
    });
    return { review: toReview(review) };
  });

  // ── Analytics & reports ──────────────────────────────────────────────────────
  app.get('/admin/analytics', { preHandler: requireStaff('analytics.view') }, async (req) => {
    const q = parse(analyticsQuerySchema, req.query);
    return computeAnalytics(ctx.db, staffOf(req).restaurant, q.from, q.to);
  });

  app.get(
    '/admin/analytics/export.csv',
    { preHandler: requireStaff('analytics.view') },
    async (req, reply) => {
      const q = parse(analyticsQuerySchema, req.query);
      const { restaurant } = staffOf(req);
      const csv = await exportOrdersCsv(ctx.db, restaurant, q.from, q.to);
      reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header(
          'content-disposition',
          `attachment; filename="${restaurant.slug}-orders-${q.from ?? 'today'}-${q.to ?? q.from ?? 'today'}.csv"`,
        );
      return csv;
    },
  );

  app.post('/admin/reports/daily/send', { preHandler: requireStaff('reports.send') }, async (req) => {
    const { restaurant } = staffOf(req);
    if (!restaurant.whatsappTo)
      throw conflict('NO_WHATSAPP_NUMBER', 'Add a WhatsApp number in Settings first.');
    const date = localClock(new Date(), restaurant.timezone).date;
    await enqueueDailyReport(ctx, restaurant, date);
    return { queued: true, date, recipient: restaurant.whatsappTo };
  });

  // ── Audit & outbox ───────────────────────────────────────────────────────────
  app.get(
    '/admin/audit',
    { preHandler: requireStaff('audit.view') },
    async (req): Promise<{ entries: AuditLogDto[] }> => {
      const q = parse(
        z.object({
          limit: z.coerce.number().int().min(1).max(200).default(100),
          before: z.iso.datetime().optional(),
        }),
        req.query,
      );
      const { restaurant } = staffOf(req);
      const rows = await ctx.db
        .select({ log: schema.auditLogs, userName: schema.users.name })
        .from(schema.auditLogs)
        .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.userId))
        .where(
          and(
            eq(schema.auditLogs.restaurantId, restaurant.id),
            q.before ? lt(schema.auditLogs.createdAt, new Date(q.before)) : undefined,
          ),
        )
        .orderBy(desc(schema.auditLogs.createdAt))
        .limit(q.limit);
      return {
        entries: rows.map((r) => ({
          id: r.log.id,
          action: r.log.action,
          entityType: r.log.entityType,
          entityId: r.log.entityId,
          data: r.log.data,
          createdAt: r.log.createdAt.toISOString(),
          user: r.log.userId && r.userName ? { id: r.log.userId, name: r.userName } : null,
        })),
      };
    },
  );

  app.get(
    '/admin/outbox',
    { preHandler: requireStaff('audit.view') },
    async (req): Promise<{ messages: OutboxMessageDto[] }> => {
      const rows = await ctx.db
        .select()
        .from(schema.outboxMessages)
        .where(eq(schema.outboxMessages.restaurantId, staffOf(req).restaurant.id))
        .orderBy(desc(schema.outboxMessages.createdAt))
        .limit(50);
      return {
        messages: rows.map((m) => ({
          id: m.id,
          channel: m.channel,
          recipient: m.recipient,
          status: m.status,
          attempts: m.attempts,
          lastError: m.lastError,
          createdAt: m.createdAt.toISOString(),
          sentAt: m.sentAt?.toISOString() ?? null,
          preview: m.payload.text.slice(0, 160),
        })),
      };
    },
  );
}
