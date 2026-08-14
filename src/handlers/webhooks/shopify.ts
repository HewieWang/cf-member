import type { Env, Tenant } from '../../types';
import { Json } from '../../utils/response';
import { verifyShopifyWebhook } from '../../utils/auth';
import { earnPointsForOrder, grantSignupBonus } from '../../services/points-engine';
import type { RouteHandler } from '../../utils/router';

/**
 * Shopify Webhook 处理
 * 路由：POST /webhooks/shopify
 *
 * 流程：
 * 1. 读取 raw body
 * 2. 校验 HMAC（X-Shopify-Hmac-Sha256）
 * 3. 通过 X-Shopify-Shop-Domain 识别租户
 * 4. 通过 X-Shopify-Topic 分发到具体逻辑
 */

interface ShopifyOrder {
  id: number | string;
  order_number?: number;
  customer?: {
    id: number | string;
    email?: string;
  } | null;
  email?: string | null;
  total_price: string;
  subtotal_price?: string;
  currency?: string;
}

interface ShopifyCustomer {
  id: number | string;
  email?: string;
  created_at?: string;
}

async function resolveTenantByDomain(
  env: Env,
  shopDomain: string | null
): Promise<Tenant | null> {
  if (!shopDomain) return null;
  return (
    (await env.DB.prepare('SELECT * FROM tenants WHERE shopify_domain = ?').bind(shopDomain.toLowerCase()).first<Tenant>()) ?? null
  );
}

export const shopifyWebhookHandler: RouteHandler = async (request, env) => {
  const rawBody = await request.text();
  const hmac = request.headers.get('X-Shopify-Hmac-Sha256') || '';
  const topic = request.headers.get('X-Shopify-Topic') || '';
  const shopDomain = request.headers.get('X-Shopify-Shop-Domain') || request.headers.get('X-Shopify-Domain');

  // 1. HMAC 校验
  const verifyEnabled = env.SHOPIFY_API_SECRET && env.SHOPIFY_API_SECRET !== 'change-me-to-your-shopify-api-secret';
  if (verifyEnabled) {
    const valid = await verifyShopifyWebhook(rawBody, hmac, env.SHOPIFY_API_SECRET);
    if (!valid) {
      return Json.unauthorized('Invalid Shopify webhook signature');
    }
  }

  if (!shopDomain) {
    return Json.badRequest('Missing X-Shopify-Shop-Domain header');
  }

  // 2. 识别租户
  const tenant = await resolveTenantByDomain(env, shopDomain);
  if (!tenant) {
    return Json.notFound(`Tenant not found for domain: ${shopDomain}`);
  }
  if (tenant.status !== 'active') {
    return Json.error('Tenant is not active', 403);
  }

  // 3. 解析 body
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return Json.badRequest('Invalid JSON payload');
  }

  // 4. 按 topic 分发
  try {
    switch (topic) {
      case 'orders/create':
      case 'orders/paid': {
        return await handleOrderCreate(env, tenant, payload as ShopifyOrder);
      }
      case 'customers/create': {
        return await handleCustomerCreate(env, tenant, payload as ShopifyCustomer);
      }
      case 'app/uninstalled': {
        return await handleAppUninstalled(env, tenant);
      }
      default:
        // 未识别的 topic，返回 200 表示已收到但不处理
        return Json.ok({ topic, ignored: true });
    }
  } catch (err) {
    console.error(`Webhook handler error [${topic}]:`, err);
    return Json.serverError(err instanceof Error ? err.message : 'Webhook handler error');
  }
};

/** orders/create 处理：根据赚取规则为客户增加积分 */
async function handleOrderCreate(env: Env, tenant: Tenant, order: ShopifyOrder): Promise<Response> {
  if (!order.customer || !order.customer.id) {
    return Json.ok({ skipped: true, reason: 'No customer in order' });
  }

  const totalPrice = parseFloat(order.total_price || '0');
  const subtotalPrice = order.subtotal_price ? parseFloat(order.subtotal_price) : undefined;

  const result = await earnPointsForOrder(env, tenant.id, {
    orderId: String(order.id),
    customerId: String(order.customer.id),
    email: order.customer.email ?? order.email ?? undefined,
    totalPrice,
    subtotalPrice,
    currency: order.currency,
  });

  return Json.ok({
    order_id: String(order.id),
    customer_id: String(order.customer.id),
    awarded: result.awarded,
    multiplier: result.multiplier,
    new_balance: result.newBalance,
    new_tier: result.newTier,
    upgraded: result.upgraded,
  });
}

/** customers/create 处理：新客户注册奖励 */
async function handleCustomerCreate(env: Env, tenant: Tenant, customer: ShopifyCustomer): Promise<Response> {
  if (!customer.id) {
    return Json.ok({ skipped: true, reason: 'No customer id' });
  }

  const result = await grantSignupBonus(env, tenant.id, String(customer.id), customer.email);

  return Json.ok({
    customer_id: String(customer.id),
    awarded: result.awarded,
    rule: result.ruleApplied?.name ?? null,
  });
}

/** app/uninstalled 处理：标记租户为 inactive */
async function handleAppUninstalled(env: Env, tenant: Tenant): Promise<Response> {
  await env.DB.prepare(
    "UPDATE tenants SET status = 'inactive', updated_at = datetime('now') WHERE id = ?"
  ).bind(tenant.id).run();

  return Json.ok({
    tenant_id: tenant.id,
    status: 'inactive',
    message: 'App uninstalled, tenant marked inactive',
  });
}
