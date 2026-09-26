'use client';

import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PageLoader } from '@/components/common/LoadingSpinner';
import { adminApi } from '@/lib/api';
import type { Inquiry } from '@/types';
import {
  MessageSquare,
  Mail,
  Phone,
  Calendar,
  Eye,
  CheckCircle,
  Clock,
  CircleDot,
} from 'lucide-react';

type InquiryStatus = 'new' | 'contacted' | 'closed';

const statusConfig: Record<InquiryStatus, { label: string; icon: React.ElementType; variant: 'default' | 'secondary' | 'outline' }> = {
  new: { label: 'New', icon: CircleDot, variant: 'default' },
  contacted: { label: 'Contacted', icon: Clock, variant: 'secondary' },
  closed: { label: 'Resolved', icon: CheckCircle, variant: 'outline' },
};

export default function InquiriesPage() {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedInquiry, setSelectedInquiry] = useState<Inquiry | null>(null);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [updatingStatusIds, setUpdatingStatusIds] = useState<Set<string>>(() => new Set());
  const [dialogError, setDialogError] = useState<{ inquiryId: string; message: string } | null>(null);
  const statusUpdateIds = useRef(new Set<string>());

  const fetchInquiries = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await adminApi.getInquiries();
      if (response.success && response.data) {
        setInquiries(response.data);
      } else {
        setError(response.error?.message || 'Failed to fetch inquiries');
      }
    } catch {
      setError('Failed to fetch inquiries');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchInquiries();
  }, []);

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
        const message = response.error?.message || 'Failed to update status';
        setError(message);
        setDialogError({ inquiryId, message });
        return false;
      }
    } catch {
      const message = 'Failed to update status';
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

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getStatusBadge = (status: InquiryStatus) => {
    const config = statusConfig[status];
    const Icon = config.icon;
    return (
      <Badge variant={config.variant} className="gap-1">
        <Icon className="h-3 w-3" />
        {config.label}
      </Badge>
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Inquiries</h1>
        <p className="text-muted-foreground">
          Manage customer inquiries and questions
        </p>
      </div>

      {error && (
        <div className="bg-destructive/10 text-destructive text-sm p-4 rounded-md">
          {error}
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">New</p>
                <p className="text-2xl font-bold">{newCount}</p>
              </div>
              <div className="p-3 bg-primary/10 rounded-full">
                <CircleDot className="h-5 w-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Contacted</p>
                <p className="text-2xl font-bold">{contactedCount}</p>
              </div>
              <div className="p-3 bg-yellow-100 dark:bg-yellow-900/20 rounded-full">
                <Clock className="h-5 w-5 text-yellow-600 dark:text-yellow-500" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Resolved</p>
                <p className="text-2xl font-bold">{resolvedCount}</p>
              </div>
              <div className="p-3 bg-green-100 dark:bg-green-900/20 rounded-full">
                <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-500" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            All Inquiries ({inquiries.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {inquiries.length === 0 ? (
            <div className="text-center py-12">
              <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-1">No inquiries yet</h3>
              <p className="text-muted-foreground">
                Customer inquiries will appear here
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <div className="flex items-center gap-1">
                      <Calendar className="h-4 w-4" />
                      Date
                    </div>
                  </TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>
                    <div className="flex items-center gap-1">
                      <Mail className="h-4 w-4" />
                      Email
                    </div>
                  </TableHead>
                  <TableHead>
                    <div className="flex items-center gap-1">
                      <Phone className="h-4 w-4" />
                      Phone
                    </div>
                  </TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inquiries.map((inquiry) => (
                  <TableRow key={inquiry.id}>
                    <TableCell className="text-muted-foreground">
                      {formatDate(inquiry.created_at)}
                    </TableCell>
                    <TableCell className="font-medium">{inquiry.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {inquiry.email || '-'}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {inquiry.phone}
                    </TableCell>
                    <TableCell className="max-w-[200px]">
                      <span className="text-muted-foreground">
                        {truncateMessage(inquiry.message)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Select
                        value={inquiry.status}
                        onValueChange={(value) => void handleStatusChange(inquiry.id, value as InquiryStatus)}
                        disabled={updatingStatusIds.has(inquiry.id)}
                      >
                        <SelectTrigger className="w-32">
                          <SelectValue>
                            {getStatusBadge(inquiry.status)}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="new">
                            <div className="flex items-center gap-2">
                              <CircleDot className="h-4 w-4" />
                              New
                            </div>
                          </SelectItem>
                          <SelectItem value="contacted">
                            <div className="flex items-center gap-2">
                              <Clock className="h-4 w-4" />
                              Contacted
                            </div>
                          </SelectItem>
                          <SelectItem value="closed">
                            <div className="flex items-center gap-2">
                              <CheckCircle className="h-4 w-4" />
                              Resolved
                            </div>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleViewInquiry(inquiry)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* View Inquiry Dialog */}
      <Dialog open={viewDialogOpen} onOpenChange={setViewDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Inquiry Details</DialogTitle>
            <DialogDescription>
              Submitted on {selectedInquiry && formatDate(selectedInquiry.created_at)}
            </DialogDescription>
          </DialogHeader>
          {selectedInquiry && (
            <div className="space-y-4">
              {dialogError?.inquiryId === selectedInquiry.id && (
                <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                  {dialogError.message}
                </p>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-muted-foreground">Name</label>
                  <p className="font-medium">{selectedInquiry.name}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">Status</label>
                  <div className="mt-1">
                    {getStatusBadge(selectedInquiry.status)}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-muted-foreground">Email</label>
                  <p>{selectedInquiry.email || '-'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">Phone</label>
                  <p>{selectedInquiry.phone}</p>
                </div>
              </div>
              {selectedInquiry.product_id && (
                <div>
                  <label className="text-sm font-medium text-muted-foreground">Related Product ID</label>
                  <p className="font-medium text-sm text-muted-foreground">{selectedInquiry.product_id}</p>
                </div>
              )}
              <div>
                <label className="text-sm font-medium text-muted-foreground">Message</label>
                <p className="bg-muted p-3 rounded-md mt-1 whitespace-pre-wrap">
                  {selectedInquiry.message}
                </p>
              </div>
              <div className="flex justify-between items-center pt-4 border-t">
                <Select
                  value={selectedInquiry.status}
                  onValueChange={async (value) => {
                    const status = value as InquiryStatus;
                    await handleStatusChange(selectedInquiry.id, status);
                  }}
                  disabled={updatingStatusIds.has(selectedInquiry.id)}
                >
                  <SelectTrigger className="w-40">
                    <SelectValue placeholder="Update status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">New</SelectItem>
                    <SelectItem value="contacted">Contacted</SelectItem>
                    <SelectItem value="closed">Resolved</SelectItem>
                  </SelectContent>
                </Select>
                <div className="flex gap-2">
                  {selectedInquiry.email && (
                    <Button variant="outline" asChild>
                      <a href={`mailto:${selectedInquiry.email}`}>
                        <Mail className="h-4 w-4" />
                        Email
                      </a>
                    </Button>
                  )}
                  <Button variant="outline" asChild>
                    <a href={`tel:${selectedInquiry.phone}`}>
                      <Phone className="h-4 w-4" />
                      Call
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
