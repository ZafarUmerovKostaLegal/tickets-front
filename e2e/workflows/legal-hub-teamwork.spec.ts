import type { Page, Route } from '@playwright/test';
import { test, expect } from '../fixtures/test';

const ME = 4;
const NOW = '2026-11-18T09:00:00Z';

type Task = Record<string, unknown> & { id: string; status: string; boardColumn: string; assigneeUserId: number; reviewerUserId: number | null };

function makeHub() {
    const tasks: Task[] = [
        { id: 't1', title: 'SPA review', projectId: 'p1', projectLabel: 'Project Falcon', status: 'todo', boardColumn: 'todo', assigneeUserId: ME, reviewerUserId: null, dueOn: '2026-11-25' },
        { id: 't2', title: 'Board minutes', projectId: 'p1', projectLabel: 'Project Falcon', status: 'progress', boardColumn: 'progress', assigneeUserId: ME, reviewerUserId: null, dueOn: '2026-11-10' },
        { id: 't3', title: 'Lease memo', projectId: 'p2', projectLabel: 'Warehouse lease', status: 'progress', boardColumn: 'progress', assigneeUserId: ME, reviewerUserId: null, dueOn: '2026-11-30' },
    ];
    const actions: Array<{ id: string; body: unknown }> = [];
    const patches: Array<{ id: string; body: Record<string, unknown> }> = [];
    const history: Record<string, Array<{ id: string; kind: string; actor: string; text: string; createdAt: string }>> = {};

    const allowed = (task: Task) => {
        if (task.boardColumn === 'completed')
            return [];
        if (task.boardColumn === 'done')
            return ['complete'];
        if (task.status === 'associate')
            return ['approve', 'return', 'reassign'];
        return [...(task.status === 'todo' ? ['take'] : []), 'submit', 'reassign'];
    };
    const detail = (task: Task) => ({
        ...task, priority: 'normal', createdAt: NOW, updatedAt: NOW, comments: [], files: [], checks: [],
        history: history[task.id] ?? [], actions: allowed(task),
    });

    const handle = async (route: Route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname.replace('/api/v1/legal-hub', '');
        const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        if (path === '/teams') {
            return json({ userId: ME, mates: [ME, 11, 12], teams: [{
                id: 'team-a', name: 'Team A', partnerId: ME, memberIds: [11, 12], viaTemp: false, canManage: true,
                members: [{ id: ME, name: 'Пётр Партнёров', lead: true }, { id: 11, name: 'Анна Юрист' }, { id: 12, name: 'Иван Младший' }],
                temps: [{ id: 'g1', userId: 30, name: 'Гость Временный', email: 'guest@kostalegal.com', expiresOn: '2026-12-01', grantedBy: 'Пётр', active: true }],
            }] });
        }
        if (path === '/stats') {
            return json({
                totals: { open: 3, overdue: 1, dueWeek: 1, review: 0, changes: 0, done30: 2, returned30: 1 },
                people: [{ userId: ME, open: 3, overdue: 1, done30: 2, review: 0, byStage: { todo: 1, progress: 2 } }],
                projects: [
                    { id: 'p1', name: 'Project Falcon', total: 4, done: 2, progress: 50, stage: 'progress', stages: { todo: 1, progress: 1, wait: 0, review: 0, changes: 0, done: 2 }, overdue: 1, nextDue: '2026-11-25', people: [ME], updatedAt: NOW },
                    { id: 'p2', name: 'Warehouse lease', total: 1, done: 0, progress: 0, stage: 'review', stages: { todo: 0, progress: 0, wait: 0, review: 1, changes: 0, done: 0 }, overdue: 0, nextDue: null, people: [ME], updatedAt: NOW },
                ],
            });
        }
        const remind = /^\/tasks\/([^/]+)\/remind$/.exec(path);
        if (remind && request.method() === 'POST') {
            const task = tasks.find((row) => row.id === remind[1])!;
            actions.push({ id: task.id, body: { remind: true } });
            if (actions.filter((row) => row.id === task.id).length > 1)
                return json({ detail: 'Напоминание уже отправлено. Повторить можно через 10 мин.' }, 429);
            (history[task.id] ??= []).push({ id: `r${actions.length}`, kind: 'reminded', actor: 'Пётр Партнёров', text: 'Отправил(а) напоминание ответственному', createdAt: NOW });
            return json({ ...detail(task), reminder: { to: task.status === 'associate' ? 'reviewer' : 'assignee', count: 1 } });
        }
        const action = /^\/tasks\/([^/]+)\/action$/.exec(path);
        if (action && request.method() === 'POST') {
            const task = tasks.find((row) => row.id === action[1])!;
            const body = request.postDataJSON() as { action: string; userId?: number; comment?: string };
            actions.push({ id: task.id, body });
            if (body.action === 'approve' && task.id === 't3')
                return json({ detail: 'Это действие сейчас недоступно для задачи' }, 409);
            if (body.action === 'approve')
                Object.assign(task, { boardColumn: 'done', approval: true });
            if (body.action === 'complete')
                Object.assign(task, { boardColumn: 'completed' });
            const kind = { take: 'taken', submit: 'submitted', approve: 'approved', complete: 'completed', return: 'returned', reassign: 'reassigned' }[body.action] ?? body.action;
            (history[task.id] ??= []).push({ id: `h${actions.length}`, kind, actor: 'Пётр Партнёров', text: '', createdAt: NOW });
            if (body.action === 'take')
                Object.assign(task, { status: 'progress', boardColumn: 'progress' });
            if (body.action === 'submit')
                Object.assign(task, { status: 'associate', boardColumn: 'associate', reviewerUserId: task.reviewerUserId ?? body.userId ?? null });
            return json(detail(task));
        }
        const one = /^\/tasks\/([^/]+)$/.exec(path);
        if (one && request.method() === 'PATCH') {
            const task = tasks.find((row) => row.id === one[1])!;
            const body = request.postDataJSON() as Record<string, unknown>;
            patches.push({ id: task.id, body });
            Object.assign(task, body);
            if (Array.isArray(body.reviewers))
                task.reviewers = (body.reviewers as number[]).map((userId) => ({ userId, approved: false }));
            (history[task.id] ??= []).push({ id: `p${patches.length}`, kind: 'edited', actor: 'Пётр Партнёров', text: Object.keys(body).join(', '), createdAt: NOW });
            return json(detail(task));
        }
        if (one)
            return json(detail(tasks.find((row) => row.id === one[1])!));
        if (path === '/tasks')
            return json({ items: tasks.map((task) => ({ ...task, priority: 'normal', createdAt: NOW, updatedAt: NOW })) });
        if (path === '/daily') {
            return json({ date: url.searchParams.get('date'), people: [
                { userId: ME, name: 'Пётр Партнёров', events: [] },
                { userId: 11, name: 'Анна Юрист', events: [
                    { id: 'e1', kind: 'taken', text: '', at: '2026-11-18T05:10:00Z', taskId: 't1', taskTitle: 'SPA review', projectLabel: 'Project Falcon' },
                    { id: 'e2', kind: 'comment', text: 'Отправила клиенту комментарии по разделу 4', at: '2026-11-18T09:40:00Z', taskId: 't1', taskTitle: 'SPA review', projectLabel: 'Project Falcon' },
                ] },
                { userId: 12, name: 'Иван Младший', events: [] },
            ] });
        }
        if (path === '/summary')
            return json({ mine: tasks.length, review: 0, team: tasks.length });
        if (path.startsWith('/board'))
            return json({});
        return json({ items: [] });
    };
    return { handle, actions, tasks, patches };
}

async function openHub(page: Page, path = '/legal-hub', prepare?: (hub: ReturnType<typeof makeHub>) => void) {
    const hub = makeHub();
    prepare?.(hub);
    await page.route('**/api/v1/legal-hub/**', hub.handle);
    await page.goto(path);
    return hub;
}

test.describe('@e2e Legal Hub: командная работа', () => {
    test.beforeEach(async ({ page }) => {
        test.setTimeout(150_000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.clock.setFixedTime(new Date('2026-11-18T12:00:00'));
        await page.addInitScript(() => {
            try {
                localStorage.setItem('lh-board-view', 'list');
            }
            catch {
            }
        });
    });

    test('список задач разбит по проектам, в карточке — рабочий цикл', async ({ page, loginAs }) => {
        await loginAs('partner');
        const hub = await openHub(page);
        await page.getByRole('button', { name: 'Список', exact: true }).click();

        const falcon = page.getByRole('rowgroup', { name: 'Project Falcon' });
        await expect(falcon).toBeVisible({ timeout: 30_000 });
        await expect(falcon.locator('.lh-mt__row')).toHaveCount(2);
        await expect(page.getByRole('rowgroup', { name: 'Warehouse lease' }).locator('.lh-mt__row')).toHaveCount(1);

        await falcon.getByText('SPA review').click();
        await page.locator('.lh-act').screenshot({ path: 'test-results/lh-act-take.png' });
        await page.getByRole('button', { name: 'Взять в работу' }).click();
        await expect(page.getByRole('button', { name: 'Взять в работу' })).toHaveCount(0);

        await page.locator('.lh-act__main').getByRole('button', { name: 'На проверку' }).click();
        await page.locator('.lh-act__pick').click();
        await page.getByRole('option', { name: 'Анна Юрист' }).click();
        await page.locator('.lh-act__form').getByRole('button', { name: 'Отправить', exact: true }).click();
        await expect(page.locator('.lh-act__main').getByRole('button', { name: 'Утвердить', exact: true })).toBeVisible();
        await page.locator('.lh-act').screenshot({ path: 'test-results/lh-act-review.png' });
        expect(hub.actions.map((row) => row.body)).toEqual([
            { action: 'take' },
            { action: 'submit', userId: 11 },
        ]);
    });

    test('задачу можно отредактировать: название, приоритет, инструкции, важность', async ({ page, loginAs }) => {
        test.setTimeout(150_000);
        await loginAs('partner');
        const hub = await openHub(page);
        await page.getByRole('button', { name: 'Список', exact: true }).click();
        const falcon = page.getByRole('rowgroup', { name: 'Project Falcon' });
        await falcon.getByText('SPA review').click({ timeout: 30_000 });
        const drawer = page.getByRole('dialog');

        await drawer.getByRole('button', { name: 'Изменить название' }).click();
        const titleBox = drawer.getByRole('textbox', { name: 'Изменить название' });
        await titleBox.fill('Share purchase agreement — review');
        await titleBox.press('Enter');
        await expect(drawer.getByRole('heading', { name: 'Share purchase agreement — review' })).toBeVisible();

        await drawer.getByRole('button', { name: 'Изменить название' }).click();
        await drawer.getByRole('textbox', { name: 'Изменить название' }).fill('Черновик');
        await drawer.getByRole('textbox', { name: 'Изменить название' }).press('Escape');
        await expect(drawer).toBeVisible();
        await expect(drawer.getByRole('heading', { name: 'Share purchase agreement — review' })).toBeVisible();

        await drawer.getByRole('button', { name: 'Средний' }).click();
        await page.getByRole('option', { name: 'Высокий' }).click();
        await drawer.getByRole('textbox', { name: /Инструкции/ }).fill('Проверить гарантии продавца');
        await drawer.getByRole('button', { name: 'Важно' }).click();

        await expect.poll(() => hub.patches.map((row) => row.body)).toEqual([
            { title: 'Share purchase agreement — review' },
            { priority: 'high' },
            { instructions: 'Проверить гарантии продавца' },
            { important: true },
        ]);
        await drawer.getByRole('tab', { name: 'История' }).click();
        await expect(drawer.getByText('Задача изменена').first()).toBeVisible();
        await page.screenshot({ path: `${process.env.FM_SHOTS_DIR ?? 'test-results'}/lh-task-edit.png` });
        await page.keyboard.press('Escape');
        await expect(falcon.getByText('Share purchase agreement — review')).toBeVisible();
    });

    test('в карточке один главный шаг, остальные действия в одну строку и с пояснением', async ({ page, loginAs }) => {
        await loginAs('partner');
        const hub = await openHub(page);
        await page.route('**/api/v1/legal-hub/tasks/t1', (route) => route.fulfill({ json: {
            ...hub.tasks[0], priority: 'normal', createdAt: NOW, updatedAt: NOW, comments: [], files: [], checks: [], history: [],
            actions: ['take', 'submit', 'approve', 'reassign'],
        } }));
        await page.getByText('SPA review').first().click();
        const block = page.locator('.lh-act');
        await expect(block.locator('.lh-act__btn--primary')).toHaveText('Взять в работу', { timeout: 30_000 });
        const others = block.locator('.lh-act__more button');
        await expect(others).toHaveText(['На проверку', 'Утвердить сразу', 'Сменить исполнителя']);
        const tops = await others.evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
        expect(new Set(tops).size).toBe(1);
        await block.screenshot({ path: 'test-results/lh-act-four.png' });

        await others.nth(1).click();
        await expect(block.getByRole('group')).toContainText('без отправки на проверку');
        await block.getByRole('button', { name: 'Отмена' }).click();
        await others.nth(2).click();
        await expect(block.getByRole('group')).toContainText('Задачей займётся другой сотрудник');
        await block.screenshot({ path: 'test-results/lh-act-reassign-one.png' });
        await block.getByRole('button', { name: 'Отмена' }).click();
        expect(hub.actions).toEqual([]);

        await page.setViewportSize({ width: 390, height: 844 });
        await block.screenshot({ path: 'test-results/lh-act-mobile.png' });
    });

    test('у задачи может быть несколько ответственных', async ({ page, loginAs }) => {
        await page.addInitScript(() => {
            try {
                localStorage.setItem('lh-board-view', 'board');
            }
            catch {
            }
        });
        await loginAs('partner');
        await page.route('**/api/v1/time-tracking/projects?**', (route) => route.fulfill({ json: [{ id: 'p1', name: 'Project Falcon', client_id: 'c1', partner_auth_user_ids: [ME], participant_auth_user_ids: [11] }] }));
        const hub = await openHub(page);
        const card = page.locator('.lh-my__card', { hasText: 'SPA review' });
        await card.click({ timeout: 60_000 });
        const drawer = page.getByRole('dialog');
        const owners = drawer.getByRole('group', { name: /^Ответственн/ });
        await expect(drawer.getByRole('button', { name: 'Убрать из ответственных' })).toHaveCount(0);

        for (const name of ['Анна Юрист', 'Иван Младший']) {
            await owners.getByRole('button', { name: '+ Добавить ответственного' }).click();
            await page.getByRole('option', { name }).click();
            await expect(owners).toContainText(name);
        }
        await expect(drawer.getByText('Ответственные', { exact: true })).toBeVisible();
        await expect.poll(() => hub.patches.map((row) => (row.body.assignees as { userId: number }[]).map((person) => person.userId)))
            .toEqual([[ME, 11], [ME, 11, 12]]);
        await owners.scrollIntoViewIfNeeded();
        await page.screenshot({ path: 'test-results/lh-owners-drawer.png' });

        await drawer.getByRole('button', { name: 'Сменить исполнителя' }).click();
        await page.locator('.lh-act').screenshot({ path: 'test-results/lh-act-reassign.png' });
        await expect(drawer.getByText(/остальные ответственные останутся/)).toBeVisible();
        await drawer.getByRole('button', { name: 'Отмена' }).click();

        await owners.getByRole('button', { name: 'Убрать из ответственных: Анна Юрист' }).click();
        await expect(owners).not.toContainText('Анна Юрист');
        await expect.poll(() => hub.patches.at(-1)?.body).toMatchObject({ assigneeUserId: ME, assignees: [{ userId: ME }, { userId: 12 }] });
        await page.keyboard.press('Escape');
        await expect(card.locator('.lh-tasks__avatar')).toHaveCount(2);
        await expect(drawer).toBeHidden();
        await page.screenshot({ path: 'test-results/lh-owners-board.png' });
        await page.getByRole('button', { name: 'Список', exact: true }).click();
        await expect(page.locator('.lh-mt__row', { hasText: 'SPA review' }).locator('.lh-mt__owner')).toContainText(', Иван Младший');
        await page.screenshot({ path: 'test-results/lh-owners-list.png' });

        let sent: Record<string, unknown> = {};
        await page.route('**/api/v1/legal-hub/tasks', async (route) => {
            if (route.request().method() !== 'POST')
                return route.fallback();
            sent = route.request().postDataJSON() as Record<string, unknown>;
            return route.fulfill({ status: 201, json: { ...sent, id: 't9', reviewerUserId: null, createdAt: NOW, updatedAt: NOW } });
        });
        await page.getByRole('button', { name: /Новая задача/ }).first().click();
        const dialog = page.getByRole('dialog', { name: 'Новая задача' });
        await dialog.getByPlaceholder(/./).first().fill('Due diligence memo');
        await dialog.getByRole('button', { name: '+ Добавить ответственного' }).click();
        await page.getByRole('option', { name: 'Анна Юрист' }).click();
        await page.screenshot({ path: 'test-results/lh-owners-create.png' });
        await dialog.getByRole('button', { name: 'Создать задачу' }).click();
        await expect(dialog).toBeHidden();
        expect((sent.assignees as { userId: number }[]).map((person) => person.userId)).toHaveLength(2);
    });

    test('карточку можно перетащить в «Утверждено» — это «Утвердить»', async ({ page, loginAs }) => {
        await page.addInitScript(() => {
            try {
                localStorage.setItem('lh-board-view', 'board');
            }
            catch {
            }
        });
        await loginAs('partner');
        const hub = await openHub(page);
        const done = page.locator('.lh-my__col[data-col="done"]');
        const card = (title: string) => page.locator('.lh-my__card', { hasText: title });
        await expect(card('Board minutes')).toBeVisible({ timeout: 30_000 });
        await expect(done).toBeVisible();
        if (await done.evaluate((el) => el.classList.contains('is-folded')))
            await done.locator('.lh-my__fold-spine').click();
        await expect(done).not.toHaveClass(/is-folded/);

        await card('Board minutes').dragTo(done);
        await expect(done.locator('.lh-my__card', { hasText: 'Board minutes' })).toBeVisible();
        await expect(page.getByText('Работа принята — задача в «Утверждено»')).toBeVisible();
        expect(hub.actions).toEqual([{ id: 't2', body: { action: 'approve' } }]);
        await expect(done.locator('.lh-my__card', { hasText: 'Board minutes' })).toHaveAttribute('draggable', 'false');

        await card('Lease memo').dragTo(done);
        await expect(page.getByText(/Не удалось утвердить задачу/)).toBeVisible();
        await expect(page.locator('.lh-my__col[data-col="progress"]').locator('.lh-my__card', { hasText: 'Lease memo' })).toBeVisible();
        await expect(done.locator('.lh-my__card', { hasText: 'Lease memo' })).toHaveCount(0);
    });

    test('доску можно листать мышью, даже если она открылась во время загрузки', async ({ page, loginAs }) => {
        await page.setViewportSize({ width: 1000, height: 800 });
        await page.addInitScript(() => {
            try {
                localStorage.setItem('lh-board-view', 'board');
            }
            catch {
            }
        });
        await loginAs('partner');
        const hub = makeHub();
        await page.route('**/api/v1/legal-hub/**', async (route) => {
            if (new URL(route.request().url()).pathname.endsWith('/tasks'))
                await new Promise((resolve) => setTimeout(resolve, 1500));
            return hub.handle(route);
        });
        await page.goto('/legal-hub');
        const board = page.locator('.lh-my__board');
        await expect(page.locator('.lh-my__card', { hasText: 'Board minutes' })).toBeVisible({ timeout: 30_000 });
        expect(await board.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

        const scroll = () => board.evaluate((el) => el.scrollLeft);
        const drag = async (x: number, y: number, dx: number) => {
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + dx / 2, y, { steps: 4 });
            await page.mouse.move(x + dx, y, { steps: 4 });
            await page.mouse.up();
        };
        const box = (await board.boundingBox())!;
        await drag(box.x + box.width - 150, box.y + box.height - 60, -300);
        const first = await scroll();
        expect(first).toBeGreaterThan(200);
        await expect(board).not.toHaveClass(/is-panning/);

        const titles = await page.locator('.lh-my__col:not(.is-folded) .lh-my__col-title').all();
        const boxes = await Promise.all(titles.map((title) => title.boundingBox()));
        const head = boxes.find((item) => item && item.x > box.x + 20 && item.x + item.width < box.x + box.width - 220)!;
        await drag(head.x + head.width / 2, head.y + head.height / 2, 200);
        expect(await scroll()).toBeLessThan(first - 100);
    });

    test('колокольчик напоминает тому, кого ждёт задача', async ({ page, loginAs }) => {
        await page.addInitScript(() => {
            try {
                localStorage.setItem('lh-board-view', 'board');
            }
            catch {
            }
        });
        await loginAs('partner');
        const hub = await openHub(page, '/legal-hub', (fresh) => Object.assign(fresh.tasks[0]!, {
            title: 'Сделать KL (ticket) system issues list (чтоб трэкать что resolved, а что pending)',
            status: 'associate',
            boardColumn: 'associate',
            reviewerUserId: 11,
            dueOn: '2026-12-09',
            commentCount: 2,
            fileCount: 1,
            checkTotal: 18,
            checkDone: 9,
        }));
        const card = page.locator('.lh-my__card', { hasText: 'system issues list' });
        await expect(card).toBeVisible({ timeout: 30_000 });
        // Own tasks wait for nobody else: no bell there.
        await expect(page.locator('.lh-my__card', { hasText: 'Board minutes' }).locator('.lh-bell')).toHaveCount(0);

        const pill = card.locator('.lh-my__duepill');
        expect(await pill.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await card.getByRole('button', { name: /Напомнить проверяющему/ }).click();
        await expect(card.getByRole('status')).toHaveText('Напоминание отправлено проверяющему');
        await expect(card.locator('.lh-bell')).toHaveClass(/is-sent/);
        expect(hub.actions).toEqual([{ id: 't1', body: { remind: true } }]);
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await card.screenshot({ path: 'test-results/lh-remind-card.png' });

        await card.getByRole('button', { name: /Напомнить проверяющему/ }).click();
        await expect(page.getByText('Напоминание уже отправлено. Повторить можно через 10 мин.')).toBeVisible();

        await card.click();
        const drawer = page.getByRole('dialog');
        await expect(drawer.getByRole('button', { name: /Напомнить проверяющему/ })).toBeVisible();
        await drawer.locator('.lh-drawer__badges').screenshot({ path: 'test-results/lh-remind-drawer.png' });
    });

    test('у задачи может быть несколько проверяющих', async ({ page, loginAs }) => {
        await loginAs('partner');
        await page.route('**/api/v1/time-tracking/projects?**', (route) => route.fulfill({ json: [{ id: 'p1', name: 'Project Falcon', client_id: 'c1', partner_auth_user_ids: [ME], participant_auth_user_ids: [11] }] }));
        const hub = await openHub(page, '/legal-hub', (fresh) => Object.assign(fresh.tasks[0]!, {
            reviewerUserId: 11,
            reviewers: [{ userId: 11, approved: true }, { userId: 12, approved: false }],
        }));
        await page.getByRole('button', { name: 'Список', exact: true }).click();
        await page.getByText('SPA review').first().click({ timeout: 30_000 });
        const drawer = page.getByRole('dialog');
        const checkers = drawer.getByRole('group', { name: 'Проверяющие' });
        await expect(checkers).toContainText('Анна Юрист');
        await expect(checkers).toContainText('Иван Младший');
        await expect(checkers.getByLabel('Принял(а) работу')).toHaveCount(1);
        await checkers.scrollIntoViewIfNeeded();
        await page.screenshot({ path: 'test-results/lh-reviewers-drawer.png' });

        await checkers.getByRole('button', { name: 'Убрать из проверяющих: Анна Юрист' }).click();
        await expect.poll(() => hub.patches.at(-1)?.body).toMatchObject({ reviewers: [12], reviewerUserId: 12 });
        const single = drawer.getByRole('group', { name: 'Проверяющий' });
        await single.getByRole('button', { name: '+ Добавить проверяющего' }).click();
        await page.getByRole('option', { name: /Анна Юрист/ }).click();
        await expect.poll(() => hub.patches.at(-1)?.body).toMatchObject({ reviewers: [12, 11], reviewerUserId: 12 });
        await expect(checkers.getByLabel('Принял(а) работу')).toHaveCount(0);
    });

    test('после «Утверждено» задачу можно перевести в «Завершено»', async ({ page, loginAs }) => {
        await page.addInitScript(() => {
            try {
                localStorage.setItem('lh-board-view', 'board');
            }
            catch {
            }
        });
        await loginAs('partner');
        const hub = await openHub(page, '/legal-hub', (fresh) => Object.assign(fresh.tasks[1]!, { boardColumn: 'done', approval: true }));
        const card = page.locator('.lh-my__card', { hasText: 'Board minutes' });
        await expect(page.locator('.lh-my__col[data-col="completed"]')).toBeAttached({ timeout: 30_000 });
        const order = await page.locator('.lh-my__col[data-col]').evaluateAll((cols) => cols.map((col) => col.getAttribute('data-col')));
        expect(order.slice(order.indexOf('done'), order.indexOf('done') + 2)).toEqual(['done', 'completed']);

        const menuOf = async (title: string) => {
            await page.locator('.lh-my__card', { hasText: title }).click({ button: 'right' });
            return page.getByRole('menu');
        };
        let menu = await menuOf('SPA review');
        await expect(menu.getByRole('menuitem', { name: 'Завершено' })).toHaveCount(0);
        await page.keyboard.press('Escape');
        await page.mouse.click(5, 5);

        await page.locator('.lh-my__col[data-col="done"] .lh-my__fold-spine').click().catch(() => {});
        menu = await menuOf('Board minutes');
        await expect(menu.locator('.lh-card-menu__move')).toHaveText(['Завершено']);
        await menu.getByRole('menuitem', { name: 'Завершено' }).click();
        await expect(page.getByText('Задача завершена — результат направлен клиенту')).toBeVisible();
        expect(hub.actions).toEqual([{ id: 't2', body: { action: 'complete' } }]);
        expect(hub.patches).toEqual([]);

        await page.locator('.lh-my__col[data-col="completed"] .lh-my__fold-spine').click().catch(() => {});
        await card.click();
        const drawer = page.getByRole('dialog');
        await expect(drawer.locator('.lh-drawer__status')).toHaveText('Завершено');
        await expect(drawer.locator('.lh-drawer__steps li.is-on')).toHaveText('Завершено');
        await page.keyboard.press('Escape');

        const search = page.getByRole('searchbox').or(page.getByPlaceholder('Задачи, проекты, люди…')).first();
        await search.fill('ыфз');
        await expect(page.locator('.lh-my__card', { hasText: 'SPA review' })).toBeVisible();
        await expect(page.locator('.lh-my__card', { hasText: 'Lease memo' })).toHaveCount(0);
    });

    test('«Вся команда → Детали» показывает реальные задачи команды', async ({ page, loginAs }) => {
        await loginAs('partner');
        await openHub(page, '/legal-hub?view=allTeam');
        await page.getByRole('button', { name: 'Детали', exact: true }).click({ timeout: 30_000 });
        const table = page.locator('.lh-tasks');
        await expect(table.locator('tbody tr:not(.lh-tasks__group)')).toHaveCount(3);
        await expect(table.locator('.lh-tasks__group')).toHaveCount(2);
        await expect(table).toContainText('Project Falcon');
        await expect(table).toContainText('Lease memo');
        await table.locator('.lh-tasks__filter').first().getByRole('button').first().click();
        await page.getByRole('option', { name: 'Warehouse lease · 1' }).click();
        await expect(table.locator('tbody tr:not(.lh-tasks__group)')).toHaveCount(1);
        await table.getByRole('button', { name: 'Сбросить' }).click();

        await table.locator('.lh-tasks__filter').filter({ hasText: 'Статус' }).getByRole('button').first().click();
        for (const name of ['К выполнению · 1', 'В работе · 2', 'Ожидание клиента', 'Ожидание госорганов', 'На паузе', 'Утверждено', 'Завершено'])
            await expect(page.getByRole('option', { name, exact: true })).toBeVisible();
        if (process.env.FM_SHOTS_DIR !== 'none')
            await page.screenshot({ path: 'test-results/legal-hub-team-status.png' });
        await page.getByRole('option', { name: 'В работе · 2', exact: true }).click();
        await expect(table.locator('tbody tr:not(.lh-tasks__group)')).toHaveCount(2);
        await expect(table.locator('.lh-tasks__pill--progress').first()).toHaveText('В работе');

        await table.locator('.lh-tasks__filter').filter({ hasText: 'Проверяющий' }).getByRole('button').first().click();
        await expect(page.getByRole('option', { name: 'Анна Юрист', exact: true })).toBeVisible();
        await expect(page.getByRole('option', { name: 'Иван Младший', exact: true })).toBeVisible();
        await page.keyboard.press('Escape');
        await page.screenshot({ path: 'test-results/legal-hub-team-details.png', fullPage: true });
    });

    for (const width of [1440, 390]) {
        test(`дневная статистика команды (${width}px)`, async ({ page, loginAs }) => {
            await page.setViewportSize({ width, height: 900 });
            await loginAs('partner');
            await page.route('**/api/v1/time-tracking/teams/mine/daily**', (route) => route.fulfill({ json: { people: [
                { authUserId: 11, entries: [
                    { id: 'te1', hours: 2.5, projectName: 'Project Falcon', clientName: 'Acme LLC', taskName: 'Drafting', description: 'Подготовка SPA, раздел 4 — гарантии и заверения' },
                    { id: 'te2', hours: 0.75, projectName: 'Warehouse lease', clientName: 'Beta', taskName: 'Calls', description: 'Звонок с арендодателем' },
                ] },
                { authUserId: ME, entries: [{ id: 'te3', hours: 1, projectName: 'Project Falcon', clientName: 'Acme LLC', taskName: 'Review', description: 'Проверка SPA' }] },
            ] } }));
            await openHub(page, '/legal-hub?view=daily');
            const team = page.getByRole('region', { name: 'Команда' });
            await expect(team).toBeVisible({ timeout: 30_000 });
            await expect(team.locator('.lh-daily__row-name').first()).toHaveText('Анна Юрист');
            const anna = team.getByRole('listitem').filter({ hasText: 'Анна Юрист' });
            await expect(anna).toContainText('3.25');
            await expect(team.getByRole('listitem').filter({ hasText: 'Иван Младший' })).toContainText('Нет активности');
            const kpis = page.locator('.lh-daily__kpi');
            await expect(kpis.nth(0)).toContainText('2 / 3');
            await expect(kpis.nth(1)).toContainText('4.25');
            await expect(kpis.nth(2)).toContainText('2');
            await expect(kpis.nth(3)).toContainText('Acme LLC · Project Falcon');
            await expect(page.locator('.lh-daily__wday')).toHaveCount(7);

            await anna.getByRole('button').first().click();
            await expect(anna).toContainText('Принята в работу');
            await expect(anna).toContainText('Отправила клиенту комментарии по разделу 4');

            await page.getByRole('region', { name: 'Проекты дня' }).getByRole('button', { name: /Warehouse lease/ }).click();
            await expect(team.locator('.lh-daily__rows > li')).toHaveCount(1);
            await expect(team).toContainText('Проект: Beta · Warehouse lease');
            await team.getByRole('button', { name: 'Сбросить' }).click();
            await expect(team.locator('.lh-daily__rows > li')).toHaveCount(3);

            await team.getByRole('button', { name: 'По имени' }).click();
            await expect(team.locator('.lh-daily__row-name').first()).toHaveText('Анна Юрист');
            await expect(page.getByRole('region', { name: 'Лента событий' })).toContainText('Анна Юрист');
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
            await page.screenshot({ path: `test-results/legal-hub-daily-${width}.png`, fullPage: true });
            await page.getByRole('button', { name: 'Предыдущий день' }).click();
            await expect(page.getByRole('button', { name: 'Сегодня', exact: true })).toBeVisible();
        });
    }

    test('карта проектов и статистика команды', async ({ page, loginAs }) => {
        await loginAs('partner');
        await openHub(page, '/legal-hub?view=projects');
        const map = page.getByRole('region', { name: 'Этапы проектов' });
        await expect(map).toBeVisible({ timeout: 30_000 });
        await expect(map.locator('.lh-map__row')).toHaveCount(2);
        await expect(map.locator('.lh-map__row').first().locator('.lh-map__step.is-current')).toContainText('В работе');
        await expect(map.getByText('Просрочено: 1')).toBeVisible();
        await expect(page.locator('.lh-stats__tile', { hasText: 'Готово за 30 дней' })).toContainText('2');
        await page.screenshot({ path: 'test-results/legal-hub-project-map.png', fullPage: true });
    });
    test('новая задача: виден индикатор создания, окно нельзя закрыть до ответа', async ({ page, loginAs }) => {
        await loginAs('partner');
        await page.route('**/api/v1/time-tracking/projects?**', (route) => route.fulfill({ json: [{ id: 'p1', name: 'Project Falcon', client_id: 'c1', partner_auth_user_ids: [ME], participant_auth_user_ids: [11] }] }));
        const hub = await openHub(page);
        let release: () => void = () => {};
        const answered = new Promise<void>((resolve) => { release = resolve; });
        await page.route('**/api/v1/legal-hub/tasks', async (route) => {
            if (route.request().method() !== 'POST')
                return route.fallback();
            await answered;
            const body = route.request().postDataJSON() as Record<string, unknown>;
            const row = { ...body, id: 't9', status: 'todo', boardColumn: 'todo', assigneeUserId: ME, reviewerUserId: null, createdAt: NOW, updatedAt: NOW };
            hub.tasks.push(row as never);
            return route.fulfill({ status: 201, json: row });
        });
        await expect(page.getByText('SPA review').first()).toBeVisible({ timeout: 30_000 });
        await page.getByRole('button', { name: /Новая задача/ }).first().click();
        const dialog = page.getByRole('dialog', { name: 'Новая задача' });
        await dialog.getByPlaceholder(/./).first().fill('Due diligence memo');
        await dialog.getByRole('button', { name: 'Создать задачу' }).click();

        await expect(dialog.getByRole('button', { name: 'Создаём…' })).toBeDisabled();
        await expect(dialog).toHaveAttribute('aria-busy', 'true');
        await expect(dialog.getByRole('button', { name: 'Отмена' })).toBeDisabled();
        await page.keyboard.press('Escape');
        await expect(dialog).toBeVisible();

        release();
        await expect(dialog).toHaveCount(0);
        await expect(page.getByText('Due diligence memo').first()).toBeVisible();
    });
    test('пункт чеклиста можно удалить и переименовать, Escape отменяет правку и не закрывает карточку', async ({ page, loginAs }) => {
        await loginAs('partner');
        const hub = await openHub(page);
        const checks = [{ id: 'c1', label: 'Проверка редактирования', done: false, notes: [] }, { id: 'c2', label: 'Лишний пункт', done: false, notes: [] }];
        const labels: unknown[] = [];
        const deleted: string[] = [];
        await page.route('**/api/v1/legal-hub/tasks/t1**', async (route) => {
            const request = route.request();
            const path = new URL(request.url()).pathname;
            const task = hub.tasks.find((row) => row.id === 't1')!;
            const detail = () => ({ ...task, priority: 'normal', createdAt: NOW, updatedAt: NOW, comments: [], files: [], checks, history: [], actions: ['take'] });
            if (path.endsWith('/checks/c1') && request.method() === 'PATCH') {
                const body = request.postDataJSON() as { label?: string };
                labels.push(body);
                if (body.label)
                    checks[0]!.label = body.label;
                return route.fulfill({ json: detail() });
            }
            if (path.endsWith('/checks/c2') && request.method() === 'DELETE') {
                deleted.push('c2');
                checks.splice(1, 1);
                return route.fulfill({ json: detail() });
            }
            if (path.endsWith('/tasks/t1') && request.method() === 'GET')
                return route.fulfill({ json: detail() });
            return route.fallback();
        });
        await page.getByText('SPA review').first().click();
        const drawer = page.locator('.lh-drawer__panel');
        await expect(drawer.getByText('Проверка редактирования')).toBeVisible({ timeout: 30_000 });

        // Deleting takes two clicks: the first only asks «Удалить?».
        await drawer.getByRole('button', { name: 'Удалить пункт: Лишний пункт' }).click();
        const ask = drawer.getByRole('button', { name: /Нажмите ещё раз, чтобы удалить пункт: Лишний пункт/ });
        await expect(ask).toHaveText('Удалить?');
        expect(deleted).toEqual([]);
        await page.screenshot({ path: 'test-results/legal-hub-check-delete.png' });
        await ask.click();
        await expect(drawer.getByText('Лишний пункт')).toHaveCount(0);
        expect(deleted).toEqual(['c2']);

        await drawer.getByRole('button', { name: 'Изменить пункт: Проверка редактирования' }).click();
        const input = drawer.getByRole('textbox', { name: 'Изменить пункт' });
        await input.fill('Черновик, который не сохраним');
        await input.press('Escape');
        await expect(input).toHaveCount(0);
        await expect(drawer).toBeVisible();
        await expect(drawer.getByText('Проверка редактирования')).toBeVisible();
        expect(labels).toEqual([]);

        await drawer.getByRole('button', { name: 'Изменить пункт: Проверка редактирования' }).click();
        await page.screenshot({ path: 'test-results/legal-hub-check-edit.png' });
        await input.fill('Проверка редактирования договора');
        await input.press('Enter');
        await expect(drawer.getByRole('button', { name: 'Проверка редактирования договора', exact: true })).toBeVisible();
        expect(labels).toEqual([{ label: 'Проверка редактирования договора' }]);
        await expect(drawer).toBeVisible();
    });

    test('если сервер не удалил пункт чеклиста, пункт возвращается и видна ошибка', async ({ page, loginAs }) => {
        await loginAs('partner');
        const hub = await openHub(page);
        await page.route('**/api/v1/legal-hub/tasks/t1**', async (route) => {
            const request = route.request();
            const task = hub.tasks.find((row) => row.id === 't1')!;
            if (request.method() === 'DELETE')
                return route.fulfill({ status: 405, json: { detail: 'Method Not Allowed' } });
            return route.fulfill({ json: {
                ...task, priority: 'normal', createdAt: NOW, updatedAt: NOW, comments: [], files: [],
                checks: [{ id: 'c1', label: 'Лишний пункт', done: false, notes: [] }], history: [], actions: ['take'],
            } });
        });
        await page.getByText('SPA review').first().click();
        const drawer = page.locator('.lh-drawer__panel');
        await drawer.getByRole('button', { name: 'Удалить пункт: Лишний пункт' }).click({ timeout: 30_000 });
        await drawer.getByRole('button', { name: /Нажмите ещё раз/ }).click();
        await expect(drawer.getByRole('alert')).toHaveText('Не удалось сохранить задачу');
        await expect(drawer.getByText('Лишний пункт')).toBeVisible();
    });

    test('новая задача: текст в английской раскладке переводится в русскую', async ({ page, loginAs }) => {
        await loginAs('partner');
        await page.route('**/api/v1/time-tracking/projects?**', (route) => route.fulfill({ json: [{ id: 'p1', name: 'Project Falcon', client_id: 'c1', partner_auth_user_ids: [ME], participant_auth_user_ids: [11] }] }));
        await openHub(page);
        await expect(page.getByText('SPA review').first()).toBeVisible({ timeout: 30_000 });
        await page.getByRole('button', { name: /Новая задача/ }).first().click();
        const dialog = page.getByRole('dialog', { name: 'Новая задача' });
        const title = dialog.getByRole('textbox', { name: 'Название' });
        await title.fill('ghfdrf ljujdjhf');
        await dialog.getByRole('button', { name: /русскую раскладку/ }).first().click();
        await expect(title).toHaveValue('правка договора');
        await expect(title).toBeFocused();
        await dialog.getByRole('button', { name: /английскую раскладку/ }).first().click();
        await expect(title).toHaveValue('ghfdrf ljujdjhf');

        const notes = dialog.getByRole('textbox', { name: /Инструкции/ });
        await notes.fill('Договор: ghjdthbnm');
        await notes.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(9, 18));
        await dialog.getByRole('button', { name: /русскую раскладку/ }).last().click();
        await expect(notes).toHaveValue('Договор: проверить');
    });

    test('zip-архив распаковывается в файлы задачи, результат показан', async ({ page, loginAs }) => {
        await loginAs('partner');
        const hub = await openHub(page);
        const files: Array<Record<string, unknown>> = [];
        const forms: string[] = [];
        await page.route('**/api/v1/legal-hub/tasks/t1**', async (route) => {
            const request = route.request();
            const path = new URL(request.url()).pathname;
            const task = hub.tasks.find((row) => row.id === 't1')!;
            const detail = () => ({ ...task, priority: 'normal', createdAt: NOW, updatedAt: NOW, comments: [], files, checks: [], history: [], actions: [] });
            if (path.endsWith('/files') && request.method() === 'POST') {
                forms.push(request.postData() ?? '');
                files.push({ id: 'f1', name: 'Договор.docx', size: '12 KB', createdAt: NOW }, { id: 'f2', name: 'Акт.xlsx', size: '8 KB', createdAt: NOW });
                return route.fulfill({ status: 201, json: { ...detail(), archives: [{ name: 'pack.zip', unpacked: 2, keptWhole: '', skipped: [] }] } });
            }
            if (path.endsWith('/tasks/t1') && request.method() === 'GET')
                return route.fulfill({ json: detail() });
            return route.fallback();
        });
        await page.getByText('SPA review').first().click();
        const drawer = page.locator('.lh-drawer__panel');
        await expect(drawer).toBeVisible({ timeout: 30_000 });
        await page.locator('input.lh-drawer__file-input').last().setInputFiles({ name: 'pack.zip', mimeType: 'application/zip', buffer: Buffer.from('PK\x03\x04 fake') });
        await expect(page.getByText('Из архива «pack.zip» добавлено файлов: 2')).toBeVisible();
        await expect(drawer.getByText('Договор.docx')).toBeVisible();
        await expect(drawer.locator('.lh-drawer__file-mark--xls')).toHaveText('XLSX');
        expect(forms[0]).toContain('name="unpack"');
    });

    test('задача в «Утверждено» показана в карточке одобренной, а не на проверке', async ({ page, loginAs }) => {
        await loginAs('partner');
        const hub = await openHub(page);
        Object.assign(hub.tasks.find((row) => row.id === 't2')!, { status: 'partner', boardColumn: 'done', approval: false });
        Object.assign(hub.tasks.find((row) => row.id === 't3')!, { approval: true });
        await page.goto('/legal-hub?task=t2');
        const drawer = page.locator('.lh-drawer__panel');
        await expect(drawer.locator('.lh-drawer__status')).toHaveText(/Одобрено/, { timeout: 30_000 });
        await expect(drawer.locator('.lh-drawer__stage li.is-on')).toHaveText(/Одобрено/);
        await page.goto('/legal-hub?task=t3');
        await expect(drawer.locator('.lh-drawer__status')).not.toHaveText(/Одобрено/, { timeout: 30_000 });
        await expect(drawer.locator('.lh-drawer__stage li.is-on')).not.toHaveText(/Одобрено/);
    });

    test('комментарий появляется сразу, не дожидаясь ответа сервера', async ({ page, loginAs }) => {
        await loginAs('partner');
        const hub = await openHub(page);
        const comments: Array<Record<string, unknown>> = [];
        let release: () => void = () => undefined;
        const answered = new Promise<void>((resolve) => {
            release = resolve;
        });
        await page.route('**/api/v1/legal-hub/tasks/t1**', async (route) => {
            const request = route.request();
            const path = new URL(request.url()).pathname;
            const task = hub.tasks.find((row) => row.id === 't1')!;
            const detail = () => ({ ...task, priority: 'normal', createdAt: NOW, updatedAt: NOW, comments, files: [], checks: [], history: [], actions: [] });
            if (path.endsWith('/comments') && request.method() === 'POST') {
                await answered;
                const body = request.postDataJSON() as { text: string };
                comments.push({ id: 'k1', author: 'Пётр Партнёров', authorUserId: ME, text: body.text, createdAt: NOW, files: [] });
                return route.fulfill({ status: 201, json: { ...detail(), createdId: 'k1' } });
            }
            if (path.endsWith('/tasks/t1') && request.method() === 'GET')
                return route.fulfill({ json: detail() });
            return route.fallback();
        });
        await page.getByText('SPA review').first().click();
        const drawer = page.locator('.lh-drawer__panel');
        await drawer.getByRole('tab', { name: /Комментарии/ }).or(drawer.getByRole('button', { name: /Комментарии/ })).first().click();
        const input = drawer.getByRole('textbox', { name: 'Написать комментарий' });
        await input.fill('Проверю к вечеру');
        await input.press('Enter');

        const pending = drawer.locator('.lh-chat__msg.is-pending');
        await expect(pending).toContainText('Проверю к вечеру', { timeout: 2_000 });
        await expect(input).toHaveValue('');
        release();
        await expect(pending).toHaveCount(0);
        await expect(drawer.locator('.lh-chat__msg')).toHaveCount(1);
        await expect(drawer.locator('.lh-chat__msg')).toContainText('Проверю к вечеру');
    });

    test('изменения коллег приходят по сокету: доска и открытая карточка обновляются без перезагрузки', async ({ page, loginAs }) => {
        const sockets: Array<(event: Record<string, unknown>) => void> = [];
        await loginAs('partner');
        await page.routeWebSocket(/\/api\/v1\/notifications\/ws/, (ws) => {
            ws.send(JSON.stringify({ type: 'connected', user_id: ME }));
            sockets.push((event) => ws.send(JSON.stringify({ type: 'live', event })));
        });
        const hub = await openHub(page);
        let listCalls = 0;
        page.on('request', (request) => {
            if (/\/legal-hub\/tasks\?view=/.test(request.url()))
                listCalls += 1;
        });
        await page.getByRole('button', { name: 'Список', exact: true }).click();
        const falcon = page.getByRole('rowgroup', { name: 'Project Falcon' });
        await expect(falcon).toBeVisible({ timeout: 30_000 });
        await expect.poll(() => sockets.length).toBeGreaterThan(0);
        const before = listCalls;

        const item = { ...hub.tasks[0], title: 'SPA review — v2', priority: 'normal', createdAt: NOW, updatedAt: NOW, commentCount: 1 };
        Object.assign(hub.tasks[0], { title: 'SPA review — v2' });
        const push = (event: Record<string, unknown>) => sockets.forEach((send) => send(event));
        push({ topic: 'legal_hub', kind: 'task', change: 'comment', taskId: 't1', actorId: 11, item });
        await expect(falcon.getByText('SPA review — v2')).toBeVisible({ timeout: 3_000 });

        push({ topic: 'legal_hub', kind: 'task', change: 'removed', taskId: 't2', actorId: 11, item: null });
        await expect(falcon.locator('.lh-mt__row')).toHaveCount(1, { timeout: 3_000 });
        expect(listCalls).toBe(before);

        await falcon.getByText('SPA review — v2').click();
        const drawer = page.getByRole('dialog');
        await expect(drawer.getByRole('heading', { name: 'SPA review — v2' })).toBeVisible();
        const renamed = { ...item, title: 'SPA review — final' };
        Object.assign(hub.tasks[0], { title: 'SPA review — final' });
        push({ topic: 'legal_hub', kind: 'task', change: 'updated', taskId: 't1', actorId: 11, item: renamed });
        await expect(drawer.getByRole('heading', { name: 'SPA review — final' })).toBeVisible({ timeout: 3_000 });
    });
});
