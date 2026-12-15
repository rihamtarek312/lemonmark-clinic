'use client';
import * as React from 'react';
import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

export function DialogContent({ title, description, children, className, side }: { title: string; description?: string; children: React.ReactNode; className?: string; side?: boolean }) {
  return (
    <D.Portal>
      <D.Overlay className="fixed inset-0 z-40 bg-ink/25" />
      <D.Content
        className={cn(
          'fixed z-50 bg-surface shadow-[0_8px_30px_rgba(32,43,41,0.12)] focus:outline-none',
          side
            ? 'inset-y-0 end-0 w-full max-w-md border-s border-line'
            : 'start-1/2 top-[12vh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-lg border border-line rtl:translate-x-1/2',
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <D.Title className="text-[15px] font-semibold">{title}</D.Title>
            {description && <D.Description className="mt-0.5 text-xs text-muted">{description}</D.Description>}
          </div>
          <D.Close className="rounded-md p-1 text-muted hover:bg-canvas" aria-label="Close">
            <X className="size-4" />
          </D.Close>
        </div>
        <div className={cn('px-5 py-4', side && 'h-[calc(100%-65px)] overflow-y-auto')}>{children}</div>
      </D.Content>
    </D.Portal>
  );
}
