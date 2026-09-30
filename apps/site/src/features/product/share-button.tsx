"use client";

import { Check, Share } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/lib/i18n/provider";

/** 分享：手机上调系统分享面板，电脑上复制链接并提示已复制。 */
export function ShareButton({ title }: { title: string }) {
  const i18n = useI18n();
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // 用户取消了系统分享，就退回复制链接。
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={() => void share()}
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold underline underline-offset-2 transition-colors hover:bg-muted"
    >
      {copied ? (
        <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
      ) : (
        <Share className="size-4" strokeWidth={2.25} aria-hidden="true" />
      )}
      <span aria-live="polite">{i18n.t(copied ? "product.linkCopied" : "product.share")}</span>
    </button>
  );
}
