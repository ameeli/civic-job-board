import type { ReactNode } from "react";
import { employerInitials } from "@/lib/format";

/**
 * An employer's round initials badge and name on one row, followed by `children`. "lg" is the
 * Company tab's heading; a job with no employer shows "?" and "Employer not listed".
 */
export function EmployerIdentity({ name, size = "md", children }: {
  name: string | null; size?: "md" | "lg"; children?: ReactNode;
}) {
  const lg = size === "lg";
  const Name = lg ? "h3" : "span";
  // "lg" names are larger; "md" names are bold unless missing, which is plain and faint.
  const nameStyle = ["min-w-0 flex-1", lg && "text-24", !name ? "font-normal text-ink-faint" : !lg && "font-[650]"];
  return (
    <div className={`flex items-center ${lg ? "gap-4" : "gap-3"}`}>
      <span
        className={`inline-grid flex-none place-items-center rounded-full bg-badge leading-none font-bold tracking-[-0.02em] text-badge-ink ${lg ? "size-13 text-18" : "size-10 text-15"}`}
        aria-hidden="true"
      >
        {name ? employerInitials(name) : "?"}
      </span>
      <Name className={nameStyle.filter(Boolean).join(" ")}>{name ?? "Employer not listed"}</Name>
      {children}
    </div>
  );
}
