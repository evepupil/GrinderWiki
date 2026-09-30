import { Fragment, type ReactNode } from "react";
import type { I18n, MessageKey, MessageValues } from "./translator";

/**
 * 带标签的句子，例如「Made by <link>{brand}</link>」：标签里的文字交给调用方包成链接、加粗，
 * 整句的语序由各语言自己定。
 */
export function rich(
  i18n: I18n,
  key: MessageKey,
  values: MessageValues,
  tags: Readonly<Record<string, (content: ReactNode) => ReactNode>>,
): ReactNode {
  const wrapped = Object.fromEntries(
    Object.entries(tags).map(([name, render]) => [name, (chunks: ReactNode[]) => render(<>{chunks}</>)]),
  );
  const parts = i18n.parts<ReactNode>(key, values, wrapped);
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>{part}</Fragment>
      ))}
    </>
  );
}
