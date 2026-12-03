import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  menuPanelProps,
  menuRendered,
  menuToggleProps,
} from './popover-menu.js';

export type PlaceholderOffer = {
  name: string;
  label: string;
  meaning: string;
};

// PLACEHOLDER-MENU-01 (Bookitup, observed 03.12.2026): a # button opens a
// floating, scrolling list; choosing an entry inserts it at once and closes
// the list. The caller owns the text field: `onOpen` lets it remember the
// caret before focus moves into the list, `onPick` inserts and refocuses.
export function PlaceholderMenu({
  id,
  label,
  menuLabel,
  offers,
  disabled = false,
  onOpen,
  onPick,
}: {
  id: string;
  /** Accessible name and tooltip of the # button. */
  label: string;
  menuLabel: string;
  offers: readonly PlaceholderOffer[];
  disabled?: boolean;
  onOpen?: () => void;
  onPick: (name: string) => void;
}) {
  const [open, setOpenState] = useState(false),
    toggle = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLElement | null>(null);
  const setOpen = (next: boolean) => {
    if (next && !open) onOpen?.();
    setOpenState(next);
  };
  // The list takes the focus when it opens, so arrows and Enter work at once.
  useEffect(() => {
    if (open)
      panel.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    const at = items.indexOf(document.activeElement as HTMLElement);
    const move: Record<string, number> = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: items.length - 1,
    };
    if (event.key in move) {
      event.preventDefault();
      items[(move[event.key]! + items.length) % items.length]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpenState(false);
      toggle.current?.focus();
    } else if (event.key === 'Tab') setOpenState(false);
  }
  const panelProps = menuPanelProps(id, open, setOpen);
  return (
    <span className="placeholder-menu-anchor">
      <button
        ref={toggle}
        type="button"
        className="icon-action tier-quiet-icon placeholder-menu-toggle"
        title={label}
        aria-haspopup="menu"
        disabled={disabled}
        {...menuToggleProps(id, open, setOpen)}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        >
          <path d="M10 4 8 20M16 4l-2 16M5 9h15M4 15h15" />
        </svg>
        {/* Text, not aria-label: a label lookup for the field must not find it. */}
        <span className="sr-only">{label}</span>
      </button>
      {menuRendered(open) && (
        <span
          {...panelProps}
          ref={(element) => {
            panel.current = element;
            if ('ref' in panelProps) panelProps.ref(element);
          }}
          className="popover-menu placeholder-menu"
          role="menu"
          aria-label={menuLabel}
          onKeyDown={onKeyDown}
        >
          {open &&
            offers.map((offer) => (
              <button
                key={offer.name}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  setOpenState(false);
                  onPick(offer.name);
                }}
              >
                <span>{offer.label}</span> <small>{offer.meaning}</small>
              </button>
            ))}
        </span>
      )}
    </span>
  );
}
