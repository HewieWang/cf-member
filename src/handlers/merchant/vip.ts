import type { Env, VipTier } from '../../types';
import { Json } from '../../utils/response';
import { resolveTenant, readJsonBody } from '../../utils/auth';
import type { RouteHandler } from '../../utils/router';

/** GET /api/merchant/vip/tiers */
export const listVipTiers: RouteHandler = async (request, env) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const result = await env.DB.prepare(
    'SELECT * FROM vip_tiers WHERE tenant_id = ? ORDER BY level ASC'
  ).bind(ctx.tenantId).all<VipTier>();

  return Json.ok(result.results ?? []);
};

/** POST /api/merchant/vip/tiers */
export const createVipTier: RouteHandler = async (request, env) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const body = await readJsonBody<{
    name?: string;
    code?: string;
    level?: number;
    condition_type?: string;
    condition_value?: number;
    perks?: unknown;
  }>(request);
  if (body instanceof Response) return body;

  if (!body.name || !body.code || body.level === undefined || !body.condition_type || body.condition_value === undefined || !body.perks) {
    return Json.badRequest('name, code, level, condition_type, condition_value, perks are required');
  }

  const allowedCondTypes = ['spend_amount', 'earned_points'];
  if (!allowedCondTypes.includes(body.condition_type)) {
    return Json.badRequest(`Invalid condition_type. Allowed: ${allowedCondTypes.join(', ')}`);
  }

  const perksStr = typeof body.perks === 'string' ? body.perks : JSON.stringify(body.perks);
  const level = Math.floor(Number(body.level));
  const conditionValue = Math.floor(Number(body.condition_value));

  // code 同租户下唯一
  const dup = await env.DB.prepare(
    'SELECT id FROM vip_tiers WHERE tenant_id = ? AND code = ?'
  ).bind(ctx.tenantId, body.code).first();
  if (dup) return Json.badRequest('Tier code already exists for this tenant');

  const result = await env.DB.prepare(
    `INSERT INTO vip_tiers (tenant_id, name, code, level, condition_type, condition_value, perks)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(ctx.tenantId, body.name, body.code, level, body.condition_type, conditionValue, perksStr).run();

  const created = await env.DB.prepare(
    'SELECT * FROM vip_tiers WHERE id = ?'
  ).bind(result.meta.last_row_id).first<VipTier>();

  return Json.created(created);
};

/** PUT /api/merchant/vip/tiers/:id */
export const updateVipTier: RouteHandler = async (request, env, _ctx, params) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const id = Number(params.id);
  if (!id) return Json.badRequest('Invalid id');

  const body = await readJsonBody<{
    name?: string;
    code?: string;
    level?: number;
    condition_type?: string;
    condition_value?: number;
    perks?: unknown;
  }>(request);
  if (body instanceof Response) return body;

  const existing = await env.DB.prepare(
    'SELECT * FROM vip_tiers WHERE id = ? AND tenant_id = ?'
  ).bind(id, ctx.tenantId).first<VipTier>();
  if (!existing) return Json.notFound('VIP tier not found');

  const name = body.name ?? existing.name;
  const code = body.code ?? existing.code;
  const level = body.level === undefined ? existing.level : Math.floor(Number(body.level));
  const conditionType = body.condition_type ?? existing.condition_type;
  const conditionValue =
    body.condition_value === undefined ? existing.condition_value : Math.floor(Number(body.condition_value));
  const perksStr =
    body.perks === undefined
      ? existing.perks
      : typeof body.perks === 'string'
      ? body.perks
      : JSON.stringify(body.perks);

  if (code !== existing.code) {
    const dup = await env.DB.prepare(
      'SELECT id FROM vip_tiers WHERE tenant_id = ? AND code = ? AND id != ?'
    ).bind(ctx.tenantId, code, id).first();
    if (dup) return Json.badRequest('Tier code already exists for this tenant');
  }

  await env.DB.prepare(
    `UPDATE vip_tiers SET name = ?, code = ?, level = ?, condition_type = ?, condition_value = ?, perks = ?, updated_at = datetime('now')
     WHERE id = ? AND tenant_id = ?`
  ).bind(name, code, level, conditionType, conditionValue, perksStr, id, ctx.tenantId).run();

  const updated = await env.DB.prepare(
    'SELECT * FROM vip_tiers WHERE id = ?'
  ).bind(id).first<VipTier>();

  return Json.ok(updated);
};

/** DELETE /api/merchant/vip/tiers/:id */
export const deleteVipTier: RouteHandler = async (request, env, _ctx, params) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const id = Number(params.id);
  if (!id) return Json.badRequest('Invalid id');

  const result = await env.DB.prepare(
    'DELETE FROM vip_tiers WHERE id = ? AND tenant_id = ?'
  ).bind(id, ctx.tenantId).run();

  if (result.meta.changes === 0) return Json.notFound('VIP tier not found');
  return Json.ok({ id, deleted: true });
};
