import type { ReactNode } from "react";
import { employerInitials } from "@/lib/format";
import styles from "./employer-identity.module.css";

/**
 * An employer's round initials badge and name on one row, followed by `children`. "lg" is the
 * Company tab's heading; a job with no employer shows "?" and "Employer not listed".
 */
export function EmployerIdentity({ name, size = "md", children }: {
  name: string | null; size?: "md" | "lg"; children?: ReactNode;
}) {
  const Name = size === "lg" ? "h3" : "span";
  return (
    <div className={`${styles.identity} ${styles[size]}`}>
      <span className={size === "lg" ? "employer-badge employer-badge-lg" : "employer-badge"} aria-hidden="true">
        {name ? employerInitials(name) : "?"}
      </span>
      <Name className={name ? styles.name : `${styles.name} ${styles.missing} faint`}>{name ?? "Employer not listed"}</Name>
      {children}
    </div>
  );
}
