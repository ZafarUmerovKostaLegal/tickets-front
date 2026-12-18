import { useI18n, type TranslationKey } from '@shared/i18n';
import { SearchableSelect } from '@shared/ui';
import type { TaskAssignee } from './legalHubTasks';
import type { LegalHubPerson } from './legalHubView';
import './LegalHubAssignees.css';

const MAX_AVATARS = 3;
const MAX_ASSIGNEES = 20;

function initials(name: string): string {
    return name.slice(0, 2).toUpperCase();
}

export function personLabel(person: { name: string; position?: string }): string {
    return person.position ? `${person.name} · ${person.position}` : person.name;
}

export type PeopleFieldLabels = { one: TranslationKey; many: TranslationKey; add: TranslationKey; remove: TranslationKey; empty: string };

/** Responsible people (or reviewers) of a task: every name can be replaced or removed, one more can always be added. */
export function LegalHubAssigneesField({ value, staff, variant, fallback, labels, approved, onChange }: {
    value: TaskAssignee[];
    staff: LegalHubPerson[];
    variant: 'drawer' | 'form';
    fallback?: { name: string; code: string };
    labels?: PeopleFieldLabels;
    /** Reviewers who have already accepted the work get a mark. */
    approved?: ReadonlySet<number>;
    onChange: (next: TaskAssignee[]) => void;
}) {
    const { t } = useI18n();
    const text = labels ?? {
        one: 'legalHub.taskFieldOwner',
        many: 'legalHub.taskFieldOwners',
        add: 'legalHub.taskOwnerAdd',
        remove: 'legalHub.taskOwnerRemove',
        empty: t('legalHub.taskAssign'),
    };
    const taken = new Set(value.map((person) => person.id));
    const free = staff.filter((person) => !taken.has(person.id));
    const look = variant === 'drawer'
        ? { className: 'lh-drawer__assign', buttonClassName: 'lh-drawer__assign-btn' }
        : { buttonClassName: 'lh-drawer__pick' };
    const picker = {
        portalDropdown: true,
        portalZIndex: 6000,
        emptyListText: t('legalHub.actOnlyTeam'),
        noMatchText: t('legalHub.teamNoMatch'),
        getOptionValue: (item: LegalHubPerson) => String(item.id),
        getOptionLabel: personLabel,
        getSearchText: (item: LegalHubPerson) => `${item.name} ${item.position} ${item.code}`,
        ...look,
    };
    const asAssignee = (item: LegalHubPerson): TaskAssignee => ({ id: item.id, name: item.name, code: item.code });
    // Tasks handed over before names were stored get them from the staff list on the first edit.
    const commit = (next: TaskAssignee[]) => onChange(next.map((person) => {
        const known = person.name ? undefined : staff.find((item) => item.id === person.id);
        return known ? asAssignee(known) : person;
    }));
    const rows: (TaskAssignee | null)[] = value.length > 0 ? value : [null];

    return (
        <div className={`lh-owners lh-owners--${variant}`} role="group" aria-label={t(value.length > 1 ? text.many : text.one)}>
            {rows.map((person) => {
                const known = person ? staff.find((item) => item.id === person.id) : undefined;
                const name = person?.name || known?.name || fallback?.name || (person ? `#${person.id}` : text.empty);
                const code = known?.code || person?.code || (person?.name ? initials(person.name) : fallback?.code) || initials(name);
                const self: LegalHubPerson | null = person
                    ? known ?? { id: person.id, name, code, position: '', rank: 9 }
                    : null;
                return (
                    <div key={person?.id ?? 'empty'} className="lh-owners__row">
                        <SearchableSelect
                            {...picker}
                            placeholder={name}
                            value={person ? String(person.id) : ''}
                            items={self ? [self, ...free] : free}
                            onSelect={(item) => {
                                if (item.id !== person?.id)
                                    commit(person ? value.map((row) => row.id === person.id ? asAssignee(item) : row) : [asAssignee(item)]);
                            }}
                            renderButtonContent={variant === 'drawer' ? () => (
                                <span className="lh-drawer__person">
                                    <span className="lh-tasks__avatar lh-tasks__avatar--member" aria-hidden>{code}</span>
                                    {name}
                                    {person && approved?.has(person.id)
                                        ? <span className="lh-owners__ok" title={t('legalHub.taskReviewerAccepted')} aria-label={t('legalHub.taskReviewerAccepted')}>✓</span>
                                        : null}
                                </span>
                            ) : undefined}
                        />
                        {person && value.length > 1 ? (
                            <button
                                type="button"
                                className="lh-owners__remove"
                                aria-label={`${t(text.remove)}: ${name}`}
                                title={t(text.remove)}
                                onClick={() => commit(value.filter((row) => row.id !== person.id))}
                            >
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                                    <path d="M6 6l12 12M18 6 6 18" />
                                </svg>
                            </button>
                        ) : null}
                    </div>
                );
            })}
            {value.length > 0 && value.length < MAX_ASSIGNEES && free.length > 0 ? (
                <SearchableSelect
                    {...picker}
                    className={`lh-owners__add ${look.className ?? ''}`}
                    placeholder={`+ ${t(text.add)}`}
                    value=""
                    items={free}
                    onSelect={(item) => commit([...value, asAssignee(item)])}
                />
            ) : null}
        </div>
    );
}

export function AssigneeAvatars({ people, title, tone = '' }: { people: { name: string; code: string }[]; title?: string; tone?: string }) {
    const shown = people.length > MAX_AVATARS ? people.slice(0, MAX_AVATARS - 1) : people;
    const rest = people.length - shown.length;
    return (
        <span className="lh-owners__stack" title={title ?? people.map((person) => person.name).join(', ')}>
            {shown.map((person, index) => <span key={index} className={`lh-tasks__avatar${tone}`}>{person.code}</span>)}
            {rest > 0 ? <span className={`lh-tasks__avatar${tone}`}>+{rest}</span> : null}
        </span>
    );
}
