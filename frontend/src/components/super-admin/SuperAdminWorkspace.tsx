'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, LayoutDashboard, Pencil, Plus, RefreshCw, Store, UserRound } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ErrorDisplay } from '@/components/common/ErrorDisplay';
import { LoadingSpinner, PageLoader } from '@/components/common/LoadingSpinner';
import { openOwnerShopView } from '@/lib/ownerShopView';
import { superAdminApi, type SuperAdminShop, type SuperAdminShopInput, type SuperAdminUser } from '@/lib/superAdminApi';

type AssignmentAction = 'assign' | 'remove';

const newShop = (): SuperAdminShopInput => ({
  name: '', slug: '', city: '', address: '', pincode: '', whatsapp_number: '',
  is_active: true,
});

function shopPayload(shop: SuperAdminShop): SuperAdminShopInput {
  return {
    name: shop.name,
    slug: shop.slug,
    city: shop.city || '',
    address: shop.address || '',
    pincode: shop.pincode || '',
    whatsapp_number: shop.whatsapp_number || '',
    is_active: shop.is_active,
  };
}

function userIdentity(user: SuperAdminUser): string {
  return user.name || user.email || user.phone || 'Unnamed user';
}

export function SuperAdminWorkspace() {
  const router = useRouter();
  const [shops, setShops] = useState<SuperAdminShop[]>([]);
  const [users, setUsers] = useState<SuperAdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shopDialogOpen, setShopDialogOpen] = useState(false);
  const [editingShop, setEditingShop] = useState<SuperAdminShop | null>(null);
  const [draft, setDraft] = useState<SuperAdminShopInput>(newShop);
  const [isSavingShop, setIsSavingShop] = useState(false);
  const [shopError, setShopError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedShopId, setSelectedShopId] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [assignmentAction, setAssignmentAction] = useState<AssignmentAction | null>(null);
  const [isUpdatingAssignment, setIsUpdatingAssignment] = useState(false);
  const [assignmentError, setAssignmentError] = useState<string | null>(null);
  const [assignmentDialogError, setAssignmentDialogError] = useState<string | null>(null);

  const load = async (initial = false) => {
    if (initial) setIsLoading(true);
    else setIsRefreshing(true);
    setError(null);
    try {
      const [shopsResponse, usersResponse] = await Promise.all([superAdminApi.getShops(), superAdminApi.getUsers()]);
      if (!shopsResponse.success || !shopsResponse.data) {
        throw new Error(shopsResponse.error?.message || 'Could not load shops');
      }
      if (!usersResponse.success || !usersResponse.data) {
        throw new Error(usersResponse.error?.message || 'Could not load users');
      }
      const loadedShops = shopsResponse.data;
      setShops(loadedShops);
      setUsers(usersResponse.data);
      setSelectedShopId((current) => current || loadedShops[0]?.id || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load platform management data');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => { void load(true); }, []);

  const filteredUsers = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return users;
    return users.filter((user) => [user.name, user.email, user.phone, user.firebase_uid, user.role]
      .filter(Boolean).some((value) => value!.toLowerCase().includes(normalized)));
  }, [query, users]);
  const selectedShop = shops.find((shop) => shop.id === selectedShopId) || null;
  const selectedUser = users.find((user) => user.id === selectedUserId) || null;
  const selectedUserIsSuperAdmin = selectedUser?.role === 'super_admin';

  const openCreateShop = () => {
    setEditingShop(null);
    setDraft(newShop());
    setShopError(null);
    setShopDialogOpen(true);
  };

  const openEditShop = (shop: SuperAdminShop) => {
    setEditingShop(shop);
    setDraft(shopPayload(shop));
    setShopError(null);
    setShopDialogOpen(true);
  };

  const openShopAdmin = (shop: SuperAdminShop) => {
    openOwnerShopView({ id: shop.id, name: shop.name, slug: shop.slug });
    router.push('/admin');
  };

  const saveShop = async () => {
    if (!draft.name.trim() || !draft.slug.trim()) {
      setShopError('Shop name and URL slug are required.');
      return;
    }
    setIsSavingShop(true);
    setShopError(null);
    const payload = {
      ...draft,
      name: draft.name.trim(),
      slug: draft.slug.trim(),
      city: draft.city.trim(),
      address: draft.address.trim(),
      pincode: draft.pincode.trim(),
      whatsapp_number: draft.whatsapp_number.trim(),
    };
    try {
      const response = editingShop
        ? await superAdminApi.updateShop(editingShop.id, payload)
        : await superAdminApi.createShop(payload);
      if (!response.success) throw new Error(response.error?.message || 'Could not save shop');
      setShopDialogOpen(false);
      await load();
    } catch (cause) {
      setShopError(cause instanceof Error ? cause.message : 'Could not save shop');
    } finally {
      setIsSavingShop(false);
    }
  };

  const openAssignmentConfirmation = (action: AssignmentAction) => {
    setAssignmentError(null);
    setAssignmentDialogError(null);
    if (!selectedShop || !selectedUser) {
      setAssignmentError('Select both a shop and a user before changing an assignment.');
      return;
    }
    if (action === 'assign' && selectedUserIsSuperAdmin) return;
    setAssignmentAction(action);
  };

  const confirmAssignment = async () => {
    if (!selectedShop || !selectedUser || !assignmentAction) return;
    setIsUpdatingAssignment(true);
    setAssignmentDialogError(null);
    try {
      const response = await superAdminApi.updateShopUser(selectedShop.id, selectedUser.id, assignmentAction);
      if (!response.success) throw new Error(response.error?.message || 'Could not update the shop admin assignment');
      setAssignmentAction(null);
      await load();
    } catch (cause) {
      setAssignmentDialogError(cause instanceof Error ? cause.message : 'Could not update the shop admin assignment');
    } finally {
      setIsUpdatingAssignment(false);
    }
  };

  if (isLoading) return <PageLoader />;
  if (error && shops.length === 0 && users.length === 0) {
    return <ErrorDisplay title="Could not load platform management" message={error} onRetry={() => void load(true)} />;
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Platform management</h1>
          <p className="text-muted-foreground">Create shops and safely assign their administrators.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load()} disabled={isRefreshing}>
            {isRefreshing ? <LoadingSpinner size="sm" className="mr-2" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
          <Button onClick={openCreateShop}><Plus className="mr-2 h-4 w-4" />Create shop</Button>
        </div>
      </div>

      {error && <Alert variant="destructive"><AlertCircle /><AlertTitle>Refresh failed</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Store className="h-5 w-5" />Shops</CardTitle>
          <CardDescription>Inactive shops are not shown in the public directory, and their admin area is closed. In the admin area of a shop you work as its administrator; each change is recorded under your name.</CardDescription>
        </CardHeader>
        <CardContent>
          {shops.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">No shops yet. Create the first shop to begin.</p>
          ) : (
            <Table>
              <TableHeader><TableRow><TableHead>Shop</TableHead><TableHead>Location</TableHead><TableHead>Contact</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Action</TableHead></TableRow></TableHeader>
              <TableBody>{shops.map((shop) => (
                <TableRow key={shop.id}>
                  <TableCell><div className="font-medium">{shop.name}</div><div className="text-xs text-muted-foreground">/{shop.slug}</div></TableCell>
                  <TableCell>{shop.city || '—'}{shop.pincode ? <div className="text-xs text-muted-foreground">{shop.pincode}</div> : null}</TableCell>
                  <TableCell>{shop.whatsapp_number || '—'}</TableCell>
                  <TableCell><Badge variant={shop.is_active ? 'default' : 'secondary'}>{shop.is_active ? 'Active' : 'Inactive'}</Badge></TableCell>
                  <TableCell><div className="flex justify-end gap-2"><Button variant="outline" size="sm" aria-label={`Open admin area of ${shop.name}`} disabled={!shop.is_active} onClick={() => openShopAdmin(shop)}><LayoutDashboard className="mr-2 h-3.5 w-3.5" />Open admin area</Button><Button variant="outline" size="sm" onClick={() => openEditShop(shop)}><Pencil className="mr-2 h-3.5 w-3.5" />Edit</Button></div></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><UserRound className="h-5 w-5" />Shop administrator assignment</CardTitle>
          <CardDescription>Select the shop and the exact user, then confirm the role change.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {assignmentError && <Alert variant="destructive"><AlertCircle /><AlertTitle>Assignment not changed</AlertTitle><AlertDescription>{assignmentError}</AlertDescription></Alert>}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="assignment-shop">Shop</Label><select id="assignment-shop" className="border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm" value={selectedShopId} onChange={(event) => setSelectedShopId(event.target.value)}><option value="">Select a shop</option>{shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name} ({shop.is_active ? 'active' : 'inactive'})</option>)}</select></div>
            <div className="space-y-2"><Label htmlFor="user-search">Find user</Label><Input id="user-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, email, phone, or role" /></div>
          </div>
          <div className="max-h-80 overflow-y-auto rounded-md border">
            <Table>
              <TableHeader><TableRow><TableHead className="w-10"><span className="sr-only">Select</span></TableHead><TableHead>User</TableHead><TableHead>Contact</TableHead><TableHead>Current role</TableHead></TableRow></TableHeader>
              <TableBody>{filteredUsers.map((user) => (
                <TableRow key={user.id} data-state={selectedUserId === user.id ? 'selected' : undefined}>
                  <TableCell><input aria-label={`Select ${userIdentity(user)}, Firebase UID ${user.firebase_uid}`} type="radio" name="shop-admin-user" checked={selectedUserId === user.id} onChange={() => setSelectedUserId(user.id)} /></TableCell>
                  <TableCell><div className="font-medium">{userIdentity(user)}</div>{user.name && (user.email || user.phone) ? <div className="text-xs text-muted-foreground">{user.email || user.phone}</div> : null}<div className="text-xs text-muted-foreground">Firebase UID: {user.firebase_uid}</div></TableCell>
                  <TableCell>{user.email || user.phone || 'No contact detail'}</TableCell>
                  <TableCell><Badge variant={user.role === 'super_admin' ? 'outline' : user.role === 'shop_admin' ? 'default' : 'secondary'}>{user.role.replace('_', ' ')}</Badge></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
            {filteredUsers.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No users match this search.</p>}
          </div>
          {selectedUserIsSuperAdmin && <p className="text-sm text-muted-foreground">Super admins use the platform workspace and cannot be assigned to a shop.</p>}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end"><Button variant="outline" onClick={() => openAssignmentConfirmation('remove')} disabled={!selectedShop || !selectedUser}>Remove from shop</Button><Button onClick={() => openAssignmentConfirmation('assign')} disabled={!selectedShop || !selectedUser || selectedUserIsSuperAdmin}>Assign as shop admin</Button></div>
        </CardContent>
      </Card>

      <Dialog open={shopDialogOpen} onOpenChange={setShopDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{editingShop ? 'Edit shop' : 'Create shop'}</DialogTitle><DialogDescription>{editingShop ? 'Existing pickup, delivery, and other settings are retained.' : 'New shops start with pickup enabled and delivery disabled.'}</DialogDescription></DialogHeader>
          {shopError && <Alert variant="destructive"><AlertCircle /><AlertTitle>Shop not saved</AlertTitle><AlertDescription>{shopError}</AlertDescription></Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="shop-name">Name</Label><Input id="shop-name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="shop-slug">URL slug</Label><Input id="shop-slug" value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: event.target.value })} placeholder="main-shop" /></div>
            <div className="space-y-2"><Label htmlFor="shop-city">City</Label><Input id="shop-city" value={draft.city} onChange={(event) => setDraft({ ...draft, city: event.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="shop-pincode">Pincode</Label><Input id="shop-pincode" value={draft.pincode} onChange={(event) => setDraft({ ...draft, pincode: event.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="shop-whatsapp">WhatsApp number</Label><Input id="shop-whatsapp" value={draft.whatsapp_number} onChange={(event) => setDraft({ ...draft, whatsapp_number: event.target.value })} /></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="shop-address">Address</Label><Textarea id="shop-address" value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })} /></div>
            <label className="flex items-center justify-between rounded-md border p-3 sm:col-span-2"><span><span className="block font-medium">Active</span><span className="text-sm text-muted-foreground">Public customers can only discover active shops.</span></span><Switch checked={draft.is_active !== false} onCheckedChange={(is_active) => setDraft({ ...draft, is_active })} /></label>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setShopDialogOpen(false)} disabled={isSavingShop}>Cancel</Button><Button onClick={() => void saveShop()} disabled={isSavingShop}>{isSavingShop && <LoadingSpinner size="sm" className="mr-2" />}{editingShop ? 'Save changes' : 'Create shop'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={assignmentAction !== null} onOpenChange={(open) => { if (!open && !isUpdatingAssignment) { setAssignmentAction(null); setAssignmentDialogError(null); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{assignmentAction === 'assign' ? 'Assign shop administrator?' : 'Remove shop administrator?'}</DialogTitle><DialogDescription>{assignmentAction === 'assign'
            ? 'This will set the selected user to shop admin. A user already assigned to another shop will be rejected by the server.'
            : 'If this is the user’s only shop assignment, removal changes their role back to customer.'}</DialogDescription></DialogHeader>
          <div className="rounded-md bg-muted p-3 text-sm"><div><strong>User:</strong> {selectedUser ? userIdentity(selectedUser) : ''}</div><div><strong>Firebase UID:</strong> {selectedUser?.firebase_uid}</div><div><strong>Shop:</strong> {selectedShop?.name}</div></div>
          {assignmentDialogError && <Alert variant="destructive"><AlertCircle /><AlertTitle>Assignment not changed</AlertTitle><AlertDescription>{assignmentDialogError}</AlertDescription></Alert>}
          <DialogFooter><Button variant="outline" onClick={() => setAssignmentAction(null)} disabled={isUpdatingAssignment}>Cancel</Button><Button variant={assignmentAction === 'remove' ? 'destructive' : 'default'} onClick={() => void confirmAssignment()} disabled={isUpdatingAssignment}>{isUpdatingAssignment && <LoadingSpinner size="sm" className="mr-2" />}{assignmentAction === 'assign' ? 'Confirm assignment' : 'Confirm removal'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
