import { useEffect, useState } from 'react';
import type { MineTask } from './LegalHubMyTasks';
import { listLegalHubTasks } from './legalHubTaskApi';
import { useLegalHubLiveRefresh } from './legalHubLive';
import { isTaskAssignee } from './legalHubTasks';

export function activeTeamTasks(tasks: readonly MineTask[]): MineTask[] {
    return tasks.filter((task) => !task.done && !task.archived);
}

export function useTeamTasks(enabled = true): MineTask[] | null {
    const [tasks, setTasks] = useState<MineTask[] | null>(null);
    const [tick, setTick] = useState(0);
    useLegalHubLiveRefresh(() => setTick((value) => value + 1), 600);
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
    }, [enabled, tick]);
    return tasks;
}

export function tasksOfMember(tasks: readonly MineTask[] | null, memberId: number): MineTask[] {
    return (tasks ?? []).filter((task) => isTaskAssignee(task, memberId));
}
