"use client";

import { useMemo, useSyncExternalStore } from "react";

// 页面状态存在网址里（功能 7.15）。静态导出时构建阶段没有网址，
// 所以服务端按空条件渲染出默认列表，浏览器接管后再读真实网址。

const CHANGE_EVENT = "wf:urlchange";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export function useUrlSearch(): URLSearchParams {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  return useMemo(() => new URLSearchParams(search), [search]);
}

/** 改网址里的条件：默认新增一条浏览记录，前进后退能回到上一步。 */
export function updateUrlSearch(mutate: (params: URLSearchParams) => void, options: { replace?: boolean } = {}): void {
  const params = new URLSearchParams(window.location.search);
  mutate(params);
  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
  if (options.replace === true) window.history.replaceState(window.history.state, "", url);
  else window.history.pushState(window.history.state, "", url);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
