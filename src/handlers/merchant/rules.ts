import type { Env, EarningRule, RedeemRule } from '../../types';
import { Json } from '../../utils/response';
import { resolveTenant, getPagination, readJsonBody } from '../../utils/auth';
import type { RouteHandler } from '../../utils/router';

// ============================================================================
// 赚取规则 CRUD
// ============================================================================

/** GET /api/merchant/rules/earning */
export const listEarningRules: RouteHandler = async (request, env) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const result = await env.DB.prepare(
    'SELECT * FROM earning_rules WHERE tenant_id = ? ORDER BY priority DESC, id ASC'
  ).bind(ctx.tenantId).all<EarningRule>();

  return Json.ok(result.results ?? []);
};

/** POST /api/merchant/rules/earning */
export const createEarningRule: RouteHandler = async (request, env) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const body = await readJsonBody<{
    name?: string;
    type?: string;
    config?: unknown;
    is_active?: boolean;
    priority?: number;
  }>(request);
  if (body instanceof Response) return body;

  if (!body.name || !body.type || !body.config) {
    return Json.badRequest('name, type, config are required');
  }

  const allowedTypes = ['order_percent', 'order_fixed', 'signup', 'birthday', 'repeat_purchase'];
  if (!allowedTypes.includes(body.type)) {
    return Json.badRequest(`Invalid type. Allowed: ${allowedTypes.join(', ')}`);
  }

  const configStr = typeof body.config === 'string' ? body.config : JSON.stringify(body.config);
  const isActive = body.is_active === false ? 0 : 1;
  const priority = Math.floor(Number(body.priority ?? 0)) || 0;

  const result = await env.DB.prepare(
    `INSERT INTO earning_rules (tenant_id, name, type, config, is_active, priority)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(ctx.tenantId, body.name, body.type, configStr, isActive, priority).run();

  const created = await env.DB.prepare(
    'SELECT * FROM earning_rules WHERE id = ?'
  ).bind(result.meta.last_row_id).first<EarningRule>();

  return Json.created(created);
};

/** PUT /api/merchant/rules/earning/:id */
export const updateEarningRule: RouteHandler = async (request, env, _ctx, params) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const id = Number(params.id);
  if (!id) return Json.badRequest('Invalid id');

  const body = await readJsonBody<{
    name?: string;
    type?: string;
    config?: unknown;
    is_active?: boolean;
    priority?: number;
  }>(request);
  if (body instanceof Response) return body;

  const existing = await env.DB.prepare(
    'SELECT * FROM earning_rules WHERE id = ? AND tenant_id = ?'
  ).bind(id, ctx.tenantId).first<EarningRule>();
  if (!existing) return Json.notFound('Earning rule not found');

  const name = body.name ?? existing.name;
  const type = body.type ?? existing.type;
  const configStr =
    body.config === undefined
      ? existing.config
      : typeof body.config === 'string'
      ? body.config
      : JSON.stringify(body.config);
  const isActive =
    body.is_active === undefined ? existing.is_active : body.is_active === false ? 0 : 1;
  const priority =
    body.priority === undefined ? existing.priority : Math.floor(Number(body.priority)) || 0;

  await env.DB.prepare(
    `UPDATE earning_rules SET name = ?, type = ?, config = ?, is_active = ?, priority = ?, updated_at = datetime('now')
     WHERE id = ? AND tenant_id = ?`
  ).bind(name, type, configStr, isActive, priority, id, ctx.tenantId).run();

  const updated = await env.DB.prepare(
    'SELECT * FROM earning_rules WHERE id = ?'
  ).bind(id).first<EarningRule>();

  return Json.ok(updated);
};

/** DELETE /api/merchant/rules/earning/:id */
export const deleteEarningRule: RouteHandler = async (request, env, _ctx, params) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const id = Number(params.id);
  if (!id) return Json.badRequest('Invalid id');

  const result = await env.DB.prepare(
    'DELETE FROM earning_rules WHERE id = ? AND tenant_id = ?'
  ).bind(id, ctx.tenantId).run();

  if (result.meta.changes === 0) return Json.notFound('Earning rule not found');
  return Json.ok({ id, deleted: true });
};

// ============================================================================
// 兑换规则 CRUD
// ============================================================================

/** GET /api/merchant/rules/redeem */
export const listRedeemRules: RouteHandler = async (request, env) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const result = await env.DB.prepare(
    'SELECT * FROM redeem_rules WHERE tenant_id = ? ORDER BY points_required ASC, id ASC'
  ).bind(ctx.tenantId).all<RedeemRule>();

  return Json.ok(result.results ?? []);
};

/** POST /api/merchant/rules/redeem */
export const createRedeemRule: RouteHandler = async (request, env) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const body = await readJsonBody<{
    name?: string;
    type?: string;
    points_required?: number;
    config?: unknown;
    is_active?: boolean;
  }>(request);
  if (body instanceof Response) return body;

  if (!body.name || !body.type || body.points_required === undefined || !body.config) {
    return Json.badRequest('name, type, points_required, config are required');
  }

  const allowedTypes = ['discount', 'free_shipping'];
  if (!allowedTypes.includes(body.type)) {
    return Json.badRequest(`Invalid type. Allowed: ${allowedTypes.join(', ')}`);
  }

  const configStr = typeof body.config === 'string' ? body.config : JSON.stringify(body.config);
  const isActive = body.is_active === false ? 0 : 1;
  const pointsRequired = Math.floor(Number(body.points_required));
  if (pointsRequired <= 0) return Json.badRequest('points_required must be positive');

  const result = await env.DB.prepare(
    `INSERT INTO redeem_rules (tenant_id, name, type, points_required, config, is_active)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(ctx.tenantId, body.name, body.type, pointsRequired, configStr, isActive).run();

  const created = await env.DB.prepare(
    'SELECT * FROM redeem_rules WHERE id = ?'
  ).bind(result.meta.last_row_id).first<RedeemRule>();

  return Json.created(created);
};

/** PUT /api/merchant/rules/redeem/:id */
export const updateRedeemRule: RouteHandler = async (request, env, _ctx, params) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const id = Number(params.id);
  if (!id) return Json.badRequest('Invalid id');

  const body = await readJsonBody<{
    name?: string;
    type?: string;
    points_required?: number;
    config?: unknown;
    is_active?: boolean;
  }>(request);
  if (body instanceof Response) return body;

  const existing = await env.DB.prepare(
    'SELECT * FROM redeem_rules WHERE id = ? AND tenant_id = ?'
  ).bind(id, ctx.tenantId).first<RedeemRule>();
  if (!existing) return Json.notFound('Redeem rule not found');

  const name = body.name ?? existing.name;
  const type = body.type ?? existing.type;
  const pointsRequired =
    body.points_required === undefined ? existing.points_required : Math.floor(Number(body.points_required));
  if (pointsRequired <= 0) return Json.badRequest('points_required must be positive');

  const configStr =
    body.config === undefined
      ? existing.config
      : typeof body.config === 'string'
      ? body.config
      : JSON.stringify(body.config);
  const isActive =
    body.is_active === undefined ? existing.is_active : body.is_active === false ? 0 : 1;

  await env.DB.prepare(
    `UPDATE redeem_rules SET name = ?, type = ?, points_required = ?, config = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ? AND tenant_id = ?`
  ).bind(name, type, pointsRequired, configStr, isActive, id, ctx.tenantId).run();

  const updated = await env.DB.prepare(
    'SELECT * FROM redeem_rules WHERE id = ?'
  ).bind(id).first<RedeemRule>();

  return Json.ok(updated);
};

/** DELETE /api/merchant/rules/redeem/:id */
export const deleteRedeemRule: RouteHandler = async (request, env, _ctx, params) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const id = Number(params.id);
  if (!id) return Json.badRequest('Invalid id');

  const result = await env.DB.prepare(
    'DELETE FROM redeem_rules WHERE id = ? AND tenant_id = ?'
  ).bind(id, ctx.tenantId).run();

  if (result.meta.changes === 0) return Json.notFound('Redeem rule not found');
  return Json.ok({ id, deleted: true });
};

/** 获取分页（占位以避免未使用警告） */
void getPagination;
