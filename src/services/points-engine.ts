import type { Env, EarningRule, CustomerPoints } from '../types';
import { safeJsonParse } from '../utils/auth';
import { getTiersByTenant, parsePerks, getMultiplier, matchTier, evaluateAndUpgradeTier } from './tier-engine';

/**
 * 积分引擎
 * 负责所有积分计算、增减、记录交易、自动升级等级
 */

export interface OrderContext {
  orderId: string;
  customerId: string;
  email?: string;
  totalPrice: number; // 订单金额
  subtotalPrice?: number;
  currency?: string;
}

export interface EarnResult {
  awarded: number;
  ruleApplied: EarningRule | null;
  multiplier: number;
  newBalance: number;
  newTier: string | null;
  upgraded: boolean;
}

/** 获取租户的所有启用赚取规则（按优先级倒序） */
export async function getActiveEarningRules(
  env: Env,
  tenantId: number
): Promise<EarningRule[]> {
  const result = await env.DB.prepare(
    'SELECT * FROM earning_rules WHERE tenant_id = ? AND is_active = 1 ORDER BY priority DESC, id ASC'
  ).bind(tenantId).all<EarningRule>();
  return result.results ?? [];
}

/** 获取或自动创建客户积分记录 */
export async function getOrCreateCustomer(
  env: Env,
  tenantId: number,
  customerId: string,
  email?: string
): Promise<CustomerPoints> {
  const existing = await env.DB.prepare(
    'SELECT * FROM customer_points WHERE tenant_id = ? AND customer_id = ?'
  ).bind(tenantId, customerId).first<CustomerPoints>();

  if (existing) return existing;

  await env.DB.prepare(
    `INSERT INTO customer_points (tenant_id, customer_id, email, balance, lifetime_earned, lifetime_spent, total_orders, total_spent, current_tier)
     VALUES (?, ?, ?, 0, 0, 0, 0, 0, 'bronze')`
  ).bind(tenantId, customerId, email ?? null).run();

  const created = await env.DB.prepare(
    'SELECT * FROM customer_points WHERE tenant_id = ? AND customer_id = ?'
  ).bind(tenantId, customerId).first<CustomerPoints>();

  if (!created) throw new Error('Failed to create customer points record');
  return created;
}

/** 记录一条交易并更新余额 */
async function recordTransaction(
  env: Env,
  tenantId: number,
  customerId: string,
  amount: number,
  type: 'earn' | 'redeem' | 'adjust' | 'expire',
  source: string | null,
  description: string | null,
  referenceId: string | null
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO points_transactions (tenant_id, customer_id, amount, type, source, description, reference_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(tenantId, customerId, amount, type, source, description, referenceId).run();
}

/** 更新客户积分余额与累计统计 */
async function updateCustomerBalance(
  env: Env,
  tenantId: number,
  customerId: string,
  amount: number,
  extra?: { addOrders?: number; addSpent?: number }
): Promise<void> {
  // 顺序构造 SET 子句与对应绑定值，避免位置错乱
  const sets: string[] = ['balance = balance + ?', "updated_at = datetime('now')"];
  const binds: (string | number)[] = [amount];

  if (amount > 0) {
    sets.push('lifetime_earned = lifetime_earned + ?');
    binds.push(amount);
  } else if (amount < 0) {
    sets.push('lifetime_spent = lifetime_spent + ?');
    binds.push(-amount);
  }

  if (extra?.addOrders) {
    sets.push('total_orders = total_orders + ?');
    binds.push(extra.addOrders);
  }
  if (extra?.addSpent) {
    sets.push('total_spent = total_spent + ?');
    binds.push(extra.addSpent);
  }

  binds.push(tenantId, customerId);

  await env.DB.prepare(
    `UPDATE customer_points SET ${sets.join(', ')} WHERE tenant_id = ? AND customer_id = ?`
  ).bind(...binds).run();
}

/**
 * 计算订单应得积分（基于赚取规则）
 * - 多条 order_percent / order_fixed 可叠加，但相同类型仅取优先级最高的一条
 * - 应用 VIP 等级倍率
 */
export function calculateOrderPoints(
  order: OrderContext,
  rules: EarningRule[],
  customer: Pick<CustomerPoints, 'lifetime_earned' | 'total_spent'>
): { amount: number; matchedRule: EarningRule | null; multiplier: number } {
  let amount = 0;
  let matchedRule: EarningRule | null = null;
  const usedTypes = new Set<string>();

  for (const rule of rules) {
    // 同类型只取优先级最高（rules 已经按 priority 倒序）
    if (usedTypes.has(rule.type) && (rule.type === 'order_percent' || rule.type === 'order_fixed')) {
      continue;
    }
    const cfg = safeJsonParse<Record<string, unknown>>(rule.config) ?? {};
    const baseAmount = order.subtotalPrice ?? order.totalPrice;
    const minAmount = Number(cfg.min_order_amount ?? cfg.min_amount ?? 0);

    if (baseAmount < minAmount) continue;

    let earned = 0;
    switch (rule.type) {
      case 'order_percent': {
        const percent = Number(cfg.percent ?? 0);
        earned = Math.floor((baseAmount * percent) / 100);
        usedTypes.add(rule.type);
        break;
      }
      case 'order_fixed': {
        earned = Math.floor(Number(cfg.points ?? 0));
        usedTypes.add(rule.type);
        break;
      }
      default:
        continue;
    }

    if (earned > 0) {
      amount += earned;
      if (!matchedRule) matchedRule = rule;
    }
  }

  // VIP 倍率
  let multiplier = 1;
  // 等级判定需要客户数据，这里在调用方应用更清晰
  return { amount, matchedRule, multiplier };
}

/**
 * 主入口：处理订单赚积分
 */
export async function earnPointsForOrder(
  env: Env,
  tenantId: number,
  order: OrderContext
): Promise<EarnResult> {
  const customer = await getOrCreateCustomer(env, tenantId, order.customerId, order.email);
  const rules = await getActiveEarningRules(env, tenantId);

  // 计算订单基础积分
  const calc = calculateOrderPoints(order, rules, customer);

  // VIP 倍率
  const tiers = await getTiersByTenant(env, tenantId);
  const matchedTier = matchTier(customer, tiers);
  const multiplier = matchedTier ? getMultiplier(parsePerks(matchedTier.perks)) : 1;
  const finalAmount = Math.floor(calc.amount * multiplier);

  if (finalAmount <= 0) {
    return {
      awarded: 0,
      ruleApplied: calc.matchedRule,
      multiplier,
      newBalance: customer.balance,
      newTier: customer.current_tier,
      upgraded: false,
    };
  }

  // 更新余额 + 订单统计 + 交易记录
  await updateCustomerBalance(env, tenantId, order.customerId, finalAmount, {
    addOrders: 1,
    addSpent: order.totalPrice,
  });

  await recordTransaction(
    env,
    tenantId,
    order.customerId,
    finalAmount,
    'earn',
    `order_${order.orderId}`,
    `订单消费返积分 (${calc.matchedRule?.name ?? 'n/a'})`,
    calc.matchedRule ? `rule_${calc.matchedRule.id}` : null
  );

  // 重复购买奖励
  await grantRepeatPurchaseBonus(env, tenantId, order.customerId, customer.total_orders + 1);

  // 等级升级检查
  const newCustomer = await env.DB.prepare(
    'SELECT balance, current_tier FROM customer_points WHERE tenant_id = ? AND customer_id = ?'
  ).bind(tenantId, order.customerId).first<Pick<CustomerPoints, 'balance' | 'current_tier'>>();

  // 升级检测
  const upgradeResult = await evaluateAndUpgradeTier(env, tenantId, order.customerId);

  return {
    awarded: finalAmount,
    ruleApplied: calc.matchedRule,
    multiplier,
    newBalance: newCustomer?.balance ?? customer.balance + finalAmount,
    newTier: upgradeResult.to || customer.current_tier,
    upgraded: upgradeResult.upgraded,
  };
}

/**
 * 注册奖励：检查是否首单/新客户
 */
export async function grantSignupBonus(
  env: Env,
  tenantId: number,
  customerId: string,
  email?: string
): Promise<{ awarded: number; ruleApplied: EarningRule | null }> {
  const customer = await getOrCreateCustomer(env, tenantId, customerId, email);
  // 已有交易记录说明不是新客户
  const existingTx = await env.DB.prepare(
    "SELECT COUNT(*) as cnt FROM points_transactions WHERE tenant_id = ? AND customer_id = ? AND source = 'signup'"
  ).bind(tenantId, customerId).first<{ cnt: number }>();

  if (existingTx && existingTx.cnt > 0) {
    return { awarded: 0, ruleApplied: null };
  }

  const rules = await getActiveEarningRules(env, tenantId);
  const rule = rules.find((r) => r.type === 'signup');
  if (!rule) return { awarded: 0, ruleApplied: null };

  const cfg = safeJsonParse<Record<string, unknown>>(rule.config) ?? {};
  const points = Math.floor(Number(cfg.points ?? 0));
  if (points <= 0) return { awarded: 0, ruleApplied: rule };

  await updateCustomerBalance(env, tenantId, customerId, points);
  await recordTransaction(
    env,
    tenantId,
    customerId,
    points,
    'earn',
    'signup',
    '新用户注册奖励',
    `rule_${rule.id}`
  );

  return { awarded: points, ruleApplied: rule };
}

/**
 * 生日奖励
 */
export async function grantBirthdayBonus(
  env: Env,
  tenantId: number,
  customerId: string,
  email?: string
): Promise<{ awarded: number; ruleApplied: EarningRule | null }> {
  await getOrCreateCustomer(env, tenantId, customerId, email);

  const rules = await getActiveEarningRules(env, tenantId);
  const rule = rules.find((r) => r.type === 'birthday');
  if (!rule) return { awarded: 0, ruleApplied: null };

  const cfg = safeJsonParse<Record<string, unknown>>(rule.config) ?? {};
  const points = Math.floor(Number(cfg.points ?? 0));
  if (points <= 0) return { awarded: 0, ruleApplied: rule };

  await updateCustomerBalance(env, tenantId, customerId, points);
  await recordTransaction(
    env,
    tenantId,
    customerId,
    points,
    'earn',
    'birthday',
    '生日礼积分',
    `rule_${rule.id}`
  );

  return { awarded: points, ruleApplied: rule };
}

/**
 * 重复购买奖励
 * 当 total_orders 达到规则配置的 required_orders 时发放一次
 */
async function grantRepeatPurchaseBonus(
  env: Env,
  tenantId: number,
  customerId: string,
  currentOrderCount: number
): Promise<{ awarded: number; ruleApplied: EarningRule | null }> {
  const rules = await getActiveEarningRules(env, tenantId);
  const rule = rules.find((r) => r.type === 'repeat_purchase');
  if (!rule) return { awarded: 0, ruleApplied: null };

  const cfg = safeJsonParse<Record<string, unknown>>(rule.config) ?? {};
  const requiredOrders = Math.floor(Number(cfg.required_orders ?? 0));
  const points = Math.floor(Number(cfg.points ?? 0));
  if (requiredOrders <= 0 || points <= 0) return { awarded: 0, ruleApplied: rule };

  if (currentOrderCount < requiredOrders) return { awarded: 0, ruleApplied: rule };
  if (currentOrderCount % requiredOrders !== 0) return { awarded: 0, ruleApplied: rule };

  // 防重：检查是否已经为该 milestone 发放过
  const ref = `rule_${rule.id}_orders_${currentOrderCount}`;
  const dup = await env.DB.prepare(
    'SELECT COUNT(*) as cnt FROM points_transactions WHERE tenant_id = ? AND customer_id = ? AND reference_id = ?'
  ).bind(tenantId, customerId, ref).first<{ cnt: number }>();
  if (dup && dup.cnt > 0) return { awarded: 0, ruleApplied: rule };

  await updateCustomerBalance(env, tenantId, customerId, points);
  await recordTransaction(
    env,
    tenantId,
    customerId,
    points,
    'earn',
    'repeat_purchase',
    `重复购买奖励 (累计 ${currentOrderCount} 单)`,
    ref
  );

  return { awarded: points, ruleApplied: rule };
}

/**
 * 兑换积分（折扣/免运费）
 */
export async function redeemPoints(
  env: Env,
  tenantId: number,
  customerId: string,
  pointsRequired: number,
  redeemName: string,
  referenceId: string,
  config?: Record<string, unknown>
): Promise<{ success: boolean; newBalance: number; message?: string }> {
  if (pointsRequired <= 0) {
    return { success: false, newBalance: 0, message: 'Invalid points required' };
  }

  const customer = await env.DB.prepare(
    'SELECT balance FROM customer_points WHERE tenant_id = ? AND customer_id = ?'
  ).bind(tenantId, customerId).first<Pick<CustomerPoints, 'balance'>>();

  if (!customer) {
    return { success: false, newBalance: 0, message: 'Customer not found' };
  }

  if (customer.balance < pointsRequired) {
    return {
      success: false,
      newBalance: customer.balance,
      message: 'Insufficient balance',
    };
  }

  await updateCustomerBalance(env, tenantId, customerId, -pointsRequired);
  await recordTransaction(
    env,
    tenantId,
    customerId,
    -pointsRequired,
    'redeem',
    `redeem_${referenceId}`,
    redeemName,
    config ? JSON.stringify(config) : null
  );

  return { success: true, newBalance: customer.balance - pointsRequired };
}

/**
 * 管理员手动调整积分
 */
export async function adjustPoints(
  env: Env,
  tenantId: number,
  customerId: string,
  amount: number,
  description: string,
  operator: string = 'admin'
): Promise<{ newBalance: number }> {
  await getOrCreateCustomer(env, tenantId, customerId);
  await updateCustomerBalance(env, tenantId, customerId, amount);
  await recordTransaction(
    env,
    tenantId,
    customerId,
    amount,
    'adjust',
    'manual',
    description || `管理员手动调整 (${operator})`,
    `${operator}_${Date.now()}`
  );

  const updated = await env.DB.prepare(
    'SELECT balance FROM customer_points WHERE tenant_id = ? AND customer_id = ?'
  ).bind(tenantId, customerId).first<Pick<CustomerPoints, 'balance'>>();

  return { newBalance: updated?.balance ?? 0 };
}
