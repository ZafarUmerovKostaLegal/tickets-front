import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClientNode } from '../api';
import type { AuthProfile } from '../auth/session';
import { readCurrentMail } from '../email';
import {
  addHubComment,
  collectMailFiles,
  columnLabel,
  createHubTask,
  filterProjects,
  hubProjects,
  hubTaskUrl,
  hubTeam,
  instructionsFromMail,
  isDone,
  isOverdue,
  linkHubMail,
  listHubTasks,
  mailRef,
  mailTasks,
  plusDays,
  splitChecks,
  taskTitleFromSubject,
  uploadHubFiles,
  type HubPerson,
  type HubPriority,
  type HubProject,
  type HubTask,
} from '../hub';
import { mailCapabilities, openInBrowser, type AttachmentInfo, type ItemInfo } from '../mailbox';
import { Icon } from './icons';
import { formatDate, formatSize, Section } from './panels';

type HubStatus = { text: string; kind: '' | 'ok' | 'error' } | null;
type Mode = 'home' | 'create' | 'attach';
type ListView = 'mine' | 'review';
type Lists = { mine: HubTask[]; review: HubTask[] };

const PRIORITIES: Array<[HubPriority, string]> = [['normal', 'Обычный'], ['high', 'Высокий'], ['low', 'Низкий']];

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function dueLabel(task: HubTask): string {
  if (!task.dueOn)
    return '';
  return `${isOverdue(task) ? 'просрочено · ' : 'срок '}${formatDate(task.dueOn)}`;
}

function TaskRow({ task, selected, onPick, pickLabel }: { task: HubTask; selected?: boolean; onPick: (task: HubTask) => void; pickLabel: string }) {
  const overdue = isOverdue(task);
  return (
    <li>
      <button type="button" className={`kf-task${selected ? ' is-selected' : ''}${isDone(task) ? ' is-done' : ''}`} title={pickLabel} onClick={() => onPick(task)}>
        <span className="kf-task__head">
          {task.important ? <Icon name="starOn" size={12} className="kf-task__star" /> : null}
          <span className="kf-task__title">{task.title}</span>
          {task.sameMessage ? <span className="kf-task__tag">это письмо</span> : null}
        </span>
        {task.projectLabel ? <span className="kf-task__project">{task.projectLabel}</span> : null}
        <span className="kf-task__meta">
          <span className="kf-task__col">{columnLabel(task)}</span>
          {task.dueOn ? <span className={overdue ? 'kf-task__late' : ''}>{dueLabel(task)}</span> : null}
          {task.assigneeName ? <span>{task.assigneeName}</span> : null}
          {task.checkTotal ? <span><Icon name="check" size={11} />{task.checkDone}/{task.checkTotal}</span> : null}
          {task.fileCount ? <span><Icon name="clip" size={11} />{task.fileCount}</span> : null}
        </span>
      </button>
    </li>
  );
}

function AttachPicker({ item, withMessage, setWithMessage, picked, setPicked }: {
  item: ItemInfo;
  withMessage: boolean;
  setWithMessage: (value: boolean) => void;
  picked: string[];
  setPicked: (value: string[]) => void;
}) {
  const canAttach = mailCapabilities().attachments;
  const toggle = (attachment: AttachmentInfo) => {
    const set = new Set(picked);
    if (set.has(attachment.id))
      set.delete(attachment.id);
    else
      set.add(attachment.id);
    setPicked([...set]);
  };
  return (
    <fieldset className="kf-hubform__files">
      <legend>Файлы к задаче</legend>
      <label className="kf-check">
        <input type="checkbox" checked={withMessage} onChange={(event) => setWithMessage(event.target.checked)} />
        <Icon name="mail" size={13} />
        <span className="kf-attach__name">Само письмо (.eml)</span>
      </label>
      {item.attachments.length && canAttach ? item.attachments.map((attachment) => (
        <label key={attachment.id} className="kf-check">
          <input type="checkbox" checked={picked.includes(attachment.id)} onChange={() => toggle(attachment)} />
          <Icon name="clip" size={13} />
          <span className="kf-attach__name">{attachment.name}</span>
          <span className="kf-attach__size">{formatSize(attachment.size)}</span>
        </label>
      )) : null}
      {item.attachments.length && !canAttach ? (
        <p className="kf-filebar__note">Вложения попадут в задачу внутри письма: этот Outlook не отдаёт их отдельными файлами.</p>
      ) : null}
    </fieldset>
  );
}

function ProjectPicker({ projects, value, onChange }: { projects: HubProject[]; value: HubProject | null; onChange: (project: HubProject) => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(!value);
  const matches = useMemo(() => filterProjects(projects, query).slice(0, 30), [projects, query]);
  if (!open && value) {
    return (
      <div className="kf-hubpick">
        <span className="kf-hubpick__value" title={value.label}>
          {value.code ? <span className="kf-code">{value.code}</span> : null}
          <span>{value.name}</span>
          {value.client ? <span className="kf-hubpick__client">{value.client}</span> : null}
        </span>
        <button type="button" className="kf-link" onClick={() => setOpen(true)}>Изменить</button>
      </div>
    );
  }
  return (
    <div className="kf-hubpick is-open">
      <div className="kf-filter">
        <Icon name="search" size={14} />
        <input
          className="kf-input kf-input--bare"
          value={query}
          autoFocus={Boolean(value)}
          placeholder="Проект, клиент или код"
          aria-label="Поиск проекта"
          onChange={(event) => setQuery(event.target.value)}
        />
        {value ? <button type="button" className="kf-iconbtn" aria-label="Оставить прежний проект" onClick={() => setOpen(false)}><Icon name="close" size={13} /></button> : null}
      </div>
      <ul className="kf-hubpick__list" role="listbox" aria-label="Проекты">
        {matches.map((project) => (
          <li key={project.id}>
            <button
              type="button"
              role="option"
              aria-selected={value?.id === project.id}
              className={value?.id === project.id ? 'is-on' : ''}
              onClick={() => {
                onChange(project);
                setQuery('');
                setOpen(false);
              }}
            >
              {project.code ? <span className="kf-code">{project.code}</span> : null}
              <span className="kf-hubpick__name">{project.name}</span>
              {project.client ? <span className="kf-hubpick__client">{project.client}</span> : null}
            </button>
          </li>
        ))}
        {!matches.length ? <li className="kf-empty">{projects.length ? 'Ничего не найдено' : 'Нет доступных проектов'}</li> : null}
      </ul>
    </div>
  );
}

export function HubPanel({ active, item, profile, clients, hubOrigin, suggestedMatterId, refreshSignal, busy, run }: {
  active: boolean;
  item: ItemInfo | null;
  profile: AuthProfile | null;
  clients: ClientNode[];
  hubOrigin: string;
  suggestedMatterId: string | null;
  refreshSignal: number;
  busy: boolean;
  run: (work: () => Promise<HubStatus>) => Promise<void>;
}) {
  const reading = item?.mode === 'read' ? item : null;
  const self = useMemo(() => ({ id: profile?.id ?? 0, name: profile?.displayName ?? '' }), [profile?.id, profile?.displayName]);
  const projects = useMemo(() => hubProjects(clients), [clients]);

  const [mode, setMode] = useState<Mode>('home');
  const [view, setView] = useState<ListView>('mine');
  const [lists, setLists] = useState<Lists | null>(null);
  const [listError, setListError] = useState('');
  const [linked, setLinked] = useState<HubTask[] | 'loading'>([]);
  const [team, setTeam] = useState<HubPerson[]>([]);
  const [created, setCreated] = useState<HubTask | null>(null);
  const [showDone, setShowDone] = useState(false);

  const [title, setTitle] = useState('');
  const [project, setProject] = useState<HubProject | null>(null);
  const [assigneeId, setAssigneeId] = useState(0);
  const [reviewerId, setReviewerId] = useState<number | null>(null);
  const [priority, setPriority] = useState<HubPriority>('normal');
  const [important, setImportant] = useState(false);
  const [approval, setApproval] = useState(false);
  const [internalOn, setInternalOn] = useState(() => plusDays(2));
  const [dueOn, setDueOn] = useState(() => plusDays(4));
  const [instructions, setInstructions] = useState('');
  const [checks, setChecks] = useState('');
  const [withMessage, setWithMessage] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [formError, setFormError] = useState('');

  const [taskQuery, setTaskQuery] = useState('');
  const [chosen, setChosen] = useState<HubTask | null>(null);
  const [note, setNote] = useState('');

  const loaded = useRef(false);
  const messageKey = reading ? `${reading.messageId}|${reading.conversationId}` : '';

  const loadLists = useCallback(async () => {
    try {
      setListError('');
      const [mine, review] = await Promise.all([listHubTasks('mine'), listHubTasks('review')]);
      setLists({ mine, review });
    } catch (error) {
      setListError(errorText(error));
    }
  }, []);

  const loadLinked = useCallback(async (info: ItemInfo | null) => {
    if (!info || info.mode !== 'read') {
      setLinked([]);
      return;
    }
    setLinked('loading');
    try {
      setLinked(await mailTasks(info.messageId, info.conversationId));
    } catch {
      setLinked([]);
    }
  }, []);

  const loadTeam = useCallback(async () => {
    try {
      setTeam(await hubTeam(self));
    } catch {
      setTeam(self.id ? [{ id: self.id, name: self.name || 'Я', code: 'Я', lead: false }] : []);
    }
  }, [self]);

  useEffect(() => {
    if (!active || loaded.current)
      return;
    loaded.current = true;
    void loadLists();
    void loadTeam();
  }, [active, loadLists, loadTeam]);

  useEffect(() => {
    if (!loaded.current)
      return;
    void loadLists();
    void loadTeam();
    void loadLinked(item);
  }, [refreshSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setCreated(null);
    setMode('home');
    if (active || loaded.current)
      void loadLinked(item);
  }, [messageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (active && loaded.current && linked !== 'loading' && !linked.length && reading)
      void loadLinked(item);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const openTask = (task: HubTask) => openInBrowser(hubTaskUrl(hubOrigin, task.id));

  const resetFiles = () => {
    setWithMessage(Boolean(reading));
    setPicked([]);
  };

  const startCreate = () => {
    setFormError('');
    setCreated(null);
    setTitle(reading ? taskTitleFromSubject(reading.subject) : '');
    setProject(projects.find((row) => row.id === suggestedMatterId) ?? null);
    setAssigneeId(self.id);
    setReviewerId(null);
    setPriority('normal');
    setImportant(false);
    setApproval(false);
    setInternalOn(plusDays(2));
    setDueOn(plusDays(4));
    setChecks('');
    setInstructions(reading ? instructionsFromMail(reading, '') : '');
    resetFiles();
    setMode('create');
    if (reading) {
      const expected = reading.messageId;
      void readCurrentMail(expected).then((mail) => {
        setInstructions((current) => current === instructionsFromMail(reading, '') ? instructionsFromMail(reading, mail.bodyText) : current);
      }).catch(() => undefined);
    }
  };

  const startAttach = () => {
    setFormError('');
    setCreated(null);
    setChosen(null);
    setTaskQuery('');
    setNote(reading ? `Письмо от ${reading.fromName || reading.fromEmail}: ${reading.subject}` : '');
    resetFiles();
    setMode('attach');
  };

  const assignee = team.find((person) => person.id === assigneeId) ?? team[0] ?? null;
  const reviewers = team.filter((person) => person.id !== assignee?.id);

  const submitCreate = () => {
    if (!title.trim())
      return setFormError('Укажите название задачи');
    if (!project)
      return setFormError('Выберите проект');
    if (!assignee)
      return setFormError('Выберите исполнителя');
    if (!dueOn)
      return setFormError('Укажите срок для клиента');
    if (internalOn && internalOn > dueOn)
      return setFormError('Внутренний срок позже срока для клиента');
    setFormError('');
    const info = reading;
    const attachments = info ? info.attachments.filter((row) => picked.includes(row.id)) : [];
    void run(async () => {
      const task = await createHubTask({
        title,
        project,
        assignee,
        reviewerId,
        priority,
        important,
        approval,
        internalOn,
        dueOn,
        instructions,
        checks: splitChecks(checks),
        mail: info ? mailRef(info) : null,
      });
      let skipped: string[] = [];
      let uploadError = '';
      if (info && (withMessage || attachments.length)) {
        const collected = await collectMailFiles(info, withMessage, attachments, () => undefined);
        skipped = collected.skipped;
        try {
          await uploadHubFiles(task.id, collected.files);
        } catch (error) {
          uploadError = errorText(error);
        }
      }
      setCreated(task);
      setMode('home');
      void loadLists();
      void loadLinked(info);
      const problems = [...skipped, uploadError].filter(Boolean);
      if (problems.length)
        return { text: `Задача создана, но не все файлы приложены\n${problems.join('\n')}`, kind: 'error' };
      return { text: `Задача «${task.title}» создана${task.assigneeUserId !== self.id ? ` для ${assignee.name}` : ''}`, kind: 'ok' };
    });
  };

  const submitAttach = () => {
    if (!chosen)
      return setFormError('Выберите задачу');
    const info = reading;
    if (!info)
      return;
    const attachments = info.attachments.filter((row) => picked.includes(row.id));
    const message = note.trim();
    if (!message && !withMessage && !attachments.length)
      return setFormError('Напишите комментарий или выберите файлы');
    setFormError('');
    const task = chosen;
    void run(async () => {
      const collected = await collectMailFiles(info, withMessage, attachments, () => undefined);
      const commentId = await addHubComment(task.id, message || `Письмо: ${info.subject}`);
      let uploadError = '';
      try {
        await uploadHubFiles(task.id, collected.files, commentId);
      } catch (error) {
        uploadError = errorText(error);
      }
      await linkHubMail(task.id, mailRef(info));
      setMode('home');
      void loadLists();
      void loadLinked(info);
      const problems = [...collected.skipped, uploadError].filter(Boolean);
      if (problems.length)
        return { text: `Письмо добавлено в «${task.title}», но не все файлы приложены\n${problems.join('\n')}`, kind: 'error' };
      return { text: `Письмо добавлено в задачу «${task.title}»`, kind: 'ok' };
    });
  };

  const allTasks = useMemo(() => {
    const byId = new Map<string, HubTask>();
    for (const task of [...(Array.isArray(linked) ? linked : []), ...(lists?.mine ?? []), ...(lists?.review ?? [])])
      if (!byId.has(task.id))
        byId.set(task.id, task);
    return [...byId.values()].filter((task) => !task.archived);
  }, [linked, lists]);

  const pickable = useMemo(() => {
    const needle = taskQuery.trim().toLowerCase();
    return allTasks
      .filter((task) => !isDone(task))
      .filter((task) => !needle || `${task.title} ${task.projectLabel} ${task.assigneeName}`.toLowerCase().includes(needle))
      .slice(0, 40);
  }, [allTasks, taskQuery]);

  if (mode === 'create') {
    return (
      <div className="kf-panel" role="tabpanel" aria-label="Новая задача Legal Hub" hidden={!active}>
        <form className="kf-hubform" onSubmit={(event) => { event.preventDefault(); submitCreate(); }}>
          <header className="kf-hubform__head">
            <button type="button" className="kf-iconbtn" aria-label="Назад" onClick={() => setMode('home')}><Icon name="back" /></button>
            <h2>{reading ? 'Задача из письма' : 'Новая задача'}</h2>
          </header>
          <label className="kf-field">
            <span>Название</span>
            <input className="kf-input" value={title} maxLength={500} autoFocus placeholder="Что нужно сделать" onChange={(event) => setTitle(event.target.value)} />
          </label>
          <div className="kf-field">
            <span>Проект</span>
            <ProjectPicker projects={projects} value={project} onChange={setProject} />
          </div>
          <div className="kf-hubform__grid">
            <label className="kf-field">
              <span>Исполнитель</span>
              <select className="kf-input" value={assignee?.id ?? ''} onChange={(event) => setAssigneeId(Number(event.target.value))}>
                {team.map((person) => <option key={person.id} value={person.id}>{person.id === self.id ? `${person.name} (я)` : person.name}</option>)}
              </select>
            </label>
            <label className="kf-field">
              <span>Проверяющий</span>
              <select className="kf-input" value={reviewerId ?? ''} onChange={(event) => setReviewerId(event.target.value ? Number(event.target.value) : null)}>
                <option value="">{assignee && assignee.id !== self.id ? 'Вы — по умолчанию' : '— не назначен —'}</option>
                {reviewers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
              </select>
            </label>
            <label className="kf-field">
              <span>Внутренний срок</span>
              <input className="kf-input" type="date" value={internalOn} max={dueOn || undefined} onChange={(event) => setInternalOn(event.target.value)} />
            </label>
            <label className="kf-field">
              <span>Срок для клиента</span>
              <input className="kf-input" type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
            </label>
          </div>
          <div className="kf-field">
            <span>Приоритет</span>
            <div className="kf-seg" role="radiogroup" aria-label="Приоритет">
              {PRIORITIES.map(([id, label]) => (
                <label key={id} className={`kf-chip${priority === id ? ' is-on' : ''}`}>
                  <input type="radio" name="kf-hub-priority" checked={priority === id} onChange={() => setPriority(id)} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
          <label className="kf-check kf-check--small">
            <input type="checkbox" checked={important} onChange={(event) => setImportant(event.target.checked)} />
            Важная задача
          </label>
          <label className="kf-check kf-check--small">
            <input type="checkbox" checked={approval} onChange={(event) => setApproval(event.target.checked)} />
            Нужно согласование партнёра
          </label>
          <label className="kf-field">
            <span>Инструкции</span>
            <textarea className="kf-input kf-hubform__area" rows={5} maxLength={8000} value={instructions} onChange={(event) => setInstructions(event.target.value)} />
          </label>
          <label className="kf-field">
            <span>Чек-лист — каждый пункт с новой строки</span>
            <textarea className="kf-input kf-hubform__area" rows={3} value={checks} placeholder={'Изучить договор\nПодготовить комментарии'} onChange={(event) => setChecks(event.target.value)} />
          </label>
          {reading ? <AttachPicker item={reading} withMessage={withMessage} setWithMessage={setWithMessage} picked={picked} setPicked={setPicked} /> : null}
          {formError ? <p className="kf-alert kf-alert--error" role="alert">{formError}</p> : null}
          <div className="kf-hubform__actions">
            <button type="button" className="kf-btn" disabled={busy} onClick={() => setMode('home')}>Отмена</button>
            <button type="submit" className="kf-btn kf-btn--primary kf-btn--wide" disabled={busy}>
              <Icon name="plus" size={14} />{busy ? 'Создаём…' : 'Создать задачу'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (mode === 'attach' && reading) {
    return (
      <div className="kf-panel" role="tabpanel" aria-label="Добавить письмо к задаче" hidden={!active}>
        <form className="kf-hubform" onSubmit={(event) => { event.preventDefault(); submitAttach(); }}>
          <header className="kf-hubform__head">
            <button type="button" className="kf-iconbtn" aria-label="Назад" onClick={() => setMode('home')}><Icon name="back" /></button>
            <h2>Добавить письмо к задаче</h2>
          </header>
          <div className="kf-filter">
            <Icon name="search" size={14} />
            <input className="kf-input kf-input--bare" value={taskQuery} autoFocus placeholder="Название, проект или исполнитель" aria-label="Поиск задачи" onChange={(event) => setTaskQuery(event.target.value)} />
          </div>
          <ul className="kf-tasks kf-tasks--pick" aria-label="Задачи">
            {pickable.map((task) => (
              <TaskRow key={task.id} task={task} selected={chosen?.id === task.id} pickLabel="Выбрать задачу" onPick={setChosen} />
            ))}
            {!pickable.length ? <li className="kf-empty">{lists ? 'Открытых задач не найдено' : 'Загружаем задачи…'}</li> : null}
          </ul>
          <label className="kf-field">
            <span>Комментарий в задаче</span>
            <textarea className="kf-input kf-hubform__area" rows={3} maxLength={8000} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <AttachPicker item={reading} withMessage={withMessage} setWithMessage={setWithMessage} picked={picked} setPicked={setPicked} />
          {formError ? <p className="kf-alert kf-alert--error" role="alert">{formError}</p> : null}
          <div className="kf-hubform__actions">
            <button type="button" className="kf-btn" disabled={busy} onClick={() => setMode('home')}>Отмена</button>
            <button type="submit" className="kf-btn kf-btn--primary kf-btn--wide" disabled={busy || !chosen}>
              <Icon name="link" size={14} />{busy ? 'Добавляем…' : 'Добавить к задаче'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const current = lists ? lists[view] : null;
  const visible = current ? current.filter((task) => !task.archived && (showDone || !isDone(task))) : [];
  const doneCount = current ? current.filter((task) => !task.archived && isDone(task)).length : 0;
  const openCount = (rows: HubTask[] | undefined) => (rows ?? []).filter((task) => !task.archived && !isDone(task)).length;
  const lateCount = current ? current.filter((task) => !task.archived && isOverdue(task)).length : 0;

  return (
    <div className="kf-panel" role="tabpanel" aria-label="Legal Hub" hidden={!active}>
      {created ? (
        <div className="kf-hubdone" role="status">
          <Icon name="check" size={15} />
          <span className="kf-hubdone__text">Задача «{created.title}» создана</span>
          <button type="button" className="kf-link" onClick={() => openTask(created)}>Открыть</button>
          <button type="button" className="kf-iconbtn" aria-label="Скрыть" onClick={() => setCreated(null)}><Icon name="close" size={13} /></button>
        </div>
      ) : null}

      {reading ? (
        <Section title="По этому письму" icon="mail" className="kf-hubmail">
          {linked === 'loading' ? <p className="kf-empty">Ищем задачи…</p> : linked.length ? (
            <ul className="kf-tasks">
              {linked.map((task) => <TaskRow key={task.id} task={task} pickLabel="Открыть в Legal Hub" onPick={openTask} />)}
            </ul>
          ) : <p className="kf-empty">Задач по этому письму и переписке пока нет.</p>}
          <div className="kf-hubform__actions">
            <button type="button" className="kf-btn kf-btn--primary kf-btn--wide" disabled={busy} onClick={startCreate}>
              <Icon name="plus" size={14} />Создать задачу
            </button>
            <button type="button" className="kf-btn" disabled={busy} onClick={startAttach} title="Добавить письмо и вложения в существующую задачу">
              <Icon name="link" size={14} />К задаче
            </button>
          </div>
        </Section>
      ) : (
        <button type="button" className="kf-btn kf-btn--primary" disabled={busy} onClick={startCreate}>
          <Icon name="plus" size={14} />Новая задача
        </button>
      )}

      <div className="kf-seg" role="tablist" aria-label="Мои задачи">
        {([['mine', 'Мои задачи'], ['review', 'На проверке']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={`kf-chip${view === id ? ' is-on' : ''}`} onClick={() => setView(id)}>
            <span>{label}</span>
            {lists ? <span className="kf-hubcount">{openCount(lists[id])}</span> : null}
          </button>
        ))}
      </div>

      {listError ? (
        <p className="kf-alert kf-alert--error">
          {listError}{' '}
          <button type="button" className="kf-link" onClick={() => void loadLists()}>Повторить</button>
        </p>
      ) : null}
      {!lists && !listError ? <p className="kf-empty">Загружаем задачи…</p> : null}
      {lists ? (
        <>
          {lateCount ? <p className="kf-hublate">Просрочено: {lateCount}</p> : null}
          <ul className="kf-tasks">
            {visible.map((task) => <TaskRow key={task.id} task={task} pickLabel="Открыть в Legal Hub" onPick={openTask} />)}
          </ul>
          {!visible.length ? <p className="kf-empty">{view === 'mine' ? 'Открытых задач нет.' : 'Нет задач, ожидающих вашей проверки.'}</p> : null}
          {doneCount ? (
            <button type="button" className="kf-link kf-hubmore" onClick={() => setShowDone((value) => !value)}>
              {showDone ? 'Скрыть утверждённые' : `Показать утверждённые (${doneCount})`}
            </button>
          ) : null}
        </>
      ) : null}
      <button type="button" className="kf-link kf-hubmore" onClick={() => openInBrowser(`${hubOrigin.replace(/\/+$/, '')}/legal-hub`)}>
        <Icon name="open" size={12} /> Открыть Legal Hub
      </button>
    </div>
  );
}
