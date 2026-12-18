import { useEffect, useState } from 'react';
import { useI18n, type TranslationKey } from '@shared/i18n';
import { showToast } from '@shared/ui';
import type { LegalHubTaskActivity } from './legalHubTaskApi';
import { taskAssignees, taskReviewerIds, type HubTask } from './legalHubTasks';
import { remindTask, type ReminderTarget } from './legalHubTeamApi';
import { useLegalHubViewer } from './legalHubView';
import './LegalHubRemindBell.css';

const SHOW_SENT_MS = 8000;
const IN_REVIEW = new Set(['associate', 'partner']);

type BellTask = Pick<HubTask, 'id' | 'title' | 'status' | 'reviewers' | 'reviewerId' | 'assignees' | 'assigneeId' | 'assigneeName' | 'assigneeCode'> & {
    done?: boolean;
    boardColumn?: string;
};

/** Who the task is waiting for, as the server will see it; empty when there is nobody to remind. */
export function reminderTarget(task: BellTask, viewerId: number | null): { to: ReminderTarget; people: number[] } | null {
    if (task.done || task.boardColumn === 'done' || task.boardColumn === 'completed')
        return null;
    const review = IN_REVIEW.has(task.status);
    const ids = review
        ? taskReviewerIds(task).filter((id) => !task.reviewers?.some((person) => person.id === id && person.approved))
        : taskAssignees(task).map((person) => person.id);
    const people = ids.filter((id) => id !== viewerId);
    return people.length > 0 ? { to: review ? 'reviewer' : 'assignee', people } : null;
}

function sentText(to: ReminderTarget, count: number): TranslationKey {
    if (to === 'reviewer')
        return count > 1 ? 'legalHub.remindSentReviewers' : 'legalHub.remindSentReviewer';
    return count > 1 ? 'legalHub.remindSentAssignees' : 'legalHub.remindSentAssignee';
}

function IconBell() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" />
            <path d="M10 21a2 2 0 0 0 4 0" />
        </svg>
    );
}

/** The bell of a task: on a board card (an icon) or in the open task (a button with a label). */
export function LegalHubRemindBell({ task, variant, onSent }: {
    task: BellTask;
    variant: 'card' | 'drawer';
    onSent?: (activity: LegalHubTaskActivity) => void;
}) {
    const { t } = useI18n();
    const viewerId = useLegalHubViewer();
    const [busy, setBusy] = useState(false);
    const [sent, setSent] = useState<{ to: ReminderTarget; count: number } | null>(null);
    const [fresh, setFresh] = useState(false);
    useEffect(() => {
        if (!fresh)
            return;
        const timer = window.setTimeout(() => setFresh(false), SHOW_SENT_MS);
        return () => window.clearTimeout(timer);
    }, [fresh]);
    const target = reminderTarget(task, viewerId);
    if (target == null)
        return null;
    const label = t(target.to === 'reviewer' ? 'legalHub.remindReviewer' : 'legalHub.remindAssignee');
    const send = () => {
        if (busy)
            return;
        setBusy(true);
        void remindTask(task.id).then((result) => {
            setSent({ to: result.to, count: result.count });
            setFresh(true);
            onSent?.(result.activity);
            showToast({ message: t(sentText(result.to, result.count)), variant: 'success' });
        }).catch((error: unknown) => {
            const reason = error instanceof Error && error.message ? error.message : t('legalHub.remindFailed');
            showToast({ message: reason, variant: 'error' });
        }).finally(() => setBusy(false));
    };
    const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();
    return (
        <>
            <button
                type="button"
                className={`lh-bell lh-bell--${variant}${sent ? ' is-sent' : ''}`}
                aria-label={`${label}: ${task.title}`}
                title={label}
                disabled={busy}
                draggable={false}
                onMouseDown={stop}
                onKeyDown={stop}
                onClick={(event) => {
                    event.stopPropagation();
                    send();
                }}
            >
                <IconBell />
                {variant === 'drawer' ? <span>{t('legalHub.remind')}</span> : null}
            </button>
            {sent && (fresh || variant === 'drawer') ? (
                <p className={`lh-bell__sent lh-bell__sent--${variant}`} role="status">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <circle cx="12" cy="12" r="9" />
                        <path d="m8.5 12.5 2.5 2.5 4.5-5" />
                    </svg>
                    {t(sentText(sent.to, sent.count))}
                </p>
            ) : null}
        </>
    );
}
