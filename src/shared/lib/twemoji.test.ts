// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { twemojiHtml } from './twemoji';

describe('twemoji fallback', () => {
    it('показывает обычный эмодзи, если картинка не загрузилась', () => {
        const box = document.createElement('div');
        box.innerHTML = `${twemojiHtml('👍')}<img alt="x" src="/avatar.png">`;
        document.body.appendChild(box);
        const [emoji, avatar] = Array.from(box.querySelectorAll('img'));
        expect(emoji!.getAttribute('src')).toMatch(/twemoji\/svg\/1f44d\.svg$/);
        emoji!.dispatchEvent(new Event('error'));
        avatar!.dispatchEvent(new Event('error'));
        expect(box.querySelectorAll('img')).toHaveLength(1);
        expect(box.textContent).toBe('👍');
        box.remove();
    });
});
