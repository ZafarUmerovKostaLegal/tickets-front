// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let tauriMobile = false;
vi.mock('@shared/config/tauriPlatform', () => ({ isTauriMobileBuild: () => tauriMobile }));

class FakeViewport extends EventTarget {
    offsetTop = 0;
    height = 700;
}

const root = () => document.documentElement;
const top = () => root().style.getPropertyValue('--app-safe-top-js');
const bottom = () => root().style.getPropertyValue('--app-safe-bottom-js');

async function init() {
    vi.resetModules();
    const mod = await import('./safeAreaInsets');
    mod.initSafeAreaInsets();
}

describe('initSafeAreaInsets', () => {
    let vv: FakeViewport;

    beforeEach(() => {
        tauriMobile = false;
        root().removeAttribute('style');
        vv = new FakeViewport();
        Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
        Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true });
        window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    });

    afterEach(() => {
        root().removeAttribute('style');
    });

    it('does not turn Safari scroll bounce into a growing top/bottom inset', async () => {
        await init();
        for (const offset of [120, 300, 550]) {
            vv.offsetTop = offset;
            vv.height = 700 - offset - 80;
            vv.dispatchEvent(new Event('scroll'));
            vv.dispatchEvent(new Event('resize'));
            window.dispatchEvent(new Event('resize'));
        }
        expect(top()).toBe('');
        expect(bottom()).toBe('');
    });

    it('keeps the insets sent by the Android app and does not ratchet them up', async () => {
        tauriMobile = true;
        await init();
        root().style.setProperty('--app-safe-top-js', '24px');
        root().style.setProperty('--app-safe-bottom-js', '16px');
        window.dispatchEvent(new Event('app-safe-area-insets'));
        expect(top()).toBe('24px');
        expect(bottom()).toBe('16px');

        vv.offsetTop = 0;
        vv.height = 700;
        window.dispatchEvent(new Event('resize'));
        window.dispatchEvent(new Event('resize'));
        expect(top()).toBe('24px');
        expect(bottom()).toBe('16px');
    });
});
