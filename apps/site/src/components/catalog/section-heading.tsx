import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** 区块标题，照 Airbnb 首页：有去处时整个标题可点，后面跟一个小箭头。 */
export function SectionHeading({
  title,
  href,
  id,
  className,
}: {
  title: string;
  href?: string | null;
  id?: string;
  className?: string;
}) {
  return (
    <h2 id={id} className={cn("text-xl font-semibold tracking-[-0.01em] md:text-[22px]", className)}>
      {href ? (
        <a href={href} className="group inline-flex items-center gap-1 rounded-md">
          {title}
          <ChevronRight
            className="size-5 transition-transform duration-200 motion-safe:group-hover:translate-x-0.5"
            strokeWidth={2.5}
            aria-hidden="true"
          />
        </a>
      ) : (
        title
      )}
    </h2>
  );
}
