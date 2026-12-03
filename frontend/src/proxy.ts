import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  // Pages only: not the API proxy, Next internals, the health route, or files (anything with a dot).
  matcher: '/((?!api|_next|_vercel|health|.*\\..*).*)',
};
