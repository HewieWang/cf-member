import type { Env, CustomerPoints, VipTier } from '../types';
import { safeJsonParse } from '../utils/auth';

/**
 * VIP 等级引擎
 * 负责：根据客户累计消费金额 / 累计积分，自动判定并升级等级
 */

export interface TierPerks {
  point_multiplier?: number;
  discount_rate?: number;
  [key: string]: unknown;
}

/**
 * 获取租户的所有 VIP 等级（按 level 倒序，方便从高到低匹配）
 */
export async function getTiersByTenant(env: Env, tenantId: number): Promise<VipTier[]> {
  const result = await env.DB.prepare(
    'SELECT * FROM vip_tiers WHERE tenant_id = ? ORDER BY level DESC'
  ).bind(tenantId).all<VipTier>();
  return result.results ?? [];
}

/**
 * 根据客户当前的累计消费 / 累计积分，匹配最高可达等级
 * - condition_type = spend_amount -> 用 lifetime_earned 或 total_spent
 * - condition_type = earned_points -> 用 lifetime_earned
 */
export function matchTier(
  customer: Pick<CustomerPoints, 'lifetime_earned' | 'total_spent'>,
  tiers: VipTier[]
): VipTier | null {
  if (!tiers.length) return null;

  for (const tier of tiers) {
    // 已经按 level 倒序排过
    let currentValue = 0;
    if (tier.condition_type === 'spend_amount') {
      // 同时支持累计消费和累计积分两种语义，取较大者更宽容
      currentValue = Math.max(customer.total_spent, customer.lifetime_earned);
    } else if (tier.condition_type === 'earned_points') {
      currentValue = customer.lifetime_earned;
    }
    if (currentValue >= tier.condition_value) {
      return tier;
    }
  }
  // 兜底返回最低等级（level 0）
  return [...tiers].sort((a, b) => a.level - b.level)[0] ?? null;
}

/**
 * 解析 perks JSON
 */
export function parsePerks(perksStr: string): TierPerks {
  return safeJsonParse<TierPerks>(perksStr) ?? { point_multiplier: 1, discount_rate: 0 };
}

/**
 * 获取客户当前生效的积分倍率
 */
export function getMultiplier(perks: TierPerks): number {
  const m = perks.point_multiplier;
  if (typeof m !== 'number' || m <= 0) return 1;
  return m;
}

/**
 * 检查并升级客户等级
 * 返回 { upgraded, from, to, tier }
 */
export async function evaluateAndUpgradeTier(
  env: Env,
  tenantId: number,
  customerId: string
): Promise<{
  upgraded: boolean;
  from: string;
  to: string;
  tier: VipTier | null;
}> {
  const customer = await env.DB.prepare(
    'SELECT current_tier, lifetime_earned, total_spent FROM customer_points WHERE tenant_id = ? AND customer_id = ?'
  ).bind(tenantId, customerId).first<Pick<CustomerPoints, 'current_tier' | 'lifetime_earned' | 'total_spent'>>();

  if (!customer) {
    return { upgraded: false, from: '', to: '', tier: null };
  }

  const tiers = await getTiersByTenant(env, tenantId);
  const matched = matchTier(customer, tiers);

  if (!matched) {
    return { upgraded: false, from: customer.current_tier, to: customer.current_tier, tier: null };
  }

  if (matched.code !== customer.current_tier) {
    await env.DB.prepare(
      "UPDATE customer_points SET current_tier = ?, updated_at = datetime('now') WHERE tenant_id = ? AND customer_id = ?"
    ).bind(matched.code, tenantId, customerId).run();

    return {
      upgraded: true,
      from: customer.current_tier,
      to: matched.code,
      tier: matched,
    };
  }

  return { upgraded: false, from: matched.code, to: matched.code, tier: matched };
}
