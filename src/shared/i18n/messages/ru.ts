import type { TodoPageMessages } from '../todoPageMessages';
import type { TimeTrackingPageMessages } from '../timeTrackingPageMessages';
import type { ContactsPageMessages } from '../contactsPageMessages';
import type { FileManagerPageMessages } from '../fileManagerPageMessages';


const timeTrackingPageStub = {} as TimeTrackingPageMessages;
const todoPageStub = {} as TodoPageMessages;
const contactsPageStub = {} as ContactsPageMessages;
const fileManagerPageStub = {} as FileManagerPageMessages;

export const ruMessages: Messages = {
    brand: {
        title: 'Тикет-система',
        subtitle: 'Kosta Legal',
        windowTitle: 'Тикет-система · Kosta Legal',
        homeAria: 'На главную · Kosta Legal',
    },
    common: {
        goTo: 'Перейти',
        cancel: 'Отмена',
        user: 'Пользователь',
        department: 'Отдел',
        loading: '…',
    },
    homeHub: {
        reorderHint: 'Перетащите плитку за ручку ⋮⋮, чтобы изменить порядок',
        dragTileAria: 'Изменить порядок',
        unreadMessagesAria: '{count} непрочитанных сообщений',
        forReviewPendingBadgeAria: '{count} отчётов ожидают вашей подписи',
        correspondencePendingBadgeAria: '{count} писем требуют вашего внимания',
        vacationToDecideBadgeAria: '{count} заявок на отпуск ждут вашего согласования',
        vacationMinePendingBadgeAria: '{count} ваших заявок на рассмотрении',
        expensesPayBadgeAria: '{count} расходов ждут подтверждения возмещения',
        expensesModerationBadgeAria: '{count} заявок на согласование расходов',
        todoInvitesBadgeAria: '{count} приглашений на доски',
        internalPortal: 'Внутренний портал',
        searchPlaceholder: 'Найти раздел…',
        searchClear: 'Очистить поиск',
        searchEmpty: 'Разделы не найдены',
        greetingSubtitle: 'Выберите нужный раздел ниже или воспользуйтесь поиском в шапке.',
        treeRedecorate: 'Нарядить ёлку заново',
        santaOpen: 'Тайный Санта',
        santaTitle: 'Тайный Санта',
        santaPlayTab: 'Игра',
        santaAdminTab: 'Настройки',
        santaBudget: 'Бюджет',
        santaExchange: 'До обмена подарками',
        santaExchangeDay: 'Обмен подарками {date}',
        santaDaysLeft: '{count} дн.',
        santaToday: 'Обмен подарками сегодня!',
        santaUnitDays: 'дн',
        santaUnitHours: 'ч',
        santaUnitMinutes: 'мин',
        santaUnitSeconds: 'сек',
        santaReveal: 'Узнать подопечного',
        santaSpinning: 'Выбираем…',
        santaYourGiftee: 'Ваш подопечный',
        santaReplay: 'Прокрутить ещё раз',
        santaSecret: 'Это видите только вы. Кто кому выпал, не знает никто, даже администратор.',
        santaPress: 'Нажмите кнопку — имя появится через несколько секунд',
        santaNotParticipant: 'Вы не участвуете в этой игре.',
        santaNotDrawn: 'Жеребьёвка ещё не проведена — загляните позже.',
        santaNoGame: 'Игра ещё не создана.',
        santaLoadError: 'Не удалось загрузить игру',
        santaClose: 'Закрыть',
        santaRoom: 'Комната',
        santaPeopleCount: 'Участников',
        santaAnon: 'Кто кому дарит, не видит никто',
        santaDayForms: 'день|дня|дней',
        santaShowName: 'Показывать имя',
        santaNameHidden: 'Имя скрыто — включите глаз, чтобы увидеть',
        santaSecretShort: 'Подарок — сюрприз, держите в секрете',
        santaGameName: 'Название',
        santaBudgetField: 'Бюджет подарка',
        santaExchangeField: 'Дата обмена',
        santaParticipants: 'Участники: {count}',
        santaSearch: 'Поиск сотрудника',
        santaSelectShown: 'Выбрать найденных',
        santaClearAll: 'Снять всех',
        santaSave: 'Сохранить',
        santaSaved: 'Сохранено',
        santaDraw: 'Провести жеребьёвку',
        santaReset: 'Сбросить жеребьёвку',
        santaResetConfirm: 'Сбросить жеребьёвку? Все пары будут удалены, участникам придётся узнавать подопечных заново.',
        santaDrawConfirm: 'Провести жеребьёвку для {count} участников? После этого состав нельзя менять без сброса.',
        santaStatusDraft: 'Жеребьёвка не проведена',
        santaStatusDrawn: 'Жеребьёвка проведена · узнали {revealed} из {total}',
        santaMinPeople: 'Нужно минимум 3 участника',
        santaLocked: 'Жеребьёвка проведена: текущих участников убрать нельзя, но можно добавить новых — отметьте их и сохраните.',
        santaAddConfirm: 'Добавить в игру: {count}? Новые игроки встанут в общий круг, пары тех, кто уже узнал получателя, не изменятся.',
        santaAdded: 'Игроки добавлены',
        greeting: {
            morning: 'Доброе утро',
            afternoon: 'Доброго дня',
            evening: 'Добрый вечер',
        },
        sections: {
            daily: 'Ежедневная работа',
            finance: 'Документы и финансы',
            team: 'Команда и ресурсы',
        },
    },
    itSecurityPage: {
        subtitle: 'Журнал контроля файлов',
    },
    legalHub: {
        navAria: 'Навигация Legal Hub',
        workspace: 'Рабочее пространство',
        sideMine: 'Моя работа',
        sideTeam: 'Команда',
        sideMatters: 'Проекты',
        projectSearch: 'Поиск проекта',
        projectSearchEmpty: 'Ничего не найдено',
        projectLocked: 'Нет доступа',
        projectDisplay: 'Отображение проектов',
        projectDisplayHideLocked: 'Скрывать проекты без доступа',
        projectFolders: 'Папки',
        projectFolderNew: 'Новая папка',
        projectFolderName: 'Название папки',
        projectFolderDelete: 'Удалить',
        projectFolderColor: 'Цвет папки',
        projectFolderProjects: 'Проекты',
        projectFolderColorSlate: 'Серый',
        projectFolderColorInk: 'Тёмный',
        projectFolderColorAccent: 'Синий',
        projectFolderColorWarning: 'Янтарный',
        projectFolderColorSuccess: 'Зелёный',
        projectFolderColorError: 'Красный',
        projectFoldersEmpty: 'Папок пока нет. Создайте папку и отметьте проекты, которые в неё входят.',
        projectFolderLoose: 'Без папки',
        projectNoClient: 'Без клиента',
        reorder: 'Переместить',
        archive: 'Архив',
        unarchive: 'Разархивировать',
        sideReview: 'Мои проверки',
        myTasks: 'Мои задачи',
        reviewQueue: 'Очередь проверки',
        projects: 'Карта проектов',
        projectsHint: 'Этапы всех проектов команды. Нажмите на проект, чтобы открыть его доску',
        projectsEmpty: 'По этим фильтрам проектов нет.',
        projectsBoardEmpty: 'На доске этого проекта пока нет задач.',
        projectsBoard: 'Доска проекта',
        projectsBack: 'Карта проектов',
        projectsMap: 'Карта проекта',
        projectsMapHint: 'Стадии и направления — где сейчас находится работа',
        projectsHealthRisk: 'Под риском',
        projectsHealthChanges: 'Нужны правки',
        projectsHealthReview: 'На проверке',
        projectsHealthWait: 'Внешнее ожидание',
        projectsHealthActive: 'В работе',
        projectsHealthEmpty: 'Нет задач',
        projectsNext: 'Ближайший срок {date} — {title}',
        projectsOpenTasks: 'Задачи',
        projectsInReview: 'На проверке',
        projectsOverdue: 'Просрочено',
        projectsTaskCount: '{count} задач',
        projectsWorkstreams: '{count} направлений',
        queueHint: 'Отправленные документы и ход проверки',
        queueApproved: 'Одобрено',
        queueApprovedMeta: 'за {count} дн.',
        queueAlert: 'Просрочено · {count}',
        queueNudge: 'Напомнить',
        queueNudged: 'Напомнили',
        queueFix: 'Исправить',
        queueSubmitted: 'Отправлено {date}',
        queueTarget: 'Срок {date}',
        queueApprovedOn: 'Одобрено {date}',
        queueAllProjects: 'Все проекты',
        queueAllReviewers: 'Все проверяющие',
        queueAllStatuses: 'Все статусы',
        queueDaysLeft: 'ещё {count} д',
        queueDueNow: 'срок сегодня',
        queueOverdueDays: 'просрочено {count} д',
        queueEmpty: 'В этой очереди ничего нет.',
        queueNote: 'Нужно поправить замечания: раздел 3 расходится с графиком обеспечения, определения нужно обновить.',
        allTeam: 'Вся команда',
        searchPlaceholder: 'Задачи, проекты, люди…',
        viewAsMe: 'Мои данные',
        viewAsAria: 'Чьи данные смотреть',
        openMenu: 'Открыть меню',
        closeMenu: 'Закрыть меню',
        collapseSidebar: 'Свернуть меню',
        expandSidebar: 'Развернуть меню',
        pinSidebar: 'Закрепить меню',
        unpinSidebar: 'Открепить меню',
        teamLoading: 'Загрузка команды…',
        teamError: 'Не удалось загрузить команды.',
        memberMissing: 'Сотрудник не найден.',
        memberStats: 'Статистика',
        memberStatsLoad: 'Загрузка недели',
        memberStatsMinutes: 'Минуты проверки',
        memberStatsAvg: 'В среднем {count} мин',
        memberStatsByStatus: 'По статусам',
        memberStatsByPriority: 'По приоритету',
        memberStatsByProject: 'По проектам',
        memberStatsByStream: 'По направлениям',
        memberStatsDeadlines: 'Сроки',
        memberStatsLater: 'Позже',
        memberStatsNone: 'Нет',
        memberStatsWithReviewer: 'С проверяющим',
        memberReports: 'Отчёты',
        memberReportsTitle: 'Отчёты · {name}',
        teamForbidden: 'Недостаточно прав, чтобы показать команды.',
        teamEmpty: 'Вы пока не руководите командой в учёте времени.',
        teamNoMembers: 'В команде пока нет участников.',
        teamNoMatch: 'В команде никого не найдено.',
        memberTasks: '— задач',
        memberHours: '{used} ч / {cap} ч',
        memberPercent: '—',
        statusInProgress: 'В работе',
        statusWaiting: 'Внешнее ожидание',
        statusReview: 'На проверке',
        statusChanges: 'Нужны правки',
        statusReviewing: 'Повторная проверка',
        workloadTitle: 'Загрузка команды',
        workloadHint: 'Нажмите на человека, чтобы выделить карточку',
        utilisationTitle: 'Утилизация команды',
        deadlinesTitle: 'Ближайшие сроки',
        deadlinesEmpty: 'Сроков пока нет',
        utilAssociateReview: 'Проверка ассоциата',
        utilPartnerReview: 'Проверка партнёра',
        utilTodo: 'К выполнению',
        utilEmpty: 'Нет данных',
        utilCollapse: 'Свернуть утилизацию',
        utilExpand: 'Развернуть утилизацию',
        factTasks: 'Задачи',
        factHours: 'Часы за неделю',
        factCapacity: 'норма {hours} ч',
        statTasks: 'Активные задачи',
        statProjects: 'Проекты',
        statReview: 'Ожидают проверки',
        statDue: 'Срок на этой неделе',
        utilTotal: 'Всего задач',
        utilTipCount: '{count} задач',
        mockDeadline1: 'Правки к договору',
        mockDeadline2: 'Ответ на запрос документов',
        mockDeadline3: 'Пакет на проверку',
        mockDeadline4: 'Внутренний меморандум',
        mockWhenToday: 'Сегодня',
        mockWhenTomorrow: 'Завтра',
        mockWhenFriday: 'Пятница',
        mockWhenMonday: 'Понедельник',
        tempAdd: 'Временный сотрудник',
        tempTitle: 'Временный доступ',
        tempHint: 'Можно выбрать только сотрудника фирмы. Сторонние люди в список не попадают. Доступ заканчивается в выбранный день.',
        tempEmployee: 'Сотрудник',
        tempEmployeeSearch: 'Поиск по имени или почте',
        tempEmployeeEmpty: 'В списке никого нет',
        tempPickRequired: 'Выберите сотрудника.',
        tempTeam: 'Команда',
        tempName: 'Имя',
        tempEmail: 'Эл. почта',
        tempPosition: 'Должность',
        tempPositionDefault: 'Временный сотрудник',
        tempUntil: 'Доступ до',
        tempAccess: 'Что можно',
        tempCanTasks: 'Свои задачи',
        tempCanTime: 'Учёт времени по своим задачам',
        tempCanComments: 'Комментарии к своим задачам',
        tempDenied: 'Закрыто',
        tempNoFinance: 'Финансы и счета',
        tempNoAdmin: 'Администрирование',
        tempNoTeam: 'Чужие дела и вся команда',
        tempCancel: 'Отмена',
        tempSave: 'Добавить',
        tempUntilBadge: 'До {date}',
        tempNameRequired: 'Укажите имя.',
        tempEmailInvalid: 'Укажите почту.',
        tempDateRequired: 'Укажите дату окончания доступа.',
        tempDatePast: 'Дата окончания не может быть в прошлом.',
        viewAria: 'Вид списка',
        viewCards: 'Карточки',
        viewDetails: 'Детали',
        taskColProject: 'Проект',
        taskColTitle: 'Задача / документ',
        taskColWorkstream: 'Направление',
        taskColOwner: 'Ответственный',
        taskColReviewer: 'Проверяющий',
        taskColStatus: 'Статус',
        taskColPriority: 'Приоритет',
        taskColReview: 'Срок проверки',
        taskColClient: 'Срок клиента',
        taskColEstimate: 'Оценка',
        taskFilterAll: 'Все',
        taskFilterReset: 'Сбросить',
        taskEmpty: 'По этим фильтрам задач нет.',
        taskShown: 'Показано {count}',
        taskStatusPartner: 'Проверка партнёра',
        taskStatusAssociate: 'Проверка ассоциата',
        taskStatusTodo: 'К выполнению',
        taskPriorityHigh: 'Высокий',
        taskPriorityNormal: 'Средний',
        taskPriorityLow: 'Низкий',
        taskOverdue: 'просрочено {count} д',
        taskDaysLeft: 'ещё {count} д',
        taskToday: 'сегодня',
        taskMinutes: '{count} мин',
        taskAutoRouted: 'Автомаршрут',
        taskNoReviewer: 'Без проверяющего',
        taskMemberTitle: 'Задачи · {name}',
        taskDrawerClose: 'Закрыть',
        taskTabDetails: 'Детали',
        taskTabFiles: 'Файлы',
        taskTabComments: 'Комментарии',
        taskTabHistory: 'История',
        taskFieldOwners: 'Ответственные',
        taskOwnerAdd: 'Добавить ответственного',
        taskOwnerRemove: 'Убрать из ответственных',
        taskFieldOwner: 'Ответственный',
        taskFieldReviewer: 'Проверяющий',
        taskFieldInternal: 'Внутренний срок',
        taskFieldReview: 'Срок проверки',
        taskFieldClient: 'Срок клиента',
        taskFieldApproval: 'Согласование партнёра',
        taskApprovalRequired: 'Требуется',
        taskApprovalNo: 'Не требуется',
        taskFieldMinutes: 'Оценка, мин',
        taskFieldInstructions: 'Инструкции / следующий шаг',
        taskChecklist: 'Чеклист',
        taskChecklistProgress: '{done} из {total}',
        taskAssign: 'Назначить',
        taskReviewerDefaultMe: 'Вы — по умолчанию',
        layoutToRu: 'Перевести в русскую раскладку (ghbdtn → привет). Если выделить часть текста — только её',
        layoutToEn: 'Перевести в английскую раскладку (руддщ → hello). Если выделить часть текста — только её',
        taskDateEmpty: 'Не задан',
        taskEstimateEmpty: 'Не задана',
        taskOverdueMark: 'просрочено',
        taskInstructionsPh: 'Что нужно сделать дальше',
        taskImportantChip: 'Важное',
        taskCheckAdd: 'Добавить пункт',
        taskCheckAddBtn: 'Добавить',
        taskCheckComment: 'Комментарий',
        taskCheckFile: 'Файл',
        taskCheckDelete: 'Удалить пункт',
        taskCheckDeleteConfirm: 'Нажмите ещё раз, чтобы удалить пункт',
        taskCheckDeleteAsk: 'Удалить?',
        taskCheckEdit: 'Изменить пункт',
        taskCheckNote: 'Комментарий к пункту',
        taskCheckClearFile: 'Убрать файл',
        taskCheckClearNote: 'Убрать комментарий',
        taskFilesTitle: 'Файлы',
        taskFilesCount: '{count} файл.',
        taskFilesEmpty: 'Файлов пока нет.',
        taskAddFiles: 'Добавить файлы',
        taskSendReview: 'Отправить на проверку',
        taskMarkWaiting: 'Внешнее ожидание',
        taskAddComment: 'Комментарий',
        taskImportant: 'Важно',
        taskFromAssociate: 'От ассоциата',
        taskMarkImportant: 'Отметить важным',
        taskReviewStatus: 'Статус проверки',
        taskStageSubmitted: 'Отправлено',
        taskStageAssociate: 'Проверка ассоциата',
        taskStagePartner: 'Согласование партнёра',
        taskStageApproved: 'Одобрено',
        taskStageCompleted: 'Завершено',
        taskFieldReviewers: 'Проверяющие',
        taskReviewerAdd: 'Добавить проверяющего',
        taskReviewerRemove: 'Убрать из проверяющих',
        taskReviewerAccepted: 'Принял(а) работу',
        cardAcceptedPartly: 'Ваше решение учтено — работу должны принять все проверяющие',
        taskNotifyReviewer: 'Уведомить проверяющего',
        taskWithdraw: 'Отозвать',
        taskReviewerOnly: 'Одобрить документ может только назначенный проверяющий.',
        taskReviewerEmpty: 'Пока не назначен',
        taskCommentPlaceholder: 'Написать комментарий',
        taskCommentSend: 'Отправить',
        taskCommentsEmpty: 'Напишите команде — сообщение увидят участники задачи.',
        taskYou: 'Вы',
        taskFileToday: 'Сегодня',
        taskSaveError: 'Не удалось сохранить задачу',
        taskFileError: 'Не удалось загрузить файл',
        archiveUnpacked: 'Из архива «{name}» добавлено файлов: {count}',
        archiveEmpty: 'В архиве нет файлов',
        archiveLocked: 'под паролем',
        archiveKeptWhole: 'Архив «{name}» добавлен целиком: {reason}',
        archiveSkipped: 'Не добавлены: {list}',
        taskFileDownload: 'Скачать',
        taskFilePreviewLoading: 'Загрузка…',
        taskFilePreviewFail: 'Не удалось открыть файл',
        taskFilePreviewNone: 'Этот файл нельзя показать здесь. Скачайте его.',
        taskReviewNeedsFile: 'Добавьте файл, чтобы отправить на проверку',
        taskReviewNeedsPerson: 'Назначьте партнёра или ассоциата',
        taskReviewNeedsPartner: 'Для передачи выберите партнёра',
        taskCommentAttach: 'Прикрепить файл',
        taskHistCreated: 'Задача создана',
        taskHistStarted: 'Работа начата',
        taskHistReview: 'Отправлено на проверку',
        taskHistFile: 'Файл добавлен',
        taskHistComment: 'Комментарий добавлен',
        taskHistTaken: 'Принята в работу',
        taskHistSubmitted: 'Отправлена на проверку',
        taskHistReturned: 'Возвращена на доработку',
        taskHistApproved: 'Работа принята',
        taskHistAccepted: 'Проверяющий принял работу',
        remind: 'Напомнить',
        remindReviewer: 'Напомнить проверяющему',
        remindAssignee: 'Напомнить ответственному',
        remindSentReviewer: 'Напоминание отправлено проверяющему',
        remindSentReviewers: 'Напоминание отправлено проверяющим',
        remindSentAssignee: 'Напоминание отправлено ответственному',
        remindSentAssignees: 'Напоминание отправлено ответственным',
        remindFailed: 'Не удалось отправить напоминание',
        taskHistReminded: 'Напоминание',
        taskHistCompleted: 'Задача завершена',
        taskHistReassigned: 'Передана другому исполнителю',
        taskHistEdited: 'Задача изменена',
        taskEditTitle: 'Изменить название',
        actTake: 'Взять в работу',
        actSubmit: 'На проверку',
        actReturn: 'Вернуть на доработку',
        actApprove: 'Утвердить',
        actComplete: 'Завершить задачу',
        actReassign: 'Сменить исполнителя',
        actReviewer: 'Проверяющий',
        actReassignOne: 'Заменится только {name}, остальные ответственные останутся.',
        actAssignee: 'Новый исполнитель',
        actPickPerson: 'Выберите сотрудника из команды',
        actReturnPh: 'Что нужно доработать',
        actCommentPh: 'Комментарий (необязательно)',
        actConfirm: 'Подтвердить',
        actCancel: 'Отмена',
        actOnlyTeam: 'Можно выбрать только сотрудников ваших команд, включая временных.',
        actDone: 'Готово',
        actTitle: 'Что сделать с задачей',
        actTakeHint: 'Возьмите задачу, когда начнёте ею заниматься. Коллеги увидят, что она в работе.',
        actSubmitHint: 'Работа готова? Проверяющий получит уведомление и посмотрит результат.',
        actSubmitPickHint: 'Работа готова? Выберите, кто её проверит. Этот человек получит уведомление.',
        actSubmitGo: 'Отправить',
        actReturnHint: 'Напишите, что исправить. Задача вернётся исполнителю, он получит уведомление.',
        actApproveHint: 'Подтвердите, что замечаний нет. Исполнитель получит уведомление.',
        actApproveEarly: 'Утвердить сразу',
        actApproveEarlyHint: 'Задача будет утверждена сразу, без отправки на проверку. Исполнитель получит уведомление.',
        actCompleteHint: 'Результат уже у клиента? Завершите задачу.',
        actReassignHint: 'Задачей займётся другой сотрудник. Она вернётся в «К выполнению», новый исполнитель получит уведомление.',
        actReassignManyHint: 'Один из ответственных передаст своё место другому сотруднику. Этап задачи не изменится.',
        actReassignGo: 'Сменить исполнителя',
        mapTitle: 'Этапы проектов',
        mapHint: 'Где сейчас каждый проект: этап, где больше всего открытых задач, просрочки и ближайший срок.',
        mapEmpty: 'Пока нет задач в проектах команды',
        mapStageTodo: 'К работе',
        mapStageProgress: 'В работе',
        mapStageWait: 'Ожидание',
        mapStageReview: 'Проверка',
        mapStageChanges: 'Доработка',
        mapStageDone: 'Готово',
        mapNow: 'Сейчас',
        mapTasks: '{done} из {total} задач готово',
        mapOverdue: 'Просрочено: {count}',
        mapNextDue: 'Ближайший срок: {date}',
        statsTitle: 'Статистика команды',
        statsOpen: 'Открыто',
        statsOverdue: 'Просрочено',
        statsDueWeek: 'Срок на неделе',
        statsReview: 'На проверке',
        statsChanges: 'На доработке',
        statsDone30: 'Готово за 30 дней',
        statsReturned30: 'Возвратов за 30 дней',
        tempRevoke: 'Отозвать доступ',
        tempSaved: 'Временный доступ выдан',
        tempRevoked: 'Доступ отозван',
        groupNoProject: 'Без проекта',
        groupCount: '{count} задач',
        taskHistStatus: 'Статус: {status}',
        myTasksHint: 'Сроки, загрузка и движение задач по проектам',
        myTasksNew: 'Новая задача',
        myTasksColumn: 'Колонка',
        myTasksColumnName: 'Название колонки',
        myTasksColumnAdd: 'Добавить',
        myTasksColumnRemove: 'Удалить колонку',
        myTasksColumnCollapse: 'Свернуть колонку',
        myTasksColumnExpand: 'Развернуть колонку',
        myTasksAttention: 'Нужно внимание · {count}',
        myTasksFocus: 'Показать эти',
        myTasksByProject: 'По проектам',
        myTasksByStatus: 'По статусу',
        myTasksFilterWaiting: 'Ожидание',
        myTasksFilterDates: 'Сроки',
        myTasksDatesOverdue: 'Просроченные',
        myTasksDatesWeek: 'На этой неделе',
        myTasksShowDone: 'Показать завершённые',
        myTasksClear: 'Сбросить',
        myTasksDrop: 'Перетащите задачу сюда',
        myTasksIntro: 'Всё, что на вас, по всем делам. Сверху — самые ранние сроки клиента.',
        myTasksEmptyTitle: 'Задач нет',
        myTasksEmptyText: 'Когда вам назначат задачу, она появится здесь.',
        queueIntro: 'Документы, которые ждут вашего решения: одобрить, передать дальше или вернуть с замечанием.',
        queueEmptyTitle: 'Очередь пуста',
        queueEmptyText: 'Новых документов на проверку нет.',
        viewBoard: 'Доска',
        viewMap: 'Карта проекта',
        matterPrivate: 'Конфиденциально · адвокатская тайна',
        matterApproved: 'Утверждено {done} из {total}',
        matterDoneCol: 'Утверждено',
        myTasksSubDone: 'Готово к отправке клиенту',
        matterCompletedCol: 'Завершено',
        myTasksSubCompleted: 'Результат направлен клиенту',
        filterLabels: 'Все метки',
        shownCount: 'Показано {shown} из {total}',
        mapOpen: 'Открытых задач',
        mapLawyers: 'В работе у юристов',
        mapReview: 'На проверке',
        mapWaiting: 'Ждём ответа',
        mapLate: 'Просрочено',
        mapApproved: 'Утверждено',
        mapWhere: 'Где сейчас работа',
        mapWhereLead: 'Сколько задач на каждом этапе цепочки согласования',
        mapStreams: 'Направления и этапы',
        mapDeadlines: 'Сроки клиента',
        dlLate: 'Просрочено',
        dlSoon: 'Сегодня и завтра',
        dlWeek: 'На этой неделе',
        dlLater: 'Позже',
        queueDueOverdue: 'Просрочено',
        queueDueToday: 'Сегодня',
        queueDueTomorrow: 'Завтра',
        queueDueWeek: 'На этой неделе',
        queueDueLater: 'Позже',
        queueDueSubOverdue: 'Срок клиента уже прошёл',
        queueDueSubToday: 'Сдать сегодня',
        queueDueSubTomorrow: 'Сдать завтра',
        queueDueSubWeek: 'Осталось от 2 до 7 дней',
        queueDueSubLater: 'Дальше недели',
        myTasksWaitClient: 'Ожидание клиента',
        myTasksWaitGov: 'Ожидание госорганов',
        myTasksSubWaitClient: 'Документы, ответы, подписи от клиента',
        myTasksSubWaitGov: 'Хокимият, министерства, регулятор, кадастр',
        myTasksHold: 'На паузе',
        myTasksSubHold: 'Работа приостановлена — вернёмся позже',
        myTasksSubAssociate: 'Двигает только проверяющий',
        myTasksSubPartner: 'Утверждает только партнёр',
        myTasksSubChanges: 'Вернули с замечаниями',
        myTasksUrgent: 'Срочно',
        myTasksOnReview: 'На проверке у {name}',
        myTasksAddCard: 'Добавить карточку',
        myTasksCardPh: 'Например: подготовить проект доверенности',
        myTasksWaitClientWho: 'Клиент',
        myTasksWaitGovWho: 'Орган',
        myTasksHoursShort: '{count} ч',
        myTasksColEmpty: 'Здесь пока ничего нет',
        myTasksDragHint: 'Карточки можно перетаскивать между «К выполнению», «В работе» и «Внешнее ожидание». Проверка сдвигается, когда задачу отправляют или проверяющий принимает решение.',
        myTasksEmpty: 'По этим фильтрам задач нет.',
        myTasksExpand: 'Развернуть все',
        myTasksCollapse: 'Свернуть все',
        myTasksTitle: 'Название',
        myTasksTitlePh: 'Например, правка договора',
        myTasksHours: 'Оценка работы, ч',
        myTasksApproval: 'Обязательное согласование партнёра',
        myTasksInstructionsPh: 'Что именно нужно сделать?',
        myTasksCancel: 'Отмена',
        myTasksCreate: 'Создать задачу',
        myTasksCreating: 'Создаём…',
        myTasksTitleRequired: 'Укажите название.',
        myTasksProjectRequired: 'Выберите проект.',
        myTasksDateRequired: 'Укажите срок клиента.',
        myTasksProgress: '{done} из {total} готово',
        myTasksCountOne: '{count} задача',
        myTasksCountFew: '{count} задачи',
        myTasksCountMany: '{count} задач',
        myTasksWaitingFor: 'Ожидание: {name}',
        myTasksFollowDue: 'Пора напомнить',
        myTasksFollowOn: 'Напоминание {date}',
        myTasksImportant: 'Важно',
        myTasksLate: 'Просрочено',
        boardLate: 'просрочено: {count}',
        boardFilters: 'Фильтры',
        boardFilterLate: 'Просроченные',
        boardFilterUrgent: 'Срочные',
        boardHideEmpty: 'Скрыть пустые колонки',
        boardHiddenCount: 'Скрыто колонок: {count}',
        boardMoveColumn: 'Переместить колонку',
        boardAddColumn: 'Добавить колонку',
        boardColumnName: 'Название колонки',
        boardRemoveColumn: 'Удалить колонку',
        boardMenu: 'Дополнительно',
        boardRename: 'Переименовать доску',
        boardBg: 'Фон рабочей области',
        boardRemoveBg: 'Убрать фон',
        boardMembers: 'Участники доски',
        boardMembersEmpty: 'На этой доске пока никого нет.',
        boardExport: 'Экспорт данных',
        boardImport: 'Импорт данных',
        boardDelete: 'Удалить доску',
        boardDeleteConfirm: 'Сбросить доску? Локальные колонки, название, фон и изменения карточек пропадут.',
        boardBgTooBig: 'Выберите изображение меньше 2,5 МБ.',
        boardImportBad: 'Этот файл не похож на экспорт доски.',
        boardViewBoard: 'Доска',
        boardViewList: 'Список',
        boardAllProjects: 'Все проекты',
        boardAllStatuses: 'Все статусы',
        boardAllStreams: 'Все направления',
        boardAllOwners: 'Все ответственные',
        boardAllPriorities: 'Все приоритеты',
        boardNoMatch: 'Ничего не найдено. Измените фильтры или поиск.',
        cardChecklist: 'Чеклист: {done} из {total}',
        cardFiles: 'Файлы: {count}',
        cardComments: 'Комментарии: {count}',
        cardEstimate: 'Оценка: {count} ч',
        cardWaitClientAny: 'Ждём ответа клиента',
        cardWaitWho: 'Ждём: {name}',
        cardDragHint: 'Перетащите в другую колонку или нажмите, чтобы открыть',
        cardOpen: 'Открыть',
        cardReviewAgain: 'Повторная проверка',
        cardBackToWork: 'Вернуть в работу',
        cardRequestChanges: 'На правки',
        cardUndoMove: 'Отменить перенос',
        boardLoading: 'Загружаем задачи…',
        cardBadgeComments: 'Комментарии',
        cardBadgeFiles: 'Файлы',
        cardBadgeChecks: 'Чек-лист',
        cardMoveTo: 'Переместить в',
        cardWorkflow: 'Проверка и согласование…',
        cardMenuAria: 'Действия с карточкой',
        cardMoveFailed: 'Не удалось переместить задачу — карточка возвращена на место',
        cardMoveLocked: 'На проверку задачи попадают через действия в карточке',
        cardApproved: 'Работа принята — задача в «Утверждено»',
        cardDoneLocked: 'Утверждённую задачу возвращают на доработку из карточки — с комментарием',
        cardApproveDenied: 'Не удалось утвердить задачу — карточка возвращена.',
        cardCompleted: 'Задача завершена — результат направлен клиенту',
        cardCompleteDenied: 'Не удалось завершить задачу — карточка возвращена.',
        cardCompleteNeedsApproval: 'Завершить можно только утверждённую задачу',
        cardCompletedLocked: 'Завершённую задачу возвращают на доработку из карточки — с комментарием',
        boardResetColumns: 'Стандартный порядок колонок',
        stripTitle: 'Этап проекта',
        stripOpenMap: 'Все проекты на карте',
        boardShowArchive: 'Архив',
        teamHint: 'Загрузка, статусы и задачи каждого сотрудника',
        daily: 'Дневная статистика',
        dailyHint: 'Что делал каждый сотрудник команды в выбранный день',
        dailyPrev: 'Предыдущий день',
        dailyNext: 'Следующий день',
        dailyToday: 'Сегодня',
        dailyTime: 'Учёт времени',
        dailyTasks: 'Задачи Legal Hub',
        dailyNoTime: 'Время не внесено',
        dailyNoTasks: 'Действий с задачами нет',
        dailyIdle: 'Без активности',
        dailyHours: '{hours} ч',
        dailyActions: 'Действий: {count}',
        dailyTotals: 'Активных сотрудников: {people} · {hours} ч · действий: {events}',
        dailyEmpty: 'В ваших командах нет сотрудников для просмотра.',
        dailyMon: 'Пн',
        dailyTue: 'Вт',
        dailyWed: 'Ср',
        dailyThu: 'Чт',
        dailyFri: 'Пт',
        dailySat: 'Сб',
        dailySun: 'Вс',
        dailyWeek: 'Неделя',
        dailySame: 'как вчера',
        dailyVsPrev: '{delta} к пред. дню',
        dailyKpiActive: 'Работали',
        dailyKpiHours: 'Часов учтено',
        dailyKpiAvg: 'в среднем {hours} ч на человека',
        dailyKpiActions: 'Действий в задачах',
        dailyKpiTasksTouched: 'задач затронуто: {count}',
        dailyKpiProjects: 'Проектов',
        dailyKpiTop: 'больше всего: {project}',
        dailyTeam: 'Команда',
        dailySortLabel: 'Сортировка',
        dailySortHours: 'По часам',
        dailySortActions: 'По действиям',
        dailySortName: 'По имени',
        dailyOnlyActive: 'Только активные',
        dailyFilterProject: 'Проект: {project}',
        dailyClear: 'Сбросить',
        dailyIdleShort: 'Нет активности',
        dailyOnlyTasks: 'Только задачи',
        dailyActionsShort: 'действ.',
        dailyProjects: 'Проекты дня',
        dailyPeopleShort: 'чел.',
        dailyNoProjects: 'Часов за день не учтено',
        dailyByHour: 'Активность по часам',
        dailyFeed: 'Лента событий',
        dailyNoFeed: 'Действий в задачах не было',
        dailyError: 'Не удалось загрузить статистику за день.',
        dailyTimeDenied: 'Учёт времени недоступен — показаны только задачи.',
        dailyBillable: 'оплачиваемое',
        viewAsBanner: 'Вы смотрите данные: {name}',
        viewAsReset: 'Вернуться к моим',
        navBadgeMyTasks: 'Требуют внимания: {count}',
        navBadgeQueue: 'На проверке: {count}',
        navBadgeProjects: 'Под риском: {count}',
        myTasksAttentionTitle: 'Требуют внимания',
        myTasksAttentionHint: 'Начните с этих задач — у них истёк срок, есть замечания или пора напомнить',
        myTasksAttentionOnly: 'Показать только их',
        myTasksAttentionAll: 'Показать все задачи',
        myTasksAttentionMore: 'и ещё {count}',
        myTasksReviewLate: 'Срок проверки прошёл',
        myTasksShown: 'Показано {shown} из {total}',
        myTasksLocked: 'На проверке — статус меняет проверяющий',
        queueOverdueShow: 'Показать',
        queueOverdueAll: 'Показать все',
        queueStatHint: 'Нажмите на карточку, чтобы отфильтровать',
        projectsAll: 'Все',
        projectsSegment: '{label}: {count}',
        projectsNoDeadline: 'Сроков нет',
        memberBackToTeam: 'Вся команда',
        memberOpen: 'Открыть задачи',
        taskSendFixes: 'Отправить исправления',
        taskPassPartner: 'Передать партнёру',
        taskApprove: 'Одобрить',
        taskApprovedDone: 'Документ одобрен',
    },
    kostaLegalAi: {
        heroTitle: 'С чего начнём?',
        queryLabel: 'Запрос к Kosta Legal AI',
        queryPlaceholder: 'Юридический поиск, анализ и формулировки',
        attachFile: 'Прикрепить файл',
        webSearch: 'Поиск в интернете',
        lawArea: 'Сфера права',
        sources: 'Источники',
        send: 'Отправить запрос',
        pending: 'Готовлю ответ…',
        you: 'Вы',
        assistant: 'Kosta Legal AI',
        errorGeneric: 'Не удалось получить ответ. Попробуйте ещё раз.',
        disclaimer: 'Ответ сформирован ИИ для внутренней работы юристов. Проверьте нормы и факты перед использованием у клиента.',
        commandsTitle: 'Готовые команды',
        commandsSubtitle: 'Сокращают путь от запроса до результата — всё нужное уже настроено.',
        commandsAll: 'Все',
        sidebar: {
            navAria: 'Навигация Kosta Legal AI',
            collapse: 'Свернуть боковую панель',
            expand: 'Развернуть боковую панель',
            createSmartFolder: 'Создать умную папку',
            howToUse: 'Как пользоваться',
            allSmartFolders: 'Все умные папки',
            createChat: 'Создать чат',
            aiTag: 'AI ассистент',
            brandName: 'Kosta Legal',
        },
        lawAreas: {
            civil: 'Гражданское',
            labor: 'Трудовое',
            tax: 'Налоговое',
            corporate: 'Корпоративное',
            ip: 'Интеллектуальная собственность',
        },
        commands: {
            spellCheck: {
                title: 'Проверка правописания',
                description: 'Исправляет орфографию и пунктуацию в тексте',
            },
            caseLaw: {
                title: 'Подбор судебной практики',
                description: 'Находит решения по теме или обстоятельствам дела',
            },
            adCheck: {
                title: 'Проверка рекламных материалов',
                description: 'Анализирует риски в креативах и текстах',
            },
            ocr: {
                title: 'Распознавание текста',
                description: 'Извлекает текст из файлов и сканов',
            },
            claimResponse: {
                title: 'Ответ на претензию',
                description: 'Анализирует переписку и готовит ответ',
            },
            contractAnalysis: {
                title: 'Комплексный анализ договора',
                description: 'Выявляет ключевые условия, сроки и риски',
            },
            styleChange: {
                title: 'Смена стиля текста',
                description: 'Меняет тон с официального на простой и обратно',
            },
            legalDesign: {
                title: 'Дизайн юридических документов',
                description: 'Проверяет структуру, язык и техническое оформление',
            },
        },
    },
    vacationSchedule: {
        attention: {
            toDecide: 'У вас {count} заявок на отпуск, ожидающих согласования.',
            goToDecide: 'Перейти к согласованию →',
            minePending: 'У вас {count} заявок на рассмотрении у партнёра.',
            goToMine: 'Мои заявки →',
            open: 'Открыть',
        },
    },
    attentionBanner: {
        reportsForReview: 'У вас {count} отчётов, ожидающих подписи.',
        reportsGo: 'Сформированные для проверки →',
        expensesPay: 'У вас {count} расходов, ожидающих подтверждения возмещения.',
        expensesPayGo: 'Показать к возмещению →',
        expensesModeration: 'У вас {count} заявок на согласование расходов.',
        expensesModerationGo: 'На согласование →',
        correspondenceOutgoing: 'У вас {count} исходящих писем на проверке.',
        correspondenceIncoming: 'У вас {count} новых входящих, назначенных вам.',
        correspondenceGo: 'Показать →',
        todoInvites: 'У вас {count} приглашений на доски.',
        todoInvitesGo: 'Открыть приглашения →',
        chatUnread: 'У вас {count} непрочитанных сообщений.',
        chatUnreadGo: 'К непрочитанным →',
    },
    nav: {
        home: 'Главная',
        timeTracking: 'Учёт времени',
        expenses: 'Расходы',
        expensesClients: 'Расходы за клиентов',
        expensesPartners: 'Расходы партнёров',
        todo: 'Список дел',
        tickets: 'IT-заявки',
        correspondence: 'Корреспонденция',
        accounting: 'Бухгалтерия',
        hr: 'HR',
        kostaDaily: 'Kosta Daily',
        vacationSchedule: 'График отпусков',
        inventory: 'Инвентаризация',
        admin: 'Админ-панель',
        attendance: 'Посещаемость',
        callSchedule: 'Расписание звонков',
        rules: 'Правила',
        help: 'Помощь',
        faq: 'FAQ',
        contacts: 'Контакты',
        internalCommunication: 'Внутренняя связь',
        itSecurity: 'IT-безопасность',
        kostaLegalAi: 'Kosta Legal AI',
        legalHub: 'Legal Hub',
        fileManager: 'Файловый менеджер',
        sectionsAria: 'Разделы приложения',
    },
    fileManagerPage: fileManagerPageStub,
    pageTitle: {
        login: 'Вход',
        authCallback: 'Выполняется вход',
        ticket: 'Заявка',
        project: 'Проект',
        newProject: 'Новый проект',
        reportPreview: 'Предпросмотр отчёта',
        invoicePreview: 'Предпросмотр счёта',
        invoiceCreate: 'Новый счёт',
        invoiceDetail: 'Счёт',
        outgoingLetterCreate: 'Исходящее письмо',
        outgoingLetterPreview: 'Предпросмотр письма',
        user: 'Пользователь',
        expensesRequests: 'Заявки на расходы',
        expensesReport: 'Отчёт по расходам',
        expensesClients: 'Расходы за клиентов',
        expensesPartners: 'Расходы партнёров',
        expensesPartnersReport: 'Отчёт по расходам партнёров',
    },
    header: {
        themeLight: 'Светлая тема',
        themeDark: 'Тёмная тема',
        themeOnly: 'Тема оформления',
        themeAndProfile: 'Тема оформления и профиль',
        language: 'Язык интерфейса',
        languageRu: 'Русский',
        languageEn: 'English',
        snowfall: 'Снегопад',
        devices: 'Устройства',
        devicesTitle: 'Устройства и сеансы',
        devicesHint: 'Здесь все устройства, с которых выполнен вход в ваш аккаунт. Число устройств не ограничено. Если устройство вам незнакомо — завершите его сеанс.',
        devicesCurrent: 'Это устройство',
        devicesUnknown: 'Неизвестное устройство',
        devicesLastSeen: 'активность: {when}',
        devicesSince: 'вход: {when}',
        devicesNow: 'сейчас',
        devicesEnd: 'Завершить',
        devicesEndOthers: 'Завершить все остальные ({count})',
        devicesClose: 'Закрыть',
        devicesError: 'Не удалось загрузить список устройств',
        userMenu: 'Меню пользователя',
        logout: 'Выйти',
        logoutTitle: 'Выйти из аккаунта?',
        logoutText: 'Сессия будет завершена. Потом нужно будет снова войти в систему.',
        logoutConfirm: 'Выйти',
    },
    sidebar: {
        navAria: 'Навигация',
        expand: 'Развернуть меню',
        collapse: 'Свернуть меню',
        expandShort: 'Развернуть',
        collapseShort: 'Свернуть',
        closeMobile: 'Закрыть меню',
    },
    app: {
        startupError: 'Не удалось загрузить данные. Проверьте подключение и повторите попытку.',
        errorPage: {
            tab: 'дело — соединение',
            caseNo: 'ДЕЛО № {id}',
            filedAt: 'подано {time}',
            act: 'Акт о сбое',
            titleNetwork: 'Связь с сервером прервана',
            titleSession: 'Сессия пользователя истекла',
            titleForbidden: 'Доступ к сервису ограничен',
            titleServer: 'На сервере временные неполадки',
            titleGeneric: 'Что-то пошло не так',
            bodyNetwork:
                'Портал не получил ответ от сервера в отведённое время. Причиной может быть сеть, VPN или истекшая сессия — детали в чеклисте справа.',
            bodySession: 'Сессия истекла. Выйдите и войдите снова или повторите попытку.',
            bodyForbidden: 'Нет доступа к сервису. Обратитесь к администратору.',
            bodyServer: 'На сервере временные неполадки. Попробуйте позже.',
            bodyGeneric: 'Не удалось загрузить данные. Проверьте подключение к интернету или повторите попытку.',
            stamp: 'ПОВТОР ТРЕБУЕТСЯ',
            tagServer: 'СЕРВЕР',
            tagNetwork: 'СЕТЬ',
            tagSession: 'СЕССИЯ',
            checkedTitle: 'Что проверено',
            check: {
                internet: 'Подключение к интернету',
                internetOk: 'активно',
                internetBad: 'нет связи',
                vpn: 'VPN и прокси',
                vpnUnknown: 'не определено',
                session: 'Сессия пользователя',
                sessionExpired: 'истекла',
                sessionUnverified: 'не подтверждена',
            },
            retry: 'Повторить попытку',
            logout: 'Выйти из аккаунта',
        },
    },
    helpPage: {
        title: 'Помощь',
        heroTitle: 'Как мы можем помочь?',
        heroText:
            'Ответы на частые вопросы по офисным задачам: подключение принтера, Wi‑Fi, второго монитора и другое. Не нашли ответ — создайте тикет.',
        faqHeading: 'Офисные задачи',
        faqAria: 'Часто задаваемые вопросы',
        questionLabel: 'Вопрос',
        answerLabel: 'Ответ',
        faq: {
            printer: {
                question: 'Как подключить принтер?',
                answer:
                    'Создайте тикет с темой «Подключение принтера». Укажите модель принтера, кабинет и способ подключения (USB или сеть). IT-специалист установит драйверы и настроит печать.',
            },
            wifi: {
                question: 'Не подключается Wi‑Fi. Что делать?',
                answer:
                    'Проверьте, что выбран правильный SSID офисной сети. Если пароль не подходит или сеть не отображается — создайте тикет «Проблема с Wi‑Fi» с указанием устройства и кабинета.',
            },
            monitor: {
                question: 'Как подключить второй монитор к ноутбуку?',
                answer:
                    'Подключите кабель HDMI или DisplayPort к разъёмам ноутбука и монитора. В Windows нажмите Win+P и выберите «Дублировать» или «Расширить». Если монитор не определяется — проверьте кабель и драйверы видеокарты, при необходимости создайте тикет.',
            },
            access: {
                question: 'Как получить доступ к системе или папке?',
                answer:
                    'Создайте тикет «Выдача доступа» с указанием системы или пути к папке и обоснованием. Запрос согласуется с руководителем, после чего доступ выдаётся IT-отделом.',
            },
            supplies: {
                question: 'Как заказать канцтовары или картриджи?',
                answer:
                    'Оформите тикет «Заявка на канцтовары» или «Замена картриджа». Укажите наименование, количество и кабинет. Заявки обрабатываются в порядке поступления.',
            },
            support: {
                question: 'Куда обращаться при других проблемах?',
                answer: '',
            },
        },
    },
    rulesPage: {
        title: 'Правила',
        subtitle: 'Правила оформления заявок',
        heroTitle: 'Как правильно оформлять заявки',
        heroText:
            'Рекомендации по IT-заявкам, расходам, отпускам и другим обращениям в системе — чтобы их быстрее согласовали и обрабатывали.',
        sections: {
            createTicket: {
                title: 'Создание IT-заявки',
                text: 'Откройте раздел «IT-заявки» и создайте новую заявку. Укажите тему, подробное описание, приоритет и при необходимости приложите файлы. После отправки заявка поступает в очередь IT-отдела.',
            },
            description: {
                title: 'Описание тикета',
                text: 'Опишите суть проблемы или задачи понятным языком: что произошло, где и когда, какой результат нужен. Избегайте общих формулировок вроде «не работает» без деталей.',
            },
            priority: {
                title: 'Приоритет и статус',
                text: 'Выбирайте приоритет по срочности влияния на работу. Следите за статусом заявки и отвечайте на уточняющие вопросы IT-специалиста.',
            },
            attachments: {
                title: 'Вложения к тикету',
                text: 'Прикрепляйте скриншоты ошибок, логи, документы и другие файлы, которые помогут воспроизвести проблему или понять задачу.',
            },
            expenseRequest: {
                title: 'Заявка на расход',
                text: 'В разделе «Расходы» создайте заявку: укажите дату, сумму, тип расхода, проект или категорию (если нужно), назначение платежа и приложите чек или платёжный документ. Проверьте данные и отправьте на согласование; при возврате на доработку внесите правки и отправьте снова.',
            },
            vacationRequest: {
                title: 'Заявление на отпуск и отсутствие',
                text: 'В «Графике отпусков» нажмите «+», выберите категорию (ежегодный отпуск, неоплачиваемый отпуск, дистанционный режим), период и партнёра для согласования. Проверьте текст заявления, подпишите его и при необходимости скачайте PDF или Word. Число дней в периоде считается автоматически.',
            },
        },
    },
    internalCommunicationPage: {
        title: 'Внутренняя связь',
        subtitle: 'Внутренние телефонные номера сотрудников',
        searchPlaceholder: 'Поиск по ФИО или номеру…',
        colName: 'ФИО сотрудника',
        colExtension: 'Внутренний номер',
        colActions: 'Действия',
        empty: 'Сотрудники не найдены',
        emptyDirectory: 'Список внутренних номеров пока не заполнен',
        emptyHint: 'Попробуйте изменить поисковый запрос',
        emptyManageHint: 'Добавьте первый контакт кнопкой «Добавить»',
        count: 'Сотрудников: {count}',
        addContact: 'Добавить',
        editContact: 'Изменить контакт',
        edit: 'Изменить',
        delete: 'Удалить',
        save: 'Сохранить',
        saving: 'Сохранение…',
        loading: 'Загрузка справочника…',
        retry: 'Повторить',
        loadError: 'Не удалось загрузить справочник',
        saveError: 'Не удалось сохранить контакт',
        deleteError: 'Не удалось удалить контакт',
        deleteTitle: 'Удалить контакт?',
        deleteConfirm: 'Удалить «{name}» из внутренней связи?',
        created: 'Контакт добавлен',
        updated: 'Контакт сохранён',
        deleted: 'Контакт удалён',
        copied: 'Номер скопирован',
        copyExtension: 'Скопировать внутренний номер',
    },
    attendancePage: {
        title: 'Посещаемость',
        subtitle: 'Время прихода и ухода сотрудников, отработанные часы',
        settingsLoading: 'Загрузка настроек…',
        settings: 'Настройки',
        refresh: 'Обновить',
        retry: 'Повторить',
        reportTitle: 'Отчёт по посещаемости',
        searchDaily: 'ФИО или email…',
        searchLegacy: 'Введите ФИО или имя…',
        periodFrom: 'Период с',
        periodTo: 'по',
        quickPeriod: 'Быстрый период',
        quick: {
            today: 'Сегодня',
            week: 'Неделя',
            month: 'Этот месяц',
            prevMonth: 'Прошлый месяц',
        },
        type: 'Тип',
        reset: 'Сброс',
        excel: 'Excel',
        close: 'Закрыть',
        selectPlaceholder: 'Выберите',
        filterAll: 'Все',
        filter: {
            allRecords: 'Все записи',
            lateOnly: 'Только опоздания',
            overtimeOnly: 'Только переработки',
            onTime: 'Вовремя',
            late: 'Опоздания',
            absent: 'Отсутствуют',
        },
        table: {
            date: 'Дата',
            employee: 'Сотрудник',
            arrival: 'Приход',
            departure: 'Уход',
            hours: 'Часы',
            checkpoint: 'Точка прохода',
            explanation: 'Объяснение',
            unmapped: 'не привязан',
            unmappedHint: 'Пользователь Hikvision не связан с учётной записью в системе',
        },
        arrival: {
            absent: 'Не пришёл',
            late: 'Опоздал',
            onTime: 'Вовремя',
        },
        explain: {
            opening: 'Открытие…',
            openPhoto: 'Открыть фото',
            uploading: 'Загрузка…',
            upload: 'Загрузить объяснение',
            invalidFile: 'Допустимы только файлы: JPG, PNG, WebP, GIF.',
            uploadFailed: 'Не удалось загрузить файл',
            openFailed: 'Не удалось открыть фото',
            photoAlt: 'Объяснительная',
            photoDialog: 'Фото объяснительной',
        },
        empty: {
            title: 'Нет данных о посещаемости',
            desc: 'Убедитесь, что сервис attendance запущен и доступен.',
        },
        kpi: {
            entries: 'Записей',
            late: 'Опозданий',
            lateDaily: 'Опоздали',
            overtime: 'Переработок',
            hours: 'Всего часов',
            tracked: 'В учёте',
            onTime: 'Вовремя',
            absent: 'Отсутствуют',
            entriesSub: 'за выбранный период',
            lateSub: 'после {startTime} + {lateMinutes} мин',
            overtimeSub: 'больше {dailyHours} ч в день',
            hoursSub: '≈ {avgHours} ч / запись',
            trackedSub: 'сотрудников с маппингом на камеры',
            ontimeSub: 'первый проход до границы опоздания',
            absentSub: 'нет событий за выбранный день',
        },
        settingsModal: {
            title: 'Настройки рабочего дня',
            desc: 'Предел опоздания, норма часов и переработка',
            start: 'Начало рабочего дня',
            end: 'Конец рабочего дня',
            lateMinutes: 'Предел опоздания (минут)',
            lateHint: 'Приход после начала дня + это кол-во минут = опоздание',
            dailyHours: 'Норма часов в день',
            dailyHint: 'Работа больше этого времени = переработка',
            cancel: 'Отмена',
            save: 'Сохранить',
            saving: 'Сохранение…',
            saveFailed: 'Не удалось сохранить настройки',
        },
        report: {
            viewSummary: 'Сводка',
            viewDays: 'По дням',
            colDays: 'Раб. дней',
            colPresent: 'Пришёл',
            colLate: 'Опозданий',
            colAbsent: 'Не пришёл',
            colAvgIn: 'Ср. приход',
            colAvgOut: 'Ср. уход',
            colHours: 'Всего часов',
            noExit: 'нет ухода',
            noExitHint: 'Терминал не зафиксировал уход — часы за этот день не считаются',
            inOffice: 'в офисе',
            openDays: 'Открыть по дням',
            excelPeriod: 'Excel за период',
            excelBusy: 'Готовим Excel…',
            empty: 'За выбранный период нет данных',
            weekendNote: 'Выходные без прихода не считаются пропуском',
            kpiPeople: 'Сотрудников',
            kpiLate: 'Опозданий',
            kpiAbsent: 'Пропусков',
            kpiHours: 'Отработано',
            records: 'записей',
        },
        multi: {
            selected: 'Выбрано: {count}',
            clear: 'Сбросить',
            search: 'Поиск сотрудника…',
            everyone: 'Показаны все сотрудники',
            nothing: 'Никого не найдено',
        },
        camera: {
            title: 'Данные с камер',
            stored: 'В базе: {count} отметок · {from} — {to}',
            storedEmpty: 'В базе пока нет отметок',
            lastPoll: 'Камеры опрошены в {time}',
            pollerOff: 'Автообновление с камер выключено',
            pollError: 'Ошибка опроса камер: {error}',
            refresh: 'Обновить с камер',
            refreshHint: 'Заново забрать отметки за выбранный период прямо с терминалов',
            refreshing: 'Загружаем с камер…',
            refreshDone: 'Отметки с камер загружены: {count}',
            import: 'Импорт CSV',
            importHint: 'Отчёт Transaction из HCWebControl / iVMS — история прихода и ухода',
            importing: 'Импортируем…',
            importDone: 'Импортировано {count} отметок за {from} — {to}',
            importUnmapped: 'Не сопоставлены: {names}',
            importEmpty: 'В файле нет строк с отметками — проверьте, что экспорт завершился',
            onlyCsv: 'Нужен файл .csv',
        },
        hikvisionModal: {
            open: 'Привязка пользователей Hikvision',
            openShort: 'Привязка',
            title: 'Привязка Hikvision к пользователям системы',
            desc: 'Свяжите сотрудников с камер с реальными учётными записями в системе',
            search: 'Поиск по имени на камере…',
            searchBtn: 'Найти',
            loading: 'Загрузка…',
            empty: 'Нет пользователей с камер',
            loadFailed: 'Не удалось загрузить данные',
            saveFailed: 'Не удалось сохранить привязку',
            resetFailed: 'Не удалось сбросить привязку',
            selectUser: 'Выберите пользователя системы для привязки',
            metricUsers: 'На камерах: {count}',
            metricCameras: 'Камер: {count}',
            metricMapped: 'Привязано: {count}',
            colCamera: 'Камера',
            colEmployeeNo: '№ на камере',
            colHikvisionName: 'Имя на камере',
            colDepartment: 'Отдел',
            colSystemUser: 'Пользователь системы',
            colActions: 'Действия',
            unlinked: 'Не привязано',
            noUsers: 'Нет пользователей в системе',
            noMatch: 'Не найдено',
            save: 'Сохранить',
            saving: 'Сохранение…',
            saved: 'Сохранено',
            reset: 'Сбросить',
            resetting: 'Сброс…',
        },
        errors: {
            loadFailed: 'Ошибка загрузки',
            settingsLoadFailed: 'Не удалось загрузить настройки',
            exportFailed: 'Не удалось сформировать Excel',
            exportSelectEmployee: 'Выберите одного сотрудника, чтобы скачать отчёт за период',
        },
        datePicker: {
            placeholder: 'Выберите дату',
            prevMonth: 'Предыдущий месяц',
            nextMonth: 'Следующий месяц',
            weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
        },
        export: {
            statusColumn: 'Статус',
            statusOnTime: 'Вовремя',
            statusLate: 'Опоздание',
            statusAbsent: 'Отсутствует',
            excelEmployeePeriod: 'Excel по сотруднику',
            excelBusy: 'Формируем Excel…',
            excelHint: 'Выберите сотрудника и период — скачается таблица как в отчёте посещаемости',
        },
    },
    ticketsPage: {
        back: 'Назад',
        backAria: 'Назад',
        hideNotifications: 'Скрыть уведомления',
        showNotifications: 'Показать уведомления',
        newTicket: 'Новая заявка',
        newTicketAria: 'Новая заявка',
        sectionTitleAll: 'Заявки пользователей',
        sectionTitleMine: 'Мои заявки',
        filterStatus: 'Статус',
        filterPriority: 'Приоритет',
        allStatuses: 'Все статусы',
        allPriorities: 'Все приоритеты',
        resetFilters: 'Сбросить',
        searchPlaceholder: 'Поиск...',
        searchAria: 'Поиск заявок',
        errLoadTickets: 'Ошибка загрузки заявок',
        errCreateTicket: 'Ошибка создания заявки',
        loadFailedTitle: 'Не удалось загрузить',
        retry: 'Повторить',
        emptyTitle: 'Заявок пока нет',
        emptyDescCreate: 'Создайте первую заявку',
        emptyDescNone: 'У вас пока нет заявок',
        notFoundTitle: 'Ничего не найдено',
        notFoundDesc: 'Попробуйте изменить запрос',
        thTicket: 'Заявка',
        thAuthor: 'Автор',
        thPriority: 'Приоритет',
        thStatus: 'Статус',
        thDate: 'Дата',
        statusNew: 'Новая',
        selectCategory: 'Выберите',
        noName: 'Без имени',
        stats: {
            total: 'Всего заявок',
            inProgress: 'В работе',
            closed: 'Закрытые',
            impossible: 'Невозможно',
        },
        priority: {
            high: 'Высокий',
            medium: 'Средний',
            low: 'Низкий',
        },
        categories: {
            hardware: 'Техника',
            network: 'Сеть',
            software: 'Программное обеспечение',
            equipment: 'Оборудование',
            access: 'Доступы',
            general: 'Общее',
        },
        create: {
            title: 'Новая заявка',
            theme: 'Тема',
            themePlaceholder: 'О чём заявка?',
            description: 'Описание',
            descriptionPlaceholder: 'Подробно опишите проблему или запрос',
            status: 'Статус',
            category: 'Категория',
            priority: 'Приоритет',
            attachment: 'Вложение',
            attachmentHint: 'до 15 МБ',
            dropzonePrefix: 'Перетащите или',
            dropzoneLink: 'выберите файл',
            submitting: 'Отправка…',
            create: 'Создать',
        },
    },
    ticketDetailPage: {
        errNoUuid: 'Не указан идентификатор заявки.',
        errLoad: 'Не удалось загрузить заявку',
        errNoAccess: 'Нет доступа к этой заявке.',
        notFound: 'Заявка не найдена',
        errStatus: 'Не удалось сменить статус',
        errStatusForbidden: 'Нет прав на изменение статуса этой заявки.',
        errThemeRequired: 'Укажите тему заявки',
        errSave: 'Не удалось сохранить',
        errSaveForbidden: 'Нет прав на редактирование этой заявки.',
        errComment: 'Не удалось отправить комментарий',
        errFileLoad: 'Не удалось загрузить файл',
        errFileOpen: 'Не удалось открыть файл',
        themeAria: 'Тема заявки',
        description: 'Описание',
        edit: 'Редактировать',
        descriptionPlaceholder: 'Описание заявки',
        descriptionEmpty: 'Описание не указано',
        saving: 'Сохранение…',
        save: 'Сохранить',
        attachment: 'Вложение',
        attachmentCurrent: 'Текущий файл',
        attachmentNew: 'Новый файл',
        removeAttachment: 'Удалить вложение',
        preview: 'Предпросмотр',
        previewLoading: 'Загрузка превью…',
        closePreview: 'Закрыть',
        openInNewTab: 'В новой вкладке',
        download: 'Скачать',
        openFile: 'Открыть файл',
        comments: 'Комментарии',
        commentsEmpty: 'Комментариев пока нет',
        commentPlaceholder: 'Написать комментарий…',
        commentSubmitting: 'Отправка…',
        commentSubmit: 'Отправить',
        info: 'Информация',
        labelStatus: 'Статус',
        labelPriority: 'Приоритет',
        labelCategory: 'Категория',
        labelAuthor: 'Автор',
        labelCreated: 'Создана',
        priorityAria: 'Приоритет',
        categoryAria: 'Категория',
        loading: 'Загрузка…',
        approvalModalTitle: 'Отправить на согласование',
        approvalModalLead: 'Выберите партнёра, который должен согласовать заявку. Ему придёт уведомление.',
        approvalPartnerLabel: 'Партнёр',
        approvalPartnerPlaceholder: 'Выберите партнёра',
        approvalPartnerRequired: 'Выберите партнёра',
        approvalPartnersLoading: 'Загрузка партнёров…',
        approvalPartnersEmpty: 'Нет партнёров',
        approvalPartnersNoMatch: 'Не найдено',
        approvalPartnersLoadErr: 'Не удалось загрузить партнёров',
        approvalCancel: 'Отмена',
        approvalSubmit: 'На согласование',
        approvalSubmitting: 'Отправка…',
        approvalWaitingLabel: 'Согласование',
        approvalWaitingForYou: 'Заявка ожидает вашего решения.',
        approvalWaitingForPartner: 'Заявка ожидает решения назначенного партнёра.',
        approvalApprove: 'Согласовать',
        approvalReject: 'Отклонить',
        approvalRejectConfirm: 'Подтвердить отклонение',
        approvalRejectPlaceholder: 'Комментарий при отклонении…',
        approvalRejectCommentRequired: 'Укажите комментарий при отклонении',
        approvalDeciding: 'Сохранение…',
        approvalRejectionLabel: 'Причина отклонения',
        errApprovalSubmit: 'Не удалось отправить на согласование',
        errApprovalDecide: 'Не удалось сохранить решение',
    },
    todoPage: todoPageStub,
    timeTrackingPage: timeTrackingPageStub,
    contactsPage: contactsPageStub,
    callSchedulePage: {
        title: 'Расписание звонков',
        subtitleDefault: 'Календарь: события из Microsoft 365',
        subtitleMailboxPrefix: 'Календари ящика',
        alertCalendars: 'Календари.',
        alertEvents: 'События.',
        retry: 'Повторить запрос',
        railNavAria: 'Навигация по календарю',
        prevMonth: 'Предыдущий месяц',
        nextMonth: 'Следующий месяц',
        miniCalendarAria: 'Мини-календарь',
        calendarSection: 'Календарь',
        dataHint: 'Данные: gateway',
        today: 'Сегодня',
        newSlot: 'Новый слот',
        monthView: 'Месяц',
        loading: 'Загрузка…',
        mainCalendarAria: 'Месячный календарь',
        allDayEventsTitle: 'Все события дня',
        allDayEventsAria: 'Все',
        eventDetailsTitle: 'подробнее',
        moreInDayTitle: 'Всего в дне:',
        moreInDayTitleSuffix: 'Нажмите, чтобы открыть список.',
        showHiddenAria: 'Показать скрытые:',
        moreCount: 'Ещё',
        close: 'Закрыть',
        closeAria: 'Закрыть',
        labelDate: 'Дата',
        labelTime: 'Время',
        labelClient: 'Клиент / проект',
        labelParticipants: 'Участники',
        labelDescription: 'Описание',
        labelJoinLinks: 'Ссылки на встречу',
        linkUnavailable: '(ссылка недоступна)',
        linkUnsafeTitle: 'Ссылка не HTTPS или некорректна',
        labelPhone: 'Телефон',
        newCallSlot: 'Новый слот звонка',
        formSubject: 'Тема',
        formSubjectPlaceholder: 'Напр., Звонок с клиентом',
        formDate: 'Дата',
        formFrom: 'С',
        formTo: 'По',
        formBody: 'Текст приглашения (по желанию)',
        formBodyPlaceholder: 'Заметка для участников',
        cancel: 'Отмена',
        create: 'Создать',
        creating: 'Создание…',
        errSubject: 'Укажите тему встречи',
        errDate: 'Некорректная дата',
        errTime: 'Некорректное время',
        errEndBeforeStart: 'Время окончания должно быть позже начала',
        errCreateEvent: 'Не удалось создать событие',
        errLoadCalendars: 'Не удалось загрузить календари',
        errLoadEvents: 'Не удалось загрузить события',
        calendarShow: 'Показать',
        calendarListAria: 'Календарь для просмотра',
        calendarDefault: 'Основной (default)',
        openM365Kosta: 'Открыть Kosta Legal в Microsoft 365',
        openM365: 'Открыть календарь в Microsoft 365',
        duration: {
            min: 'мин',
            hour: 'ч',
        },
        events: {
            one: 'событие',
            few: 'события',
            many: 'событий',
        },
        weekdays: {
            mon: 'Пн',
            tue: 'Вт',
            wed: 'Ср',
            thu: 'Чт',
            fri: 'Пт',
            sat: 'Сб',
            sun: 'Вс',
        },
        join: {
            teams: 'Открыть в Microsoft Teams',
            zoom: 'Открыть в Zoom',
            meet: 'Открыть в Google Meet',
            webex: 'Открыть в Webex',
            outlook: 'Открыть в Outlook (веб)',
            browser: 'Открыть ссылку встречи в браузере',
            meetingLink: 'Ссылка на встречу',
        },
        dayFiles: {
            title: 'Файлы дня',
            empty: 'Пока нет файлов. Загрузите материалы для звонка.',
            upload: 'Загрузить файл',
            uploading: 'Загрузка…',
            download: 'Скачать',
            delete: 'Удалить',
            deleting: 'Удаление…',
            loading: 'Загрузка файлов…',
            errLoad: 'Не удалось загрузить список файлов',
            errUpload: 'Не удалось загрузить файл',
            errDownload: 'Не удалось скачать файл',
            errDelete: 'Не удалось удалить файл',
            badgeAria: 'файлов на день',
            openDayAria: 'Открыть день',
            noEvents: 'Нет событий в календаре',
        },
    },
    outlookPair: {
        title: 'Вход в Kosta File для Outlook',
        lead: 'Подтвердите вход, если код совпадает с кодом в Outlook на вашем телефоне или компьютере.',
        codeLabel: 'Код из Outlook',
        device: 'Устройство',
        confirm: 'Подтвердить вход',
        confirming: 'Подтверждаем…',
        doneTitle: 'Введите это число в Outlook',
        doneText: 'Вход выполнится, только когда вы введёте число в Outlook на своём устройстве.',
        numberWarning: 'Никому не сообщайте это число — ни по телефону, ни в чате. Если число у вас просят — это мошенники: нажмите «Это не я».',
        network: 'Сеть',
        sameNetwork: 'та же сеть, что у вас',
        otherNetwork: 'другая сеть — подтверждайте, только если это ваше устройство',
        deny: 'Это не я — отменить код',
        deniedTitle: 'Код отменён',
        deniedText: 'Устройство, запросившее код, не сможет войти. Если код вам кто-то прислал — сообщите в IT отдел.',
        notFound: 'Код не найден или устарел. Запросите новый код в Outlook.',
        failed: 'Не удалось подтвердить вход. Попробуйте ещё раз.',
        cancel: 'На главную',
        warning: 'Не подтверждайте код, который вам прислал кто-то другой: он получит доступ к вашим файлам.',
    },
};

export type Messages = {
    brand: Record<'title' | 'subtitle' | 'windowTitle' | 'homeAria', string>;
    common: Record<'goTo' | 'cancel' | 'user' | 'department' | 'loading', string>;
    homeHub: {
        reorderHint: string;
        dragTileAria: string;
        unreadMessagesAria: string;
        forReviewPendingBadgeAria: string;
        correspondencePendingBadgeAria: string;
        vacationToDecideBadgeAria: string;
        vacationMinePendingBadgeAria: string;
        expensesPayBadgeAria: string;
        expensesModerationBadgeAria: string;
        todoInvitesBadgeAria: string;
        internalPortal: string;
        searchPlaceholder: string;
        searchClear: string;
        searchEmpty: string;
        greetingSubtitle: string;
        treeRedecorate: string;
        santaOpen: string;
        santaTitle: string;
        santaPlayTab: string;
        santaAdminTab: string;
        santaBudget: string;
        santaExchange: string;
        santaExchangeDay: string;
        santaDaysLeft: string;
        santaToday: string;
        santaUnitDays: string;
        santaUnitHours: string;
        santaUnitMinutes: string;
        santaUnitSeconds: string;
        santaReveal: string;
        santaSpinning: string;
        santaYourGiftee: string;
        santaReplay: string;
        santaSecret: string;
        santaPress: string;
        santaNotParticipant: string;
        santaNotDrawn: string;
        santaNoGame: string;
        santaLoadError: string;
        santaClose: string;
        santaRoom: string;
        santaPeopleCount: string;
        santaAnon: string;
        santaDayForms: string;
        santaShowName: string;
        santaNameHidden: string;
        santaSecretShort: string;
        santaGameName: string;
        santaBudgetField: string;
        santaExchangeField: string;
        santaParticipants: string;
        santaSearch: string;
        santaSelectShown: string;
        santaClearAll: string;
        santaSave: string;
        santaSaved: string;
        santaDraw: string;
        santaReset: string;
        santaResetConfirm: string;
        santaDrawConfirm: string;
        santaStatusDraft: string;
        santaStatusDrawn: string;
        santaMinPeople: string;
        santaLocked: string;
        santaAddConfirm: string;
        santaAdded: string;
        greeting: Record<'morning' | 'afternoon' | 'evening', string>;
        sections: Record<'daily' | 'finance' | 'team', string>;
    };
    itSecurityPage: Record<'subtitle', string>;
    legalHub: {
        navAria: string;
        workspace: string;
        sideMine: string;
        sideTeam: string;
        sideMatters: string;
        projectSearch: string;
        projectSearchEmpty: string;
        projectLocked: string;
        projectDisplay: string;
        projectDisplayHideLocked: string;
        projectFolders: string;
        projectFolderNew: string;
        projectFolderName: string;
        projectFolderDelete: string;
        projectFolderColor: string;
        projectFolderProjects: string;
        projectFolderColorSlate: string;
        projectFolderColorInk: string;
        projectFolderColorAccent: string;
        projectFolderColorWarning: string;
        projectFolderColorSuccess: string;
        projectFolderColorError: string;
        projectFoldersEmpty: string;
        projectFolderLoose: string;
        projectNoClient: string;
        reorder: string;
        archive: string;
        unarchive: string;
        sideReview: string;
        myTasks: string;
        reviewQueue: string;
        projects: string;
        projectsHint: string;
        projectsEmpty: string;
        projectsBoardEmpty: string;
        projectsBoard: string;
        projectsBack: string;
        projectsMap: string;
        projectsMapHint: string;
        projectsHealthRisk: string;
        projectsHealthChanges: string;
        projectsHealthReview: string;
        projectsHealthWait: string;
        projectsHealthActive: string;
        projectsHealthEmpty: string;
        projectsNext: string;
        projectsOpenTasks: string;
        projectsInReview: string;
        projectsOverdue: string;
        projectsTaskCount: string;
        projectsWorkstreams: string;
        queueHint: string;
        queueApproved: string;
        queueApprovedMeta: string;
        queueAlert: string;
        queueNudge: string;
        queueNudged: string;
        queueFix: string;
        queueSubmitted: string;
        queueTarget: string;
        queueApprovedOn: string;
        queueAllProjects: string;
        queueAllReviewers: string;
        queueAllStatuses: string;
        queueDaysLeft: string;
        queueDueNow: string;
        queueOverdueDays: string;
        queueEmpty: string;
        queueNote: string;
        allTeam: string;
        searchPlaceholder: string;
        viewAsMe: string;
        viewAsAria: string;
        openMenu: string;
        closeMenu: string;
        collapseSidebar: string;
        expandSidebar: string;
        pinSidebar: string;
        unpinSidebar: string;
        teamLoading: string;
        teamError: string;
        memberMissing: string;
        memberStats: string;
        memberStatsLoad: string;
        memberStatsMinutes: string;
        memberStatsAvg: string;
        memberStatsByStatus: string;
        memberStatsByPriority: string;
        memberStatsByProject: string;
        memberStatsByStream: string;
        memberStatsDeadlines: string;
        memberStatsLater: string;
        memberStatsNone: string;
        memberStatsWithReviewer: string;
        memberReports: string;
        memberReportsTitle: string;
        teamForbidden: string;
        teamEmpty: string;
        teamNoMembers: string;
        teamNoMatch: string;
        memberTasks: string;
        memberHours: string;
        memberPercent: string;
        statusInProgress: string;
        statusWaiting: string;
        statusReview: string;
        statusChanges: string;
        statusReviewing: string;
        workloadTitle: string;
        workloadHint: string;
        utilisationTitle: string;
        deadlinesTitle: string;
        deadlinesEmpty: string;
        utilAssociateReview: string;
        utilPartnerReview: string;
        utilTodo: string;
        utilEmpty: string;
        utilCollapse: string;
        utilExpand: string;
        factTasks: string;
        factHours: string;
        factCapacity: string;
        statTasks: string;
        statProjects: string;
        statReview: string;
        statDue: string;
        utilTotal: string;
        utilTipCount: string;
        mockDeadline1: string;
        mockDeadline2: string;
        mockDeadline3: string;
        mockDeadline4: string;
        mockWhenToday: string;
        mockWhenTomorrow: string;
        mockWhenFriday: string;
        mockWhenMonday: string;
        tempAdd: string;
        tempTitle: string;
        tempHint: string;
        tempEmployee: string;
        tempEmployeeSearch: string;
        tempEmployeeEmpty: string;
        tempPickRequired: string;
        tempTeam: string;
        tempName: string;
        tempEmail: string;
        tempPosition: string;
        tempPositionDefault: string;
        tempUntil: string;
        tempAccess: string;
        tempCanTasks: string;
        tempCanTime: string;
        tempCanComments: string;
        tempDenied: string;
        tempNoFinance: string;
        tempNoAdmin: string;
        tempNoTeam: string;
        tempCancel: string;
        tempSave: string;
        tempUntilBadge: string;
        tempNameRequired: string;
        tempEmailInvalid: string;
        tempDateRequired: string;
        tempDatePast: string;
        viewAria: string;
        viewCards: string;
        viewDetails: string;
        taskColProject: string;
        taskColTitle: string;
        taskColWorkstream: string;
        taskColOwner: string;
        taskColReviewer: string;
        taskColStatus: string;
        taskColPriority: string;
        taskColReview: string;
        taskColClient: string;
        taskColEstimate: string;
        taskFilterAll: string;
        taskFilterReset: string;
        taskEmpty: string;
        taskShown: string;
        taskStatusPartner: string;
        taskStatusAssociate: string;
        taskStatusTodo: string;
        taskPriorityHigh: string;
        taskPriorityNormal: string;
        taskPriorityLow: string;
        taskOverdue: string;
        taskDaysLeft: string;
        taskToday: string;
        taskMinutes: string;
        taskAutoRouted: string;
        taskNoReviewer: string;
        taskMemberTitle: string;
        taskDrawerClose: string;
        taskTabDetails: string;
        taskTabFiles: string;
        taskTabComments: string;
        taskTabHistory: string;
        taskFieldOwners: string;
        taskOwnerAdd: string;
        taskOwnerRemove: string;
        taskFieldOwner: string;
        taskFieldReviewer: string;
        taskFieldInternal: string;
        taskFieldReview: string;
        taskFieldClient: string;
        taskFieldApproval: string;
        taskApprovalRequired: string;
        taskApprovalNo: string;
        taskFieldMinutes: string;
        taskFieldInstructions: string;
        taskChecklist: string;
        taskChecklistProgress: string;
        taskAssign: string;
        taskReviewerDefaultMe: string;
        layoutToRu: string;
        layoutToEn: string;
        taskDateEmpty: string;
        taskEstimateEmpty: string;
        taskOverdueMark: string;
        taskInstructionsPh: string;
        taskImportantChip: string;
        taskCheckAdd: string;
        taskCheckAddBtn: string;
        taskCheckComment: string;
        taskCheckFile: string;
        taskCheckDelete: string;
        taskCheckDeleteConfirm: string;
        taskCheckDeleteAsk: string;
        taskCheckEdit: string;
        taskCheckNote: string;
        taskCheckClearFile: string;
        taskCheckClearNote: string;
        taskFilesTitle: string;
        taskFilesCount: string;
        taskFilesEmpty: string;
        taskAddFiles: string;
        taskSendReview: string;
        taskMarkWaiting: string;
        taskAddComment: string;
        taskImportant: string;
        taskFromAssociate: string;
        taskMarkImportant: string;
        taskReviewStatus: string;
        taskStageSubmitted: string;
        taskStageAssociate: string;
        taskStagePartner: string;
        taskStageApproved: string;
        taskStageCompleted: string;
        taskFieldReviewers: string;
        taskReviewerAdd: string;
        taskReviewerRemove: string;
        taskReviewerAccepted: string;
        cardAcceptedPartly: string;
        taskNotifyReviewer: string;
        taskWithdraw: string;
        taskReviewerOnly: string;
        taskReviewerEmpty: string;
        taskCommentPlaceholder: string;
        taskCommentSend: string;
        taskCommentsEmpty: string;
        taskYou: string;
        taskFileToday: string;
        taskSaveError: string;
        taskFileError: string;
        archiveUnpacked: string;
        archiveEmpty: string;
        archiveLocked: string;
        archiveKeptWhole: string;
        archiveSkipped: string;
        taskFileDownload: string;
        taskFilePreviewLoading: string;
        taskFilePreviewFail: string;
        taskFilePreviewNone: string;
        taskReviewNeedsFile: string;
        taskReviewNeedsPerson: string;
        taskReviewNeedsPartner: string;
        taskCommentAttach: string;
        taskHistCreated: string;
        taskHistStarted: string;
        taskHistReview: string;
        taskHistFile: string;
        taskHistComment: string;
        taskHistTaken: string;
        taskHistSubmitted: string;
        taskHistReturned: string;
        taskHistApproved: string;
        taskHistAccepted: string;
        remind: string;
        remindReviewer: string;
        remindAssignee: string;
        remindSentReviewer: string;
        remindSentReviewers: string;
        remindSentAssignee: string;
        remindSentAssignees: string;
        remindFailed: string;
        taskHistReminded: string;
        taskHistCompleted: string;
        taskHistReassigned: string;
        taskHistEdited: string;
        taskEditTitle: string;
        actTake: string;
        actSubmit: string;
        actReturn: string;
        actApprove: string;
        actComplete: string;
        actReassign: string;
        actReviewer: string;
        actReassignOne: string;
        actAssignee: string;
        actPickPerson: string;
        actReturnPh: string;
        actCommentPh: string;
        actConfirm: string;
        actCancel: string;
        actOnlyTeam: string;
        actDone: string;
        actTitle: string;
        actTakeHint: string;
        actSubmitHint: string;
        actSubmitPickHint: string;
        actSubmitGo: string;
        actReturnHint: string;
        actApproveHint: string;
        actApproveEarly: string;
        actApproveEarlyHint: string;
        actCompleteHint: string;
        actReassignHint: string;
        actReassignManyHint: string;
        actReassignGo: string;
        mapTitle: string;
        mapHint: string;
        mapEmpty: string;
        mapStageTodo: string;
        mapStageProgress: string;
        mapStageWait: string;
        mapStageReview: string;
        mapStageChanges: string;
        mapStageDone: string;
        mapNow: string;
        mapTasks: string;
        mapOverdue: string;
        mapNextDue: string;
        statsTitle: string;
        statsOpen: string;
        statsOverdue: string;
        statsDueWeek: string;
        statsReview: string;
        statsChanges: string;
        statsDone30: string;
        statsReturned30: string;
        tempRevoke: string;
        tempSaved: string;
        tempRevoked: string;
        groupNoProject: string;
        groupCount: string;
        taskHistStatus: string;
        myTasksHint: string;
        myTasksNew: string;
        myTasksColumn: string;
        myTasksColumnName: string;
        myTasksColumnAdd: string;
        myTasksColumnRemove: string;
        myTasksColumnCollapse: string;
        myTasksColumnExpand: string;
        myTasksAttention: string;
        myTasksFocus: string;
        myTasksByProject: string;
        myTasksByStatus: string;
        myTasksFilterWaiting: string;
        myTasksFilterDates: string;
        myTasksDatesOverdue: string;
        myTasksDatesWeek: string;
        myTasksShowDone: string;
        myTasksClear: string;
        myTasksDrop: string;
        myTasksIntro: string;
        myTasksEmptyTitle: string;
        myTasksEmptyText: string;
        queueIntro: string;
        queueEmptyTitle: string;
        queueEmptyText: string;
        viewBoard: string;
        viewMap: string;
        matterPrivate: string;
        matterApproved: string;
        matterDoneCol: string;
        myTasksSubDone: string;
        matterCompletedCol: string;
        myTasksSubCompleted: string;
        filterLabels: string;
        shownCount: string;
        mapOpen: string;
        mapLawyers: string;
        mapReview: string;
        mapWaiting: string;
        mapLate: string;
        mapApproved: string;
        mapWhere: string;
        mapWhereLead: string;
        mapStreams: string;
        mapDeadlines: string;
        dlLate: string;
        dlSoon: string;
        dlWeek: string;
        dlLater: string;
        queueDueOverdue: string;
        queueDueToday: string;
        queueDueTomorrow: string;
        queueDueWeek: string;
        queueDueLater: string;
        queueDueSubOverdue: string;
        queueDueSubToday: string;
        queueDueSubTomorrow: string;
        queueDueSubWeek: string;
        queueDueSubLater: string;
        myTasksWaitClient: string;
        myTasksWaitGov: string;
        myTasksSubWaitClient: string;
        myTasksSubWaitGov: string;
        myTasksHold: string;
        myTasksSubHold: string;
        myTasksSubAssociate: string;
        myTasksSubPartner: string;
        myTasksSubChanges: string;
        myTasksUrgent: string;
        myTasksOnReview: string;
        myTasksAddCard: string;
        myTasksCardPh: string;
        myTasksWaitClientWho: string;
        myTasksWaitGovWho: string;
        myTasksHoursShort: string;
        myTasksColEmpty: string;
        myTasksDragHint: string;
        myTasksEmpty: string;
        myTasksExpand: string;
        myTasksCollapse: string;
        myTasksTitle: string;
        myTasksTitlePh: string;
        myTasksHours: string;
        myTasksApproval: string;
        myTasksInstructionsPh: string;
        myTasksCancel: string;
        myTasksCreate: string;
        myTasksCreating: string;
        myTasksTitleRequired: string;
        myTasksProjectRequired: string;
        myTasksDateRequired: string;
        myTasksProgress: string;
        myTasksCountOne: string;
        myTasksCountFew: string;
        myTasksCountMany: string;
        myTasksWaitingFor: string;
        myTasksFollowDue: string;
        myTasksFollowOn: string;
        myTasksImportant: string;
        myTasksLate: string;
        boardLate: string;
        boardFilters: string;
        boardFilterLate: string;
        boardFilterUrgent: string;
        boardHideEmpty: string;
        boardHiddenCount: string;
        boardMoveColumn: string;
        boardAddColumn: string;
        boardColumnName: string;
        boardRemoveColumn: string;
        boardMenu: string;
        boardRename: string;
        boardBg: string;
        boardRemoveBg: string;
        boardMembers: string;
        boardMembersEmpty: string;
        boardExport: string;
        boardImport: string;
        boardDelete: string;
        boardDeleteConfirm: string;
        boardBgTooBig: string;
        boardImportBad: string;
        boardViewBoard: string;
        boardViewList: string;
        boardAllProjects: string;
        boardAllStatuses: string;
        boardAllStreams: string;
        boardAllOwners: string;
        boardAllPriorities: string;
        boardNoMatch: string;
        cardChecklist: string;
        cardFiles: string;
        cardComments: string;
        cardEstimate: string;
        cardWaitClientAny: string;
        cardWaitWho: string;
        cardDragHint: string;
        cardOpen: string;
        cardReviewAgain: string;
        cardBackToWork: string;
        cardRequestChanges: string;
        cardUndoMove: string;
        boardLoading: string;
        cardBadgeComments: string;
        cardBadgeFiles: string;
        cardBadgeChecks: string;
        cardMoveTo: string;
        cardWorkflow: string;
        cardMenuAria: string;
        cardMoveFailed: string;
        cardMoveLocked: string;
        cardApproved: string;
        cardDoneLocked: string;
        cardApproveDenied: string;
        cardCompleted: string;
        cardCompleteDenied: string;
        cardCompleteNeedsApproval: string;
        cardCompletedLocked: string;
        boardResetColumns: string;
        stripTitle: string;
        stripOpenMap: string;
        boardShowArchive: string;
        teamHint: string;
        daily: string;
        dailyHint: string;
        dailyPrev: string;
        dailyNext: string;
        dailyToday: string;
        dailyTime: string;
        dailyTasks: string;
        dailyNoTime: string;
        dailyNoTasks: string;
        dailyIdle: string;
        dailyHours: string;
        dailyActions: string;
        dailyTotals: string;
        dailyEmpty: string;
        dailyMon: string;
        dailyTue: string;
        dailyWed: string;
        dailyThu: string;
        dailyFri: string;
        dailySat: string;
        dailySun: string;
        dailyWeek: string;
        dailySame: string;
        dailyVsPrev: string;
        dailyKpiActive: string;
        dailyKpiHours: string;
        dailyKpiAvg: string;
        dailyKpiActions: string;
        dailyKpiTasksTouched: string;
        dailyKpiProjects: string;
        dailyKpiTop: string;
        dailyTeam: string;
        dailySortLabel: string;
        dailySortHours: string;
        dailySortActions: string;
        dailySortName: string;
        dailyOnlyActive: string;
        dailyFilterProject: string;
        dailyClear: string;
        dailyIdleShort: string;
        dailyOnlyTasks: string;
        dailyActionsShort: string;
        dailyProjects: string;
        dailyPeopleShort: string;
        dailyNoProjects: string;
        dailyByHour: string;
        dailyFeed: string;
        dailyNoFeed: string;
        dailyError: string;
        dailyTimeDenied: string;
        dailyBillable: string;
        viewAsBanner: string;
        viewAsReset: string;
        navBadgeMyTasks: string;
        navBadgeQueue: string;
        navBadgeProjects: string;
        myTasksAttentionTitle: string;
        myTasksAttentionHint: string;
        myTasksAttentionOnly: string;
        myTasksAttentionAll: string;
        myTasksAttentionMore: string;
        myTasksReviewLate: string;
        myTasksShown: string;
        myTasksLocked: string;
        queueOverdueShow: string;
        queueOverdueAll: string;
        queueStatHint: string;
        projectsAll: string;
        projectsSegment: string;
        projectsNoDeadline: string;
        memberBackToTeam: string;
        memberOpen: string;
        taskSendFixes: string;
        taskPassPartner: string;
        taskApprove: string;
        taskApprovedDone: string;
    };
    vacationSchedule: {
        attention: Record<'toDecide' | 'goToDecide' | 'minePending' | 'goToMine' | 'open', string>;
    };
    attentionBanner: Record<
        | 'reportsForReview'
        | 'reportsGo'
        | 'expensesPay'
        | 'expensesPayGo'
        | 'expensesModeration'
        | 'expensesModerationGo'
        | 'correspondenceOutgoing'
        | 'correspondenceIncoming'
        | 'correspondenceGo'
        | 'todoInvites'
        | 'todoInvitesGo'
        | 'chatUnread'
        | 'chatUnreadGo',
        string
    >;
    kostaLegalAi: {
        heroTitle: string;
        queryLabel: string;
        queryPlaceholder: string;
        attachFile: string;
        webSearch: string;
        lawArea: string;
        sources: string;
        send: string;
        pending: string;
        you: string;
        assistant: string;
        errorGeneric: string;
        disclaimer: string;
        commandsTitle: string;
        commandsSubtitle: string;
        commandsAll: string;
        sidebar: {
            navAria: string;
            collapse: string;
            expand: string;
            createSmartFolder: string;
            howToUse: string;
            allSmartFolders: string;
            createChat: string;
            aiTag: string;
            brandName: string;
        };
        lawAreas: Record<'civil' | 'labor' | 'tax' | 'corporate' | 'ip', string>;
        commands: Record<
            | 'spellCheck'
            | 'caseLaw'
            | 'adCheck'
            | 'ocr'
            | 'claimResponse'
            | 'contractAnalysis'
            | 'styleChange'
            | 'legalDesign',
            { title: string; description: string }
        >;
    };
    nav: Record<
        | 'home'
        | 'timeTracking'
        | 'expenses'
        | 'expensesClients'
        | 'expensesPartners'
        | 'todo'
        | 'tickets'
        | 'correspondence'
        | 'accounting'
        | 'hr'
        | 'kostaDaily'
        | 'vacationSchedule'
        | 'inventory'
        | 'admin'
        | 'attendance'
        | 'callSchedule'
        | 'rules'
        | 'help'
        | 'faq'
        | 'contacts'
        | 'internalCommunication'
        | 'itSecurity'
        | 'kostaLegalAi'
        | 'legalHub'
        | 'fileManager'
        | 'sectionsAria',
        string
    >;
    fileManagerPage: FileManagerPageMessages;
    pageTitle: Record<
        | 'login'
        | 'authCallback'
        | 'ticket'
        | 'project'
        | 'newProject'
        | 'reportPreview'
        | 'invoicePreview'
        | 'invoiceCreate'
        | 'invoiceDetail'
        | 'outgoingLetterCreate'
        | 'outgoingLetterPreview'
        | 'user'
        | 'expensesRequests'
        | 'expensesReport'
        | 'expensesClients'
        | 'expensesPartners'
        | 'expensesPartnersReport',
        string
    >;
    header: Record<
        | 'themeLight'
        | 'themeDark'
        | 'themeOnly'
        | 'themeAndProfile'
        | 'language'
        | 'languageRu'
        | 'languageEn'
        | 'snowfall'
        | 'devices'
        | 'devicesTitle'
        | 'devicesHint'
        | 'devicesCurrent'
        | 'devicesUnknown'
        | 'devicesLastSeen'
        | 'devicesSince'
        | 'devicesNow'
        | 'devicesEnd'
        | 'devicesEndOthers'
        | 'devicesClose'
        | 'devicesError'
        | 'userMenu'
        | 'logout'
        | 'logoutTitle'
        | 'logoutText'
        | 'logoutConfirm',
        string
    >;
    sidebar: Record<'navAria' | 'expand' | 'collapse' | 'expandShort' | 'collapseShort' | 'closeMobile', string>;
    app: {
        startupError: string;
        errorPage: {
            tab: string;
            caseNo: string;
            filedAt: string;
            act: string;
            titleNetwork: string;
            titleSession: string;
            titleForbidden: string;
            titleServer: string;
            titleGeneric: string;
            bodyNetwork: string;
            bodySession: string;
            bodyForbidden: string;
            bodyServer: string;
            bodyGeneric: string;
            stamp: string;
            tagServer: string;
            tagNetwork: string;
            tagSession: string;
            checkedTitle: string;
            check: {
                internet: string;
                internetOk: string;
                internetBad: string;
                vpn: string;
                vpnUnknown: string;
                session: string;
                sessionExpired: string;
                sessionUnverified: string;
            };
            retry: string;
            logout: string;
        };
    };
    helpPage: {
        title: string;
        heroTitle: string;
        heroText: string;
        faqHeading: string;
        faqAria: string;
        questionLabel: string;
        answerLabel: string;
        faq: Record<
            'printer' | 'wifi' | 'monitor' | 'access' | 'supplies' | 'support',
            { question: string; answer: string }
        >;
    };
    rulesPage: {
        title: string;
        subtitle: string;
        heroTitle: string;
        heroText: string;
        sections: Record<
            | 'createTicket'
            | 'description'
            | 'priority'
            | 'attachments'
            | 'expenseRequest'
            | 'vacationRequest',
            { title: string; text: string }
        >;
    };
    internalCommunicationPage: {
        title: string;
        subtitle: string;
        searchPlaceholder: string;
        colName: string;
        colExtension: string;
        colActions: string;
        empty: string;
        emptyDirectory: string;
        emptyHint: string;
        emptyManageHint: string;
        count: string;
        addContact: string;
        editContact: string;
        edit: string;
        delete: string;
        save: string;
        saving: string;
        loading: string;
        retry: string;
        loadError: string;
        saveError: string;
        deleteError: string;
        deleteTitle: string;
        deleteConfirm: string;
        created: string;
        updated: string;
        deleted: string;
        copied: string;
        copyExtension: string;
    };
    attendancePage: {
        title: string;
        subtitle: string;
        settingsLoading: string;
        settings: string;
        refresh: string;
        retry: string;
        reportTitle: string;
        searchDaily: string;
        searchLegacy: string;
        periodFrom: string;
        periodTo: string;
        quickPeriod: string;
        quick: Record<'today' | 'week' | 'month' | 'prevMonth', string>;
        type: string;
        reset: string;
        excel: string;
        close: string;
        selectPlaceholder: string;
        filterAll: string;
        filter: Record<
            'allRecords' | 'lateOnly' | 'overtimeOnly' | 'onTime' | 'late' | 'absent',
            string
        >;
        table: Record<'date' | 'employee' | 'arrival' | 'departure' | 'hours' | 'checkpoint' | 'explanation' | 'unmapped' | 'unmappedHint', string>;
        arrival: Record<'absent' | 'late' | 'onTime', string>;
        report: Record<'viewSummary' | 'viewDays' | 'colDays' | 'colPresent' | 'colLate' | 'colAbsent' | 'colAvgIn' | 'colAvgOut' | 'colHours' | 'noExit' | 'noExitHint' | 'inOffice' | 'openDays' | 'excelPeriod' | 'excelBusy' | 'empty' | 'weekendNote' | 'kpiPeople' | 'kpiLate' | 'kpiAbsent' | 'kpiHours' | 'records', string>;
        multi: Record<'selected' | 'clear' | 'search' | 'everyone' | 'nothing', string>;
        camera: Record<'title' | 'stored' | 'storedEmpty' | 'lastPoll' | 'pollerOff' | 'pollError' | 'refresh' | 'refreshHint' | 'refreshing' | 'refreshDone' | 'import' | 'importHint' | 'importing' | 'importDone' | 'importUnmapped' | 'importEmpty' | 'onlyCsv', string>;
        explain: Record<
            | 'opening'
            | 'openPhoto'
            | 'uploading'
            | 'upload'
            | 'invalidFile'
            | 'uploadFailed'
            | 'openFailed'
            | 'photoAlt'
            | 'photoDialog',
            string
        >;
        empty: Record<'title' | 'desc', string>;
        kpi: Record<
            | 'entries'
            | 'late'
            | 'lateDaily'
            | 'overtime'
            | 'hours'
            | 'tracked'
            | 'onTime'
            | 'absent'
            | 'entriesSub'
            | 'lateSub'
            | 'overtimeSub'
            | 'hoursSub'
            | 'trackedSub'
            | 'ontimeSub'
            | 'absentSub',
            string
        >;
        settingsModal: Record<
            | 'title'
            | 'desc'
            | 'start'
            | 'end'
            | 'lateMinutes'
            | 'lateHint'
            | 'dailyHours'
            | 'dailyHint'
            | 'cancel'
            | 'save'
            | 'saving'
            | 'saveFailed',
            string
        >;
        hikvisionModal: Record<
            | 'open'
            | 'openShort'
            | 'title'
            | 'desc'
            | 'search'
            | 'searchBtn'
            | 'loading'
            | 'empty'
            | 'loadFailed'
            | 'saveFailed'
            | 'resetFailed'
            | 'selectUser'
            | 'metricUsers'
            | 'metricCameras'
            | 'metricMapped'
            | 'colCamera'
            | 'colEmployeeNo'
            | 'colHikvisionName'
            | 'colDepartment'
            | 'colSystemUser'
            | 'colActions'
            | 'unlinked'
            | 'noUsers'
            | 'noMatch'
            | 'save'
            | 'saving'
            | 'saved'
            | 'reset'
            | 'resetting',
            string
        >;
        errors: Record<'loadFailed' | 'settingsLoadFailed' | 'exportFailed' | 'exportSelectEmployee', string>;
        datePicker: {
            placeholder: string;
            prevMonth: string;
            nextMonth: string;
            weekdays: readonly string[];
        };
        export: Record<
            | 'statusColumn'
            | 'statusOnTime'
            | 'statusLate'
            | 'statusAbsent'
            | 'excelEmployeePeriod'
            | 'excelBusy'
            | 'excelHint',
            string
        >;
    };
    ticketsPage: {
        back: string;
        backAria: string;
        hideNotifications: string;
        showNotifications: string;
        newTicket: string;
        newTicketAria: string;
        sectionTitleAll: string;
        sectionTitleMine: string;
        filterStatus: string;
        filterPriority: string;
        allStatuses: string;
        allPriorities: string;
        resetFilters: string;
        searchPlaceholder: string;
        searchAria: string;
        errLoadTickets: string;
        errCreateTicket: string;
        loadFailedTitle: string;
        retry: string;
        emptyTitle: string;
        emptyDescCreate: string;
        emptyDescNone: string;
        notFoundTitle: string;
        notFoundDesc: string;
        thTicket: string;
        thAuthor: string;
        thPriority: string;
        thStatus: string;
        thDate: string;
        statusNew: string;
        selectCategory: string;
        noName: string;
        stats: Record<'total' | 'inProgress' | 'closed' | 'impossible', string>;
        priority: Record<'high' | 'medium' | 'low', string>;
        categories: Record<'hardware' | 'network' | 'software' | 'equipment' | 'access' | 'general', string>;
        create: Record<
            | 'title'
            | 'theme'
            | 'themePlaceholder'
            | 'description'
            | 'descriptionPlaceholder'
            | 'status'
            | 'category'
            | 'priority'
            | 'attachment'
            | 'attachmentHint'
            | 'dropzonePrefix'
            | 'dropzoneLink'
            | 'submitting'
            | 'create',
            string
        >;
    };
    ticketDetailPage: {
        errNoUuid: string;
        errLoad: string;
        errNoAccess: string;
        notFound: string;
        errStatus: string;
        errStatusForbidden: string;
        errThemeRequired: string;
        errSave: string;
        errSaveForbidden: string;
        errComment: string;
        errFileLoad: string;
        errFileOpen: string;
        themeAria: string;
        description: string;
        edit: string;
        descriptionPlaceholder: string;
        descriptionEmpty: string;
        saving: string;
        save: string;
        attachment: string;
        attachmentCurrent: string;
        attachmentNew: string;
        removeAttachment: string;
        preview: string;
        previewLoading: string;
        closePreview: string;
        openInNewTab: string;
        download: string;
        openFile: string;
        comments: string;
        commentsEmpty: string;
        commentPlaceholder: string;
        commentSubmitting: string;
        commentSubmit: string;
        info: string;
        labelStatus: string;
        labelPriority: string;
        labelCategory: string;
        labelAuthor: string;
        labelCreated: string;
        priorityAria: string;
        categoryAria: string;
        loading: string;
        approvalModalTitle: string;
        approvalModalLead: string;
        approvalPartnerLabel: string;
        approvalPartnerPlaceholder: string;
        approvalPartnerRequired: string;
        approvalPartnersLoading: string;
        approvalPartnersEmpty: string;
        approvalPartnersNoMatch: string;
        approvalPartnersLoadErr: string;
        approvalCancel: string;
        approvalSubmit: string;
        approvalSubmitting: string;
        approvalWaitingLabel: string;
        approvalWaitingForYou: string;
        approvalWaitingForPartner: string;
        approvalApprove: string;
        approvalReject: string;
        approvalRejectConfirm: string;
        approvalRejectPlaceholder: string;
        approvalRejectCommentRequired: string;
        approvalDeciding: string;
        approvalRejectionLabel: string;
        errApprovalSubmit: string;
        errApprovalDecide: string;
    };
    todoPage: TodoPageMessages;
    timeTrackingPage: TimeTrackingPageMessages;
    contactsPage: ContactsPageMessages;
    callSchedulePage: {
        title: string;
        subtitleDefault: string;
        subtitleMailboxPrefix: string;
        alertCalendars: string;
        alertEvents: string;
        retry: string;
        railNavAria: string;
        prevMonth: string;
        nextMonth: string;
        miniCalendarAria: string;
        calendarSection: string;
        dataHint: string;
        today: string;
        newSlot: string;
        monthView: string;
        loading: string;
        mainCalendarAria: string;
        allDayEventsTitle: string;
        allDayEventsAria: string;
        eventDetailsTitle: string;
        moreInDayTitle: string;
        moreInDayTitleSuffix: string;
        showHiddenAria: string;
        moreCount: string;
        close: string;
        closeAria: string;
        labelDate: string;
        labelTime: string;
        labelClient: string;
        labelParticipants: string;
        labelDescription: string;
        labelJoinLinks: string;
        linkUnavailable: string;
        linkUnsafeTitle: string;
        labelPhone: string;
        newCallSlot: string;
        formSubject: string;
        formSubjectPlaceholder: string;
        formDate: string;
        formFrom: string;
        formTo: string;
        formBody: string;
        formBodyPlaceholder: string;
        cancel: string;
        create: string;
        creating: string;
        errSubject: string;
        errDate: string;
        errTime: string;
        errEndBeforeStart: string;
        errCreateEvent: string;
        errLoadCalendars: string;
        errLoadEvents: string;
        calendarShow: string;
        calendarListAria: string;
        calendarDefault: string;
        openM365Kosta: string;
        openM365: string;
        duration: Record<'min' | 'hour', string>;
        events: Record<'one' | 'few' | 'many', string>;
        weekdays: Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', string>;
        join: Record<'teams' | 'zoom' | 'meet' | 'webex' | 'outlook' | 'browser' | 'meetingLink', string>;
        dayFiles: {
            title: string;
            empty: string;
            upload: string;
            uploading: string;
            download: string;
            delete: string;
            deleting: string;
            loading: string;
            errLoad: string;
            errUpload: string;
            errDownload: string;
            errDelete: string;
            badgeAria: string;
            openDayAria: string;
            noEvents: string;
        };
    };
    outlookPair: {
        title: string;
        lead: string;
        codeLabel: string;
        device: string;
        confirm: string;
        confirming: string;
        doneTitle: string;
        doneText: string;
        numberWarning: string;
        network: string;
        sameNetwork: string;
        otherNetwork: string;
        deny: string;
        deniedTitle: string;
        deniedText: string;
        notFound: string;
        failed: string;
        cancel: string;
        warning: string;
    };
};
