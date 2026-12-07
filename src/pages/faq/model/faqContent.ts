import type { AppLocale } from '@shared/i18n';

export type FaqItem = {
    id: string;
    question: string;
    answer: string;
};

export type FaqCategoryId = 'vacation';

export type FaqFactColor = 'blue' | 'violet' | 'green' | 'orange' | 'rose';

export type FaqFact = {
    value: string;
    label: string;
    color: FaqFactColor;
};

export type FaqCategory = {
    id: FaqCategoryId;
    title: string;
    badge?: string;
    intro: string;
    facts?: FaqFact[];
    items: FaqItem[];
    document?: {
        title: string;
        paragraphs: string[];
        list: string[];
        closing: string[];
    };
};

export type FaqContent = {
    title: string;
    subtitle: string;
    heroTitle: string;
    heroText: string;
    searchPlaceholder: string;
    searchClear: string;
    noResults: string;
    showDocument: string;
    hideDocument: string;
    goToVacationSchedule: string;
    questionsCount: string;
    categories: FaqCategory[];
};

const RU: FaqContent = {
    title: 'FAQ',
    subtitle: 'Частые вопросы и внутренние порядки Фирмы',
    heroTitle: 'Ответы на частые вопросы',
    heroText: 'Здесь собраны ответы на вопросы сотрудников о внутренних правилах и процедурах Фирмы.',
    searchPlaceholder: 'Поиск по вопросам…',
    searchClear: 'Очистить поиск',
    noResults: 'По вашему запросу ничего не найдено.',
    showDocument: 'Показать полный текст',
    hideDocument: 'Скрыть полный текст',
    goToVacationSchedule: 'Перейти в График отпусков →',
    questionsCount: 'Вопросов: {count}',
    categories: [
        {
            id: 'vacation',
            title: 'Отпуска',
            badge: 'С 1 января 2027 г.',
            intro: 'Новый порядок планирования и предоставления ежегодного оплачиваемого отпуска. Он помогает упростить планирование и обеспечить нормальную работу команд в период отсутствия сотрудников.',
            facts: [
                { value: '21 день', label: 'ежегодный оплачиваемый отпуск', color: 'blue' },
                { value: '14 + 7', label: 'две части отпуска, без дробления и объединения', color: 'violet' },
                { value: '30 дней', label: 'минимальный промежуток между частями', color: 'green' },
                { value: 'до 1 декабря', label: 'подача заявки на следующий год', color: 'orange' },
                { value: '20%', label: 'максимум сотрудников в отпуске одновременно', color: 'rose' },
            ],
            items: [
                {
                    id: 'effective-date',
                    question: 'С какого момента действует новый порядок?',
                    answer: 'Новый порядок предоставления отпусков вводится с 1 января 2027 года.',
                },
                {
                    id: 'duration',
                    question: 'Сколько дней составляет ежегодный оплачиваемый отпуск?',
                    answer: 'Общая продолжительность ежегодного оплачиваемого отпуска составляет 21 календарный день.',
                },
                {
                    id: 'parts',
                    question: 'Можно ли разделить отпуск на части по своему усмотрению?',
                    answer: 'Нет. Ежегодный отпуск предоставляется двумя частями: основная часть — 14 календарных дней и оставшаяся часть — 7 календарных дней. Указанные части дальнейшему дроблению или объединению не подлежат.',
                },
                {
                    id: 'gap',
                    question: 'Какой должен быть промежуток между частями отпуска?',
                    answer: 'Между двумя частями отпуска должен быть промежуток не менее 30 календарных дней.',
                },
                {
                    id: 'approval',
                    question: 'С кем согласовываются даты отпуска?',
                    answer: 'Даты отпуска согласовываются с курирующим Партнером и вносятся в График отпусков.',
                },
                {
                    id: 'deadline',
                    question: 'Когда и как подавать заявку на отпуск?',
                    answer: 'Не позднее 1 декабря каждого года заявка на отпуск на следующий календарный год подается через электронную систему Фирмы с указанием желаемых дат обеих частей отпуска. На основании поступивших заявок и с учетом рабочей загрузки формируется и утверждается График отпусков.',
                },
                {
                    id: 'limit',
                    question: 'Сколько сотрудников может одновременно находиться в отпуске?',
                    answer: 'Одновременно в отпуске могут находиться не более 20% сотрудников Фирмы и, как правило, не более одного сотрудника одной практики.',
                },
                {
                    id: 'overlap',
                    question: 'Что, если мои желаемые даты совпали с датами коллег?',
                    answer: 'При совпадении желаемых дат окончательные даты отпусков определяются с учетом рабочей загрузки и необходимости обеспечения непрерывной работы Фирмы и соответствующей практики.',
                },
                {
                    id: 'change',
                    question: 'Можно ли изменить даты после утверждения Графика отпусков?',
                    answer: 'Только в исключительных случаях — по предварительному согласованию между сотрудником и курирующим Партнером. Соответствующие изменения должны быть внесены в электронную систему Фирмы.',
                },
                {
                    id: 'personal',
                    question: 'Как оформить отсутствие по личным причинам?',
                    answer: 'Отсутствие на работе по личным причинам, не являющееся ежегодным оплачиваемым отпуском или временной нетрудоспособностью, подтвержденной в установленном порядке, допускается только по предварительному согласованию с курирующим Партнером через электронную систему Фирмы и оформляется как отпуск без сохранения заработной платы.',
                },
                {
                    id: 'unapproved',
                    question: 'Что будет, если отсутствовать без согласования?',
                    answer: 'Отсутствие сотрудника на работе без предварительного согласования с курирующим Партнером может повлечь применение мер дисциплинарной ответственности.',
                },
                {
                    id: 'carry-over',
                    question: 'Переносится ли неиспользованный отпуск на следующий год?',
                    answer: 'Нет. Неиспользованный отпуск не переносится на следующий календарный год — за исключением случаев, когда даты отпуска были изменены в исключительном порядке по согласованию с курирующим Партнером (п. 5 порядка).',
                },
            ],
            document: {
                title: 'Порядок предоставления отпусков',
                paragraphs: [
                    'Коллеги, добрый день!',
                    'Чтобы упростить планирование отпусков и обеспечить нормальную работу команд в период отсутствия сотрудников, с 1 января 2027 года вводится следующий порядок:',
                ],
                list: [
                    'Общая продолжительность ежегодного оплачиваемого отпуска составляет 21 календарный день.',
                    'Ежегодный отпуск предоставляется с разделением на две части: (а) основная часть — 14 календарных дней; и (б) оставшаяся часть — 7 календарных дней. Указанные части отпуска дальнейшему дроблению или объединению не подлежат. Между двумя частями отпуска должен быть промежуток не менее 30 календарных дней. Даты отпуска согласовываются с курирующим Партнером и вносятся в График отпусков.',
                    'Не позднее 1 декабря каждого года сотрудники подают через электронную систему Фирмы заявку на отпуск на следующий календарный год с указанием желаемых дат обеих частей отпуска. На основании поступивших заявок и с учетом рабочей загрузки формируется и утверждается График отпусков.',
                    'При формировании Графика отпусков применяется следующий принцип: одновременно в отпуске могут находиться не более 20% сотрудников Фирмы и, как правило, не более одного сотрудника одной практики. При совпадении желаемых дат окончательные даты отпусков определяются с учетом рабочей загрузки и необходимости обеспечения непрерывной работы Фирмы и соответствующей практики.',
                    'В исключительных случаях даты отпуска, предусмотренные утвержденным Графиком отпусков, могут быть изменены по предварительному согласованию между сотрудником и курирующим Партнером. Соответствующие изменения должны быть внесены в электронную систему Фирмы.',
                    'Отсутствие на работе по личным причинам, не являющееся ежегодным оплачиваемым отпуском или временной нетрудоспособностью, подтвержденной в установленном порядке, допускается только по предварительному согласованию с курирующим Партнером через электронную систему Фирмы и оформляется как отпуск без сохранения заработной платы.',
                    'Отсутствие сотрудника на работе без предварительного согласования с курирующим Партнером может повлечь применение мер дисциплинарной ответственности.',
                    'За исключением случаев указанных в п.5 выше, неиспользованный отпуск не переносится на следующий календарный год.',
                ],
                closing: [
                    'Просим учитывать новый порядок при планировании отпусков и своевременно вносить желаемые даты обеих частей отпуска в электронную систему Фирмы.',
                    'Спасибо!',
                ],
            },
        },
    ],
};

const EN: FaqContent = {
    title: 'FAQ',
    subtitle: 'Frequently asked questions and Firm policies',
    heroTitle: 'Answers to common questions',
    heroText: 'Answers to employee questions about the Firm’s internal rules and procedures.',
    searchPlaceholder: 'Search questions…',
    searchClear: 'Clear search',
    noResults: 'Nothing matches your search.',
    showDocument: 'Show full text',
    hideDocument: 'Hide full text',
    goToVacationSchedule: 'Open vacation schedule →',
    questionsCount: '{count} questions',
    categories: [
        {
            id: 'vacation',
            title: 'Vacation',
            badge: 'From 1 January 2027',
            intro: 'The new procedure for planning and granting annual paid leave. It simplifies planning and keeps teams running while colleagues are away.',
            facts: [
                { value: '21 days', label: 'annual paid leave', color: 'blue' },
                { value: '14 + 7', label: 'two parts, no further splitting or combining', color: 'violet' },
                { value: '30 days', label: 'minimum gap between the parts', color: 'green' },
                { value: 'by 1 Dec', label: 'request deadline for next year', color: 'orange' },
                { value: '20%', label: 'max employees on leave at once', color: 'rose' },
            ],
            items: [
                {
                    id: 'effective-date',
                    question: 'When does the new procedure take effect?',
                    answer: 'The new leave procedure takes effect on 1 January 2027.',
                },
                {
                    id: 'duration',
                    question: 'How long is annual paid leave?',
                    answer: 'Annual paid leave is 21 calendar days in total.',
                },
                {
                    id: 'parts',
                    question: 'Can I split my leave however I like?',
                    answer: 'No. Annual leave is granted in two parts: a main part of 14 calendar days and a remaining part of 7 calendar days. These parts cannot be split further or combined.',
                },
                {
                    id: 'gap',
                    question: 'How much time must pass between the two parts?',
                    answer: 'There must be at least 30 calendar days between the two parts of the leave.',
                },
                {
                    id: 'approval',
                    question: 'Who approves my leave dates?',
                    answer: 'Leave dates are agreed with your supervising Partner and entered into the Vacation schedule.',
                },
                {
                    id: 'deadline',
                    question: 'When and how do I submit a leave request?',
                    answer: 'By 1 December each year, submit a leave request for the next calendar year through the Firm’s electronic system, stating the desired dates of both parts. The Vacation schedule is drawn up and approved based on the requests received and the workload.',
                },
                {
                    id: 'limit',
                    question: 'How many employees can be on leave at the same time?',
                    answer: 'No more than 20% of the Firm’s employees may be on leave at the same time and, as a rule, no more than one employee per practice.',
                },
                {
                    id: 'overlap',
                    question: 'What if my preferred dates overlap with colleagues?',
                    answer: 'If preferred dates overlap, final dates are set based on workload and the need to keep the Firm and the relevant practice running without interruption.',
                },
                {
                    id: 'change',
                    question: 'Can I change dates after the Vacation schedule is approved?',
                    answer: 'Only in exceptional cases, by prior agreement between the employee and the supervising Partner. The changes must be entered into the Firm’s electronic system.',
                },
                {
                    id: 'personal',
                    question: 'How do I take time off for personal reasons?',
                    answer: 'Absence for personal reasons that is neither annual paid leave nor duly confirmed temporary incapacity is allowed only with prior approval of the supervising Partner through the Firm’s electronic system, and is recorded as unpaid leave.',
                },
                {
                    id: 'unapproved',
                    question: 'What happens if I am absent without approval?',
                    answer: 'Absence without prior approval of the supervising Partner may result in disciplinary action.',
                },
                {
                    id: 'carry-over',
                    question: 'Does unused leave carry over to the next year?',
                    answer: 'No. Unused leave does not carry over to the next calendar year, except where leave dates were changed in an exceptional case by agreement with the supervising Partner (item 5 of the procedure).',
                },
            ],
        },
    ],
};

export function getFaqContent(locale: AppLocale): FaqContent {
    return locale === 'en' ? EN : RU;
}
