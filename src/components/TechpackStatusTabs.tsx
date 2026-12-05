import Link from "next/link";
import {
  TECHPACK_STATUSES,
  techpackStatusTone,
  type TechpackStatus,
  type TechpackStatusFilterValue,
} from "@/lib/techpack-status";

const tabBase =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-none px-3 py-1.5 text-sm transition-colors";

export default function TechpackStatusTabs({
  counts,
  total,
  active,
  basePath,
  param = "status",
  subject = "tech packs",
  extraParams,
}: {
  counts: Record<TechpackStatus, number>;
  total: number;
  active: TechpackStatusFilterValue;
  basePath: string;
  param?: string;
  subject?: string;
  extraParams?: Record<string, string | undefined>;
}) {
  const hrefFor = (value: TechpackStatusFilterValue) => {
    const next = new URLSearchParams();
    Object.entries(extraParams ?? {}).forEach(([key, raw]) => {
      if (raw) next.set(key, raw);
    });
    next.delete("page");
    if (value !== "all") next.set(param, value);
    else next.delete(param);
    const qs = next.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  return (
    <nav
      aria-label={`Filter ${subject} by tech pack status`}
      data-status-filter
      className="flex flex-wrap items-center gap-1 border border-neutral-300 bg-white p-1"
    >
      <Link
        href={hrefFor("all")}
        aria-current={active === "all" ? "page" : undefined}
        className={`${tabBase} ${
          active === "all"
            ? "bg-neutral-950 font-medium text-white"
            : "text-[#616161] hover:bg-neutral-100 hover:text-[#1a1a1a]"
        }`}
      >
        All
        <span
          className={`min-w-5 px-1 text-center text-[10px] tabular-nums ${
            active === "all" ? "bg-white/15 text-white" : "bg-neutral-100 text-neutral-600"
          }`}
        >
          {total}
        </span>
      </Link>
      {TECHPACK_STATUSES.map((status) => {
        const isActive = active === status;
        const tone = techpackStatusTone(status);
        const count = counts[status] ?? 0;
        return (
          <Link
            key={status}
            href={hrefFor(status)}
            aria-current={isActive ? "page" : undefined}
            className={`${tabBase} ${
              isActive
                ? "bg-neutral-950 font-medium text-white"
                : count === 0
                  ? "text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
                  : "text-[#616161] hover:bg-neutral-100 hover:text-[#1a1a1a]"
            }`}
          >
            <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} />
            {status}
            <span
              className={`min-w-5 px-1 text-center text-[10px] tabular-nums ${
                isActive ? "bg-white/15 text-white" : "bg-neutral-100 text-neutral-600"
              }`}
            >
              {count}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
