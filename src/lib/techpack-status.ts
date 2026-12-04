export const TECHPACK_STATUSES = [
  "On Hold",
  "Monthly Plan",
  "Future Planning",
  "In Sampling",
  "Sample On Hold",
  "Sample Approved",
  "Ready for Production",
  "PO on Hold",
  "In Production",
  "Completed / Closed",
] as const;

export type TechpackStatus = (typeof TECHPACK_STATUSES)[number];
export type TechpackStatusFilterValue = TechpackStatus | "all";

export const TECHPACK_STATUS_GROUPS = [
  { key: "planning", label: "Planning", statuses: ["On Hold", "Monthly Plan", "Future Planning"] },
  { key: "sampling", label: "Sampling", statuses: ["In Sampling", "Sample On Hold", "Sample Approved"] },
  { key: "production", label: "Production", statuses: ["Ready for Production", "PO on Hold", "In Production"] },
  { key: "closed", label: "Closed", statuses: ["Completed / Closed"] },
] as const satisfies ReadonlyArray<{
  key: string;
  label: string;
  statuses: readonly TechpackStatus[];
}>;

export function isTechpackStatus(value: unknown): value is TechpackStatus {
  return typeof value === "string" && (TECHPACK_STATUSES as readonly string[]).includes(value);
}

export function techpackStatusFilter(value: unknown): TechpackStatusFilterValue {
  return isTechpackStatus(value) ? value : "all";
}

const TONES: Record<TechpackStatus, { badge: string; dot: string }> = {
  "On Hold": {
    badge: "bg-amber-50 text-amber-900 ring-amber-300",
    dot: "bg-amber-500",
  },
  "Monthly Plan": {
    badge: "bg-neutral-50 text-neutral-700 ring-neutral-300",
    dot: "bg-neutral-400",
  },
  "Future Planning": {
    badge: "bg-sky-50 text-sky-900 ring-sky-300",
    dot: "bg-sky-500",
  },
  "In Sampling": {
    badge: "bg-violet-50 text-violet-900 ring-violet-300",
    dot: "bg-violet-500",
  },
  "Sample On Hold": {
    badge: "bg-amber-50 text-amber-900 ring-amber-300",
    dot: "bg-amber-500",
  },
  "Sample Approved": {
    badge: "bg-emerald-50 text-emerald-900 ring-emerald-300",
    dot: "bg-emerald-500",
  },
  "Ready for Production": {
    badge: "bg-cyan-50 text-cyan-900 ring-cyan-300",
    dot: "bg-cyan-600",
  },
  "PO on Hold": {
    badge: "bg-orange-50 text-orange-900 ring-orange-300",
    dot: "bg-orange-500",
  },
  "In Production": {
    badge: "bg-blue-50 text-blue-900 ring-blue-300",
    dot: "bg-blue-500",
  },
  "Completed / Closed": {
    badge: "bg-neutral-950 text-white ring-neutral-950",
    dot: "bg-white",
  },
};

export function techpackStatusTone(status: TechpackStatus): { badge: string; dot: string } {
  return TONES[status];
}

export function emptyStatusCounts(): Record<TechpackStatus, number> {
  return Object.fromEntries(TECHPACK_STATUSES.map((status) => [status, 0])) as Record<TechpackStatus, number>;
}

export function countStatuses(rows: ReadonlyArray<{ status: TechpackStatus }>): Record<TechpackStatus, number> {
  const counts = emptyStatusCounts();
  for (const row of rows) counts[row.status] += 1;
  return counts;
}
