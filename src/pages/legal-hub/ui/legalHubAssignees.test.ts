import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assigneesPatch, isTaskAssignee, taskAssignees, taskOwnerLabels } from './legalHubTasks';
import { createLegalHubTask, mineTaskFromApi, patchLegalHubTask } from './legalHubTaskApi';
import { tasksOfMember } from './legalHubTeamTasks';

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('@shared/api', () => ({ apiFetch }));

const ROW = { id: 't1', title: 'SPA', assigneeUserId: 11, assigneeName: 'Анна Юрист', assigneeCode: 'АЮ' };
const ANNA = { id: 11, name: 'Анна Юрист', code: 'АЮ' };
const IVAN = { id: 12, name: 'Иван Младший', code: 'ИМ' };
const API_PEOPLE = [{ userId: 11, name: 'Анна Юрист', code: 'АЮ' }, { userId: 12, name: 'Иван Младший', code: 'ИМ' }];

describe('several responsible people', () => {
    beforeEach(() => {
        apiFetch.mockReset();
        apiFetch.mockResolvedValue({ ok: true, json: async () => ({ ...ROW, assignees: API_PEOPLE }) });
    });

    it('reads the list, and falls back to the single assignee of an older server', () => {
        const many = mineTaskFromApi({ ...ROW, assignees: API_PEOPLE })!;
        expect(taskAssignees(many)).toEqual([ANNA, IVAN]);
        expect(taskOwnerLabels(many).map((person) => person.code)).toEqual(['АЮ', 'ИМ']);
        const single = mineTaskFromApi(ROW)!;
        expect(taskAssignees(single)).toEqual([ANNA]);
        expect(isTaskAssignee(single, 12)).toBe(false);
    });

    it('shows the task to each of them', () => {
        const task = mineTaskFromApi({ ...ROW, assignees: API_PEOPLE })!;
        expect([11, 12, 13].map((id) => tasksOfMember([task], id).length)).toEqual([1, 1, 0]);
    });

    it('sends the whole list together with the main person', async () => {
        await patchLegalHubTask('t1', { assignees: [IVAN, ANNA] });
        expect(JSON.parse(apiFetch.mock.calls[0]![1].body)).toEqual({
            assignees: [API_PEOPLE[1], API_PEOPLE[0]], assigneeUserId: 12, assigneeName: 'Иван Младший', assigneeCode: 'ИМ',
        });
        await patchLegalHubTask('t1', { title: 'x' });
        expect(JSON.parse(apiFetch.mock.calls[1]![1].body)).toEqual({ title: 'x' });
        await createLegalHubTask({
            title: 'SPA', projectId: 'p1', projectLabel: 'Falcon', assignees: [ANNA, IVAN], status: 'todo', priority: 'normal',
            dueOn: '', internalOn: '', instructions: '', approval: false, boardColumn: 'todo',
        });
        expect(JSON.parse(apiFetch.mock.calls[2]![1].body)).toMatchObject({ assignees: API_PEOPLE, assigneeUserId: 11 });
        expect(assigneesPatch([IVAN])).toEqual({ assignees: [IVAN], assigneeId: 12, assigneeName: 'Иван Младший', assigneeCode: 'ИМ' });
    });
});
