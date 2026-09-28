import { Globe } from "lucide-react";
import { siteConfig } from "@/lib/site-config";

/** 页脚（功能 16.3）：版权声明、侵权联系和当前语言。 */
export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto flex max-w-[1168px] flex-col gap-3 px-5 py-6 text-sm md:flex-row md:items-center md:justify-between md:px-6">
        <p className="text-muted-foreground">
          © {year} {siteConfig.name} · Product names and images belong to their manufacturers ·{" "}
          <a href={`mailto:${siteConfig.contactEmail}`} className="underline underline-offset-2 hover:text-foreground">
            Request removal
          </a>
        </p>
        <p className="flex items-center gap-2 font-medium">
          <Globe className="size-4" strokeWidth={2} aria-hidden="true" />
          {siteConfig.languageLabel}
        </p>
      </div>
    </footer>
  );
}
