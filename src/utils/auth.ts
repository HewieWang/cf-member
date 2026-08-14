import type { Env, Tenant, TenantContext } from '../types';
import { Json, withCors } from './response';

/**
 * 解析分页参数
 */
export function getPagination(url: URL): { limit: number; offset: number } {
  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '20', 10) || 20, 1), 100);
  const offset = Math.max(parseInt(url.searchParams.get('offset') || '0', 10) || 0, 0);
  return { limit, offset };
}

/**
 * 从请求头解析租户上下文
 * - 优先 X-Tenant-ID
 * - 其次 X-Shopify-Domain
 */
export async function resolveTenant(
  request: Request,
  env: Env
): Promise<TenantContext | Response> {
  const tenantIdHeader = request.headers.get('X-Tenant-ID');
  const shopDomainHeader =
    request.headers.get('X-Shopify-Domain') ||
    request.headers.get('X-Shopify-Shop-Domain');

  let tenant: Tenant | null = null;

  if (tenantIdHeader) {
    const stmt = env.DB.prepare('SELECT * FROM tenants WHERE id = ?').bind(tenantIdHeader);
    const result = await stmt.first<Tenant>();
    tenant = result ?? null;
  } else if (shopDomainHeader) {
    const stmt = env.DB.prepare('SELECT * FROM tenants WHERE shopify_domain = ?').bind(
      shopDomainHeader.toLowerCase()
    );
    const result = await stmt.first<Tenant>();
    tenant = result ?? null;
  }

  if (!tenant) {
    return withCors(Json.badRequest('Tenant not found. Provide X-Tenant-ID or X-Shopify-Domain header.'));
  }

  if (tenant.status !== 'active') {
    return withCors(Json.error('Tenant is not active', 403));
  }

  return { tenantId: tenant.id, tenant };
}

/**
 * 总后台 API 鉴权
 * 通过 X-API-Key 或 Authorization: Bearer <key>
 */
export function verifyAdmin(request: Request, env: Env): boolean {
  const apiKey = request.headers.get('X-API-Key');
  const authHeader = request.headers.get('Authorization') || '';
  const bearer = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null;

  const provided = apiKey || bearer;
  if (!provided) return false;
  return provided === env.ADMIN_API_KEY;
}

/**
 * Shopify Webhook HMAC-SHA256 校验
 * 使用 Web Crypto API（Cloudflare Workers 原生支持）
 */
export async function verifyShopifyWebhook(
  rawBody: string,
  hmacHeader: string,
  apiSecret: string
): Promise<boolean> {
  if (!hmacHeader || !apiSecret) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(apiSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody));
  const digest = base64Encode(new Uint8Array(signature));

  // 定时安全比较
  return timingSafeEqual(digest, hmacHeader);
}

/** 将 ArrayBuffer 转 base64 */
function base64Encode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

/** 常量时间字符串比较 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/**
 * 安全解析 JSON，失败返回 null
 */
export function safeJsonParse<T = unknown>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * 读取 JSON body，失败返回错误 Response
 */
export async function readJsonBody<T = unknown>(
  request: Request
): Promise<T | Response> {
  try {
    const text = await request.text();
    return JSON.parse(text) as T;
  } catch {
    return Json.badRequest('Invalid JSON body');
  }
}
