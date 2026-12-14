'use client';

import Link, { useLinkStatus } from 'next/link';
import type { ReactNode } from 'react';

/** useLinkStatus only works inside a child of <Link>, hence this separate component. */
function Pending({ className = '' }: { className?: string }) {
  const { pending } = useLinkStatus();

  if (!pending) return null;

  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-x-2 bottom-0.5 h-0.5 animate-pulse rounded-full bg-honey-500 ${className}`}
    />
  );
}

export function NavLink({
  href,
  children,
  className = '',
  ariaCurrent,
  onClick,
}: {
  href: string;
  children: ReactNode;
  className?: string;
  ariaCurrent?: 'page';
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      aria-current={ariaCurrent}
      onClick={onClick}
      className={`relative ${className}`}
    >
      {children}
      <Pending />
    </Link>
  );
}
