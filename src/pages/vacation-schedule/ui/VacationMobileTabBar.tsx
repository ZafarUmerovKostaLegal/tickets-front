import type { ReactNode } from 'react';

export type VacationMobileTab = 'home' | 'calendar' | 'analytics' | 'approvals' | 'mine';

type Props = {
    active: VacationMobileTab;
    showApprovals: boolean;
    approvalsBadge: string;
    mineBadge: string;
    onSelect: (tab: VacationMobileTab) => void;
};

const ICONS: Record<VacationMobileTab, ReactNode> = {
    home: <path d="M3 10.5 12 3l9 7.5V21H3z" />,
    calendar: (
        <>
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M3 10h18M8 3v4M16 3v4" />
        </>
    ),
    analytics: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
    approvals: (
        <>
            <path d="M9 11l3 3 8-8" />
            <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
        </>
    ),
    mine: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
};

export function VacationMobileTabBar({ active, showApprovals, approvalsBadge, mineBadge, onSelect }: Props) {
    const tabs: Array<{ id: VacationMobileTab; label: string; badge?: string }> = [
        { id: 'home', label: 'Главная' },
        { id: 'calendar', label: 'Календарь' },
        { id: 'analytics', label: 'Анализ' },
        ...(showApprovals ? [{ id: 'approvals' as const, label: 'Согласование', badge: approvalsBadge }] : []),
        { id: 'mine', label: 'Заявки', badge: mineBadge },
    ];
    return (
        <nav className={`vac-tabbar${tabs.length > 4 ? ' vac-tabbar--dense' : ''}`} aria-label="Разделы графика отпусков" style={{ ['--vac-tabbar-cols' as string]: tabs.length }}>
            {tabs.map((tab) => {
                const on = tab.id === active;
                return (
                    <button
                        key={tab.id}
                        type="button"
                        className={`vac-tabbar__item${on ? ' is-on' : ''}`}
                        aria-current={on ? 'page' : undefined}
                        onClick={() => onSelect(tab.id)}
                    >
                        <span className="vac-tabbar__icon">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                                {ICONS[tab.id]}
                            </svg>
                            {tab.badge ? <span className="vac-tabbar__badge" aria-label={`${tab.badge} новых`}>{tab.badge}</span> : null}
                        </span>
                        <span className="vac-tabbar__label">{tab.label}</span>
                    </button>
                );
            })}
        </nav>
    );
}
