"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";

/** A modal sheet that slides in from the right over the page; Escape or a click outside it goes home. */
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
      className="fixed inset-y-0 right-0 m-0 ml-auto h-dvh max-h-none w-[min(800px,calc(100%-56px))] max-w-none flex-col overflow-hidden border-l border-line bg-surface p-0 text-ink shadow-sheet animate-slide-in backdrop:bg-[rgb(40_33_20/0.3)] open:flex motion-reduce:animate-none max-sm:w-full max-sm:border-l-0"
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
