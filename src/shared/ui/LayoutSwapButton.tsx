import type { RefObject } from 'react';
import { layoutDirection, swapFieldLayout } from '@shared/lib/keyboardLayout';
import './LayoutSwapButton.css';

export type LayoutSwapButtonProps = {
    fieldRef: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
    value: string;
    onChange: (value: string) => void;
    toRuTitle: string;
    toEnTitle: string;
    disabled?: boolean;
};

/** Fixes text typed in the wrong keyboard layout (ghbdtn → привет), the selection only when there is one. */
export function LayoutSwapButton({ fieldRef, value, onChange, toRuTitle, toEnTitle, disabled }: LayoutSwapButtonProps) {
    const field = fieldRef.current;
    const hasSelection = field != null && field.selectionEnd != null && field.selectionStart != null && field.selectionEnd > field.selectionStart;
    const sample = hasSelection ? value.slice(field.selectionStart!, field.selectionEnd!) : value;
    const toRu = layoutDirection(sample) === 'en-ru';
    const title = toRu ? toRuTitle : toEnTitle;
    return (
        <button
            type="button"
            className="app-layout-swap"
            title={title}
            aria-label={title}
            disabled={disabled || !/\p{L}/u.test(value)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
                const node = fieldRef.current;
                const next = swapFieldLayout(value, node?.selectionStart ?? null, node?.selectionEnd ?? null);
                onChange(next.value);
                requestAnimationFrame(() => {
                    node?.focus();
                    node?.setSelectionRange(next.start, next.end);
                });
            }}
        >
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M2.5 5.5h10l-2.5-2.5M13.5 10.5h-10l2.5 2.5" />
            </svg>
            {toRu ? 'RU' : 'EN'}
        </button>
    );
}
