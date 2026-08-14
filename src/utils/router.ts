import type { Env } from '../types';
import { withCors, corsPreflight, Json } from './response';

/**
 * 轻量路由器：基于路径模式匹配
 * 支持 :param 参数提取，例如 /api/merchant/rules/earning/:id
 */
export type RouteHandler = (
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  params: Record<string, string>,
  url: URL
) => Promise<Response>;

interface Route {
  method: string;
  pattern: string; // 例如 /api/merchant/rules/earning/:id
  segments: string[];
  handler: RouteHandler;
}

const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'] as const;

export class Router {
  private routes: Route[] = [];

  private add(method: string, pattern: string, handler: RouteHandler): this {
    const segments = pattern.split('/').filter(Boolean);
    this.routes.push({ method: method.toUpperCase(), pattern, segments, handler });
    return this;
  }

  get(pattern: string, handler: RouteHandler) { return this.add('GET', pattern, handler); }
  post(pattern: string, handler: RouteHandler) { return this.add('POST', pattern, handler); }
  put(pattern: string, handler: RouteHandler) { return this.add('PUT', pattern, handler); }
  delete(pattern: string, handler: RouteHandler) { return this.add('DELETE', pattern, handler); }
  patch(pattern: string, handler: RouteHandler) { return this.add('PATCH', pattern, handler); }
  options(pattern: string, handler: RouteHandler) { return this.add('OPTIONS', pattern, handler); }

  /** 匹配路由 */
  private match(
    method: string,
    pathname: string
  ): { handler: RouteHandler; params: Record<string, string> } | null {
    const requestSegments = pathname.split('/').filter(Boolean);

    for (const route of this.routes) {
      if (route.method !== method.toUpperCase()) continue;
      if (route.segments.length !== requestSegments.length) continue;

      const params: Record<string, string> = {};
      let matched = true;

      for (let i = 0; i < route.segments.length; i++) {
        const seg = route.segments[i];
        const reqSeg = requestSegments[i];

        if (seg.startsWith(':')) {
          params[seg.slice(1)] = decodeURIComponent(reqSeg);
        } else if (seg !== reqSeg) {
          matched = false;
          break;
        }
      }

      if (matched) return { handler: route.handler, params };
    }

    return null;
  }

  /** 处理请求 */
  async handle(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    // CORS 预检
    if (method === 'OPTIONS') {
      return corsPreflight();
    }

    // 仅对未识别的方法报错
    if (!METHODS.includes(method as (typeof METHODS)[number])) {
      return withCors(Json.error('Method Not Allowed', 405));
    }

    const matched = this.match(method, url.pathname);
    if (!matched) {
      return withCors(Json.notFound(`Route not found: ${method} ${url.pathname}`));
    }

    try {
      const res = await matched.handler(request, env, ctx, matched.params, url);
      return withCors(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      console.error('Handler error:', err);
      return withCors(Json.serverError(message));
    }
  }
}
