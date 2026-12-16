import type { Instrumentation } from 'next';

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  const errorObj = err instanceof Error ? err : new Error(String(err));
  const payload = {
    severity: 'critical' as const,
    source: 'server_request' as const,
    route: request.path || context.routePath || '/',
    message: errorObj.message || 'Unhandled server request exception',
    stack: errorObj.stack || '',
    context: {
      method: request.method,
      routerKind: context.routerKind,
      routeType: context.routeType,
      renderSource: context.renderSource,
      digest: (err as { digest?: string })?.digest ?? '',
    },
  };

  if (process.env.NEXT_RUNTIME === 'nodejs') {
    try {
      const { reportSystemError } = await import('@/lib/error-monitor');
      await reportSystemError(payload);
    } catch {
      // Never throw from instrumentation hook
    }
  }
};
