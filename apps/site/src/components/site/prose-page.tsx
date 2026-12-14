import type { ReactNode } from "react";

// 文字为主的页面（关于、联系、隐私）共用的排版：窄栏正文、一个大标题、若干带小标题的段落。

export const proseLinkClass = "underline underline-offset-2 hover:text-foreground";

export function ProsePage({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6">
      <div className="max-w-2xl break-words">
        <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{heading}</h1>
        {children}
      </div>
    </div>
  );
}

/** 一段带小标题的正文；children 可以是一句话，也可以是几段 <p> 或一个列表（as="div"）。 */
export function ProseSection({
  id,
  title,
  as = "p",
  children,
}: {
  id: string;
  title: string;
  as?: "p" | "div";
  children: ReactNode;
}) {
  const Body = as;
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
        {title}
      </h2>
      <Body className="mt-3 leading-relaxed">{children}</Body>
    </section>
  );
}

/** 页尾的小字（更新日期之类）。 */
export function ProseFootnote({ children }: { children: ReactNode }) {
  return <p className="mt-10 text-sm text-muted-foreground">{children}</p>;
}
