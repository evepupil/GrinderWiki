"use client";

import Image from "next/image";
import { Search } from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { displayRange } from "@/lib/catalog/display";
import { filterAnyLabel, filterById, filterOptionLabel, filterOptions, type ParamFilter } from "@/lib/catalog/filters";
import { closestMatches, suggest, type Searchable } from "@/lib/catalog/search";
import { productName } from "@/lib/catalog/specs";
import { useI18n } from "@/lib/i18n/provider";
import type { I18n } from "@/lib/i18n/translator";
import { updateUrlSearch, useUrlSearch } from "@/lib/url-state";
import { cn } from "@/lib/utils";

/** 顶栏搜索只需要的产品信息。 */
export interface SearchItem extends Searchable {
  slug: string;
  image: string | null;
}

interface Choice {
  id: string;
  label: string;
  /** 写进网址的值；null 表示不限。 */
  value: string | null;
}

/** 搜索框里除了型号搜索之外的一段（功能 9.4）：几选一的筛选列出选项，数值筛选列出常用区间。 */
interface Segment {
  filter: ParamFilter;
  choices: readonly Choice[];
}

function segmentsOf(i18n: I18n): Segment[] {
  return i18n.site.display.search.segments.flatMap((segment) => {
    const filter = filterById(i18n.site, segment.filter);
    if (filter === undefined) return [];
    const any: Choice = { id: "any", label: filterAnyLabel(i18n, filter), value: null };
    const choices: Choice[] =
      filter.control === "choice"
        ? filterOptions(i18n.site, filter).map((option) => ({
            id: option,
            label: filterOptionLabel(i18n, filter, option),
            value: option,
          }))
        : (segment.presets ?? []).map((preset) => ({
            id: preset.id,
            label: i18n.t(["filters", filter.id, "presets", preset.id]),
            value: `${preset.min}-${preset.max}`,
          }));
    return [{ filter, choices: [any, ...choices] }];
  });
}

/** 中日韩文字、全角符号所在的码位区间，这些字一个占两个字母宽。 */
const WIDE_RANGES: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f],
  [0x2e80, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe4f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
];

/**
 * 电脑上搜索框的宽度：放得下占位字（例如法语 Chercher un moulin），最窄 10rem、最宽 15rem；
 * 英语「Search grinders」在最窄的 10rem 以内。字宽按拉丁字母的平均宽度 0.55em 估（留了一点余量），
 * 不用 ch：它是数字 0 的宽度，比平均字母宽，会把短句也算宽。
 */
function searchWidth(placeholder: string): string {
  const units = [...placeholder].reduce((sum, char) => {
    const point = char.codePointAt(0) ?? 0;
    return sum + (WIDE_RANGES.some(([from, to]) => point >= from && point <= to) ? 2 : 1);
  }, 0);
  return `max(10rem, min(calc(${(units * 0.55).toFixed(2)}em + 2.25rem), 15rem))`;
}

/** 网址里的值不在常用选项里时（例如在筛选面板里拖出来的区间），照实写出来。 */
function customLabel(i18n: I18n, filter: ParamFilter, value: string): string {
  const match = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(value);
  if (filter.control !== "range" || match === null) return value;
  return displayRange(i18n, filter.param, { min: Number(match[1]), max: Number(match[2]) }).text;
}

/** 仿 Airbnb 的胶囊搜索框：型号搜索 + 站点包里指定的一两个筛选（功能 9.1、9.2、9.4、9.6）。 */
export function SearchPill({ items }: { items: readonly SearchItem[] }) {
  const params = useUrlSearch();
  const query = params.get("q") ?? "";
  // 网址里的关键词变了（前进后退、清空条件）就用新值重建输入框。
  return <SearchPillInner key={query} items={items} initialQuery={query} params={params} />;
}

interface InnerProps {
  items: readonly SearchItem[];
  initialQuery: string;
  params: URLSearchParams;
}

function SearchPillInner({ items, initialQuery, params }: InnerProps) {
  const i18n = useI18n();
  const [text, setText] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const inputId = useId();
  const segments = useMemo(() => segmentsOf(i18n), [i18n]);
  const home = i18n.path("/");
  // 对得上的候选优先；一款都对不上时，列出写法最接近的几款（功能 9.5）。
  const direct = useMemo(() => suggest(items, text, 6), [items, text]);
  const fuzzy = direct.length === 0;
  const suggestions = useMemo(() => (fuzzy ? closestMatches(items, text, 4) : direct), [fuzzy, items, text, direct]);

  // 按「/」直接跳到搜索框。
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      )
        return;
      event.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function applyParam(key: string, value: string | null) {
    // 不在产品列表时，带着这个条件回到产品列表。
    if (window.location.pathname !== home) {
      window.location.assign(value === null ? home : `${home}?${key}=${encodeURIComponent(value)}`);
      return;
    }
    updateUrlSearch((p) => (value === null ? p.delete(key) : p.set(key, value)));
  }

  function submit(value: string) {
    setOpen(false);
    const q = value.trim();
    // 回车带着关键词去产品列表，不单独做搜索结果页。
    if (window.location.pathname !== home) {
      window.location.assign(q === "" ? home : `${home}?q=${encodeURIComponent(q)}`);
      return;
    }
    updateUrlSearch((p) => (q === "" ? p.delete("q") : p.set("q", q)));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (suggestions.length === 0) return;
      setOpen(true);
      // 候选从上到下循环；-1 表示回到输入框里自己打的字。
      const last = suggestions.length - 1;
      if (event.key === "ArrowDown") setActive((index) => (index >= last ? -1 : index + 1));
      else setActive((index) => (index <= -1 ? last : index - 1));
    } else if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  const activeItem = active >= 0 ? suggestions[active] : undefined;
  const searchLabel = i18n.t("search.label");

  return (
    <Popover open={open && suggestions.length > 0} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            submit(activeItem ? productName(activeItem) : text);
          }}
          className="flex h-12 w-full items-center rounded-full border border-input bg-card shadow-pill transition-shadow hover:shadow-float md:w-auto"
        >
          <label htmlFor={inputId} className="sr-only">
            {searchLabel}
          </label>
          <Search className="ml-4 size-4 shrink-0 md:hidden" strokeWidth={2.5} aria-hidden="true" />
          <input
            ref={inputRef}
            id={inputId}
            type="search"
            role="combobox"
            aria-expanded={open && suggestions.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeItem ? `${listId}-${active}` : undefined}
            autoComplete="off"
            enterKeyHint="search"
            value={text}
            placeholder={searchLabel}
            onChange={(event) => {
              setText(event.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            style={{ "--search-width": searchWidth(searchLabel) } as CSSProperties}
            className="h-full min-w-0 flex-1 rounded-full bg-transparent px-3 text-sm font-medium placeholder:font-medium placeholder:text-foreground focus-visible:outline-none md:w-[var(--search-width)] md:flex-initial md:pl-6 [&::-webkit-search-cancel-button]:hidden"
          />
          {segments.map((segment) => {
            const value = params.get(segment.filter.id);
            const selected = segment.choices.find((choice) => choice.value === value);
            // 几选一的值不认识时当成不限；数值区间照实写出来。
            const custom =
              selected === undefined && value !== null && segment.filter.control === "range"
                ? customLabel(i18n, segment.filter, value)
                : undefined;
            return (
              <SegmentBlock key={segment.filter.id}>
                <SegmentMenu
                  label={selected?.label ?? custom ?? segment.choices[0]!.label}
                  muted={selected === undefined ? custom === undefined : selected.value === null}
                  choices={segment.choices}
                  selectedId={selected?.id ?? ""}
                  onSelect={(choice) => applyParam(segment.filter.id, choice.value)}
                />
              </SegmentBlock>
            );
          })}
          <button
            type="submit"
            aria-label={i18n.t("search.submit")}
            className="mr-1.5 hidden size-9 shrink-0 place-items-center rounded-full bg-brand text-brand-foreground transition hover:brightness-95 md:grid"
          >
            <Search className="size-4" strokeWidth={3} aria-hidden="true" />
          </button>
        </form>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={10}
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="w-[min(92vw,380px)] rounded-2xl p-2 shadow-float"
      >
        {fuzzy ? (
          <p className="px-2 pt-1 pb-2 text-xs font-semibold text-muted-foreground">{i18n.t("search.didYouMean")}</p>
        ) : null}
        <ul id={listId} role="listbox" aria-label={i18n.t(fuzzy ? "search.didYouMean" : "search.matching")}>
          {suggestions.map((item, index) => (
            <li key={item.slug} id={`${listId}-${index}`} role="option" aria-selected={index === active}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => submit(productName(item))}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-muted",
                  index === active && "bg-muted",
                )}
              >
                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-tile">
                  {item.image ? (
                    <Image
                      src={item.image}
                      alt=""
                      width={48}
                      height={48}
                      className="size-full object-contain p-1 mix-blend-multiply"
                    />
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{item.model}</span>
                  <span className="block truncate text-sm text-muted-foreground">{item.brand}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** 搜索框里两段之间的细竖线。 */
function SegmentBlock({ children }: { children: ReactNode }) {
  return (
    <>
      <span aria-hidden="true" className="hidden h-6 w-px bg-border md:block" />
      {children}
    </>
  );
}

interface SegmentMenuProps {
  label: string;
  muted: boolean;
  choices: readonly Choice[];
  selectedId: string;
  onSelect: (choice: Choice) => void;
}

function SegmentMenu({ label, muted, choices, selectedId, onSelect }: SegmentMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "hidden h-full min-w-28 shrink-0 items-center justify-center rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors hover:bg-muted data-[state=open]:bg-muted md:flex",
          muted && "text-muted-foreground",
        )}
      >
        {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" sideOffset={12} className="min-w-48 rounded-2xl p-2 shadow-float">
        <DropdownMenuRadioGroup
          value={selectedId}
          onValueChange={(id) => {
            const choice = choices.find((c) => c.id === id);
            if (choice) onSelect(choice);
          }}
        >
          {choices.map((choice) => (
            <DropdownMenuRadioItem key={choice.id} value={choice.id} className="rounded-lg py-2 text-sm">
              {choice.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
