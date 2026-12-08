"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

// 年龄确认（功能 16.10）：站点包开了 ageGate 时，第一次打开先确认已满 18 岁，选择记在浏览器里。
// 遮罩一直写在网页里，显不显示只看 <html> 上的 data-age-gate：页面最前面的小脚本（AGE_GATE_SCRIPT）
// 在画出第一帧之前就判断好，没确认过的访客一打开就是遮罩，不会先露出页面再弹出来；
// 不跑脚本的时候（搜索引擎读原始网页、访客关了脚本）遮罩一直藏着，内容照常读得到。显示规则在 globals.css。

const CONFIRMED_KEY = "wiki:age-confirmed";

/** 放在 <body> 最前面的小脚本：没确认过就给 <html> 加 data-age-gate="ask"；读不了浏览器存储时也先问。 */
export const AGE_GATE_SCRIPT = `try{if(localStorage.getItem("${CONFIRMED_KEY}")!=="1")document.documentElement.dataset.ageGate="ask"}catch(e){document.documentElement.dataset.ageGate="ask"}`;

export interface AgeGateText {
  readonly title: string;
  readonly body: string;
  readonly confirm: string;
  readonly leave: string;
}

/** 页面上除了遮罩以外的部分：问的时候不让键盘点到（inert），确认后放开。 */
function setPageInert(gate: HTMLElement | null, inert: boolean): void {
  for (const element of document.body.children) {
    if (element instanceof HTMLElement && element !== gate) element.inert = inert;
  }
}

export function AgeGate({ title, body, confirm, leave }: AgeGateText) {
  const gate = useRef<HTMLDivElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (document.documentElement.getAttribute("data-age-gate") !== "ask") return;
    setPageInert(gate.current, true);
    confirmButton.current?.focus();
  }, []);

  const enter = () => {
    try {
      localStorage.setItem(CONFIRMED_KEY, "1");
    } catch {
      // 存不下（例如浏览器禁了存储）就只关掉这一次，下次打开再问。
    }
    document.documentElement.removeAttribute("data-age-gate");
    setPageInert(gate.current, false);
  };

  // 不满 18 岁：退回上一页；直接打开、没有上一页的，换成空白页。
  const exit = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.replace("about:blank");
  };

  return (
    <div
      ref={gate}
      className="age-gate fixed inset-0 z-[100] place-items-center bg-background/95 p-5 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-gate-title"
      aria-describedby="age-gate-body"
    >
      <div className="w-full max-w-[400px] rounded-2xl border border-border bg-popover p-5 text-popover-foreground shadow-float sm:p-6">
        <h2 id="age-gate-title" className="text-[22px] leading-7 font-semibold">
          {title}
        </h2>
        <p id="age-gate-body" className="mt-2 text-sm leading-5 text-muted-foreground">
          {body}
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Button ref={confirmButton} className="h-10 text-sm" onClick={enter}>
            {confirm}
          </Button>
          <Button variant="outline" className="h-10 text-sm" onClick={exit}>
            {leave}
          </Button>
        </div>
      </div>
    </div>
  );
}
