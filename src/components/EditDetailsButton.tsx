"use client";

export function EditDetailsButton() {
  return (
    <button
      type="button"
      onClick={() => {
        document.getElementById("style-details")?.scrollIntoView({ behavior: "smooth", block: "start" });
        window.dispatchEvent(new Event("athflex:edit-style-details"));
      }}
      className="border border-neutral-950 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-950 hover:bg-neutral-950 hover:text-white"
    >
      Edit details ↓
    </button>
  );
}
