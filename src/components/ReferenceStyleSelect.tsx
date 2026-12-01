"use client";

import { useMemo, useState } from "react";
import type { StyleOption } from "@/lib/techpacks";
import type { FieldErrors } from "@/lib/form-errors";
import { FieldError } from "./FormErrors";

const input =
  "mt-1.5 w-full rounded-none border border-[#d4d4d4] bg-white px-3 py-2.5 text-sm text-[#1a1a1a] outline-none placeholder:text-[#737373] focus:border-neutral-600 focus:ring-2 focus:ring-neutral-600/15";

export function ReferenceStyleSelect({
  styles,
  value,
  onChange,
  errors,
  describe,
}: {
  styles: StyleOption[];
  value: string;
  onChange: (nextId: string) => void;
  errors: FieldErrors;
  describe: (name: string, inputId: string) => Record<string, unknown>;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const inputId = "techpack-reference_techpack_id";
  const selected = useMemo(
    () => styles.find((style) => String(style.id) === value),
    [styles, value]
  );

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? styles.filter(
          (style) =>
            style.name.toLowerCase().includes(q) || style.code.toLowerCase().includes(q)
        )
      : styles;
    return list.slice(0, 25);
  }, [styles, search]);

  const displayValue = open ? search : selected ? `${selected.name} (${selected.code})` : search;

  return (
    <div className="relative">
      <label htmlFor={inputId} className="block text-sm font-medium text-[#303030]">
        Reference style
      </label>
      <input type="hidden" name="reference_techpack_id" value={value} />
      <div className="relative">
        <input
          id={inputId}
          type="search"
          autoComplete="off"
          value={displayValue}
          placeholder="Search existing styles, e.g. Edge Compression"
          onFocus={() => {
            setOpen(true);
            if (selected) setSearch("");
          }}
          onBlur={() => {
            setTimeout(() => {
              setOpen(false);
              setSearch("");
            }, 120);
          }}
          onChange={(event) => {
            setSearch(event.target.value);
            if (!event.target.value && value) onChange("");
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
          className={`${input} ${selected && !open ? "pr-16" : ""}`}
          {...describe("reference_techpack_id", inputId)}
        />
        {selected && !open && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              setSearch("");
            }}
            aria-label="Clear reference style"
            className="absolute right-2.5 top-[calc(50%+3px)] -translate-y-1/2 border border-neutral-300 bg-neutral-50 px-1.5 py-0.5 text-xs text-neutral-600 hover:border-black hover:text-black"
          >
            Clear
          </button>
        )}
      </div>
      {open && (
        <div
          role="listbox"
          aria-label="Matching styles"
          className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto border border-[#d4d4d4] bg-white shadow-sm"
        >
          {matches.map((style) => (
            <button
              key={style.id}
              type="button"
              role="option"
              aria-selected={String(style.id) === value}
              onMouseDown={(event) => {
                event.preventDefault();
                onChange(String(style.id));
                setSearch("");
                setOpen(false);
              }}
              className={`block w-full border-b border-[#eee] px-3 py-2 text-left text-sm last:border-b-0 hover:bg-neutral-100 ${
                String(style.id) === value ? "bg-neutral-50 font-medium" : ""
              }`}
            >
              <span className="block truncate">{style.name}</span>
              <span className="block text-xs text-[#737373]">{style.code}</span>
            </button>
          ))}
          {!matches.length && (
            <p className="px-3 py-2.5 text-xs text-[#737373]">
              {styles.length ? "No matching styles found." : "No existing styles yet."}
            </p>
          )}
        </div>
      )}
      <FieldError errors={errors} name="reference_techpack_id" inputId={inputId} />
    </div>
  );
}
