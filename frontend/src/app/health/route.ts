import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json(
    {
      status: 'ok',
      service: 'frontend',
      generated_at_utc: new Date().toISOString(),
      public_config: {
        api_url: process.env.NEXT_PUBLIC_API_URL || '',
        firebase_auth_domain:
          process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
        firebase_project_id: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
      },
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
