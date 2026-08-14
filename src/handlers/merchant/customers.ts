import type { Env, CustomerPoints, PointsTransaction } from '../../types';
import { Json } from '../../utils/response';
import { resolveTenant, getPagination, readJsonBody } from '../../utils/auth';
import { adjustPoints } from '../../services/points-engine';
import type { RouteHandler } from '../../utils/router';

/** GET /api/merchant/customers/:customer_id/points */
export const getCustomerPoints: RouteHandler = async (request, env, _ctx, params) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const customerId = params.customer_id;
  if (!customerId) return Json.badRequest('customer_id is required');

  const customer = await env.DB.prepare(
    'SELECT * FROM customer_points WHERE tenant_id = ? AND customer_id = ?'
  ).bind(ctx.tenantId, customerId).first<CustomerPoints>();

  if (!customer) return Json.notFound('Customer not found');

  return Json.ok({
    customer_id: customer.customer_id,
    email: customer.email,
    balance: customer.balance,
    lifetime_earned: customer.lifetime_earned,
    lifetime_spent: customer.lifetime_spent,
    total_orders: customer.total_orders,
    total_spent: customer.total_spent,
    current_tier: customer.current_tier,
    created_at: customer.created_at,
    updated_at: customer.updated_at,
  });
};

/** GET /api/merchant/customers/:customer_id/transactions */
export const getCustomerTransactions: RouteHandler = async (request, env, _ctx, params, url) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const customerId = params.customer_id;
  if (!customerId) return Json.badRequest('customer_id is required');

  const { limit, offset } = getPagination(url);

  const countResult = await env.DB.prepare(
    'SELECT COUNT(*) as total FROM points_transactions WHERE tenant_id = ? AND customer_id = ?'
  ).bind(ctx.tenantId, customerId).first<{ total: number }>();

  const result = await env.DB.prepare(
    `SELECT * FROM points_transactions WHERE tenant_id = ? AND customer_id = ?
     ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
  ).bind(ctx.tenantId, customerId, limit, offset).all<PointsTransaction>();

  return Json.ok(result.results ?? [], {
    total: countResult?.total ?? 0,
    limit,
    offset,
  });
};

/** GET /api/merchant/transactions */
export const listTenantTransactions: RouteHandler = async (request, env, _ctx, _params, url) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const { limit, offset } = getPagination(url);
  const startDate = url.searchParams.get('start_date');
  const endDate = url.searchParams.get('end_date');
  const customerId = url.searchParams.get('customer_id');
  const type = url.searchParams.get('type');

  const conditions: string[] = ['tenant_id = ?'];
  const binds: (string | number)[] = [ctx.tenantId];

  if (startDate) {
    conditions.push('created_at >= ?');
    binds.push(startDate);
  }
  if (endDate) {
    conditions.push('created_at <= ?');
    binds.push(endDate);
  }
  if (customerId) {
    conditions.push('customer_id = ?');
    binds.push(customerId);
  }
  if (type) {
    conditions.push('type = ?');
    binds.push(type);
  }

  const where = conditions.join(' AND ');

  const countResult = await env.DB.prepare(
    `SELECT COUNT(*) as total FROM points_transactions WHERE ${where}`
  ).bind(...binds).first<{ total: number }>();

  const result = await env.DB.prepare(
    `SELECT * FROM points_transactions WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
  ).bind(...binds, limit, offset).all<PointsTransaction>();

  return Json.ok(result.results ?? [], {
    total: countResult?.total ?? 0,
    limit,
    offset,
  });
};

/** POST /api/merchant/customers/:customer_id/adjust */
export const adjustCustomerPoints: RouteHandler = async (request, env, _ctx, params) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const customerId = params.customer_id;
  if (!customerId) return Json.badRequest('customer_id is required');

  const body = await readJsonBody<{ amount?: number; description?: string }>(request);
  if (body instanceof Response) return body;

  if (body.amount === undefined || typeof body.amount !== 'number' || body.amount === 0) {
    return Json.badRequest('amount (non-zero integer) is required');
  }

  const result = await adjustPoints(
    env,
    ctx.tenantId,
    customerId,
    Math.floor(body.amount),
    body.description ?? '管理员手动调整',
    'merchant'
  );

  return Json.ok({
    customer_id: customerId,
    new_balance: result.newBalance,
  });
};

/** GET /api/merchant/customers - 列表查询（额外补充接口，便于商户后台展示客户列表） */
export const listCustomers: RouteHandler = async (request, env, _ctx, _params, url) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const { limit, offset } = getPagination(url);
  const tier = url.searchParams.get('tier');
  const search = url.searchParams.get('search');

  const conditions: string[] = ['tenant_id = ?'];
  const binds: (string | number)[] = [ctx.tenantId];

  if (tier) {
    conditions.push('current_tier = ?');
    binds.push(tier);
  }
  if (search) {
    conditions.push('(customer_id LIKE ? OR email LIKE ?)');
    binds.push(`%${search}%`, `%${search}%`);
  }

  const where = conditions.join(' AND ');

  const countResult = await env.DB.prepare(
    `SELECT COUNT(*) as total FROM customer_points WHERE ${where}`
  ).bind(...binds).first<{ total: number }>();

  const result = await env.DB.prepare(
    `SELECT * FROM customer_points WHERE ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`
  ).bind(...binds, limit, offset).all<CustomerPoints>();

  return Json.ok(result.results ?? [], {
    total: countResult?.total ?? 0,
    limit,
    offset,
  });
};
