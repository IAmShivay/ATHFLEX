"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { saveTechpack, type TechpackState } from "@/app/actions/techpacks";
import { buildSkuMatrix } from "@/lib/sku-matrix";
import type { PersonOption, ShopifyProductPrefill, StyleOption, Techpack } from "@/lib/techpacks";
import {
  CATEGORY_OPTIONS,
  CHANNEL_OPTIONS,
  COLLECTION_DROP_OPTIONS,
  CUSTOM_OPTION_VALUE,
  FIT_OPTIONS,
  GENDER_OPTIONS,
  MAX_TECHPACK_FILE_BYTES,
  MAX_TECHPACK_FILES,
  MAX_TECHPACK_TOTAL_BYTES,
  NECK_TYPE_OPTIONS,
  ORDER_TYPE_OPTIONS,
  SEASON_OPTIONS,
  SLEEVE_OPTIONS,
  TECHPACK_UPLOAD_CATEGORIES,
  formatBytes,
  generateStyleNumber,
  type TechpackUploadCategory,
} from "@/lib/techpack-constants";
import { useFormErrors } from "@/lib/use-form-errors";
import { FeatureTagsInput } from "./FeatureTagsInput";
import { FieldError, FormAlert } from "./FormErrors";
import { ReferenceStyleSelect } from "./ReferenceStyleSelect";
import { ShopifyVariantSelect } from "./ShopifyVariantSelect";
import { TechpackUploadField, type SelectedTechpackFile } from "./TechpackUploadField";

const input =
  "mt-1.5 w-full rounded-none border border-[#d4d4d4] bg-white px-3 py-2.5 text-sm text-[#1a1a1a] outline-none placeholder:text-[#737373] focus:border-neutral-600 focus:ring-2 focus:ring-neutral-600/15";
const label = "block text-sm font-medium text-[#303030]";

function withExistingOption(options: readonly string[], current: string): string[] {
  return current && current !== CUSTOM_OPTION_VALUE && !options.includes(current)
    ? [...options, current]
    : [...options];
}

function uploadFileWithProgress(
  item: SelectedTechpackFile,
  onProgress: (percent: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/techpacks/uploads");
    xhr.responseType = "json";
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      const payload =
        typeof xhr.response === "object" && xhr.response !== null
          ? (xhr.response as { id?: string; error?: string })
          : undefined;
      if (xhr.status >= 200 && xhr.status < 300 && payload?.id) {
        onProgress(100);
        resolve(payload.id);
        return;
      }
      reject(new Error(payload?.error || `Could not upload ${item.file.name} (HTTP ${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error(`Network error while uploading ${item.file.name}.`));
    const body = new FormData();
    body.set("category", item.category);
    body.set("file", item.file);
    xhr.send(body);
  });
}

export function TechpackForm({
  people,
  styles,
  existing,
  variant = "full",
  onCancel,
}: {
  people: PersonOption[];
  styles: StyleOption[];
  existing?: Techpack;
  variant?: "full" | "details" | "files";
  onCancel?: () => void;
}) {
  const detailsOnly = variant === "details";
  const filesOnly = variant === "files";
  const [state, action, actionPending] = useActionState<TechpackState, FormData>(saveTechpack, {});
  const [transitionPending, startFormTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const pending = uploading || actionPending || transitionPending;

  const [source, setSource] = useState("");
  const [shopifyNotice, setShopifyNotice] = useState("");
  const [mappings, setMappings] = useState<Record<string, string>>({});
  const [codeEdited, setCodeEdited] = useState(Boolean(existing?.code));
  const [featureTags, setFeatureTags] = useState<string[]>(existing?.feature_tags ?? []);
  const [channels, setChannels] = useState<string[]>(existing?.channels ?? []);
  const [selectedFiles, setSelectedFiles] = useState<SelectedTechpackFile[]>([]);
  const [localError, setLocalError] = useState("");
  const errorRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const { errors: validationErrors, formProps, describe, dismiss } = useFormErrors(state, formRef);
  const errors = localError ? { ...validationErrors, files: localError } : validationErrors;

  useEffect(() => {
    if (state.error) errorRef.current?.focus();
  }, [state.error]);

  const [fields, setFields] = useState<Record<string, string>>({
    name: existing?.name ?? "",
    code: existing?.code ?? "",
    gender: existing?.gender ?? "",
    category: existing?.category ?? "",
    collection_type: existing?.collection_type ?? "",
    season: existing?.season ?? "",
    fit: existing?.fit ?? "",
    sleeve: existing?.sleeve ?? "",
    neck_type: existing?.neck_type ?? "",
    order_type: existing?.order_type ?? "New",
    category_custom: "",
    collection_type_custom: "",
    season_custom: "",
    fit_custom: "",
    sleeve_custom: "",
    neck_type_custom: "",
    order_type_custom: "",
    reference_techpack_id: existing?.reference_techpack_id ? String(existing.reference_techpack_id) : "",
    target_launch_date: existing?.target_launch_date ?? "",
    designer_id: String(existing?.designer_id ?? ""),
    merchandiser_id: String(existing?.merchandiser_id ?? ""),
    director_id: String(existing?.director_id ?? ""),
    description: existing?.description ?? "",
    selling_points: existing?.selling_points ?? "",
    remarks: existing?.remarks ?? "",
    colors: "",
    sizes: "",
  });

  const update = (key: string, value: string) =>
    setFields((current) => ({ ...current, [key]: value }));

  const updateName = (value: string) => {
    setFields((current) => ({
      ...current,
      name: value,
      code: !existing && !codeEdited ? generateStyleNumber(value) : current.code,
    }));
    if (!existing && !codeEdited) dismiss("code");
  };

  const handleShopifyChange = async (value: string, selected?: { productId: string; product: string }) => {
    setSource(value);
    setShopifyNotice("");
    if (!selected) return;
    updateName(selected.product);
    try {
      const response = await fetch(`/api/shopify/products/${encodeURIComponent(selected.productId)}`);
      if (!response.ok) return;
      const data = (await response.json()) as { product?: ShopifyProductPrefill | null };
      const product = data.product;
      if (!product) return;
      setFields((current) => {
        const matchedCategory =
          !current.category && product.productType
            ? CATEGORY_OPTIONS.find((opt) => opt.toLowerCase() === product.productType.trim().toLowerCase()) ?? ""
            : "";
        return {
          ...current,
          colors: current.colors || product.colors.join(", "),
          sizes: current.sizes || product.sizes.join(", "),
          description: current.description || product.description.slice(0, 3000),
          category: current.category || matchedCategory,
        };
      });
      if (product.tags.length) {
        setFeatureTags((current) => (current.length ? current : product.tags.slice(0, 15)));
      }
      setShopifyNotice("Prefilled style details, colours, and sizes from Shopify.");
    } catch {
      // Keep manual editing uninterrupted if prefill lookup fails.
    }
  };

  const preview = useMemo(() => {
    if (!fields.code || !fields.colors || !fields.sizes) return { rows: [], error: "" };
    try {
      return { rows: buildSkuMatrix(fields.code, fields.colors, fields.sizes), error: "" };
    } catch (error) {
      return { rows: [], error: error instanceof Error ? error.message : "Check the SKU details." };
    }
  }, [fields.code, fields.colors, fields.sizes]);

  const validateSelectedFiles = (list: SelectedTechpackFile[]): string => {
    if (list.length > MAX_TECHPACK_FILES) {
      return `Choose up to ${MAX_TECHPACK_FILES} files total.`;
    }
    for (const item of list) {
      if (item.file.size <= 0) return `${item.file.name} is empty.`;
      if (item.file.size > MAX_TECHPACK_FILE_BYTES) {
        return `${item.file.name} is ${formatBytes(item.file.size)}. Each file must be 100 MB or smaller.`;
      }
    }
    const totalBytes = list.reduce((sum, item) => sum + item.file.size, 0);
    if (totalBytes > MAX_TECHPACK_TOTAL_BYTES) {
      return `Selected files total ${formatBytes(totalBytes)}. Maximum total per save is 250 MB.`;
    }
    return "";
  };

  const handleAddFiles = (category: TechpackUploadCategory, incoming: File[]) => {
    const newItems: SelectedTechpackFile[] = incoming.map((file) => ({
      localId: `${category}-${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
      category,
      file,
      status: "pending",
      progress: 0,
    }));
    setSelectedFiles((current) => {
      const base = category === "other" ? current : current.filter((item) => item.category !== category);
      const next = [...base, ...newItems];
      setLocalError(validateSelectedFiles(next));
      return next;
    });
    dismiss("files");
  };

  const handleRemoveFile = (localId: string) => {
    setSelectedFiles((current) => {
      const next = current.filter((item) => item.localId !== localId);
      setLocalError(validateSelectedFiles(next));
      return next;
    });
    dismiss("files");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    formProps.onSubmit(event);
    if (!event.currentTarget.checkValidity()) return;

    setLocalError("");
    if (filesOnly && selectedFiles.length === 0) {
      setLocalError("Choose at least one file to upload.");
      return;
    }
    if (!existing && selectedFiles.length === 0) {
      setLocalError("Add at least one file in step 3 before creating this tech pack.");
      return;
    }
    const sizeProblem = validateSelectedFiles(selectedFiles);
    if (sizeProblem) {
      setLocalError(sizeProblem);
      return;
    }

    const stagedIds: string[] = [];
    const needsUpload = selectedFiles.some((item) => !item.stagedId);
    if (needsUpload) setUploading(true);

    try {
      for (const item of selectedFiles) {
        if (item.stagedId) {
          stagedIds.push(item.stagedId);
          continue;
        }
        setSelectedFiles((current) =>
          current.map((entry) =>
            entry.localId === item.localId ? { ...entry, status: "uploading", progress: 0, error: undefined } : entry
          )
        );
        try {
          const stagedId = await uploadFileWithProgress(item, (progress) => {
            setSelectedFiles((current) =>
              current.map((entry) => (entry.localId === item.localId ? { ...entry, progress } : entry))
            );
          });
          stagedIds.push(stagedId);
          setSelectedFiles((current) =>
            current.map((entry) =>
              entry.localId === item.localId
                ? { ...entry, stagedId, status: "uploaded", progress: 100, error: undefined }
                : entry
            )
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : `Could not upload ${item.file.name}.`;
          setSelectedFiles((current) =>
            current.map((entry) =>
              entry.localId === item.localId ? { ...entry, status: "error", error: message } : entry
            )
          );
          setLocalError(message);
          return;
        }
      }

      if (!formRef.current) return;
      const payload = new FormData(formRef.current);
      for (const id of stagedIds) payload.append("staged_upload_id", id);
      startFormTransition(() => {
        action(payload);
      });
    } finally {
      setUploading(false);
    }
  };

  const selectField = (
    key: string,
    title: string,
    options: readonly string[],
    opts?: { required?: boolean; placeholder?: string; helper?: string; allowCustom?: boolean }
  ) => {
    const list = withExistingOption(options, fields[key]);
    const custom = Boolean(opts?.allowCustom) && fields[key] === CUSTOM_OPTION_VALUE;
    const selectId = `techpack-${key}`;
    const customId = `${selectId}-custom`;
    const customName = `${key}_custom`;
    return (
      <div>
        <label htmlFor={selectId} className={label}>
          {title}
          {opts?.required && <span className="text-neutral-600"> *</span>}
        </label>
        <select
          id={selectId}
          name={key}
          required={opts?.required}
          value={fields[key]}
          onChange={(e) => {
            update(key, e.target.value);
            dismiss(key);
          }}
          className={input}
          {...describe(key, custom ? customId : selectId)}
        >
          <option value="">{opts?.placeholder ?? `Select ${title.toLowerCase()}`}</option>
          {list.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
          {opts?.allowCustom && <option value={CUSTOM_OPTION_VALUE}>Other (type your own)</option>}
        </select>
        {custom && (
          <div className="mt-2">
            <label htmlFor={customId} className="block text-xs font-medium text-[#303030]">
              Custom {title.toLowerCase()}
              {opts?.required && <span className="text-neutral-600"> *</span>}
            </label>
            <input
              id={customId}
              name={customName}
              value={fields[customName] ?? ""}
              onChange={(e) => {
                update(customName, e.target.value);
                dismiss(key);
              }}
              required={opts?.required}
              maxLength={80}
              placeholder={`Enter custom ${title.toLowerCase()}`}
              className={input}
              {...describe(key, customId)}
              {...describe(customName, customId)}
            />
          </div>
        )}
        {opts?.helper && <span className="mt-1 block text-xs font-normal text-[#737373]">{opts.helper}</span>}
        <FieldError errors={errors} name={key} inputId={custom ? customId : selectId} />
        {custom && !errors[key] && <FieldError errors={errors} name={customName} inputId={customId} />}
      </div>
    );
  };

  const personField = (
    key: "designer_id" | "merchandiser_id" | "director_id",
    title: string,
    placeholder: string,
    helper?: string
  ) => (
    <label className={label}>
      {title} <span className="text-neutral-600">*</span>
      <select
        id={`techpack-${key}`}
        name={key}
        required
        value={fields[key]}
        onChange={(e) => update(key, e.target.value)}
        className={input}
        {...describe(key, `techpack-${key}`)}
      >
        <option value="">{placeholder}</option>
        {people.map((person) => (
          <option
            key={person.id}
            value={person.id}
            disabled={!person.is_active && String(person.id) !== String(existing?.[key])}
          >
            {person.name} · {person.email}
            {!person.is_active ? " (inactive)" : ""}
          </option>
        ))}
      </select>
      {helper && <span className="mt-1 block text-xs font-normal text-[#737373]">{helper}</span>}
      <FieldError errors={errors} name={key} inputId={`techpack-${key}`} />
    </label>
  );

  const textField = (
    key: string,
    title: string,
    options?: {
      required?: boolean;
      type?: string;
      placeholder?: string;
      readonly?: boolean;
      max?: number;
      multiline?: boolean;
      helper?: string;
      onValueChange?: (value: string) => void;
    }
  ) => (
    <label className={label}>
      {title}
      {options?.required && <span className="text-neutral-600"> *</span>}
      {options?.multiline ? (
        <textarea
          id={`techpack-${key}`}
          name={key}
          rows={3}
          value={fields[key]}
          onChange={(e) => (options.onValueChange ? options.onValueChange(e.target.value) : update(key, e.target.value))}
          maxLength={options.max ?? 3000}
          placeholder={options.placeholder}
          className={input}
          {...describe(key, `techpack-${key}`)}
        />
      ) : (
        <input
          id={`techpack-${key}`}
          name={key}
          type={options?.type ?? "text"}
          value={fields[key]}
          onChange={(e) => (options?.onValueChange ? options.onValueChange(e.target.value) : update(key, e.target.value))}
          required={options?.required}
          readOnly={options?.readonly}
          maxLength={options?.max ?? 200}
          placeholder={options?.placeholder}
          className={`${input} ${options?.readonly ? "bg-[#f6f6f6] text-[#737373]" : ""}`}
          {...describe(key, `techpack-${key}`)}
        />
      )}
      {options?.helper && <span className="mt-1 block text-xs font-normal text-[#737373]">{options.helper}</span>}
      <FieldError errors={errors} name={key} inputId={`techpack-${key}`} />
    </label>
  );

  const toggleChannel = (channel: string) => {
    setChannels((current) =>
      current.includes(channel) ? current.filter((item) => item !== channel) : [...current, channel]
    );
    dismiss("channels");
  };

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={handleSubmit}
      onInput={formProps.onInput}
      onReset={(event) => {
        formProps.onReset(event);
        if (event.defaultPrevented) return;
        setSelectedFiles([]);
        setLocalError("");
      }}
      className="space-y-5"
    >
      {variant === "full" && (
        <nav aria-label="Tech pack form sections" className="sticky top-16 z-20 flex border border-neutral-300 bg-white">
          <a href="#pack-details" className="flex-1 border-r border-neutral-300 px-3 py-3 text-sm font-medium hover:bg-neutral-100">
            01 <span className="ml-1">Style details</span>
          </a>
          {!existing && (
            <a href="#pack-skus" className="flex-1 border-r border-neutral-300 px-3 py-3 text-sm font-medium hover:bg-neutral-100">
              02 <span className="ml-1">SKUs</span>
            </a>
          )}
          <a href="#pack-files" className="flex-1 px-3 py-3 text-sm font-medium hover:bg-neutral-100">
            {existing ? "02" : "03"} <span className="ml-1">Files</span>
          </a>
        </nav>
      )}

      {existing && <input type="hidden" name="id" value={existing.id} />}
      {filesOnly && existing && (
        <>
          <input type="hidden" name="files_only" value="1" />
          <input type="hidden" name="name" value={existing.name} />
          <input type="hidden" name="code" value={existing.code} />
          <input type="hidden" name="gender" value={existing.gender ?? ""} />
          <input type="hidden" name="category" value={existing.category ?? ""} />
          <input type="hidden" name="collection_type" value={existing.collection_type ?? ""} />
          <input type="hidden" name="season" value={existing.season} />
          <input type="hidden" name="fit" value={existing.fit ?? ""} />
          <input type="hidden" name="sleeve" value={existing.sleeve ?? ""} />
          <input type="hidden" name="neck_type" value={existing.neck_type ?? ""} />
          <input type="hidden" name="order_type" value={existing.order_type} />
          <input type="hidden" name="reference_techpack_id" value={existing.reference_techpack_id ?? ""} />
          <input type="hidden" name="target_launch_date" value={existing.target_launch_date ?? ""} />
          <input type="hidden" name="designer_id" value={existing.designer_id} />
          <input type="hidden" name="merchandiser_id" value={existing.merchandiser_id ?? ""} />
          <input type="hidden" name="director_id" value={existing.director_id} />
          {existing.feature_tags.map((tag) => (
            <input key={`feature-${tag}`} type="hidden" name="feature_tags" value={tag} />
          ))}
          {existing.channels.map((channel) => (
            <input key={`channel-${channel}`} type="hidden" name="channels" value={channel} />
          ))}
          <input type="hidden" name="description" value={existing.description ?? ""} />
          <input type="hidden" name="selling_points" value={existing.selling_points ?? ""} />
          <input type="hidden" name="remarks" value={existing.remarks ?? ""} />
        </>
      )}
      {state.error && (
        <div ref={errorRef} tabIndex={-1} role="alert" className="border border-danger border-l-4 bg-white px-4 py-3 text-sm">
          <p className="font-semibold text-danger">Could not save</p>
          <p className="mt-1 text-danger">{state.error}</p>
        </div>
      )}

      {!filesOnly && (
        <section
          id={detailsOnly ? undefined : "pack-details"}
          className={detailsOnly ? "" : "rounded-none border border-[#d4d4d4] bg-white p-5 shadow-none sm:p-6"}
        >
          {!detailsOnly && (
            <div className="mb-5 flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-neutral-700 text-sm font-semibold text-white">
                1
              </span>
              <div>
                <h2 className="font-semibold">Style details</h2>
                <p className="mt-1 text-sm text-[#737373]">
                  The source of your product information. Fields marked <span className="text-neutral-600">*</span> are required.
                </p>
              </div>
            </div>
          )}

          {!detailsOnly && !existing && (
          <details className="mb-6 border border-neutral-300 bg-neutral-50 p-4">
            <summary className="text-sm font-medium">
              Start with a Shopify product <span className="font-normal text-[#737373]">(optional · prefills colours, sizes &amp; notes)</span>
            </summary>
            <div className="pt-4">
              <ShopifyVariantSelect
                value={source}
                label="Shopify product to use as a starting point"
                emptyLabel="Enter details manually"
                onChange={handleShopifyChange}
              />
              <p className="mt-2 text-xs text-[#737373]">
                {shopifyNotice || "Selecting a product fills the style name, colours, sizes and description when available. Map each SKU below or later."}
              </p>
            </div>
          </details>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {/* Row 1 */}
          {textField("name", "Style name", {
            required: true,
            placeholder: "e.g. ACE Compression T-Shirt H/S",
            onValueChange: updateName,
          })}
          {textField("code", "Style number", {
            readonly: Boolean(existing),
            max: 60,
            placeholder: "e.g. ACE-CMP-HS",
            helper: existing
              ? "Fixed after SKUs are created."
              : "Auto-generated from style name; becomes the SKU base.",
            onValueChange: (value) => {
              setCodeEdited(value.trim().length > 0);
              update("code", value);
            },
          })}
          {existing
            ? textField("gender", "Gender", { readonly: true, helper: "Fixed after the tech pack is created." })
            : selectField("gender", "Gender", GENDER_OPTIONS, { required: true, placeholder: "Select gender" })}

          {/* Row 2 */}
          {selectField("category", "Category", CATEGORY_OPTIONS, {
            required: true,
            placeholder: "Select category",
            allowCustom: true,
          })}
          {selectField("collection_type", "Collection / Drop", COLLECTION_DROP_OPTIONS, {
            required: true,
            placeholder: "Select collection / drop",
            allowCustom: true,
          })}
          {selectField("season", "Season", SEASON_OPTIONS, {
            required: true,
            placeholder: "Select season",
            allowCustom: true,
          })}

          {/* Row 3 */}
          {selectField("fit", "Fit", FIT_OPTIONS, { required: true, placeholder: "Select fit", allowCustom: true })}
          {selectField("sleeve", "Sleeve", SLEEVE_OPTIONS, {
            required: true,
            placeholder: "Select sleeve",
            allowCustom: true,
          })}
          {selectField("neck_type", "Neck type", NECK_TYPE_OPTIONS, {
            placeholder: "Select neck type",
            allowCustom: true,
          })}

          {/* Row 4 */}
          {selectField("order_type", "Order type", ORDER_TYPE_OPTIONS, {
            required: true,
            placeholder: "Select order type",
            allowCustom: true,
          })}
          <ReferenceStyleSelect
            styles={styles}
            value={fields.reference_techpack_id}
            onChange={(nextId) => {
              update("reference_techpack_id", nextId);
              dismiss("reference_techpack_id");
            }}
            errors={errors}
            describe={describe}
          />
          {textField("target_launch_date", "Target launch date", { type: "date" })}

          {/* Row 5 */}
          {personField("designer_id", "Designer", "Select designer")}
          {personField("merchandiser_id", "Merchandiser", "Select merchandiser", "Owns vendor follow-up and costing")}
          {personField("director_id", "Approver", "Select approver")}

          {/* Row 6 */}
          <FeatureTagsInput
            tags={featureTags}
            onChange={(next) => {
              setFeatureTags(next);
              dismiss("feature_tags");
            }}
            errors={errors}
          />
          <div>
            <span className={label}>Channels</span>
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2.5 pt-1">
              {CHANNEL_OPTIONS.map((channel) => (
                <label key={channel} className="flex items-center gap-2 text-sm text-[#303030]">
                  <input
                    type="checkbox"
                    name="channels"
                    value={channel}
                    checked={channels.includes(channel)}
                    onChange={() => toggleChannel(channel)}
                    className="h-4 w-4 accent-neutral-700"
                  />
                  <span>{channel}</span>
                </label>
              ))}
            </div>
            <FieldError errors={errors} name="channels" inputId="techpack-channels" />
          </div>

          {/* Row 7 */}
          {textField("description", "Description (design intent)", {
            max: 3000,
            multiline: true,
            placeholder: "e.g. ACE compression t-shirt, half sleeve, for training.",
          })}
          {textField("selling_points", "Fabric details", {
            max: 3000,
            multiline: true,
            placeholder: "e.g. 92% polyester 8% spandex, 180 GSM, 4-way stretch, moisture-wicking",
          })}
          {textField("remarks", "Remarks", { max: 3000, multiline: true })}
        </div>
        </section>
      )}

      {variant === "full" && !existing && (
        <section id="pack-skus" className="rounded-none border border-[#d4d4d4] bg-white p-5 shadow-none sm:p-6">
          <div className="mb-5 flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-neutral-700 text-sm font-semibold text-white">
              2
            </span>
            <div>
              <h2 className="font-semibold">Create SKUs</h2>
              <p className="mt-1 text-sm text-[#737373]">
                One SKU is generated for every color and size, using STYLE-COLOR-SIZE.
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {textField("colors", "Colors", { required: true, placeholder: "Black, Navy, White", max: 1500 })}
            {textField("sizes", "Sizes", { required: true, placeholder: "S, M, L, XL", max: 1500 })}
          </div>
          <p className="mt-2 text-xs text-[#737373]">
            Separate colors and sizes with commas. The SKU base is the Style number from step 1.
          </p>
          <FormAlert message={preview.error} className="mt-3" />
          {preview.rows.length > 0 && (
            <div className="mt-4 overflow-x-auto rounded-none border border-[#d4d4d4]">
              <div className="border-b border-[#d4d4d4] bg-[#fafafa] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-[#737373]">
                {preview.rows.length} generated SKU{preview.rows.length === 1 ? "" : "s"} · map Shopify variants if known
              </div>
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-[#737373]">
                  <tr>
                    <th className="px-3 py-2">ERP SKU</th>
                    <th className="px-3 py-2">Shopify variant</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={row.sku} className="border-t border-[#eee]">
                      <td className="whitespace-nowrap px-3 py-2 font-medium">
                        {row.sku}
                        <span className="block text-xs font-normal text-[#737373]">
                          {row.color} · {row.size}
                        </span>
                      </td>
                      <td className="min-w-64 px-3 py-2">
                        <ShopifyVariantSelect
                          name={`map_${row.sku}`}
                          label={`Shopify variant for ${row.sku}`}
                          value={mappings[row.sku] ?? ""}
                          onChange={(value) => setMappings((current) => ({ ...current, [row.sku]: value }))}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {!detailsOnly && (
        <section
          id={filesOnly ? undefined : "pack-files"}
          className={filesOnly ? "space-y-4" : "rounded-none border border-[#d4d4d4] bg-white p-5 shadow-none sm:p-6"}
        >
          {!filesOnly && (
            <div className="mb-4 flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-neutral-700 text-sm font-semibold text-white">
                {existing ? "2" : "3"}
              </span>
              <div>
                <h2 className="font-semibold">
                  Product images &amp; files {!existing && <span className="text-neutral-600">*</span>}
                </h2>
                <p className="mt-1 text-sm text-[#737373]">
                  {existing ? "Add product photos or tech pack files." : "Upload at least one product photo or tech pack file."}{" "}
                  PDF, JPG, PNG, WebP or XLSX · up to 100 MB each, 250 MB total.
                </p>
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
          {TECHPACK_UPLOAD_CATEGORIES.map(({ key, title }) => (
            <TechpackUploadField
              key={key}
              category={key}
              title={title}
              items={selectedFiles.filter((item) => item.category === key)}
              onAddFiles={handleAddFiles}
              onRemoveFile={handleRemoveFile}
              disabled={pending}
            />
          ))}
        </div>
          <FieldError errors={errors} name="files" inputId="techpack-files" className="mt-3 text-sm" />
        </section>
      )}

      <footer
        className={
          variant === "full"
            ? "sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border border-neutral-300 bg-white p-4"
            : "flex flex-wrap items-center justify-between gap-3 border-t border-[#e5e5e5] pt-4"
        }
      >
        <p aria-live="polite" className="text-xs text-neutral-600">
          {detailsOnly
            ? "Style number and gender are fixed. All other details can be edited."
            : filesOnly
              ? `${selectedFiles.length} file${selectedFiles.length === 1 ? "" : "s"} selected`
              : `${preview.error ? "Review colors and sizes in step 2" : existing ? "Edit tech pack" : `${preview.rows.length} SKUs ready`} · ${selectedFiles.length} file${selectedFiles.length === 1 ? "" : "s"} selected`}
        </p>
        <div className="flex items-center gap-3">
          {detailsOnly ? (
            <button
              type="button"
              onClick={onCancel}
              className="border border-neutral-300 px-4 py-2.5 text-sm font-medium hover:bg-neutral-100"
            >
              Cancel
            </button>
          ) : (
            <Link
              href={existing ? `/techpacks/${existing.id}` : "/techpacks"}
              className="border border-neutral-300 px-4 py-2.5 text-sm font-medium hover:bg-neutral-100"
            >
              {existing ? "Back to overview" : "Cancel"}
            </Link>
          )}
          <button
            type="submit"
            disabled={pending || (!existing && !!preview.error) || (filesOnly && selectedFiles.length === 0)}
            className="bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading
              ? "Uploading files…"
              : pending
                ? "Saving…"
                : detailsOnly
                  ? "Save details"
                  : filesOnly
                    ? "Upload files"
                    : existing
                      ? "Save changes"
                      : "Create tech pack & SKUs"}
          </button>
        </div>
      </footer>
    </form>
  );
}
