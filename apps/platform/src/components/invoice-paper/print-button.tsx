"use client";

/** The browser's print dialog also saves as PDF, so this covers both. */
export function PrintButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={`cursor-pointer ${className ?? ""}`}>
      Print or save as PDF
    </button>
  );
}
