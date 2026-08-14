-- ============================================================================
-- 测试数据 - 仅用于本地开发调试
-- ============================================================================
-- 使用方法:
--   wrangler d1 execute loyalty-db --file=src/db/seed.sql          (远程)
--   wrangler d1 execute loyalty-db --local --file=src/db/seed.sql  (本地)
-- ============================================================================

-- --------------------------------------------------------------------------
-- 租户
-- --------------------------------------------------------------------------
INSERT INTO tenants (shopify_shop_id, shopify_domain, access_token, shopify_plan, status, config)
VALUES
    ('shop_1', 'demo-store-1.myshopify.com', 'shpat_demo_token_1', 'basic', 'active', '{"email_enabled":true}'),
    ('shop_2', 'demo-store-2.myshopify.com', 'shpat_demo_token_2', 'shopify', 'active', '{"email_enabled":false}'),
    ('shop_3', 'demo-store-3.myshopify.com', 'shpat_demo_token_3', 'advanced', 'inactive', '{}');

-- --------------------------------------------------------------------------
-- 赚取规则（租户 1）
-- --------------------------------------------------------------------------
INSERT INTO earning_rules (tenant_id, name, type, config, is_active, priority)
VALUES
    (1, '消费返10%积分', 'order_percent', '{"percent":10,"min_order_amount":0}', 1, 10),
    (1, '每单固定100积分', 'order_fixed', '{"points":100,"min_order_amount":0}', 1, 5),
    (1, '新注册送500积分', 'signup', '{"points":500}', 1, 0),
    (1, '生日礼200积分', 'birthday', '{"points":200}', 1, 0),
    (1, '第5单奖励1000积分', 'repeat_purchase', '{"points":1000,"required_orders":5}', 1, 0);

-- 兑换规则（租户 1）
INSERT INTO redeem_rules (tenant_id, name, type, points_required, config, is_active)
VALUES
    (1, '1000积分换10元折扣', 'discount', 1000, '{"discount_amount":10,"discount_type":"fixed","discount_code":"SAVE10"}', 1),
    (1, '5000积分换50元折扣', 'discount', 5000, '{"discount_amount":50,"discount_type":"fixed","discount_code":"SAVE50"}', 1),
    (1, '800积分免运费', 'free_shipping', 800, '{"discount_code":"FREESHIP"}', 1);

-- VIP 等级（租户 1）
INSERT INTO vip_tiers (tenant_id, name, code, level, condition_type, condition_value, perks)
VALUES
    (1, '青铜', 'bronze',   0, 'spend_amount',   0,     '{"point_multiplier":1.0,"discount_rate":0}'),
    (1, '白银', 'silver',   1, 'spend_amount',   1000,  '{"point_multiplier":1.1,"discount_rate":2}'),
    (1, '黄金', 'gold',     2, 'spend_amount',   5000,  '{"point_multiplier":1.2,"discount_rate":5}'),
    (1, '铂金', 'platinum', 3, 'spend_amount',   20000, '{"point_multiplier":1.5,"discount_rate":10}');

-- --------------------------------------------------------------------------
-- 客户积分（租户 1）
-- --------------------------------------------------------------------------
INSERT INTO customer_points (tenant_id, customer_id, email, balance, lifetime_earned, lifetime_spent, total_orders, total_spent, current_tier)
VALUES
    (1, '1001', 'alice@example.com',   2500,  15000, 12500, 8,  6500.00, 'gold'),
    (1, '1002', 'bob@example.com',     500,   1000,  500,   2,  800.00,  'bronze'),
    (1, '1003', 'carol@example.com',   5200,  6000,  800,   5,  5200.00, 'gold'),
    (1, '1004', 'dave@example.com',    0,     500,   500,   1,  100.00,  'bronze'),
    (1, '1005', 'eve@example.com',     18000, 25000, 7000,  20, 25000.00,'platinum');

-- --------------------------------------------------------------------------
-- 交易记录（租户 1，客户 1001）
-- --------------------------------------------------------------------------
INSERT INTO points_transactions (tenant_id, customer_id, amount, type, source, description, reference_id)
VALUES
    (1, '1001', 500,  'earn',   'signup',     '新用户注册奖励', 'rule_3'),
    (1, '1001', 650,  'earn',   'order_1001', '订单消费返10%积分', 'order_1001'),
    (1, '1001', 1000, 'redeem', 'redeem_1',   '兑换10元折扣', 'redeem_rule_1'),
    (1, '1001', 1200, 'earn',   'order_1002', '订单消费返10%积分', 'order_1002'),
    (1, '1001', -500, 'adjust', 'manual',     '管理员手动调整', 'admin_1');
