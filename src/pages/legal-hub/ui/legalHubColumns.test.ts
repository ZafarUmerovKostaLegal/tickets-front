import { describe, expect, it } from 'vitest';
import { mergeColumnOrder } from './LegalHubMyTasks';

describe('mergeColumnOrder', () => {
    it('ставит новую колонку «На паузе» после соседа, а не в конец', () => {
        const saved = ['todo', 'progress', 'waitClient', 'waitGov', 'associate', 'partner', 'changes', 'done', 'court'];
        expect(mergeColumnOrder(saved, ['court'])).toEqual([
            'todo', 'progress', 'waitClient', 'waitGov', 'hold', 'associate', 'partner', 'changes', 'done', 'completed', 'court',
        ]);
    });

    it('сохраняет пользовательский порядок и убирает лишнее', () => {
        expect(mergeColumnOrder(['done', 'waitGov', 'done', 'ghost'], [])).toEqual([
            'done', 'completed', 'waitGov', 'hold', 'associate', 'partner', 'changes', 'todo', 'progress', 'waitClient',
        ]);
    });
});
