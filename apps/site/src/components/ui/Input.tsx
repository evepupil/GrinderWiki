import type { ComponentPropsWithRef } from 'react';

import { cx } from './cx';

export type InputProps = ComponentPropsWithRef<'input'>;

/** 单层轮廓输入框；悬停加深轮廓，聚焦显示焦点环，禁用保留可读文字。 */
export function Input({ className, type = 'text', ...rest }: InputProps) {
  return (
    <input
      type={type}
      className={cx(
        'h-(--control-height) w-full rounded-control border border-outline bg-surface px-3 text-body text-fg',
        'placeholder:text-fg-muted',
        'transition-colors duration-(--motion-color) ease-standard hover:border-accent',
        'focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
        'disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-disabled disabled:text-fg-muted',
        className,
      )}
      {...rest}
    />
  );
}
