import type { ApiResponse, Pagination } from '../types';

/**
 * 统一 JSON 响应工具
 */
export class Json {
  /** 成功响应 */
  static ok<T>(data: T, pagination?: Pagination): Response {
    const body: ApiResponse<T> = { success: true, data };
    if (pagination) body.pagination = pagination;
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  /** 创建成功 */
  static created<T>(data: T): Response {
    const body: ApiResponse<T> = { success: true, data };
    return new Response(JSON.stringify(body), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  /** 错误响应 */
  static error(message: string, status = 400): Response {
    const body: ApiResponse = { success: false, error: message };
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  /** 未授权 */
  static unauthorized(message = 'Unauthorized'): Response {
    return Json.error(message, 401);
  }

  /** 未找到 */
  static notFound(message = 'Not Found'): Response {
    return Json.error(message, 404);
  }

  /** 校验失败 */
  static badRequest(message = 'Bad Request'): Response {
    return Json.error(message, 400);
  }

  /** 服务器内部错误 */
  static serverError(message = 'Internal Server Error'): Response {
    return Json.error(message, 500);
  }
}

/**
 * CORS 响应头（如需跨域调用嵌入的 Shopify App）
 */
export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Tenant-ID, X-Shopify-Domain, X-API-Key, Authorization, X-Shopify-Shop-Domain, X-Shopify-Topic, X-Shopify-Hmac-Sha256',
};

/** 为任意 Response 追加 CORS 头 */
export function withCors(res: Response): Response {
  const newRes = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS_HEADERS)) newRes.headers.set(k, v);
  return newRes;
}

/** 预检请求响应 */
export function corsPreflight(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
