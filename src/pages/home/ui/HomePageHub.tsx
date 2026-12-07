import { useEffect, useState } from 'react';
import { useCurrentUser } from '@shared/hooks';
import { isSnowfallUser, useSnowfallPreference } from '@shared/lib/snowfall';
import { HomeNavTiles } from './HomeNavTiles';
import { HomeHubTopBar } from './HomeHubTopBar';
import { HomeHubGreeting } from './HomeHubGreeting';
import { GarlandString } from '@widgets/snowfall/ui/GarlandString';
import { HubSantaFlight } from '@widgets/snowfall/ui/HubSantaFlight';
import './HomePage.css';
import './HomeHubMobile.css';

export function HomePageHub() {
    const [searchQuery, setSearchQuery] = useState('');
    const { user, loading } = useCurrentUser();
    const [snowPreferenceOn] = useSnowfallPreference();
    const snowy = snowPreferenceOn && !loading && isSnowfallUser(user);

    useEffect(() => {
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
    }, []);

    useEffect(() => {
        if (!snowy)
            return;
        document.body.setAttribute('data-snow-bank', '1');
        return () => document.body.removeAttribute('data-snow-bank');
    }, [snowy]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey)
                return;
            const target = event.target;
            if (
                target instanceof HTMLElement
                && (target.isContentEditable
                    || target.tagName === 'INPUT'
                    || target.tagName === 'TEXTAREA'
                    || target.tagName === 'SELECT')
            ) {
                return;
            }
            event.preventDefault();
            const input = document.querySelector<HTMLInputElement>('.home-hub-topbar__search-input');
            input?.focus();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <div className="home-page home-page--tile-nav home-page--hub">
            <HomeHubTopBar searchQuery={searchQuery} onSearchChange={setSearchQuery} />
            {snowy ? <GarlandString /> : null}
            <main className={`home-page__main home-page__main--hub${snowy ? ' home-page__main--hub-festive' : ''}`}>
                {snowy ? <HubSantaFlight /> : null}
                <div className="home-page__main-inner home-page__main-inner--hub">
                    <HomeHubGreeting festive={snowy} />
                    <HomeNavTiles searchQuery={searchQuery} />
                </div>
            </main>
        </div>
    );
}
