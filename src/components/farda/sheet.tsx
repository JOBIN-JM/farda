import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** A bottom sheet on the native dialog, which gives focus trapping and Escape for free. */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="sheet mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-card border border-line bg-surface p-0 text-ink"
    >
      {open ? (
        <div className="nav-safe">
          <div className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-title font-bold">{title}</h2>
              <button
                type="button"
                className="flex size-11 items-center justify-center text-muted"
                aria-label="بستن"
                onClick={onClose}
              >
                <X className="size-5" />
              </button>
            </div>
            {children}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

/** A small "?" that opens a longer explanation in place. */
export function Help({ children }: { children: ReactNode }) {
  return (
    <details className="text-label text-muted">
      <summary
        className="flex min-h-11 w-11 cursor-pointer list-none items-center justify-center"
        aria-label="توضیح"
      >
        <span
          className="flex size-5 items-center justify-center rounded-full border border-line font-bold"
          aria-hidden
        >
          ؟
        </span>
      </summary>
      <div className="pb-2 leading-6">{children}</div>
    </details>
  );
}
