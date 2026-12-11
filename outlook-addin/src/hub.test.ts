import { describe, expect, it } from 'vitest';
import type { ClientNode } from './api';
import {
  columnLabel,
  filterProjects,
  hubProjects,
  hubTaskUrl,
  instructionsFromMail,
  isOverdue,
  readHubTask,
  readTeam,
  splitChecks,
  taskTitleFromSubject,
} from './hub';

const matter = (id: string, name: string, extra: Partial<ClientNode['matters'][number]> = {}) => ({
  id, name, code: id.toUpperCase(), closed: false, level: 'edit', favorite: false, documents: 0, ...extra,
});

describe('hub', () => {
  it('cleans reply prefixes from the subject', () => {
    expect(taskTitleFromSubject('RE: Fwd: SPA draft')).toBe('SPA draft');
    expect(taskTitleFromSubject('Ответ: Пересл: Договор')).toBe('Договор');
    expect(taskTitleFromSubject('(без темы)')).toBe('Задача из письма');
  });

  it('builds instructions with sender and a trimmed body', () => {
    const text = instructionsFromMail(
      { subject: 'SPA', fromName: 'Client', fromEmail: 'c@x.uz', received: '' },
      `line one\r\n\n\n\nline two ${'x'.repeat(50)}`,
      30,
    );
    expect(text.startsWith('Из письма: SPA\nОт: Client <c@x.uz>\n\nline one\n\nline two')).toBe(true);
    expect(text.endsWith('…')).toBe(true);
  });

  it('splits checklist lines and drops list markers', () => {
    expect(splitChecks('- Read\n\n2) Comment\n • Send ')).toEqual(['Read', 'Comment', 'Send']);
  });

  it('offers only open matters the user works on, falling back to all', () => {
    const clients: ClientNode[] = [
      { id: 'c1', name: 'Acme', archived: false, favorite: false, matters: [matter('m1', 'Beta', { mine: true }), matter('m2', 'Alpha'), matter('m3', 'Old', { mine: true, closed: true })] },
      { id: 'c2', name: 'Gone', archived: true, favorite: false, matters: [matter('m4', 'Arch', { mine: true })] },
    ];
    expect(hubProjects(clients).map((p) => [p.id, p.label])).toEqual([['m1', 'Beta · Acme']]);
    clients[0]!.matters[0]!.mine = false;
    expect(hubProjects(clients).map((p) => p.id)).toEqual(['m2', 'm1']);
    expect(filterProjects(hubProjects(clients), 'acme zz').length).toBe(0);
    expect(filterProjects(hubProjects(clients), 'M2').map((p) => p.id)).toEqual(['m2']);
  });

  it('collects the team with me first and active guests only', () => {
    const team = readTeam({
      teams: [{
        members: [{ id: 10, name: 'Partner', lead: true }, { id: 11, name: 'Bob Lee' }],
        temps: [{ userId: 30, name: 'Guest', active: true }, { userId: 31, name: 'Old', active: false }],
      }],
    }, { id: 11, name: 'Bob Lee' });
    expect(team.map((p) => [p.id, p.code])).toEqual([[11, 'BL'], [30, 'GU'], [10, 'PA']]);
    expect(team.find((p) => p.id === 10)?.lead).toBe(true);
    expect(readTeam({}, { id: 5, name: 'Me' }).map((p) => p.id)).toEqual([5]);
  });

  it('reads task cards and labels their column', () => {
    const task = readHubTask({ id: 't1', title: ' SPA ', status: 'wait', dueOn: '2026-01-01', commentCount: '2', sameMessage: true })!;
    expect(task.title).toBe('SPA');
    expect(columnLabel(task)).toBe('Ожидание клиента');
    expect(task.sameMessage).toBe(true);
    expect(isOverdue(task, '2026-01-02')).toBe(true);
    expect(isOverdue({ ...task, boardColumn: 'done' }, '2026-01-02')).toBe(false);
    expect(readHubTask({ id: 't2' })).toBeNull();
  });

  it('links a task into the Hub board', () => {
    expect(hubTaskUrl('https://hub.example/', 'a b')).toBe('https://hub.example/legal-hub?view=myTasks&task=a%20b');
  });
});
