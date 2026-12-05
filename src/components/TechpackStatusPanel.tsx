"use client";

import { useActionState } from "react";
import { updateTechpackStatus, type TechpackState } from "@/app/actions/techpacks";
import { TECHPACK_STATUSES, type TechpackStatus } from "@/lib/techpack-status";
import { FormAlert } from "./FormErrors";
import { TechpackStatusBadge } from "./TechpackStatusBadge";

export function TechpackStatusPanel({
  techpackId,
  status,
  canEdit,
}: {
  techpackId: number;
  status: TechpackStatus;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState<TechpackState, FormData>(updateTechpackStatus, {});
  if (!canEdit) return null;

  return (
    <section
      id="style-status"
      className="flex flex-wrap items-center justify-between gap-3 border border-[#d4d4d4] bg-white px-4 py-3 sm:px-5"
    >
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-neutral-700">Tech pack status</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <TechpackStatusBadge status={status} />
          <span className="text-xs text-[#737373]">Used by the Tech packs and SKU status filters.</span>
        </div>
      </div>
      <div>
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={techpackId} />
          <label htmlFor="techpack-status-select" className="sr-only">
            Tech pack status
          </label>
          <select
            key={status}
            id="techpack-status-select"
            name="status"
            defaultValue={status}
            className="rounded-none border border-[#d4d4d4] bg-white px-3 py-2 text-sm outline-none focus:border-neutral-600 focus:ring-2 focus:ring-neutral-600/15"
          >
            {TECHPACK_STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={pending}
            className="rounded-none bg-neutral-950 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
          >
            {pending ? "Updating…" : "Update status"}
          </button>
        </form>
        {state.error && <FormAlert message={state.error} className="mt-1.5" compact />}
        {state.success && (
          <p role="status" className="mt-1.5 text-xs text-[#616161]">
            {state.success}
          </p>
        )}
      </div>
    </section>
  );
}
