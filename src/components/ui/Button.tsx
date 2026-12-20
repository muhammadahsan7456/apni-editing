import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { buttonClass, type Size, type Variant } from './buttonClass';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: Size }

export function Button({ variant = 'secondary', size = 'md', className = '', type = 'button', ...rest }: Props) {
  return <button type={type} className={buttonClass(variant, size, className)} {...rest} />;
}

export function LinkButton({ to, children, variant = 'secondary', size = 'md', className = '' }: { to: string; children: ReactNode; variant?: Variant; size?: Size; className?: string }) {
  return <Link to={to} className={buttonClass(variant, size, className)}>{children}</Link>;
}
