"use client";

import { useEffect, useId, useMemo, useRef } from "react";
import { formatBytes, type TechpackUploadCategory } from "@/lib/techpack-constants";

export type SelectedTechpackFile = {
  localId: string;
  category: TechpackUploadCategory;
  file: File;
  stagedId?: string;
  status: "pending" | "uploading" | "uploaded" | "error";
  progress: number;
  error?: string;
};

export function TechpackUploadField({
  category,
  title,
  items,
  onAddFiles,
  onRemoveFile,
  disabled = false,
}: {
  category: TechpackUploadCategory;
  title: string;
  items: SelectedTechpackFile[];
  onAddFiles: (category: TechpackUploadCategory, files: File[]) => void;
  onRemoveFile: (localId: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const multiple = category === "other";

  const previews = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      if (["image/jpeg", "image/png", "image/webp"].includes(item.file.type)) {
        map.set(item.localId, URL.createObjectURL(item.file));
      }
    }
    return map;
  }, [items]);

  useEffect(() => {
    return () => {
      for (const url of previews.values()) URL.revokeObjectURL(url);
    };
  }, [previews]);

  return (
    <div className="border border-neutral-300 bg-neutral-50 p-3">
      <label htmlFor={id} className="block text-sm font-medium">
        {title}
      </label>
      <p className="mt-0.5 text-xs text-neutral-500">
        {multiple ? "Upload tech pack PDF, sheets, or extra images" : "Single image or PDF"}
      </p>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx"
        multiple={multiple}
        disabled={disabled}
        className="mt-2 block w-full text-xs text-neutral-500 file:mr-2 file:border file:border-neutral-300 file:bg-white file:px-2 file:py-1 file:text-xs file:font-medium file:text-neutral-900 disabled:opacity-50"
        onChange={(event) => {
          const picked = Array.from(event.currentTarget.files ?? []);
          if (picked.length) onAddFiles(category, picked);
          event.currentTarget.value = "";
        }}
      />
      {items.length > 0 && (
        <div className="mt-3 space-y-2">
          {items.map((item) => {
            const previewUrl = previews.get(item.localId);
            return (
              <div key={item.localId} className="border border-neutral-200 bg-white p-2">
                {previewUrl && (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Preview ${item.file.name}`}
                    className="mb-2 block"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewUrl}
                      alt={item.file.name}
                      className="h-32 w-full border border-neutral-200 bg-neutral-50 object-contain"
                    />
                  </a>
                )}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-all text-xs font-medium text-neutral-900">{item.file.name}</p>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      {formatBytes(item.file.size)}
                      {item.status === "uploaded" && " · Uploaded"}
                      {item.status === "uploading" && ` · Uploading ${item.progress}%`}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={disabled || item.status === "uploading"}
                    onClick={() => onRemoveFile(item.localId)}
                    aria-label={`Remove ${item.file.name}`}
                    className="shrink-0 border border-neutral-300 px-1.5 py-0.5 text-xs text-neutral-600 hover:border-black hover:text-black disabled:opacity-40"
                  >
                    ×
                  </button>
                </div>
                {item.status === "uploading" && (
                  <div className="mt-1.5 h-1 bg-neutral-200">
                    <div className="h-full bg-neutral-900 transition-all" style={{ width: `${item.progress}%` }} />
                  </div>
                )}
                {item.error && (
                  <p role="alert" className="mt-1 text-[11px] font-medium text-danger">
                    {item.error}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
