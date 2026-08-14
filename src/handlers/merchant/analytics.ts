import type { Env } from '../../types';
import { Json } from '../../utils/response';
import { resolveTenant } from '../../utils/auth';
import type { RouteHandler } from '../../utils/router';

/** GET /api/merchant/analytics/overview */
export const getOverview: RouteHandler = async (request, env) => {
  const ctx = await resolveTenant(request, env);
  if (ctx instanceof Response) return ctx;

  const tenantId = ctx.tenantId;

  // 客户总数
  const customers = await env.DB.prepare(
    'SELECT COUNT(*) as cnt, COALESCE(SUM(balance),0) as total_balance, COALESCE(SUM(lifetime_earned),0) as total_earned, COALESCE(SUM(total_spent),0) as total_spent FROM customer_points WHERE tenant_id = ?'
  ).bind(tenantId).first<{ cnt: number; total_balance: number; total_earned: number; total_spent: number }>();

  // 今日新增积分
  const today = new Date().toISOString().slice(0, 10);
  const todayStats = await env.DB.prepare(
    `SELECT COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END),0) as earned_today,
            COALESCE(SUM(CASE WHEN amount < 0 THEN amount ELSE 0 END),0) as spent_today,
            COUNT(*) as tx_count_today
       FROM points_transactions
      WHERE tenant_id = ? AND date(created_at) = date(?)`
  ).bind(tenantId, today).first<{ earned_today: number; spent_today: number; tx_count_today: number }>();

  // 最近 7 天每日积分发放
  const last7d = await env.DB.prepare(
    `SELECT date(created_at) as date,
            COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END),0) as earned,
            COALESCE(SUM(CASE WHEN amount < 0 THEN ABS(amount) ELSE 0 END),0) as spent
       FROM points_transactions
      WHERE tenant_id = ? AND created_at >= date('now','-7 days')
      GROUP BY date(created_at)
      ORDER BY date DESC`
  ).bind(tenantId).all<{ date: string; earned: number; spent: number }>();

  // 等级分布
  const tierDist = await env.DB.prepare(
    `SELECT current_tier as tier, COUNT(*) as count
       FROM customer_points
      WHERE tenant_id = ?
      GROUP BY current_tier
      ORDER BY count DESC`
  ).bind(tenantId).all<{ tier: string; count: number }>();

  // 规则数量
  const rulesCount = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM earning_rules WHERE tenant_id = ? AND is_active = 1) as earning_rules,
       (SELECT COUNT(*) FROM redeem_rules WHERE tenant_id = ? AND is_active = 1) as redeem_rules,
       (SELECT COUNT(*) FROM vip_tiers WHERE tenant_id = ?) as vip_tiers`
  ).bind(tenantId, tenantId, tenantId).first<{ earning_rules: number; redeem_rules: number; vip_tiers: number }>();

  return Json.ok({
    tenant: {
      id: tenantId,
      domain: ctx.tenant.shopify_domain,
      status: ctx.tenant.status,
    },
    customers: {
      total: customers?.cnt ?? 0,
      total_balance: customers?.total_balance ?? 0,
      total_earned: customers?.total_earned ?? 0,
      total_spent_customers: customers?.total_spent ?? 0,
    },
    today: {
      date: today,
      earned: todayStats?.earned_today ?? 0,
      spent: todayStats?.spent_today ?? 0,
      transactions: todayStats?.tx_count_today ?? 0,
    },
    last_7_days: last7d.results ?? [],
    tier_distribution: tierDist.results ?? [],
    rules: {
      earning_active: rulesCount?.earning_rules ?? 0,
      redeem_active: rulesCount?.redeem_rules ?? 0,
      vip_tiers: rulesCount?.vip_tiers ?? 0,
    },
  });
};
