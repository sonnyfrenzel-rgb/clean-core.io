'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, ChevronDown, CircleHelp, Keyboard, MessageSquare, Play, Signpost, X } from 'lucide-react';
import { ANALYZE_GUIDE_ASK_EVENT, ANALYZE_OPENING_ASK_EVENT } from '@/lib/analyze-opening';
import { cn } from '@/lib/utils';
import { CC_BUTTON_BASE, CC_BUTTON_DENSITY_CLASSES, CC_BUTTON_VARIANT_CLASSES } from '@/components/cc/Button';
import CcIconButton from '@/components/cc/IconButton';

/**
 * The Help menu of the shell bar, and the "Keyboard shortcuts" it opens —
 * `DESIGN.md` §2.1 (Shell Bar: search, help, account), §5.9 item 12 (*"all
 * shortcuts under 'Keyboard shortcuts' in the help menu"*), roadmap 3.0.4.
 *
 * **Only keys that work today are listed.** §5.7 and §5.9 also name `+`, `−`,
 * `0`, `F`, `M` and `P` on the process map; none of them is wired yet, and a
 * list that promises a key which does nothing is the same claim without
 * evidence the product exists to rule out. When one of them is built, it is
 * added here in the same change. Every entry below points at the handler that
 * implements it, so the next reader can check the list against the code.
 *
 * **A menu button in the WAI-ARIA sense** (block D, step D.6), like the account
 * menu beside it — both run on `useShellMenu` below. Until D.6 this was a
 * disclosure, because a `role="menu"` without the keyboard of a menu is a
 * promise the list did not keep. It keeps it now: the items are `menuitem`s,
 * the arrow keys, Home and End move between them, Escape closes and gives the
 * focus back, Tab leaves. The guard is `tests/a11y-source-guard.spec.ts`.
 *
 * The dialog is a native `<dialog>` opened with `showModal()`, so the page
 * behind it is inert and Escape closes it without code of ours that could
 * forget either; the focus is handed back to what opened it.
 *
 * `?` (Shift + /) opens the list from anywhere that is not a text field.
 *
 * **One entry for help, not two** (Sonny, 01.10.2026: two question-mark
 * buttons side by side read as irrational). The shell bar used to carry a
 * ghost button "Ask this case" that opened the assistant *and* this menu as a
 * bare "?" beside it. Now there is this one button, with the "?" and a word on
 * it — "Ask this case" in a project, "Help" elsewhere — and the assistant is
 * the first item of the menu, set apart from the rest: one more press to the
 * panel, and one place to look for any kind of help. The menu item carries
 * `data-assistant-trigger="header"`, the contract the specs open the
 * assistant from the shell bar by; the panel hands the focus back to this
 * button when it closes.
 *
 * Below `sm` the trigger is not shown: on a phone the shell bar already holds
 * the logo, the path, the quota and the account, and a fifth element pushed it
 * past the screen. The assistant is the floating button and in the account
 * menu there, and a phone has no keyboard to list shortcuts for; a tablet with
 * one still gets `?`. From `sm` to `lg` it is the "?" alone, square, with its
 * word as the accessible name and the tooltip (owner decision 13.11.2026,
 * ADR-115): at 768 px the word took the room the project's name needed.
 */

/**
 * The keyboard of a menu button — WAI-ARIA APG "Menu Button", for the two
 * menus of the shell bar (Help here, the account menu in `app/(app)/layout.tsx`).
 *
 *   on the button   Enter, Space, ↓ open and focus the first item; ↑ the last
 *   in the menu     ↓ ↑ move (and wrap), Home / End jump, Escape closes and
 *                   returns the focus to the button, Tab closes and moves on
 *   anywhere        a pointer press outside the menu closes it
 *
 * Items are found by `role="menuitem"` inside the element `menuRef` points at,
 * so a menu whose items depend on the account (Admin Console, Show tips again)
 * needs no list of its own. Every item carries `tabIndex={-1}`: the menu is one
 * stop, and the arrow keys move inside it.
 *
 * `rootRef` goes on the element that holds the trigger and the panel: a press
 * anywhere inside it — the account name above the items, say — is not "outside".
 * `id` fixes the menu's id where a test or a link names it (`#account-menu-panel`).
 */
export function useShellMenu(id?: string) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<'first' | 'last'>('first');
  const generatedId = useId();
  const menuId = id ?? generatedId;

  const items = useCallback(
    () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
    [],
  );

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // Into the menu once it has rendered.
  useEffect(() => {
    if (!open) return;
    const list = items();
    (focusOnOpen.current === 'last' ? list[list.length - 1] : list[0])?.focus();
  }, [open, items]);

  // Escape from wherever the focus is, and a press outside the menu.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close(true);
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open, close]);

  const openAt = useCallback((where: 'first' | 'last') => {
    focusOnOpen.current = where;
    setOpen(true);
  }, []);

  const triggerProps = {
    type: 'button' as const,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    onClick: () => (open ? close(false) : openAt('first')),
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      openAt(event.key === 'ArrowUp' ? 'last' : 'first');
    },
  };

  const menuProps = {
    id: menuId,
    role: 'menu' as const,
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
      const list = items();
      if (!list.length) return;
      const at = list.indexOf(document.activeElement as HTMLElement);
      let next: HTMLElement | undefined;
      if (event.key === 'ArrowDown') next = list[(at + 1) % list.length];
      else if (event.key === 'ArrowUp') next = list[(at - 1 + list.length) % list.length];
      else if (event.key === 'Home') next = list[0];
      else if (event.key === 'End') next = list[list.length - 1];
      else if (event.key === 'Tab') {
        setOpen(false);
        return;
      } else return;
      event.preventDefault();
      next?.focus();
    },
  };

  // The refs are returned beside the props, not inside them: each goes on its
  // element as `ref={…}`, so no render reads an object that holds a ref.
  return { open, close, rootRef, triggerRef, menuRef, triggerProps, menuProps };
}

/**
 * The look of a shell menu: the panel, and its items — set once on the
 * `role="menu"` element for every `menuitem` inside it, so the two menus and
 * their items cannot drift apart. 13 px / 600 in ink, a muted row on hover,
 * the global focus ring (§1.6) on the item the arrow keys reached; no green
 * (ADR-007 — green is for what is proven).
 */
export const SHELL_MENU_PANEL =
  'absolute right-0 z-20 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-cc-card border border-cc-line bg-cc-surface p-1 shadow-cc-dialog';
export const SHELL_MENU_ITEMS = cn(
  'flex flex-col',
  '[&_[role=menuitem]]:flex [&_[role=menuitem]]:w-full [&_[role=menuitem]]:items-center [&_[role=menuitem]]:gap-2',
  '[&_[role=menuitem]]:rounded-cc-row [&_[role=menuitem]]:px-3 [&_[role=menuitem]]:py-2 [&_[role=menuitem]]:text-left',
  '[&_[role=menuitem]]:text-[13px] [&_[role=menuitem]]:font-semibold [&_[role=menuitem]]:text-cc-ink [&_[role=menuitem]]:no-underline',
  '[&_[role=menuitem]:hover]:bg-cc-surface-muted [&_[role=menuitem]]:pointer-coarse:min-h-11',
  // Sign out: destructive text, not a destructive surface (§1.5, `ghost` + error).
  '[&_[role=menuitem][data-menu-tone=danger]]:text-cc-error',
);
/** The line between groups of items — a `separator`, which a menu may hold. */
export const SHELL_MENU_SEPARATOR = 'my-1 h-px border-0 bg-cc-line';
/**
 * The trigger of a shell menu wears `ghost` (§1.5) from `components/cc/Button.tsx`
 * — imported, not restated, like `CcLinkButton` does. Not `CcButton` itself:
 * the menu keyboard needs a ref on the element and `CcButton` takes none.
 */
export const SHELL_TRIGGER = cn(CC_BUTTON_BASE, CC_BUTTON_VARIANT_CLASSES.ghost, 'h-8 pointer-coarse:h-11');

interface Shortcut {
  keys: string[];
  /** Pressed together (`Ctrl` + `K`) rather than either one (`→` or `↓`). */
  chord?: boolean;
  does: string;
}

interface ShortcutGroup {
  title: string;
  where: string;
  shortcuts: Shortcut[];
}

const GROUPS: readonly ShortcutGroup[] = [
  {
    title: 'Everywhere',
    where: 'Every signed-in page.',
    shortcuts: [
      // This component.
      { keys: ['?'], does: 'Show this list of keyboard shortcuts' },
      // `app/(app)/layout.tsx` — the skip link is the first stop of every page.
      { keys: ['Tab'], does: 'First press: skip to the content of the page' },
      // Menus, popovers and dialogs of the shell and the workspace.
      { keys: ['Esc'], does: 'Close a menu, a popover or a dialog; the focus returns to what opened it' },
    ],
  },
  {
    title: 'Project workspace',
    where: 'The page of one project.',
    shortcuts: [
      // `components/workspace/CommandSearch.tsx`.
      { keys: ['Ctrl', 'K'], chord: true, does: 'Search this project (⌘K on a Mac)' },
      { keys: ['↑', '↓'], does: 'Move between search results' },
      { keys: ['Enter'], does: 'Open the chosen result' },
      // `components/cc/SegmentedControl.tsx`.
      { keys: ['←', '→'], does: 'Switch the view (Business, IT, Management) once the view control has the focus' },
    ],
  },
  {
    title: 'Process map and step list',
    where: 'Documentation — the process reconstructed from the code.',
    shortcuts: [
      // `components/process-map/ProcessMap.tsx`, `handleKeyDown`.
      { keys: ['Tab'], does: 'The map is one stop; the keys below move inside it' },
      { keys: ['→', '↓'], does: 'Next step along the flow' },
      { keys: ['←', '↑'], does: 'Previous step' },
      { keys: ['↓', '↑'], does: 'At a decision point: choose the branch' },
      { keys: ['Home', 'End'], does: 'First or last element' },
      { keys: ['Enter'], does: 'Open the source of the element, or open a sub-process' },
      { keys: ['Esc'], does: 'Close the source; the focus returns to the element' },
      { keys: ['Alt', '↑'], chord: true, does: 'One level up' },
      // `components/process-map/ProcessSearch.tsx`.
      { keys: ['Ctrl', 'K'], chord: true, does: 'Search every level of the process (⌘K on a Mac)' },
    ],
  },
];

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true;
}

export default function ShellHelpMenu({
  assistantLabel,
  inProject,
}: {
  /** "Ask this case" inside a project, "Ask the assistant" elsewhere — the layout decides. */
  assistantLabel: string;
  /**
   * Inside a project the button says what most readers open it for, "Ask this
   * case"; elsewhere it says "Help". The assistant item then says which of the
   * two boundaries of the assistant will open (`components/GlossaryChatbot.tsx`).
   */
  inProject: boolean;
}) {
  const {
    open: menuOpen,
    close: closeMenu,
    rootRef,
    triggerRef,
    menuRef,
    triggerProps,
    menuProps,
  } = useShellMenu();
  const [dialogOpen, setDialogOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  // On Analyze, Help carries the start mode's two ways back (ADR-146): the guide through the three views, and the
  // opening screen played again. The page listens; nothing is stored by asking.
  const onAnalyze = /^\/project\/[^/]+\/analyze\/?$/.test(usePathname() ?? '');
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  const openShortcuts = useCallback(
    (opener: HTMLElement | null) => {
      openerRef.current = opener;
      closeMenu(false);
      setDialogOpen(true);
    },
    [closeMenu],
  );

  // The native dialog does the modality; React only says whether it is open.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (dialogOpen && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!dialogOpen && dialog.open) {
      dialog.close();
    }
  }, [dialogOpen]);

  const onDialogClose = useCallback(() => {
    setDialogOpen(false);
    const back = openerRef.current ?? triggerRef.current;
    // After the dialog has left the top layer, or the browser moves the focus
    // back to <body> behind our call.
    window.requestAnimationFrame(() => back?.focus());
  }, [triggerRef]);

  // `?` from anywhere that is not a text field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target) || dialogRef.current?.open) return;
      event.preventDefault();
      openShortcuts(document.activeElement as HTMLElement | null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openShortcuts]);

  return (
    <div ref={rootRef} className="relative" data-help-menu="">
      <button
        ref={triggerRef}
        {...triggerProps}
        data-help-menu-trigger=""
        title={inProject ? 'Ask this case' : 'Help'}
        className={cn(
          SHELL_TRIGGER,
          CC_BUTTON_DENSITY_CLASSES.compact,
          'hidden pr-2 sm:inline-flex',
          // Below lg the icon alone, square, 44 px on a touch screen like the
          // other controls of the bar (owner decision 13.11.2026, ADR-115).
          'max-lg:w-8 max-lg:px-0 max-lg:pr-0 max-lg:pointer-coarse:w-11',
        )}
      >
        {/* The words are the accessible name at every width: no `aria-label`
            that would say something else than the button does (WCAG 2.5.3).
            Below lg they are read but not drawn; the title is the tooltip. */}
        <CircleHelp size={16} aria-hidden={true} />
        <span data-help-menu-word="" className="max-lg:sr-only">{inProject ? 'Ask this case' : 'Help'}</span>
        <ChevronDown size={14} aria-hidden={true} className="text-cc-ink-muted max-lg:hidden" />
      </button>

      {menuOpen && (
        <div ref={menuRef} {...menuProps} aria-label="Help" data-help-menu-panel="" className={cn(SHELL_MENU_PANEL, SHELL_MENU_ITEMS)}>
          {/* The assistant first, and set apart: the icon on an ink tile and a
              line under the name that says what it answers from. */}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-assistant-trigger="header"
            onClick={() => {
              closeMenu(false);
              window.dispatchEvent(new CustomEvent('open-chatbot', { detail: { returnFocusTo: triggerRef.current } }));
            }}
          >
            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-cc-row bg-cc-ink text-cc-on-dark">
              <MessageSquare size={14} aria-hidden={true} />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="font-bold">{assistantLabel}</span>
              <span className="text-[12px] leading-snug font-medium text-cc-ink-muted">
                {inProject ? 'Answers from the evidence of this project' : 'Questions about Clean Core and this product'}
              </span>
            </span>
          </button>
          <hr className={SHELL_MENU_SEPARATOR} />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-help-shortcuts-open=""
            onClick={() => openShortcuts(triggerRef.current)}
          >
            <Keyboard size={16} aria-hidden={true} /> Keyboard shortcuts
            <kbd className="ml-auto rounded-[4px] border border-cc-line bg-cc-surface-muted px-1 font-cc-mono text-[11px] font-medium text-cc-ink-muted" aria-hidden={true}>
              ?
            </kbd>
          </button>
          <Link href="/how-it-works" role="menuitem" tabIndex={-1} onClick={() => closeMenu(false)}>
            <BookOpen size={16} aria-hidden={true} /> How it works
          </Link>
          {/* Analyze's own entries (3.5.8) stand after the shell's: the shortcuts stay the entry after the assistant (§5.9 item 12). */}
          {onAnalyze ? (
            <>
              <hr className={SHELL_MENU_SEPARATOR} />
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                data-help-analyze-guide=""
                onClick={() => {
                  closeMenu(false);
                  window.dispatchEvent(new Event(ANALYZE_GUIDE_ASK_EVENT));
                }}
              >
                <Signpost size={16} aria-hidden={true} />
                <span className="flex min-w-0 flex-col">
                  <span>Guide: the three views</span>
                  <span className="text-[12px] leading-snug font-medium text-cc-ink-muted">Business, IT and Management in three stops</span>
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                data-help-analyze-opening=""
                onClick={() => {
                  closeMenu(false);
                  window.dispatchEvent(new Event(ANALYZE_OPENING_ASK_EVENT));
                }}
              >
                <Play size={16} aria-hidden={true} />
                <span className="flex min-w-0 flex-col">
                  <span>Play the opening again</span>
                  <span className="text-[12px] leading-snug font-medium text-cc-ink-muted">What the engine did with this program</span>
                </span>
              </button>
            </>
          ) : null}
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        data-keyboard-shortcuts=""
        onClose={onDialogClose}
        className="cc m-auto w-[min(40rem,calc(100vw-2rem))] max-h-[calc(100vh-4rem)] rounded-cc-card border border-cc-line bg-cc-surface p-0 text-cc-ink shadow-cc-dialog backdrop:bg-cc-overlay/45"
      >
        {dialogOpen && (
          <div className="p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 id={titleId} className="m-0 text-[15px] leading-tight font-bold text-cc-ink">
                Keyboard shortcuts
              </h2>
              <CcIconButton
                label="Close keyboard shortcuts"
                data-keyboard-shortcuts-close=""
                onClick={() => dialogRef.current?.close()}
              >
                <X size={16} aria-hidden={true} />
              </CcIconButton>
            </div>
            <p className="m-0 mt-1 text-[13px] leading-snug font-medium text-cc-ink-muted">
              Every key listed here works today. Nothing on this list needs a mouse.
            </p>
            {GROUPS.map((group) => (
              <section key={group.title} className="mt-4" data-keyboard-shortcuts-group={group.title}>
                <h3 className="m-0 text-[14px] leading-tight font-bold text-cc-ink">{group.title}</h3>
                <p className="m-0 mt-1 text-[12px] font-medium text-cc-ink-muted">{group.where}</p>
                <dl className="m-0 mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
                  {group.shortcuts.map((shortcut) => (
                    <React.Fragment key={`${group.title}-${shortcut.keys.join('+')}-${shortcut.does}`}>
                      <dt className="m-0 flex flex-wrap items-center gap-1">
                        {shortcut.keys.map((key, i) => (
                          <React.Fragment key={`${key}-${i}`}>
                            {i > 0 ? (
                              <span className="text-[11px] font-medium text-cc-ink-muted">
                                {shortcut.chord ? '+' : 'or'}
                              </span>
                            ) : null}
                            <kbd className="rounded-[4px] border border-cc-field-border bg-cc-surface-muted px-1 font-cc-mono text-[12px] leading-[20px] font-semibold text-cc-ink">
                              {key}
                            </kbd>
                          </React.Fragment>
                        ))}
                      </dt>
                      <dd className="m-0 text-[13px] leading-snug font-medium text-cc-ink">{shortcut.does}</dd>
                    </React.Fragment>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        )}
      </dialog>
    </div>
  );
}
