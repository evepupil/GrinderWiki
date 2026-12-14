import { rich } from "@/lib/i18n/rich";
import type { I18n } from "@/lib/i18n/translator";
import { FooterLanguage } from "./language-switch";

/** 页脚（功能 16.3）：关于、数据、联系（填了邮箱才有）、隐私的入口，版权声明、侵权联系和语言。 */
export function SiteFooter({ i18n }: { i18n: I18n }) {
  const year = String(new Date().getFullYear());
  const email = i18n.site.config.contactEmail;
  const notice = rich(
    i18n,
    "footer.notice",
    { year },
    {
      link: (content) =>
        email === null ? (
          content
        ) : (
          <a href={`mailto:${email}`} className="underline underline-offset-2 hover:text-foreground">
            {content}
          </a>
        ),
    },
  );
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto flex max-w-[1168px] flex-col gap-3 px-5 py-6 text-sm md:flex-row md:items-center md:justify-between md:px-6">
        <p className="text-muted-foreground">
          <a href={i18n.path("/about/")} className="underline underline-offset-2 hover:text-foreground">
            {i18n.t("nav.about")}
          </a>
          {" · "}
          <a href={i18n.path("/data/")} className="underline underline-offset-2 hover:text-foreground">
            {i18n.t("nav.data")}
          </a>
          {" · "}
          {email === null ? null : (
            <>
              <a href={i18n.path("/contact/")} className="underline underline-offset-2 hover:text-foreground">
                {i18n.t("nav.contact")}
              </a>
              {" · "}
            </>
          )}
          <a href={i18n.path("/privacy/")} className="underline underline-offset-2 hover:text-foreground">
            {i18n.t("nav.privacy")}
          </a>
          {" · "}
          {notice}
        </p>
        <FooterLanguage />
      </div>
    </footer>
  );
}
