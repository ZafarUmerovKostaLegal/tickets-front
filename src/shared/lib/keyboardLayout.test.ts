import { describe, expect, it } from 'vitest';
import { layoutDirection, matchesSearch, searchVariants, swapFieldLayout, swapKeyboardLayout } from './keyboardLayout';

describe('keyboardLayout', () => {
    it('retypes English-layout text in Russian', () => {
        expect(swapKeyboardLayout('ghfdrf ljujdjhf')).toBe('правка договора');
        expect(swapKeyboardLayout('Ghbdtn? rfr ltkf&')).toBe('Привет, как дела?');
        expect(swapKeyboardLayout('{jhjij/ `krf')).toBe('Хорошо. ёлка');
    });

    it('goes back the other way and round-trips', () => {
        expect(layoutDirection('руддщ')).toBe('ru-en');
        expect(swapKeyboardLayout('руддщ цщкдв')).toBe('hello world');
        const typed = 'Lj,fdmnt gjlgbcm "Bdfyjdf" ghjtrn #2';
        expect(swapKeyboardLayout(swapKeyboardLayout(typed))).toBe(typed);
    });

    it('keeps digits, spaces and line breaks', () => {
        expect(swapKeyboardLayout('ntcn 123\nrjytw')).toBe('тест 123\nконец');
    });

    it('converts only the selection when there is one', () => {
        expect(swapFieldLayout('Договор: ghfdrf', 9, 15)).toEqual({ value: 'Договор: правка', start: 9, end: 15 });
        expect(swapFieldLayout('ghfdrf', 3, 3)).toEqual({ value: 'правка', start: 6, end: 6 });
    });
});

describe('search in either layout', () => {
    const find = (text: string, query: string) => matchesSearch(text, searchVariants(query));

    it('finds Cyrillic typed with the English layout, and Latin typed with the Russian one', () => {
        expect(find('Договор аренды склада', 'ljujdjh')).toBe(true);
        expect(find('Share purchase agreement', 'ырфку')).toBe(true);
        expect(find('Kosta Legal', 'ЛЩЫЕФ')).toBe(true);
        expect(find('Фёдоров Иван', 'федоров')).toBe(true);
        expect(find('Фёдоров Иван', 'a`ljhjd')).toBe(true);
    });

    it('still finds the words as typed and rejects what is not there', () => {
        expect(find('SPA review', 'review')).toBe(true);
        expect(find('Договор', 'договор')).toBe(true);
        expect(find('SPA review', 'memo')).toBe(false);
        expect(find('anything', '   ')).toBe(true);
    });
});
