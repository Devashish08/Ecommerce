import type { Metadata } from 'next';
import { ADMIN_MANIFEST_URL } from '@/lib/installManifest';
import { AdminFrame } from './AdminFrame';

// A shopkeeper who adds the admin area to the phone's home screen gets an app that opens here.
export const metadata: Metadata = { manifest: ADMIN_MANIFEST_URL };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminFrame>{children}</AdminFrame>;
}
