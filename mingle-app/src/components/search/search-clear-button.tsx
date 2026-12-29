"use client";

import type { RefObject } from "react";
import { X } from "lucide-react";

/** For a `type="search"` field with this button: the browser's own small x would stand next to it. */
export const NO_BROWSER_CLEAR_CLASS = "[&::-webkit-search-cancel-button]:hidden";

type SearchClearButtonProps = {
  label: string;
  onClear: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
};

/**
 * The x at the right end of a search field: it empties the field and nothing
 * else. The screen and the keyboard stay (owner, 2026-12-30). A finger can hit
 * 44 by 44 px, far more than the icon shows. Goes in a `relative` parent as
 * wide as the field, whose text ends 44 px (`pe-11`) before the edge.
 */
export default function SearchClearButton({ label, onClear, inputRef }: SearchClearButtonProps) {
  return (
    <button
      type="button"
      data-qa="search-clear"
      aria-label={label}
      // The field keeps the focus, so the keyboard does not go down and up again.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        onClear();
        inputRef.current?.focus({ preventScroll: true });
      }}
      className="group absolute end-0 top-1/2 flex h-11 w-11 -translate-y-1/2 touch-manipulation items-center justify-center"
    >
      <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-gray-400 text-white transition group-active:scale-90 group-active:bg-gray-500">
        <X size={12} strokeWidth={3} aria-hidden="true" />
      </span>
    </button>
  );
}
