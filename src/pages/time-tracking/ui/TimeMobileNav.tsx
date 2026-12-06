import type { ReactNode } from 'react';
import type { TimeTabId } from '@entities/time-tracking/model/types';

export type TimeMobileSection = {
    id: TimeTabId;
    label: string;
    badge?: string;
};

const ICONS: Record<TimeTabId | 'more', ReactNode> = {
    timesheet: (
        <>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
        </>
    ),
    expenses: (
        <>
            <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
            <path d="M2.5 10h19M6.5 15h4" />
        </>
    ),
    reports: (
        <>
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
            <path d="M14 3v5h5M9 13h6M9 17h4" />
        </>
    ),
    statistics: <path d="M4 20V11M10 20V5M16 20v-6M22 20H2" />,
    invoices: (
        <>
            <path d="M6 2.5h12v19l-3-2-3 2-3-2-3 2z" />
            <path d="M9 8h6M9 12h6" />
        </>
    ),
    clients: (
        <>
            <rect x="4" y="3" width="16" height="18" rx="2" />
            <path d="M9 21v-4h6v4M8.5 7.5h.01M12 7.5h.01M15.5 7.5h.01M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" />
        </>
    ),
    projects: <path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
    users: (
        <>
            <circle cx="9" cy="8" r="3.5" />
            <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.5A6.5 6.5 0 0 1 21.5 20" />
        </>
    ),
    settings: (
        <>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </>
    ),
    more: (
        <>
            <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
            <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
            <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </>
    ),
};

function Icon({ id, size = 22 }: { id: TimeTabId | 'more'; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            {ICONS[id]}
        </svg>
    );
}

/** Tabs that go straight into the bottom bar; the rest live under «Ещё». */
const PRIMARY: readonly TimeTabId[] = ['timesheet', 'expenses', 'reports', 'statistics'];

export function splitMobileSections(sections: TimeMobileSection[]): { primary: TimeMobileSection[]; rest: TimeMobileSection[] } {
    if (sections.length <= 5)
        return { primary: sections, rest: [] };
    const primary = sections.filter((s) => PRIMARY.includes(s.id)).slice(0, 4);
    const rest = sections.filter((s) => !primary.includes(s));
    return { primary, rest };
}

type TabBarProps = {
    primary: TimeMobileSection[];
    showMore: boolean;
    moreLabel: string;
    moreBadge?: string;
    active: TimeTabId | 'more';
    ariaLabel: string;
    onSelect: (id: TimeTabId | 'more') => void;
};

export function TimeMobileTabBar({ primary, showMore, moreLabel, moreBadge, active, ariaLabel, onSelect }: TabBarProps) {
    const items: Array<{ id: TimeTabId | 'more'; label: string; badge?: string }> = [
        ...primary,
        ...(showMore ? [{ id: 'more' as const, label: moreLabel, badge: moreBadge }] : []),
    ];
    return (
        <nav className="tt-tabbar" aria-label={ariaLabel} style={{ ['--tt-tabbar-cols' as string]: items.length }}>
            {items.map((item) => {
                const on = item.id === active;
                return (
                    <button
                        key={item.id}
                        type="button"
                        className={`tt-tabbar__item${on ? ' is-on' : ''}`}
                        aria-current={on ? 'page' : undefined}
                        onClick={() => onSelect(item.id)}
                    >
                        <span className="tt-tabbar__icon">
                            <Icon id={item.id} />
                            {item.badge ? <span className="tt-tabbar__badge" aria-hidden>{item.badge}</span> : null}
                        </span>
                        <span className="tt-tabbar__label">{item.label}</span>
                    </button>
                );
            })}
        </nav>
    );
}

type MoreProps = {
    title: string;
    sectionsTitle: string;
    userName: string;
    userInitials: string;
    homeHint: string;
    homeLabel: string;
    onHome: () => void;
    attention?: { text: string; actionLabel: string; onAction: () => void } | null;
    scopeSlot?: ReactNode;
    sections: TimeMobileSection[];
    active: TimeTabId;
    onSelect: (id: TimeTabId) => void;
};

export function TimeMobileMore({ title, sectionsTitle, userName, userInitials, homeHint, homeLabel, onHome, attention, scopeSlot, sections, active, onSelect }: MoreProps) {
    return (
        <section className="tt-more" aria-label={title}>
            <h1 className="tt-more__title">{title}</h1>

            <button type="button" className="tt-more__card tt-more__profile" onClick={onHome} aria-label={`${userName}. ${homeLabel}`}>
                <span className="tt-more__avatar" aria-hidden>{userInitials}</span>
                <span className="tt-more__profile-text">
                    <strong>{userName}</strong>
                    <span>{homeHint}</span>
                </span>
                <svg className="tt-more__chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
            </button>

            {attention ? (
                <div className="tt-more__attention" role="status">
                    <span>{attention.text}</span>
                    <button type="button" onClick={attention.onAction}>{attention.actionLabel} →</button>
                </div>
            ) : null}

            {scopeSlot ? <div className="tt-more__scope">{scopeSlot}</div> : null}

            <h2 className="tt-more__sub">{sectionsTitle}</h2>
            <ul className="tt-more__card tt-more__list">
                {sections.map((section) => (
                    <li key={section.id}>
                        <button
                            type="button"
                            className={`tt-more__item${section.id === active ? ' is-on' : ''}`}
                            aria-current={section.id === active ? 'page' : undefined}
                            onClick={() => onSelect(section.id)}
                        >
                            <span className="tt-more__ico"><Icon id={section.id} size={20} /></span>
                            <span className="tt-more__label">{section.label}</span>
                            {section.badge ? <span className="tt-more__badge" aria-hidden>{section.badge}</span> : null}
                            <svg className="tt-more__chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m9 18 6-6-6-6" /></svg>
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}
