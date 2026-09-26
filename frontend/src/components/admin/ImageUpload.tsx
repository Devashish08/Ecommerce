'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import Image from 'next/image';
import { Upload, X, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { adminApi } from '@/lib/api';
import { cn, safeImageUrl } from '@/lib/utils';

interface ImageUploadProps {
  value: string[];
  onChange: (urls: string[]) => void;
  onUploadingChange?: (isUploading: boolean) => void;
  max?: number;
  disabled?: boolean;
}

interface UploadError {
  fileName: string;
  message: string;
}

const maxUploadSize = 5 * 1024 * 1024;
const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];
const heicTypes = ['image/heic', 'image/heif'];

async function prepareImage(file: File): Promise<File> {
  const isHeic = heicTypes.includes(file.type);
  if (!isHeic && file.size <= maxUploadSize) {
    return file;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    if (isHeic) {
      throw new Error('This HEIC photo could not be read. Convert it to JPEG or choose another photo.');
    }
    throw new Error('This photo could not be resized. Try another JPEG, PNG, or WebP image.');
  }

  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('This photo could not be resized. Try another JPEG, PNG, or WebP image.');
    }
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.8);
    });
    if (!blob) {
      throw new Error('This photo could not be resized. Try another JPEG, PNG, or WebP image.');
    }
    if (blob.size > maxUploadSize) {
      throw new Error('This photo is still too large after resizing. Try a lower-resolution photo.');
    }
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
  } finally {
    bitmap.close();
  }
}

export function ImageUpload({
  value = [],
  onChange,
  onUploadingChange,
  max = 5,
  disabled = false,
}: ImageUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [errors, setErrors] = useState<UploadError[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const latestValueRef = useRef(value);
  const uploadPendingRef = useRef(false);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  const handleUpload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      if (disabled) return;
      if (uploadPendingRef.current) return;

      setErrors([]);
      const remainingSlots = max - latestValueRef.current.length;
      if (remainingSlots <= 0) {
        setErrors([{ fileName: files[0].name, message: `Maximum ${max} images allowed` }]);
        if (inputRef.current) inputRef.current.value = '';
        return;
      }

      const selectedFiles = Array.from(files);
      const uploadErrors: UploadError[] = [];

      uploadPendingRef.current = true;
      setIsUploading(true);
      onUploadingChange?.(true);

      try {
        for (const file of selectedFiles) {
          if (latestValueRef.current.length >= max) {
            uploadErrors.push({ fileName: file.name, message: `Maximum ${max} images allowed` });
            continue;
          }
          if (![...acceptedTypes, ...heicTypes].includes(file.type)) {
            uploadErrors.push({
              fileName: file.name,
              message: 'Only JPEG, PNG, and WebP images are allowed',
            });
            continue;
          }

          try {
            const prepared = await prepareImage(file);
            const response = await adminApi.uploadImage(prepared);
            if (!response.success || !response.data) {
              throw new Error(response.error?.message || 'Upload failed');
            }
            const nextValue = [...latestValueRef.current, response.data.url];
            latestValueRef.current = nextValue;
            onChange(nextValue);
          } catch (err) {
            uploadErrors.push({
              fileName: file.name,
              message: err instanceof Error ? err.message : 'Failed to upload image',
            });
          }
        }
        setErrors(uploadErrors);
      } finally {
        uploadPendingRef.current = false;
        setIsUploading(false);
        onUploadingChange?.(false);
        if (inputRef.current) {
          inputRef.current.value = '';
        }
      }
    },
    [onChange, onUploadingChange, max, disabled]
  );

  const handleRemove = useCallback(
    (index: number) => {
      if (disabled) return;
      const newUrls = value.filter((_, i) => i !== index);
      latestValueRef.current = newUrls;
      onChange(newUrls);
    },
    [value, onChange, disabled]
  );

  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (!disabled) {
        setIsDragging(true);
      }
    },
    [disabled]
  );

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (!disabled) {
        handleUpload(e.dataTransfer.files);
      }
    },
    [handleUpload, disabled]
  );

  const handleClick = useCallback(() => {
    if (!disabled && inputRef.current) {
      inputRef.current.click();
    }
  }, [disabled]);

  const canAddMore = value.length < max;

  return (
    <div className="space-y-4">
      {/* Upload area */}
      {canAddMore && (
        <div
          onClick={handleClick}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            'relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 transition-colors cursor-pointer',
            isDragging
              ? 'border-primary bg-primary/5'
              : 'border-muted-foreground/25 hover:border-primary/50',
            disabled && 'opacity-50 cursor-not-allowed',
            isUploading && 'pointer-events-none'
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            multiple
            onChange={(e) => handleUpload(e.target.files)}
            className="hidden"
            disabled={disabled || isUploading}
          />
          {isUploading ? (
            <>
              <Loader2 className="h-10 w-10 animate-spin text-muted-foreground" />
              <p className="mt-2 text-sm text-muted-foreground">Uploading...</p>
            </>
          ) : (
            <>
              <Upload className="h-10 w-10 text-muted-foreground" />
              <p className="mt-2 text-sm text-muted-foreground">
                Drag and drop images here, or click to select
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                JPG, PNG, WebP or HEIC. Large photos are resized (max {max} images)
              </p>
            </>
          )}
        </div>
      )}

      {/* Error message */}
      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 text-sm text-destructive">
          {errors.map((error, index) => (
            <li key={`${error.fileName}-${index}`}>
              <span className="font-medium">{error.fileName}</span>: <span>{error.message}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Image previews */}
      {value.length > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {value.map((url, index) => (
            <div
              key={url}
              className="group relative aspect-square rounded-lg border overflow-hidden bg-muted"
            >
              <Image
                src={safeImageUrl(url)}
                alt={`Product image ${index + 1}`}
                fill
                className="object-cover"
                sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 20vw"
              />
              {!disabled && (
                <Button
                  type="button"
                  variant="destructive"
                  size="icon-xs"
                  className="absolute top-1 right-1"
                  aria-label={`Remove product image ${index + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemove(index);
                  }}
                >
                  <X className="h-3 w-3" />
                </Button>
              )}
              {index === 0 && (
                <span className="absolute bottom-1 left-1 rounded bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
                  Main
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Image count */}
      <p className="text-xs text-muted-foreground">
        {value.length} of {max} images uploaded
      </p>
    </div>
  );
}
