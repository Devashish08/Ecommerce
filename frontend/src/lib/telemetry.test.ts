import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildFrontendErrorTelemetry, reportFrontendError } from './telemetry';

describe('frontend telemetry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds bounded frontend error telemetry', () => {
    const telemetry = buildFrontendErrorTelemetry(
      'runtime_error',
      new Error('Render failed'),
      {
        source: 'component',
        path: '/main',
        component_stack: 'stack'.repeat(1000),
      }
    );

    expect(telemetry.type).toBe('runtime_error');
    expect(telemetry.message).toBe('Render failed');
    expect(telemetry.source).toBe('component');
    expect(telemetry.path).toBe('/main');
    expect(telemetry.component_stack.length).toBeLessThanOrEqual(2000);
  });

  it('posts telemetry without throwing when transport succeeds', () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    reportFrontendError('unhandled_rejection', 'Promise failed', {
      source: 'window.unhandledrejection',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8080/api/telemetry/frontend-error',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
      })
    );
  });
});
