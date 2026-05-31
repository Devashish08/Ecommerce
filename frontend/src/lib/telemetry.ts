const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api';

export type FrontendErrorType = 'runtime_error' | 'unhandled_rejection' | 'react_error';

export interface FrontendErrorTelemetry {
  type: FrontendErrorType;
  message: string;
  source?: string;
  path?: string;
  stack?: string;
  component_stack?: string;
}

function clean(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().slice(0, maxLength);
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  return 'Unknown frontend error';
}

function errorStack(error: unknown): string {
  return error instanceof Error ? error.stack || '' : '';
}

export function buildFrontendErrorTelemetry(
  type: FrontendErrorType,
  error: unknown,
  context: Partial<FrontendErrorTelemetry> = {}
): FrontendErrorTelemetry & { user_agent: string } {
  return {
    type,
    message: clean(context.message || errorMessage(error), 500),
    source: clean(context.source, 120),
    path: clean(context.path || (typeof window !== 'undefined' ? window.location.pathname : ''), 300),
    stack: clean(context.stack || errorStack(error), 2000),
    component_stack: clean(context.component_stack, 2000),
    user_agent: clean(typeof navigator !== 'undefined' ? navigator.userAgent : '', 300),
  };
}

export function reportFrontendError(
  type: FrontendErrorType,
  error: unknown,
  context: Partial<FrontendErrorTelemetry> = {}
): void {
  if (typeof window === 'undefined') {
    return;
  }

  const payload = buildFrontendErrorTelemetry(type, error, context);
  if (!payload.message) {
    return;
  }

  void fetch(`${API_BASE_URL}/telemetry/frontend-error`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // Avoid recursive reporting if telemetry transport itself fails.
  });
}
