import { cn } from '@/lib/utils';

interface PortalPageProps {
  children: React.ReactNode;
  className?: string;
}

export function PortalPage({ children, className }: PortalPageProps) {
  return <div className={cn('w-full min-w-0 space-y-4', className)}>{children}</div>;
}
