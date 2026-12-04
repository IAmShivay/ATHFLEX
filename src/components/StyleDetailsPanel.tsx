"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PersonOption, StyleOption, Techpack } from "@/lib/techpacks";
import { TechpackForm } from "./TechpackForm";

type TechpackWithReference = Techpack & {
  reference_name?: string | null;
  reference_code?: string | null;
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function StyleDetailsPanel({
  pack,
  people,
  styles,
  canEdit,
}: {
  pack: TechpackWithReference;
  people: PersonOption[];
  styles: StyleOption[];
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!canEdit) return;
    const open = () => setEditing(true);
    window.addEventListener("athflex:edit-style-details", open);
    return () => window.removeEventListener("athflex:edit-style-details", open);
  }, [canEdit]);

  const personName = (personId: number | null) => {
    if (!personId) return "—";
    return people.find((person) => person.id === personId)?.name ?? "Former team member";
  };

  const detailFields: [string, string | null | undefined][] = [
    ["Gender", pack.gender],
    ["Category", pack.category],
    ["Collection / Drop", pack.collection_type],
    ["Season", pack.season],
    ["Fit", pack.fit],
    ["Sleeve", pack.sleeve],
    ["Neck type", pack.neck_type],
    ["Order type", pack.order_type],
    ["Target launch date", pack.target_launch_date ? formatDate(pack.target_launch_date) : null],
    ["Designer", personName(pack.designer_id)],
    ["Merchandiser", personName(pack.merchandiser_id)],
    ["Approver", personName(pack.director_id)],
    ["Feature tags", pack.feature_tags.length ? pack.feature_tags.join(", ") : null],
    ["Channels", pack.channels.length ? pack.channels.join(", ") : null],
    ["Description (design intent)", pack.description],
    ["Fabric details", pack.selling_points],
    ["Remarks", pack.remarks],
  ];

  return (
    <section id="style-details" className="rounded-none border border-[#d4d4d4] bg-white p-5 shadow-none sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Style details</h2>
          <p className="mt-1 text-sm text-[#737373]">
            {editing
              ? "Style number and gender are fixed. All other fields can be edited."
              : "The source of your product information."}
          </p>
        </div>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="border border-neutral-950 px-4 py-2 text-sm font-semibold text-neutral-950 hover:bg-neutral-950 hover:text-white"
          >
            Edit details
          </button>
        )}
      </div>

      {editing ? (
        <div className="mt-5 border-t border-[#e5e5e5] pt-5">
          <TechpackForm
            existing={pack}
            people={people}
            styles={styles}
            variant="details"
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : (
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div>
            <dt className="text-xs text-[#737373]">Style number</dt>
            <dd className="mt-1 text-sm font-medium">{pack.code}</dd>
          </div>
          {pack.reference_techpack_id && pack.reference_name ? (
            <div>
              <dt className="text-xs text-[#737373]">Reference style</dt>
              <dd className="mt-1 text-sm font-medium">
                <Link href={`/techpacks/${pack.reference_techpack_id}`} className="text-neutral-800 underline underline-offset-4">
                  {pack.reference_name} ({pack.reference_code})
                </Link>
              </dd>
            </div>
          ) : (
            <div>
              <dt className="text-xs text-[#737373]">Reference style</dt>
              <dd className="mt-1 text-sm font-medium">—</dd>
            </div>
          )}
          {detailFields.map(([name, value]) => (
            <div key={name}>
              <dt className="text-xs text-[#737373]">{name}</dt>
              <dd className="mt-1 whitespace-pre-wrap text-sm font-medium">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
