import type { ComponentPropsWithRef } from 'react';

import { cx } from './cx';

export type SelectProps = ComponentPropsWithRef<'select'>;

/** 原生下拉：保留当前值与浏览器展开箭头，选项由 children 提供。 */
export function Select({ className, children, ...rest }: SelectProps) {
  return (
    <select
      className={cx(
        'h-(--control-height) w-full rounded-control border border-outline bg-surface px-3 text-body text-fg',
        'transition-colors duration-(--motion-color) ease-standard hover:border-accent',
        'focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        'disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-disabled disabled:text-fg-muted',
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}
