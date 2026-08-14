-- ============================================================================
-- Migration 0001: 初始 Schema
-- 由 `wrangler d1 migrations apply loyalty-db` 自动执行
-- ============================================================================

-- 租户表（每个 Shopify 店铺一条记录）
CREATE TABLE IF NOT EXISTS tenants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shopify_shop_id TEXT UNIQUE NOT NULL,
    shopify_domain TEXT UNIQUE NOT NULL,
    access_token TEXT,
    shopify_plan TEXT,
    status TEXT DEFAULT 'active',
    config TEXT DEFAULT '{}',
    installed_at TEXT DEFAULT (datetime('now')),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 会员积分表（每个客户在每个店铺下一条记录）
CREATE TABLE IF NOT EXISTS customer_points (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    customer_id TEXT NOT NULL,
    email TEXT,
    balance INTEGER DEFAULT 0,
    lifetime_earned INTEGER DEFAULT 0,
    lifetime_spent INTEGER DEFAULT 0,
    total_orders INTEGER DEFAULT 0,
    total_spent REAL DEFAULT 0,
    current_tier TEXT DEFAULT 'bronze',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(tenant_id, customer_id)
);

-- 积分交易记录
CREATE TABLE IF NOT EXISTS points_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    customer_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    type TEXT NOT NULL,
    source TEXT,
    description TEXT,
    reference_id TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

-- 赚取规则（商户自定义）
CREATE TABLE IF NOT EXISTS earning_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    config TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    priority INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 消耗/兑换规则
CREATE TABLE IF NOT EXISTS redeem_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    points_required INTEGER NOT NULL,
    config TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- VIP 等级定义
CREATE TABLE IF NOT EXISTS vip_tiers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    level INTEGER NOT NULL,
    condition_type TEXT NOT NULL,
    condition_value INTEGER NOT NULL,
    perks TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_points_tenant_customer ON customer_points(tenant_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_points_tenant_email ON customer_points(tenant_id, email);
CREATE INDEX IF NOT EXISTS idx_points_tenant_tier ON customer_points(tenant_id, current_tier);
CREATE INDEX IF NOT EXISTS idx_transactions_tenant_customer ON points_transactions(tenant_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_transactions_tenant_type ON points_transactions(tenant_id, type);
CREATE INDEX IF NOT EXISTS idx_transactions_created ON points_transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_earning_rules_tenant ON earning_rules(tenant_id, is_active, priority);
CREATE INDEX IF NOT EXISTS idx_redeem_rules_tenant ON redeem_rules(tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_vip_tiers_tenant ON vip_tiers(tenant_id, level);
