'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import type { Inquiry } from '@/types';
import {
  MessageSquare,
  Mail,
  Phone,
  Eye,
  CheckCircle,
  Clock,
  CircleDot,
} from 'lucide-react';

type InquiryStatus = 'new' | 'contacted' | 'closed';

const STATUSES: readonly InquiryStatus[] = ['new', 'contacted', 'closed'];

const statusConfig: Record<InquiryStatus, { icon: React.ElementType; tone: string }> = {
  new: { icon: CircleDot, tone: 'bg-brand-soft text-primary' },
  contacted: { icon: Clock, tone: 'bg-warning-soft text-warning' },
  closed: { icon: CheckCircle, tone: 'bg-success-soft text-success' },
};

export default function InquiriesPage() {
  const t = useTranslations('AdminInquiries');
  const locale = useLocale();
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedInquiry, setSelectedInquiry] = useState<Inquiry | null>(null);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [updatingStatusIds, setUpdatingStatusIds] = useState<Set<string>>(() => new Set());
  const [dialogError, setDialogError] = useState<{ inquiryId: string; message: string } | null>(null);
  const statusUpdateIds = useRef(new Set<string>());

  const fetchInquiries = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await adminApi.getInquiries();
      if (response.success && response.data) {
        setInquiries(response.data);
      } else {
        setError(response.error?.message || t('loadFailed'));
      }
    } catch {
      setError(t('loadFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchInquiries();
  }, [fetchInquiries]);

  const handleStatusChange = async (inquiryId: string, newStatus: InquiryStatus): Promise<boolean> => {
    if (statusUpdateIds.current.has(inquiryId)) return false;
    statusUpdateIds.current.add(inquiryId);
    setUpdatingStatusIds((current) => new Set(current).add(inquiryId));
    setError(null);
    setDialogError(null);

    try {
      const response = await adminApi.updateInquiryStatus(inquiryId, newStatus);
      if (response.success && response.data) {
        setInquiries((current) => current.map(inquiry =>
          inquiry.id === inquiryId ? { ...inquiry, status: newStatus } : inquiry
        ));
        setSelectedInquiry((current) => current?.id === inquiryId
          ? { ...current, status: newStatus }
          : current);
        return true;
      } else {
        const message = response.error?.message || t('updateFailed');
        setError(message);
        setDialogError({ inquiryId, message });
        return false;
      }
    } catch {
      const message = t('updateFailed');
      setError(message);
      setDialogError({ inquiryId, message });
      return false;
    } finally {
      statusUpdateIds.current.delete(inquiryId);
      setUpdatingStatusIds((current) => {
        const next = new Set(current);
        next.delete(inquiryId);
        return next;
      });
    }
  };

  const handleViewInquiry = (inquiry: Inquiry) => {
    setSelectedInquiry(inquiry);
    setDialogError(null);
    setViewDialogOpen(true);
  };

  const getStatusBadge = (status: InquiryStatus) => {
    const config = statusConfig[status];
    const Icon = config.icon;
    return (
      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${config.tone}`}>
        <Icon className="h-3 w-3" aria-hidden="true" />
        {t(`status.${status}`)}
      </span>
    );
  };

  const truncateMessage = (message: string, maxLength: number = 50) => {
    if (message.length <= maxLength) return message;
    return message.slice(0, maxLength) + '...';
  };

  if (isLoading) {
    return <PageLoader />;
  }

  const newCount = inquiries.filter(i => i.status === 'new').length;
  const contactedCount = inquiries.filter(i => i.status === 'contacted').length;
  const resolvedCount = inquiries.filter(i => i.status === 'closed').length;

  // One table for every screen: on a phone each row is laid out as a card.
  const rowClass =
    'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 rounded-lg border bg-card p-3 shadow-card md:table-row md:rounded-none md:border-0 md:border-b md:shadow-none';
  const cellClass = 'block md:table-cell md:p-3 md:align-middle';
  const headClass = 'p-3 text-left font-medium text-muted-foreground';
  const stats = [
    { status: 'new' as const, count: newCount },
    { status: 'contacted' as const, count: contactedCount },
    { status: 'closed' as const, count: resolvedCount },
  ];

  return (
    <div className="space-y-4 md:space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight md:text-2xl">{t('title')}</h1>
        <p className="text-muted-foreground">{t('subtitle')}</p>
      </div>

      {error && (
        <div role="alert" className="rounded-md bg-destructive-soft p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-3 gap-2 md:gap-4">
        {stats.map(({ status, count }) => {
          const Icon = statusConfig[status].icon;
          return (
            <div key={status} className="flex items-center justify-between gap-2 rounded-lg border bg-card p-3 shadow-card md:p-4">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground md:text-sm">{t(`status.${status}`)}</p>
                <p className="text-xl font-bold md:text-2xl">{count}</p>
              </div>
              <div className={`hidden rounded-full p-3 sm:block ${statusConfig[status].tone}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
          );
        })}
      </div>

      <h2 className="flex items-center gap-2 text-base font-semibold">
        <MessageSquare className="h-5 w-5" aria-hidden="true" />
        {t('listTitle', { count: inquiries.length })}
      </h2>

      {inquiries.length === 0 ? (
        <div className="rounded-lg border bg-card px-4 py-12 text-center shadow-card">
          <MessageSquare className="mx-auto mb-4 h-12 w-12 text-muted-foreground" aria-hidden="true" />
          <h3 className="mb-1 text-lg font-medium">{t('emptyTitle')}</h3>
          <p className="text-muted-foreground">{t('emptyText')}</p>
        </div>
      ) : (
        <div className="md:rounded-lg md:border md:bg-card">
          <table className="block w-full text-sm md:table">
            <thead className="hidden border-b md:table-header-group">
              <tr>
                <th className={headClass}>{t('colDate')}</th>
                <th className={headClass}>{t('colName')}</th>
                <th className={headClass}>{t('colEmail')}</th>
                <th className={headClass}>{t('colPhone')}</th>
                <th className={headClass}>{t('colMessage')}</th>
                <th className={headClass}>{t('colStatus')}</th>
                <th className={`${headClass} text-right`}>{t('colActions')}</th>
              </tr>
            </thead>
            <tbody className="block space-y-3 md:table-row-group md:space-y-0">
              {inquiries.map((inquiry) => (
                <tr key={inquiry.id} className={rowClass}>
                  <td className={`${cellClass} col-start-2 row-start-1 text-right text-xs text-muted-foreground md:text-left md:text-sm`}>
                    {formatDateTime(inquiry.created_at, locale)}
                  </td>
                  <td className={`${cellClass} col-start-1 row-start-1 min-w-0 break-words font-medium`}>{inquiry.name}</td>
                  <td className={`${cellClass} col-span-2 row-start-2 break-all text-xs text-muted-foreground md:text-sm`}>
                    {inquiry.email || '-'}
                  </td>
                  <td className={`${cellClass} col-span-2 row-start-3`}>
                    <a
                      href={`tel:${inquiry.phone}`}
                      aria-label={t('call', { phone: inquiry.phone })}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-sm font-medium md:min-h-0 md:border-0 md:px-0 md:font-normal md:text-muted-foreground"
                    >
                      <Phone className="h-4 w-4 text-primary md:hidden" aria-hidden="true" />
                      <span>{inquiry.phone}</span>
                    </a>
                  </td>
                  <td className={`${cellClass} col-span-2 row-start-4 break-words md:max-w-[200px]`}>
                    <span className="text-muted-foreground">{truncateMessage(inquiry.message)}</span>
                  </td>
                  <td className={`${cellClass} col-start-1 row-start-5`}>
                    <Select
                      value={inquiry.status}
                      onValueChange={(value) => void handleStatusChange(inquiry.id, value as InquiryStatus)}
                      disabled={updatingStatusIds.has(inquiry.id)}
                    >
                      <SelectTrigger aria-label={t('statusLabel')} className="h-11! w-full md:w-36">
                        <SelectValue>
                          {getStatusBadge(inquiry.status)}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {STATUSES.map((status) => {
                          const Icon = statusConfig[status].icon;
                          return (
                            <SelectItem key={status} value={status}>
                              <div className="flex items-center gap-2">
                                <Icon className="h-4 w-4" aria-hidden="true" />
                                {t(`status.${status}`)}
                              </div>
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </td>
                  <td className={`${cellClass} col-start-2 row-start-5 md:text-right`}>
                    <Button
                      variant="outline"
                      className="size-11 p-0 md:border-0"
                      aria-label={t('view', { name: inquiry.name })}
                      onClick={() => handleViewInquiry(inquiry)}
                    >
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* View Inquiry Dialog */}
      <Dialog open={viewDialogOpen} onOpenChange={setViewDialogOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('detailsTitle')}</DialogTitle>
            <DialogDescription>
              {t('submitted', { date: selectedInquiry ? formatDateTime(selectedInquiry.created_at, locale) : '' })}
            </DialogDescription>
          </DialogHeader>
          {selectedInquiry && (
            <div className="space-y-4">
              {dialogError?.inquiryId === selectedInquiry.id && (
                <p role="alert" className="rounded-md bg-destructive-soft p-3 text-sm text-destructive">
                  {dialogError.message}
                </p>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-muted-foreground">{t('colName')}</p>
                  <p className="break-words font-medium">{selectedInquiry.name}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{t('colStatus')}</p>
                  <div className="mt-1">
                    {getStatusBadge(selectedInquiry.status)}
                  </div>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-muted-foreground">{t('colEmail')}</p>
                  <p className="break-all">{selectedInquiry.email || '-'}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{t('colPhone')}</p>
                  <p>{selectedInquiry.phone}</p>
                </div>
              </div>
              {selectedInquiry.product_id && (
                <div>
                  <p className="text-sm font-medium text-muted-foreground">{t('relatedProduct')}</p>
                  <p className="break-all text-sm font-medium text-muted-foreground">{selectedInquiry.product_id}</p>
                </div>
              )}
              <div>
                <p className="text-sm font-medium text-muted-foreground">{t('colMessage')}</p>
                <p className="mt-1 whitespace-pre-wrap break-words rounded-md bg-muted p-3">
                  {selectedInquiry.message}
                </p>
              </div>
              <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                <Select
                  value={selectedInquiry.status}
                  onValueChange={async (value) => {
                    const status = value as InquiryStatus;
                    await handleStatusChange(selectedInquiry.id, status);
                  }}
                  disabled={updatingStatusIds.has(selectedInquiry.id)}
                >
                  <SelectTrigger aria-label={t('statusLabel')} className="h-11! w-full sm:w-40">
                    <SelectValue placeholder={t('updateStatus')} />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>{t(`status.${status}`)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex gap-2">
                  {selectedInquiry.email && (
                    <Button variant="outline" asChild className="flex-1 sm:flex-none">
                      <a href={`mailto:${selectedInquiry.email}`}>
                        <Mail className="h-4 w-4" aria-hidden="true" />
                        {t('emailAction')}
                      </a>
                    </Button>
                  )}
                  <Button variant="outline" asChild className="flex-1 sm:flex-none">
                    <a href={`tel:${selectedInquiry.phone}`}>
                      <Phone className="h-4 w-4" aria-hidden="true" />
                      {t('callAction')}
                    </a>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
