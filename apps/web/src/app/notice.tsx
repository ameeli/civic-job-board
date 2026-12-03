import type { ReactNode } from "react";

const TONES = {
  empty: "gap-1 rounded-[14px] border-dashed border-line-strong px-5 py-4.5",
  warn: "gap-1 rounded-2xl border-warn-line bg-warn-surface px-4 py-3 text-13.5 text-warn-ink",
  danger: "rounded-lg border-danger-line bg-danger-surface px-3.5 py-3 text-15 text-danger-ink",
};

/**
 * A boxed message: "empty" explains missing content, "warn" flags a problem worth knowing,
 * and "danger" reports a failure. An optional bold title leads the content.
 */
export function Notice({ tone, title, role, children }: {
  tone: keyof typeof TONES; title?: string; role?: "alert" | "status"; children: ReactNode;
}) {
  return (
    <div className={`grid border ${TONES[tone]}`} role={role}>
      {title && <p className="font-[650]">{title}</p>}
      {children}
    </div>
  );
}
