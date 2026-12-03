import type { MetadataRoute } from 'next';

// The brand green and the page background of app/globals.css as hex values,
// which is the only colour form a web manifest takes.
const THEME_COLOR = '#006e3b';
const BACKGROUND_COLOR = '#fbfaf7';

// The drawing stays inside the middle of the square, so the same files serve as
// plain and as maskable icons.
const ICONS: MetadataRoute.Manifest['icons'] = [192, 512].flatMap((size) =>
  (['any', 'maskable'] as const).map((purpose) => ({
    src: `/icons/icon-${size}.png`,
    sizes: `${size}x${size}`,
    type: 'image/png',
    purpose,
  })),
);

interface InstallTarget {
  name: string;
  description?: string;
  // Where the installed app opens. It is also the app's identity, so that a
  // phone can hold several shops of this site next to each other.
  startUrl: string;
}

// What a phone needs to put the site, one shop or the admin area on its home screen.
export function installManifest({ name, description, startUrl }: InstallTarget): MetadataRoute.Manifest {
  return {
    id: startUrl,
    name,
    short_name: name,
    description,
    start_url: startUrl,
    // The whole site: sign-in, account and checkout pages open inside the installed app.
    scope: '/',
    display: 'standalone',
    theme_color: THEME_COLOR,
    background_color: BACKGROUND_COLOR,
    icons: ICONS,
  };
}

// Addresses of the manifests. The site's own two names hold a character or a
// word that a shop slug cannot be.
export const SITE_MANIFEST_URL = '/manifests/_site.webmanifest';
export const ADMIN_MANIFEST_URL = '/manifests/admin.webmanifest';
export const shopManifestUrl = (shopSlug: string) => `/manifests/${encodeURIComponent(shopSlug)}.webmanifest`;
