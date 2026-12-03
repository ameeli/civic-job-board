import type { ReactNode } from "react";
import styles from "./notice.module.css";

/**
 * A boxed message: "empty" explains missing content, "warn" flags a problem worth knowing,
 * and "danger" reports a failure. An optional bold title leads the content.
 */
export function Notice({ tone, title, role, children }: {
  tone: "empty" | "warn" | "danger"; title?: string; role?: "alert" | "status"; children: ReactNode;
}) {
  return (
    <div className={`${styles.notice} ${styles[tone]}`} role={role}>
      {title && <p className="strong">{title}</p>}
      {children}
    </div>
  );
}
