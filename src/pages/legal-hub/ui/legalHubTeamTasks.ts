import { useEffect, useState } from 'react';
import type { MineTask } from './LegalHubMyTasks';
import { listLegalHubTasks } from './legalHubTaskApi';

export function activeTeamTasks(tasks: readonly MineTask[]): MineTask[] {
    return tasks.filter((task) => !task.done && !task.archived);
}

export function useTeamTasks(enabled = true): MineTask[] | null {
    const [tasks, setTasks] = useState<MineTask[] | null>(null);
    useEffect(() => {
        if (!enabled)
            return undefined;
        let cancelled = false;
        void listLegalHubTasks().then((rows) => {
            if (!cancelled)
                setTasks(activeTeamTasks(rows ?? []));
        });
        return () => {
            cancelled = true;
        };
    }, [enabled]);
    return tasks;
}

export function tasksOfMember(tasks: readonly MineTask[] | null, memberId: number): MineTask[] {
    return (tasks ?? []).filter((task) => task.assigneeId === memberId);
}
