import type { ComponentPropsWithRef } from 'react';

import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'default' | 'compact';

export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border-transparent bg-accent text-accent-fg hover:bg-accent-hover active:bg-accent-active',
  secondary: 'border-outline bg-surface text-fg hover:bg-surface-subtle active:bg-surface-selected',
  ghost:
    'border-transparent bg-transparent text-fg hover:bg-surface-subtle active:bg-surface-selected',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  default: 'px-3 text-body',
  compact: 'px-2 text-small',
};

/** 站点唯一按钮实现；默认 type=button，避免在表单里意外提交。 */
export function Button({
  variant = 'secondary',
  size = 'default',
  type = 'button',
  className,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex h-(--control-height) items-center justify-center gap-2 rounded-control border font-medium transition-colors duration-(--motion-color) ease-standard',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        'disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-disabled disabled:text-fg-muted',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    />
  );
}
