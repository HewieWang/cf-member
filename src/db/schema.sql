-- ============================================================================
-- Shopify 积分忠诚度平台 - D1 数据库 Schema
-- ============================================================================
-- 使用方法:
--   wrangler d1 execute loyalty-db --file=src/db/schema.sql          (远程)
--   wrangler d1 execute loyalty-db --local --file=src/db/schema.sql  (本地)
-- ============================================================================

-- --------------------------------------------------------------------------
-- 租户表（每个 Shopify 店铺一条记录）
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shopify_shop_id TEXT UNIQUE NOT NULL,         -- Shopify 店铺 ID
    shopify_domain TEXT UNIQUE NOT NULL,          -- store.myshopify.com
    access_token TEXT,                            -- Shopify OAuth Token
    shopify_plan TEXT,                            -- Shopify 套餐
    status TEXT DEFAULT 'active',                 -- active / inactive / suspended
    config TEXT DEFAULT '{}',                     -- JSON 配置（邮件开关等）
    installed_at TEXT DEFAULT (datetime('now')),  -- 应用安装时间
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- --------------------------------------------------------------------------
-- 会员积分表（每个客户在每个店铺下一条记录）
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customer_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    customer_id TEXT NOT NULL,                    -- Shopify 客户 ID
    email TEXT,                                   -- 客户邮箱
    balance INTEGER DEFAULT 0,                    -- 当前积分余额
    lifetime_earned INTEGER DEFAULT 0,            -- 累计赚取
    lifetime_spent INTEGER DEFAULT 0,             -- 累计消耗
    total_orders INTEGER DEFAULT 0,               -- 订单总数
    total_spent REAL DEFAULT 0,                   -- 累计消费金额
    current_tier TEXT DEFAULT 'bronze',           -- 当前等级
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(tenant_id, customer_id)
);

-- --------------------------------------------------------------------------
-- 积分交易记录
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS points_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    customer_id TEXT NOT NULL,
    amount INTEGER NOT NULL,                      -- 正=赚取，负=消耗
    type TEXT NOT NULL,                           -- earn / redeem / adjust / expire
    source TEXT,                                  -- 来源描述：order_123 / signup / birthday
    description TEXT,                             -- 可读描述
    reference_id TEXT,                            -- 关联的业务 ID（订单号、规则 ID 等）
    created_at TEXT DEFAULT (datetime('now'))
);

-- --------------------------------------------------------------------------
-- 赚取规则（商户自定义）
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS earning_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    name TEXT NOT NULL,                           -- 规则名称
    type TEXT NOT NULL,                           -- order_percent / order_fixed / signup / birthday / repeat_purchase
    config TEXT NOT NULL,                         -- JSON: {percent: 10, min_amount: 100}
    is_active INTEGER DEFAULT 1,
    priority INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- --------------------------------------------------------------------------
-- 消耗/兑换规则
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS redeem_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,                           -- discount / free_shipping
    points_required INTEGER NOT NULL,
    config TEXT NOT NULL,                         -- JSON: {discount_amount: 10, discount_type: fixed}
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- --------------------------------------------------------------------------
-- VIP 等级定义
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vip_tiers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    name TEXT NOT NULL,                           -- 青铜 / 白银 / 黄金 / 铂金
    code TEXT NOT NULL,                           -- bronze / silver / gold / platinum
    level INTEGER NOT NULL,                       -- 0, 1, 2, 3
    condition_type TEXT NOT NULL,                 -- spend_amount / earned_points
    condition_value INTEGER NOT NULL,             -- 阈值
    perks TEXT NOT NULL,                          -- JSON: {point_multiplier: 1.2, discount_rate: 5}
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- --------------------------------------------------------------------------
-- 索引
-- --------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_points_tenant_customer ON customer_points(tenant_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_points_tenant_email ON customer_points(tenant_id, email);
CREATE INDEX IF NOT EXISTS idx_points_tenant_tier ON customer_points(tenant_id, current_tier);
CREATE INDEX IF NOT EXISTS idx_transactions_tenant_customer ON points_transactions(tenant_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_transactions_tenant_type ON points_transactions(tenant_id, type);
CREATE INDEX IF NOT EXISTS idx_transactions_created ON points_transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_earning_rules_tenant ON earning_rules(tenant_id, is_active, priority);
CREATE INDEX IF NOT EXISTS idx_redeem_rules_tenant ON redeem_rules(tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_vip_tiers_tenant ON vip_tiers(tenant_id, level);
