import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface TactileButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg' | 'icon' | 'icon-lg';
  children: ReactNode;
}

export function TactileButton({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  type = 'button',
  ...rest
}: TactileButtonProps) {
  const variantClasses: Record<string, string> = {
    primary: 'btn-3d-primary',
    secondary: 'btn-3d-secondary',
    danger: 'btn-3d-danger',
    ghost:
      'hover:bg-[var(--app-surface-hover)] text-[var(--app-text)] border border-transparent hover:border-[var(--app-border)] active:scale-95 transition-all',
  };

  const sizeClasses: Record<string, string> = {
    sm: 'px-3.5 py-2 text-xs font-semibold rounded-xl gap-1.5 min-h-[36px]',
    md: 'px-5 py-2.5 text-sm font-semibold rounded-2xl gap-2 min-h-[44px]',
    lg: 'px-6 py-3.5 text-sm font-bold rounded-2xl gap-2.5 min-h-[48px]',
    icon: 'w-11 h-11 rounded-2xl justify-center shrink-0',
    'icon-lg': 'w-14 h-14 rounded-full justify-center shrink-0',
  };

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:pointer-events-none select-none ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
