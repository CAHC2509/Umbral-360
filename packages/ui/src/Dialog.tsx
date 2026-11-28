import { Dialog as Primitive } from 'radix-ui';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { cn } from './cn';

export type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  closeLabel: string;
  children: ReactNode;
  className?: string;
};

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  children,
  className,
}: DialogProps): ReactNode {
  const [closing, setClosing] = useState(false);
  const [requestedOpen, setRequestedOpen] = useState(open);
  if (open !== requestedOpen) {
    setRequestedOpen(open);
    if (open) setClosing(false);
  }

  return (
    <Primitive.Root
      open={open && !closing}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else setClosing(true);
      }}
    >
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm motion-fade" />
        <Primitive.Content
          className={cn(
            'fixed top-1/2 left-1/2 z-50 max-h-[88vh] w-[min(92vw,560px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--radius-panel)] border border-line bg-ink-900 p-5 shadow-pop motion-sheet',
            className,
          )}
          onCloseAutoFocus={() => {
            if (closing) onOpenChange(false);
          }}
        >
          <div className="mb-3 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <Primitive.Title className="text-lg font-semibold tracking-tight text-balance">
                {title}
              </Primitive.Title>
              {description ? (
                <Primitive.Description className="mt-1 text-sm text-fg-muted">
                  {description}
                </Primitive.Description>
              ) : (
                <Primitive.Description className="sr-only">{title}</Primitive.Description>
              )}
            </div>
            <Primitive.Close
              aria-label={closeLabel}
              className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-fg-muted hover:bg-white/10 hover:text-fg"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </Primitive.Close>
          </div>
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
