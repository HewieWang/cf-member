/**
 * 全局类型定义
 */

/** Worker 环境变量 / 绑定 */
export interface Env {
  DB: D1Database;
  ADMIN_API_KEY: string;
  SHOPIFY_API_SECRET: string;
  ENVIRONMENT: string;
}

/** 统一 API 响应格式 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  pagination?: Pagination;
}

/** 分页信息 */
export interface Pagination {
  total: number;
  limit: number;
  offset: number;
}

/** 分页参数 */
export interface PaginationParams {
  limit: number;
  offset: number;
}

/** 数据库实体 */
export interface Tenant {
  id: number;
  shopify_shop_id: string;
  shopify_domain: string;
  access_token: string | null;
  shopify_plan: string | null;
  status: string;
  config: string;
  installed_at: string;
  created_at: string;
  updated_at: string;
}

export interface CustomerPoints {
  id: number;
  tenant_id: number;
  customer_id: string;
  email: string | null;
  balance: number;
  lifetime_earned: number;
  lifetime_spent: number;
  total_orders: number;
  total_spent: number;
  current_tier: string;
  created_at: string;
  updated_at: string;
}

export interface PointsTransaction {
  id: number;
  tenant_id: number;
  customer_id: string;
  amount: number;
  type: string;
  source: string | null;
  description: string | null;
  reference_id: string | null;
  created_at: string;
}

export interface EarningRule {
  id: number;
  tenant_id: number;
  name: string;
  type: string;
  config: string;
  is_active: number;
  priority: number;
  created_at: string;
  updated_at: string;
}

export interface RedeemRule {
  id: number;
  tenant_id: number;
  name: string;
  type: string;
  points_required: number;
  config: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface VipTier {
  id: number;
  tenant_id: number;
  name: string;
  code: string;
  level: number;
  condition_type: string;
  condition_value: number;
  perks: string;
  created_at: string;
  updated_at: string;
}

/** 租户上下文（从请求中解析得到） */
export interface TenantContext {
  tenantId: number;
  tenant: Tenant;
}
