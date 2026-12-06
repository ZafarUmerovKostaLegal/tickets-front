import { Link } from 'react-router-dom';
import { routes } from '@shared/config';
import { useI18n } from '@shared/i18n';
import { useCurrentUser } from '@shared/hooks';
import { isMeetingRoomAccount } from '@shared/lib/meetingRoomAccounts';
import { AppPageSettings, BrandWordmark } from '@shared/ui';
import { HeaderNotifications } from '@pages/home/ui/HeaderNotifications';
import './HomeHubTopBar.css';

type HomeHubTopBarProps = {
    searchQuery: string;
    onSearchChange: (value: string) => void;
};

function IconSearch() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
        </svg>
    );
}

export function HomeHubTopBar({ searchQuery, onSearchChange }: HomeHubTopBarProps) {
    const { t } = useI18n();
    const { user, loading } = useCurrentUser();
    const meetingRoom = !loading && isMeetingRoomAccount(user);

    return (
        <header className="home-hub-topbar">
            <div className={`home-hub-topbar__inner${meetingRoom ? ' home-hub-topbar__inner--meeting-room' : ''}`}>
                <Link
                    to={routes.home}
                    className="home-hub-topbar__brand"
                    aria-label={t('brand.homeAria')}
                >
                    <BrandWordmark className="home-hub-topbar__brand-logo" />
                </Link>

                {meetingRoom ? null : (
                <label className="home-hub-topbar__search">
                    <span className="home-hub-topbar__search-icon" aria-hidden>
                        <IconSearch />
                    </span>
                    <input
                        type="search"
                        className="home-hub-topbar__search-input"
                        value={searchQuery}
                        onChange={(e) => onSearchChange(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape' && searchQuery) {
                                e.preventDefault();
                                onSearchChange('');
                            }
                        }}
                        placeholder={t('homeHub.searchPlaceholder')}
                        aria-label={t('homeHub.searchPlaceholder')}
                        autoComplete="off"
                        spellCheck={false}
                    />
                    {searchQuery ? (
                        <button
                            type="button"
                            className="home-hub-topbar__search-clear"
                            aria-label={t('homeHub.searchClear')}
                            onClick={() => onSearchChange('')}
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                                <path d="M18 6 6 18M6 6l12 12" />
                            </svg>
                        </button>
                    ) : (
                        <kbd className="home-hub-topbar__search-kbd" aria-hidden>/</kbd>
                    )}
                </label>
                )}

                <div className="home-hub-topbar__actions">
                    <AppPageSettings
                        showUserMenu
                        beforeUserMenu={meetingRoom ? null : <HeaderNotifications />}
                    />
                </div>
            </div>
        </header>
    );
}
