"use client";

import Image from "next/image";
import { Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { closestMatches, suggest, type Searchable } from "@/lib/catalog/search";
import { productName } from "@/lib/catalog/specs";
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

const TYPE_CHOICES: readonly Choice[] = [
  { id: "any", label: "Any type", value: null },
  { id: "electric", label: "Electric", value: "electric" },
  { id: "manual", label: "Manual", value: "manual" },
];

const BURR_CHOICES: readonly Choice[] = [
  { id: "any", label: "Any burr size", value: null },
  { id: "small", label: "Under 50 mm", value: "0-49" },
  { id: "mid", label: "50–59 mm", value: "50-59" },
  { id: "large", label: "60 mm and up", value: "60-200" },
];

function choiceFor(choices: readonly Choice[], value: string | null): Choice | undefined {
  return choices.find((choice) => choice.value === value);
}

/** 仿 Airbnb 的胶囊搜索框：型号搜索 + 类型 + 磨盘尺寸（功能 9.1、9.2、9.4、9.6）。 */
export function SearchPill({ items }: { items: readonly SearchItem[] }) {
  const params = useUrlSearch();
  const query = params.get("q") ?? "";
  // 网址里的关键词变了（前进后退、清空条件）就用新值重建输入框。
  return (
    <SearchPillInner
      key={query}
      items={items}
      initialQuery={query}
      type={params.get("type")}
      burr={params.get("burr")}
    />
  );
}

interface InnerProps {
  items: readonly SearchItem[];
  initialQuery: string;
  type: string | null;
  burr: string | null;
}

function SearchPillInner({ items, initialQuery, type, burr }: InnerProps) {
  const [text, setText] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const inputId = useId();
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
    // 不在首页时，带着这个条件回到产品列表。
    if (window.location.pathname !== "/") {
      window.location.assign(value === null ? "/" : `/?${key}=${encodeURIComponent(value)}`);
      return;
    }
    updateUrlSearch((p) => (value === null ? p.delete(key) : p.set(key, value)));
  }

  function submit(value: string) {
    setOpen(false);
    const q = value.trim();
    // 回车带着关键词去产品列表，不单独做搜索结果页。
    if (window.location.pathname !== "/") {
      window.location.assign(q === "" ? "/" : `/?q=${encodeURIComponent(q)}`);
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
  const typeChoice = choiceFor(TYPE_CHOICES, type) ?? TYPE_CHOICES[0]!;
  const burrChoice = choiceFor(BURR_CHOICES, burr);
  const burrLabel = burrChoice?.label ?? `${burr?.replace("-", "–")} mm`;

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
            Search grinders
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
            placeholder="Search grinders"
            onChange={(event) => {
              setText(event.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            className="h-full min-w-0 flex-1 rounded-full bg-transparent px-3 text-sm font-medium placeholder:font-medium placeholder:text-foreground focus-visible:outline-none md:w-40 md:flex-none md:pl-6 [&::-webkit-search-cancel-button]:hidden"
          />
          <span aria-hidden="true" className="hidden h-6 w-px bg-border md:block" />
          <SegmentMenu
            label={typeChoice.label}
            muted={typeChoice.value === null}
            choices={TYPE_CHOICES}
            selectedId={typeChoice.id}
            onSelect={(choice) => applyParam("type", choice.value)}
          />
          <span aria-hidden="true" className="hidden h-6 w-px bg-border md:block" />
          <SegmentMenu
            label={burr === null ? BURR_CHOICES[0]!.label : burrLabel}
            muted={burr === null}
            choices={BURR_CHOICES}
            selectedId={burrChoice?.id ?? ""}
            onSelect={(choice) => applyParam("burr", choice.value)}
          />
          <button
            type="submit"
            aria-label="Search"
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
        {fuzzy ? <p className="px-2 pt-1 pb-2 text-xs font-semibold text-muted-foreground">Did you mean</p> : null}
        <ul id={listId} role="listbox" aria-label={fuzzy ? "Did you mean" : "Matching grinders"}>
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
          "hidden h-full min-w-28 items-center justify-center rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors hover:bg-muted data-[state=open]:bg-muted md:flex",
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
