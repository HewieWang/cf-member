# Shopify Loyalty Points Worker

> 基于 **Cloudflare Workers + D1** 的 Shopify 嵌入式积分忠诚度平台后端 API，对标 Smile.io 的 MVP 功能集。
> 一套代码服务多个 Shopify 店铺（多租户 SaaS），包含商户后台与平台总后台两套 API。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/your-username/shopify-loyalty-worker)

---

## ✨ 功能特性

- **多租户隔离**：所有查询带 `tenant_id`，确保数据安全隔离
- **赚取规则**：订单百分比 / 固定金额 / 注册 / 生日 / 重复购买 5 种类型
- **兑换规则**：折扣（固定 / 百分比）与免运费
- **VIP 等级**：根据消费金额或累计积分自动升级，支持积分倍率、专属折扣
- **积分引擎**：自动计算订单积分、应用 VIP 倍率、防重发放、自动升级等级
- **Shopify Webhook**：HMAC-SHA256 签名校验，处理 `orders/create`、`customers/create`、`app/uninstalled`
- **商户后台 API**：规则 CRUD、客户积分、交易历史、统计概览、手动调整
- **平台总后台 API**：租户列表 / 详情 / 统计、平台整体指标
- **统一响应格式**：`{ success, data, error, pagination }`
- **TypeScript**：完整类型定义，遵循 Cloudflare Workers 最佳实践

---

## 📂 项目结构

```
.
├── src/
│   ├── index.ts                  # Worker 入口 + 路由表
│   ├── types.ts                  # 全局类型定义
│   ├── db/
│   │   ├── schema.sql            # D1 建表语句（含索引）- 单文件版
│   │   └── seed.sql              # 测试数据
│   ├── handlers/
│   │   ├── merchant/
│   │   │   ├── rules.ts          # 赚取/兑换规则 CRUD
│   │   │   ├── vip.ts            # VIP 等级 CRUD
│   │   │   ├── customers.ts      # 客户积分查询与调整
│   │   │   └── analytics.ts      # 商户端统计概览
│   │   ├── admin/
│   │   │   └── tenants.ts        # 总后台租户管理与平台指标
│   │   └── webhooks/
│   │       └── shopify.ts        # Shopify Webhook 处理
│   ├── services/
│   │   ├── points-engine.ts      # 积分计算核心
│   │   └── tier-engine.ts        # VIP 等级自动升级
│   └── utils/
│       ├── auth.ts               # 租户识别 / Admin 鉴权 / HMAC 校验
│       ├── response.ts           # 统一 JSON 响应 + CORS
│       └── router.ts             # 轻量路由器（支持 :param）
├── migrations/
│   └── 0001_initial.sql          # D1 migrations（部署时自动应用）
├── package.json
├── wrangler.toml                 # Cloudflare 配置（D1 绑定、环境变量）
├── tsconfig.json
└── README.md
```

---

## 🚀 一键部署（推荐）

点击下方按钮，Cloudflare 会自动 fork 仓库到你的 GitHub，并引导你完成 Worker + D1 部署：

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/your-username/shopify-loyalty-worker)

> ⚠️ **使用一键部署前，请先把代码推送到你自己的 GitHub 公开仓库**，然后把上面按钮链接中的 `your-username/shopify-loyalty-worker` 替换为你的仓库地址。

**一键部署流程：**

1. 点击按钮 → Cloudflare 自动 clone 你的仓库到你的 GitHub
2. 在配置页可修改 Worker 名称、D1 数据库名称
3. 点击 Deploy → Cloudflare 自动：
   - 创建 D1 数据库 `loyalty-db` 并绑定到 Worker
   - 执行 `npm run deploy`（会先应用 `migrations/0001_initial.sql` 建表，再部署 Worker）
4. 部署完成后，在 Worker → Settings → Variables 配置两个 Secret：
   - `ADMIN_API_KEY`：平台总后台 API Key（强随机字符串）
   - `SHOPIFY_API_SECRET`：Shopify App 的 API Secret（用于校验 Webhook）

> 一键部署会读取 `wrangler.toml` 中的 `[[d1_databases]]` 配置自动创建数据库，并通过 `package.json` 的 `deploy` 脚本自动应用 migrations。

---

## 🛠️ 手动部署（命令行）

### 前置要求

- 安装 [Node.js](https://nodejs.org/) 18+
- 注册 [Cloudflare 账号](https://dash.cloudflare.com/sign-up)

### 步骤 1：克隆 & 安装依赖

```bash
git clone https://github.com/your-username/shopify-loyalty-worker.git
cd shopify-loyalty-worker
npm install
```

### 步骤 2：登录 Cloudflare

```bash
npx wrangler login
```

浏览器会打开授权页面，点击 Allow 即可。

### 步骤 3：创建 D1 数据库

```bash
npx wrangler d1 create loyalty-db
```

执行后会输出类似：

```
✅ Successfully created DB 'loyalty-db'
[[d1_databases]]
binding = "DB"
database_name = "loyalty-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"   # ← 复制这个 ID
```

### 步骤 4：配置 wrangler.toml

打开 `wrangler.toml`，把 `database_id` 替换为上一步输出的真实 ID：

```toml
[[d1_databases]]
binding = "DB"
database_name = "loyalty-db"
database_id = "你的真实 database_id"
```

### 步骤 5：初始化数据库（建表）

```bash
# 应用 migrations 到远程 D1
npx wrangler d1 migrations apply loyalty-db --remote

# （可选）插入测试数据
npx wrangler d1 execute loyalty-db --remote --file=src/db/seed.sql
```

### 步骤 6：设置生产环境密钥（重要！）

不要把密钥写在 `wrangler.toml` 的 `[vars]` 中（明文不安全），使用 secret：

```bash
npx wrangler secret put ADMIN_API_KEY
# 输入一个强随机字符串，例如：sk_admin_a1b2c3d4e5f6...

npx wrangler secret put SHOPIFY_API_SECRET
# 输入你的 Shopify App 的 API Secret Key
```

设置后，把 `wrangler.toml` 中 `[vars]` 段的 `ADMIN_API_KEY` 和 `SHOPIFY_API_SECRET` 删除或留空（`wrangler.toml` 仅用于默认值 / 开发环境）。

### 步骤 7：部署 Worker

```bash
# 一键迁移 + 部署
npm run deploy

# 或者分两步：
# npx wrangler d1 migrations apply loyalty-db --remote
# npx wrangler deploy
```

部署成功后会输出你的 Worker URL，例如：

```
https://shopify-loyalty-worker.<your-subdomain>.workers.dev
```

### 步骤 8：验证部署

```bash
curl https://shopify-loyalty-worker.<your-subdomain>.workers.dev/health
# {"success":true,"data":{"status":"ok","time":"..."}}
```

---

## 💻 本地开发

```bash
# 1. 初始化本地 D1（首次执行）
npx wrangler d1 migrations apply loyalty-db --local
npx wrangler d1 execute loyalty-db --local --file=src/db/seed.sql

# 2. 启动本地开发服务器（热更新）
npm run dev
# 默认监听 http://localhost:8787
```

> 修改代码后会自动重新加载，无需重启。

---

## 📡 API 文档

所有 API 返回统一 JSON：

```json
// 成功
{ "success": true, "data": { ... } }

// 列表（带分页）
{ "success": true, "data": [...], "pagination": { "total": 100, "limit": 20, "offset": 0 } }

// 失败
{ "success": false, "error": "Error message" }
```

### 请求头

| Header | 必填 | 说明 |
|---|---|---|
| `X-Tenant-ID` | 商户端二选一 | 租户 ID（数字） |
| `X-Shopify-Domain` | 商户端二选一 | Shopify 店铺域名，如 `store.myshopify.com` |
| `X-API-Key` | 总后台必填 | 平台运营方 API Key（通过 `wrangler secret put ADMIN_API_KEY` 设置） |
| `Content-Type: application/json` | POST/PUT | JSON 请求体 |

### 分页参数

所有列表接口支持 `?limit=20&offset=0`（limit 最大 100）。

---

### 商户端 API

#### 赚取规则

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/merchant/rules/earning` | 获取所有赚取规则 |
| POST | `/api/merchant/rules/earning` | 创建赚取规则 |
| PUT | `/api/merchant/rules/earning/:id` | 更新赚取规则 |
| DELETE | `/api/merchant/rules/earning/:id` | 删除赚取规则 |

**POST/PUT Body 示例：**

```json
{
  "name": "消费返10%积分",
  "type": "order_percent",
  "config": { "percent": 10, "min_order_amount": 100 },
  "is_active": true,
  "priority": 10
}
```

支持的 `type`：`order_percent` / `order_fixed` / `signup` / `birthday` / `repeat_purchase`

#### 兑换规则

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/merchant/rules/redeem` | 获取所有兑换规则 |
| POST | `/api/merchant/rules/redeem` | 创建兑换规则 |
| PUT | `/api/merchant/rules/redeem/:id` | 更新兑换规则 |
| DELETE | `/api/merchant/rules/redeem/:id` | 删除兑换规则 |

**Body 示例：**

```json
{
  "name": "1000积分换10元折扣",
  "type": "discount",
  "points_required": 1000,
  "config": { "discount_amount": 10, "discount_type": "fixed", "discount_code": "SAVE10" },
  "is_active": true
}
```

#### VIP 等级

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/merchant/vip/tiers` | 获取所有 VIP 等级 |
| POST | `/api/merchant/vip/tiers` | 创建 VIP 等级 |
| PUT | `/api/merchant/vip/tiers/:id` | 更新 VIP 等级 |
| DELETE | `/api/merchant/vip/tiers/:id` | 删除 VIP 等级 |

**Body 示例：**

```json
{
  "name": "黄金",
  "code": "gold",
  "level": 2,
  "condition_type": "spend_amount",
  "condition_value": 5000,
  "perks": { "point_multiplier": 1.2, "discount_rate": 5 }
}
```

#### 客户与交易

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/merchant/customers` | 客户列表（支持 `?tier=gold&search=alice&limit=20&offset=0`） |
| GET | `/api/merchant/customers/:customer_id/points` | 客户积分余额与等级 |
| GET | `/api/merchant/customers/:customer_id/transactions` | 客户积分历史（分页） |
| GET | `/api/merchant/transactions` | 店铺所有交易（支持 `?start_date=&end_date=&customer_id=&type=`） |
| POST | `/api/merchant/customers/:customer_id/adjust` | 手动调整积分 |

**调整积分 Body：**

```json
{ "amount": 100, "description": "补偿客户积分" }
```

#### 统计

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/merchant/analytics/overview` | 总览：客户数、总积分、今日新增、7 天趋势、等级分布、规则数 |

---

### 总后台 API

> 所有请求需带 `X-API-Key` 头

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/tenants` | 租户列表（支持 `?status=active&search=store&limit=20&offset=0`） |
| GET | `/api/admin/tenants/:id` | 租户详情（含基础统计） |
| GET | `/api/admin/tenants/:id/stats` | 租户详细统计（客户/积分/订单/交易/等级分布/今日数据） |
| GET | `/api/admin/metrics` | 平台整体指标（租户数、总积分、Top 10 租户等） |

---

### Shopify Webhook

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/webhooks/shopify` | Shopify Webhook 入口（自动按 `X-Shopify-Topic` 分发） |

**支持的 Topic：**

| Topic | 处理逻辑 |
|---|---|
| `orders/create` / `orders/paid` | 按赚取规则计算积分、应用 VIP 倍率、记录交易、检查升级 |
| `customers/create` | 触发注册奖励（防重复发放） |
| `app/uninstalled` | 标记租户为 `inactive` |

**Webhook 自动校验 HMAC-SHA256 签名**（`X-Shopify-Hmac-Sha256`），需通过 `wrangler secret put SHOPIFY_API_SECRET` 设置 Shopify App 的 API Secret。开发阶段未设置 Secret 时会跳过校验。

> 在 Shopify Admin → Settings → Notifications → Webhooks 中创建订阅，URL 填 `https://<your-worker>.workers.dev/webhooks/shopify`。

---

## 🧪 快速测试

```bash
# 启动本地
npm run dev

# 在另一个终端：

# 1. 查看租户 1 的赚取规则
curl -H "X-Tenant-ID: 1" http://localhost:8787/api/merchant/rules/earning

# 2. 查询客户积分
curl -H "X-Tenant-ID: 1" http://localhost:8787/api/merchant/customers/1001/points

# 3. 商户概览
curl -H "X-Tenant-ID: 1" http://localhost:8787/api/merchant/analytics/overview

# 4. 手动调整积分
curl -X POST -H "X-Tenant-ID: 1" -H "Content-Type: application/json" \
  -d '{"amount":100,"description":"测试调整"}' \
  http://localhost:8787/api/merchant/customers/1001/adjust

# 5. 模拟 Shopify 订单 Webhook
curl -X POST \
  -H "X-Shopify-Shop-Domain: demo-store-1.myshopify.com" \
  -H "X-Shopify-Topic: orders/create" \
  -H "Content-Type: application/json" \
  -d '{"id":"9999","customer":{"id":"cust_001","email":"test@example.com"},"total_price":"100.00","currency":"USD"}' \
  http://localhost:8787/webhooks/shopify

# 6. 模拟 Shopify 注册 Webhook
curl -X POST \
  -H "X-Shopify-Shop-Domain: demo-store-1.myshopify.com" \
  -H "X-Shopify-Topic: customers/create" \
  -H "Content-Type: application/json" \
  -d '{"id":"cust_new","email":"new@example.com"}' \
  http://localhost:8787/webhooks/shopify

# 7. 总后台指标（需要 API Key）
curl -H "X-API-Key: change-me-to-a-secure-key" \
  http://localhost:8787/api/admin/metrics
```

---

## 🧬 积分引擎逻辑

### 订单积分计算流程

1. 从 `earning_rules` 取出所有启用规则（按 `priority` 倒序）
2. 对订单应用规则：
   - `order_percent`：`订单金额 × 百分比`（同类型只取优先级最高的）
   - `order_fixed`：固定积分
   - 多条规则可叠加（不同类型）
3. 根据 VIP 等级应用 `point_multiplier` 倍率
4. 更新客户余额、累计赚取、订单数、累计消费
5. 记录交易流水
6. 检查重复购买奖励（达到 `required_orders` 倍数时发放，防重）
7. 触发 VIP 等级升级检查

### VIP 等级升级

- 按 `level` 倒序遍历，匹配第一个满足 `累计值 ≥ 阈值` 的等级
- `condition_type = spend_amount`：取 `max(total_spent, lifetime_earned)` 宽容匹配
- `condition_type = earned_points`：用 `lifetime_earned`
- 升级时自动更新 `current_tier`

### 防重机制

- 注册奖励：检查是否已存在 `source = 'signup'` 的交易
- 重复购买奖励：检查是否已存在 `reference_id = rule_X_orders_Y` 的交易

---

## 🔐 安全说明

| 项 | 说明 |
|---|---|
| SQL 注入 | 所有查询使用 `prepare().bind()` 参数化 |
| 租户隔离 | 所有商户端查询强制带 `tenant_id`，规则 / 客户 / 交易记录都会校验归属 |
| Admin 鉴权 | 总后台 API 强制校验 `X-API-Key` |
| Webhook 签名 | HMAC-SHA256 + 常量时间比较，防止伪造 |
| 密钥管理 | 生产密钥用 `wrangler secret put` 设置，不写入代码 |

---

## 📊 数据库表

| 表名 | 说明 |
|---|---|
| `tenants` | 租户（每个 Shopify 店铺一条） |
| `customer_points` | 客户积分（每客户每店铺一条，含余额、累计、等级） |
| `points_transactions` | 积分交易流水 |
| `earning_rules` | 赚取规则（商户自定义） |
| `redeem_rules` | 兑换规则 |
| `vip_tiers` | VIP 等级定义 |

---

## 📈 Cloudflare 免费额度

| 资源 | 免费额度 | 说明 |
|---|---|---|
| Workers 请求 | 10 万次 / 天 | MVP 阶段足够 |
| D1 存储 | 5 GB | 包含所有租户数据 |
| D1 行读取 | 500 万 / 天 | 商户后台 + Webhook 消耗 |
| D1 行写入 | 10 万 / 天 | 主要为 Webhook 写入 |

> 如需更高配额，可升级至 Workers Paid Plan（$5/月起）。

---

## 🔄 后续扩展方向

- [ ] Shopify OAuth 集成（替换当前的 Header 模拟租户识别）
- [ ] Shopify Admin GraphQL 创建折扣码
- [ ] 邮件通知（积分变动、等级升级）
- [ ] 客户端 Widget API（前端展示积分余额）
- [ ] 积分过期策略（定时任务）
- [ ] 多语言支持
- [ ] 操作审计日志

---

## 📜 License

MIT
