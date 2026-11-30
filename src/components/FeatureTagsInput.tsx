"use client";

import { useState, type KeyboardEvent } from "react";
import { FieldError } from "./FormErrors";
import type { FieldErrors } from "@/lib/form-errors";

export function FeatureTagsInput({
  tags,
  onChange,
  errors,
}: {
  tags: string[];
  onChange: (next: string[]) => void;
  errors: FieldErrors;
}) {
  const [draft, setDraft] = useState("");
  const inputId = "techpack-feature_tags";

  const addTag = (raw: string) => {
    const clean = raw.trim().replace(/\s+/g, " ");
    if (!clean) {
      setDraft("");
      return;
    }
    if (tags.length >= 25) return;
    if (!tags.some((tag) => tag.toLowerCase() === clean.toLowerCase())) {
      onChange([...tags, clean.slice(0, 60)]);
    }
    setDraft("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTag(draft);
    } else if (event.key === "Backspace" && !draft && tags.length) {
      onChange(tags.slice(0, -1));
    }
  };

  return (
    <div className="sm:col-span-2">
      <label htmlFor={inputId} className="block text-sm font-medium text-[#303030]">
        Feature tags
      </label>
      <div
        className={`mt-1.5 flex min-h-[42px] flex-wrap items-center gap-1.5 border bg-white px-2.5 py-1.5 focus-within:border-neutral-600 focus-within:ring-2 focus-within:ring-neutral-600/15 ${
          errors.feature_tags ? "border-danger" : "border-[#d4d4d4]"
        }`}
      >
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex max-w-full items-center gap-1.5 border border-[#d4d4d4] bg-[#fafafa] px-2.5 py-1 text-xs font-medium text-[#1a1a1a]"
          >
            <span className="truncate">{tag}</span>
            <input type="hidden" name="feature_tags" value={tag} />
            <button
              type="button"
              onClick={() => onChange(tags.filter((item) => item !== tag))}
              aria-label={`Remove tag ${tag}`}
              className="text-neutral-500 hover:text-black"
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={inputId}
          type="text"
          value={draft}
          maxLength={60}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => addTag(draft)}
          placeholder="Add tag (e.g. Flatlock seams, 4-way stretch)"
          className="min-w-40 flex-1 border-0 bg-transparent px-1 py-1 text-sm text-[#1a1a1a] outline-none placeholder:text-[#737373]"
          style={{ minHeight: "28px" }}
        />
        {draft.trim() && (
          <button
            type="button"
            onMouseDown={(event) => {
              event.preventDefault();
              addTag(draft);
            }}
            className="border border-neutral-300 bg-neutral-50 px-2 py-1 text-xs font-medium text-neutral-800 hover:border-black"
          >
            + Add
          </button>
        )}
      </div>
      <FieldError errors={errors} name="feature_tags" inputId={inputId} />
    </div>
  );
}
