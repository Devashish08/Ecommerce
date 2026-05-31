import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

describe('health route', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns frontend health with non-secret public config', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.com/api');
    vi.stubEnv(
      'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN',
      'example.firebaseapp.com'
    );
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'example-project');

    const response = GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(body).toMatchObject({
      status: 'ok',
      service: 'frontend',
      public_config: {
        api_url: 'https://api.example.com/api',
        firebase_auth_domain: 'example.firebaseapp.com',
        firebase_project_id: 'example-project',
      },
    });
    expect(body.public_config).not.toHaveProperty('firebase_api_key');
  });
});
