"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import styles from "./sheet-dialog.module.css";

export function SheetDialog({ children, openerId }: { children: ReactNode; openerId: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      document.getElementById(openerId)?.focus({ preventScroll: true });
    };
  }, [openerId]);

  return (
    <dialog
      ref={dialogRef}
      className={styles.sheet}
      aria-labelledby="sheet-title"
      onCancel={(event) => {
        event.preventDefault();
        router.push("/", { scroll: false });
      }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) {
          router.push("/", { scroll: false });
        }
      }}
    >
      {children}
    </dialog>
  );
}
