import { techpackStatusTone, type TechpackStatus } from "@/lib/techpack-status";

export function TechpackStatusBadge({
  status,
  className = "",
}: {
  status: TechpackStatus;
  className?: string;
}) {
  const tone = techpackStatusTone(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-none px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tone.badge} ${className}`}
    >
      <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} />
      {status}
    </span>
  );
}
