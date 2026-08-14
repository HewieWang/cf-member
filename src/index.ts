import type { Env } from './types';
import { Router } from './utils/router';
import { Json, withCors } from './utils/response';

// 商户端 - 规则
import {
  listEarningRules,
  createEarningRule,
  updateEarningRule,
  deleteEarningRule,
  listRedeemRules,
  createRedeemRule,
  updateRedeemRule,
  deleteRedeemRule,
} from './handlers/merchant/rules';

// 商户端 - VIP
import {
  listVipTiers,
  createVipTier,
  updateVipTier,
  deleteVipTier,
} from './handlers/merchant/vip';

// 商户端 - 客户
import {
  getCustomerPoints,
  getCustomerTransactions,
  listTenantTransactions,
  adjustCustomerPoints,
  listCustomers,
} from './handlers/merchant/customers';

// 商户端 - 统计
import { getOverview } from './handlers/merchant/analytics';

// 总后台
import {
  listTenants,
  getTenant,
  getTenantStats,
  getPlatformMetrics,
} from './handlers/admin/tenants';

// Webhooks
import { shopifyWebhookHandler } from './handlers/webhooks/shopify';

/** 路由表 */
const router = new Router();

// ---------------------------------------------------------------------------
// 健康检查 & 元信息
// ---------------------------------------------------------------------------
router.get('/', async (_req, env) => {
  return Json.ok({
    name: 'Shopify Loyalty Worker',
    version: '1.0.0',
    environment: env.ENVIRONMENT || 'unknown',
    time: new Date().toISOString(),
    docs: {
      merchant: '/api/merchant/*',
      admin: '/api/admin/*',
      webhook: '/webhooks/shopify',
    },
  });
});

router.get('/health', async () => {
  return Json.ok({ status: 'ok', time: new Date().toISOString() });
});

// ---------------------------------------------------------------------------
// 商户端 API
// ---------------------------------------------------------------------------
// 赚取规则
router.get('/api/merchant/rules/earning', listEarningRules);
router.post('/api/merchant/rules/earning', createEarningRule);
router.put('/api/merchant/rules/earning/:id', updateEarningRule);
router.delete('/api/merchant/rules/earning/:id', deleteEarningRule);

// 兑换规则
router.get('/api/merchant/rules/redeem', listRedeemRules);
router.post('/api/merchant/rules/redeem', createRedeemRule);
router.put('/api/merchant/rules/redeem/:id', updateRedeemRule);
router.delete('/api/merchant/rules/redeem/:id', deleteRedeemRule);

// VIP 等级
router.get('/api/merchant/vip/tiers', listVipTiers);
router.post('/api/merchant/vip/tiers', createVipTier);
router.put('/api/merchant/vip/tiers/:id', updateVipTier);
router.delete('/api/merchant/vip/tiers/:id', deleteVipTier);

// 客户
router.get('/api/merchant/customers', listCustomers);
router.get('/api/merchant/customers/:customer_id/points', getCustomerPoints);
router.get('/api/merchant/customers/:customer_id/transactions', getCustomerTransactions);
router.post('/api/merchant/customers/:customer_id/adjust', adjustCustomerPoints);

// 交易记录
router.get('/api/merchant/transactions', listTenantTransactions);

// 统计
router.get('/api/merchant/analytics/overview', getOverview);

// ---------------------------------------------------------------------------
// 总后台 API
// ---------------------------------------------------------------------------
router.get('/api/admin/tenants', listTenants);
router.get('/api/admin/tenants/:id', getTenant);
router.get('/api/admin/tenants/:id/stats', getTenantStats);
router.get('/api/admin/metrics', getPlatformMetrics);

// ---------------------------------------------------------------------------
// Shopify Webhook
// ---------------------------------------------------------------------------
router.post('/webhooks/shopify', shopifyWebhookHandler);

// ---------------------------------------------------------------------------
// Worker 入口
// ---------------------------------------------------------------------------
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // CORS 预检
    if (request.method === 'OPTIONS') {
      return withCors(new Response(null, { status: 204 }));
    }

    // 兜底：未匹配路由
    try {
      const res = await router.handle(request, env, ctx);
      return res;
    } catch (err) {
      console.error('Unhandled error:', err);
      return withCors(Json.serverError(err instanceof Error ? err.message : 'Unknown error'));
    }
  },
};
