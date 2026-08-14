import type { Env, Tenant } from '../../types';
import { Json } from '../../utils/response';
import { verifyAdmin, getPagination } from '../../utils/auth';
import type { RouteHandler } from '../../utils/router';

/** 总后台统一鉴权 */
function ensureAdmin(request: Request, env: Env): Response | null {
  if (!verifyAdmin(request, env)) {
    return Json.unauthorized('Invalid or missing admin API key. Provide X-API-Key header.');
  }
  return null;
}

/** GET /api/admin/tenants */
export const listTenants: RouteHandler = async (request, env, _ctx, _params, url) => {
  const auth = ensureAdmin(request, env);
  if (auth) return auth;

  const { limit, offset } = getPagination(url);
  const status = url.searchParams.get('status');
  const search = url.searchParams.get('search');

  const conditions: string[] = [];
  const binds: (string | number)[] = [];

  if (status) {
    conditions.push('status = ?');
    binds.push(status);
  }
  if (search) {
    conditions.push('(shopify_domain LIKE ? OR shopify_shop_id LIKE ?)');
    binds.push(`%${search}%`, `%${search}%`);
  }

  const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

  const countResult = await env.DB.prepare(
    `SELECT COUNT(*) as total FROM tenants ${where}`
  ).bind(...binds).first<{ total: number }>();

  const result = await env.DB.prepare(
    `SELECT id, shopify_shop_id, shopify_domain, shopify_plan, status, installed_at, created_at, updated_at
       FROM tenants ${where}
      ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).bind(...binds, limit, offset).all<Tenant>();

  return Json.ok(result.results ?? [], {
    total: countResult?.total ?? 0,
    limit,
    offset,
  });
};

/** GET /api/admin/tenants/:id */
export const getTenant: RouteHandler = async (request, env, _ctx, params) => {
  const auth = ensureAdmin(request, env);
  if (auth) return auth;

  const id = Number(params.id);
  if (!id) return Json.badRequest('Invalid id');

  const tenant = await env.DB.prepare(
    `SELECT id, shopify_shop_id, shopify_domain, shopify_plan, status, config, installed_at, created_at, updated_at
       FROM tenants WHERE id = ?`
  ).bind(id).first<Tenant>();

  if (!tenant) return Json.notFound('Tenant not found');

  // 附带统计
  const stats = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM customer_points WHERE tenant_id = ?) as customers,
       (SELECT COALESCE(SUM(balance),0) FROM customer_points WHERE tenant_id = ?) as total_balance,
       (SELECT COUNT(*) FROM points_transactions WHERE tenant_id = ?) as transactions,
       (SELECT COUNT(*) FROM earning_rules WHERE tenant_id = ?) as earning_rules,
       (SELECT COUNT(*) FROM redeem_rules WHERE tenant_id = ?) as redeem_rules,
       (SELECT COUNT(*) FROM vip_tiers WHERE tenant_id = ?) as vip_tiers`
  ).bind(id, id, id, id, id, id).first<{
    customers: number;
    total_balance: number;
    transactions: number;
    earning_rules: number;
    redeem_rules: number;
    vip_tiers: number;
  }>();

  return Json.ok({
    ...tenant,
    stats,
  });
};

/** GET /api/admin/tenants/:id/stats */
export const getTenantStats: RouteHandler = async (request, env, _ctx, params) => {
  const auth = ensureAdmin(request, env);
  if (auth) return auth;

  const id = Number(params.id);
  if (!id) return Json.badRequest('Invalid id');

  const tenant = await env.DB.prepare(
    'SELECT id, shopify_domain, status FROM tenants WHERE id = ?'
  ).bind(id).first<Tenant>();
  if (!tenant) return Json.notFound('Tenant not found');

  const basic = await env.DB.prepare(
    `SELECT
       COUNT(*) as customers,
       COALESCE(SUM(balance),0) as total_balance,
       COALESCE(SUM(lifetime_earned),0) as total_earned,
       COALESCE(SUM(lifetime_spent),0) as total_spent,
       COALESCE(SUM(total_orders),0) as total_orders,
       COALESCE(SUM(total_spent),0) as total_revenue
       FROM customer_points WHERE tenant_id = ?`
  ).bind(id).first<{
    customers: number;
    total_balance: number;
    total_earned: number;
    total_spent: number;
    total_orders: number;
    total_revenue: number;
  }>();

  const tx = await env.DB.prepare(
    `SELECT
       COUNT(*) as total,
       COALESCE(SUM(CASE WHEN amount > 0 THEN 1 ELSE 0 END),0) as earn_count,
       COALESCE(SUM(CASE WHEN amount < 0 THEN 1 ELSE 0 END),0) as redeem_count,
       COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END),0) as total_earned_via_tx,
       COALESCE(SUM(CASE WHEN amount < 0 THEN ABS(amount) ELSE 0 END),0) as total_spent_via_tx
       FROM points_transactions WHERE tenant_id = ?`
  ).bind(id).first<{
    total: number;
    earn_count: number;
    redeem_count: number;
    total_earned_via_tx: number;
    total_spent_via_tx: number;
  }>();

  const tierDist = await env.DB.prepare(
    `SELECT current_tier as tier, COUNT(*) as count
       FROM customer_points WHERE tenant_id = ?
      GROUP BY current_tier ORDER BY count DESC`
  ).bind(id).all<{ tier: string; count: number }>();

  const today = new Date().toISOString().slice(0, 10);
  const todayStats = await env.DB.prepare(
    `SELECT COUNT(*) as tx_count,
            COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END),0) as earned_today
       FROM points_transactions
      WHERE tenant_id = ? AND date(created_at) = date(?)`
  ).bind(id, today).first<{ tx_count: number; earned_today: number }>();

  return Json.ok({
    tenant_id: id,
    shopify_domain: tenant.shopify_domain,
    status: tenant.status,
    customers: basic?.customers ?? 0,
    points: {
      balance: basic?.total_balance ?? 0,
      lifetime_earned: basic?.total_earned ?? 0,
      lifetime_spent: basic?.total_spent ?? 0,
    },
    orders: {
      total_orders: basic?.total_orders ?? 0,
      total_revenue: basic?.total_revenue ?? 0,
    },
    transactions: {
      total: tx?.total ?? 0,
      earn_count: tx?.earn_count ?? 0,
      redeem_count: tx?.redeem_count ?? 0,
      total_earned_via_tx: tx?.total_earned_via_tx ?? 0,
      total_spent_via_tx: tx?.total_spent_via_tx ?? 0,
    },
    today: {
      date: today,
      tx_count: todayStats?.tx_count ?? 0,
      earned: todayStats?.earned_today ?? 0,
    },
    tier_distribution: tierDist.results ?? [],
  });
};

/** GET /api/admin/metrics */
export const getPlatformMetrics: RouteHandler = async (request, env) => {
  const auth = ensureAdmin(request, env);
  if (auth) return auth;

  const tenants = await env.DB.prepare(
    `SELECT
       COUNT(*) as total,
       SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) as active,
       SUM(CASE WHEN status='inactive' THEN 1 ELSE 0 END) as inactive,
       SUM(CASE WHEN status='suspended' THEN 1 ELSE 0 END) as suspended
       FROM tenants`
  ).first<{ total: number; active: number; inactive: number; suspended: number }>();

  const customers = await env.DB.prepare(
    `SELECT
       COUNT(*) as total_customers,
       COALESCE(SUM(balance),0) as total_balance,
       COALESCE(SUM(lifetime_earned),0) as total_earned,
       COALESCE(SUM(lifetime_spent),0) as total_spent,
       COALESCE(SUM(total_spent),0) as total_revenue
       FROM customer_points`
  ).first<{
    total_customers: number;
    total_balance: number;
    total_earned: number;
    total_spent: number;
    total_revenue: number;
  }>();

  const transactions = await env.DB.prepare(
    `SELECT
       COUNT(*) as total,
       COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END),0) as total_earned,
       COALESCE(SUM(CASE WHEN amount < 0 THEN ABS(amount) ELSE 0 END),0) as total_spent
       FROM points_transactions`
  ).first<{ total: number; total_earned: number; total_spent: number }>();

  const today = new Date().toISOString().slice(0, 10);
  const todayStats = await env.DB.prepare(
    `SELECT COUNT(*) as tx_count,
            COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END),0) as earned_today
       FROM points_transactions
      WHERE date(created_at) = date(?)`
  ).bind(today).first<{ tx_count: number; earned_today: number }>();

  // Top 10 租户（按客户数）
  const topTenants = await env.DB.prepare(
    `SELECT t.id, t.shopify_domain, t.status,
            COUNT(cp.id) as customers,
            COALESCE(SUM(cp.balance),0) as total_balance,
            COALESCE(SUM(cp.total_spent),0) as total_revenue
       FROM tenants t
       LEFT JOIN customer_points cp ON cp.tenant_id = t.id
      GROUP BY t.id
      ORDER BY customers DESC
      LIMIT 10`
  ).all<{
    id: number;
    shopify_domain: string;
    status: string;
    customers: number;
    total_balance: number;
    total_revenue: number;
  }>();

  return Json.ok({
    tenants: {
      total: tenants?.total ?? 0,
      active: tenants?.active ?? 0,
      inactive: tenants?.inactive ?? 0,
      suspended: tenants?.suspended ?? 0,
    },
    customers: {
      total: customers?.total_customers ?? 0,
      total_balance: customers?.total_balance ?? 0,
      total_earned: customers?.total_earned ?? 0,
      total_spent: customers?.total_spent ?? 0,
    },
    transactions: {
      total: transactions?.total ?? 0,
      total_earned: transactions?.total_earned ?? 0,
      total_spent: transactions?.total_spent ?? 0,
    },
    revenue: {
      total: customers?.total_revenue ?? 0,
    },
    today: {
      date: today,
      tx_count: todayStats?.tx_count ?? 0,
      earned: todayStats?.earned_today ?? 0,
    },
    top_tenants: topTenants.results ?? [],
  });
};
