'use client';
import { use } from 'react';
import { StaffSessionProvider } from '@/lib/session';
import { StaffShell } from '@/components/staff/shell';
import { Skeleton } from '@/components/ui/primitives';

export default function StaffLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  return (
    <StaffSessionProvider
      locale={locale}
      fallback={
        <div className="flex min-h-dvh">
          <div className="hidden w-60 border-e border-line bg-surface lg:block" />
          <div className="flex-1 space-y-4 p-8">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      }
    >
      <StaffShell>{children}</StaffShell>
    </StaffSessionProvider>
  );
}
