import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppBackButton, AppHomeLogo, AppPageSettings } from '@shared/ui';
import { useI18n } from '@shared/i18n';
import { routes } from '@shared/config';
import { IconCalendarCheck, IconFaq } from '@widgets/sidebar/ui/SidebarIcons';
import { getFaqContent, type FaqCategory, type FaqItem } from '../model/faqContent';
import './FaqPage.css';

function normalize(value: string): string {
    return value.toLocaleLowerCase().replace(/ё/g, 'е').trim();
}

function filterItems(items: FaqItem[], query: string): FaqItem[] {
    const q = normalize(query);
    if (!q)
        return items;
    return items.filter((item) => normalize(`${item.question} ${item.answer}`).includes(q));
}

type FaqCategorySectionProps = {
    category: FaqCategory;
    items: FaqItem[];
    openIds: Set<string>;
    onToggle: (id: string) => void;
    searching: boolean;
    labels: { showDocument: string; hideDocument: string; goToVacationSchedule: string };
};

function FaqCategorySection({ category, items, openIds, onToggle, searching, labels }: FaqCategorySectionProps) {
    const [documentOpen, setDocumentOpen] = useState(false);
    const documentId = `faq-doc-${category.id}`;

    return (
        <section className="faq-page__category" aria-labelledby={`faq-cat-${category.id}`}>
            <div className="faq-page__category-head">
                <div className="faq-page__category-icon">
                    <IconCalendarCheck />
                </div>
                <div className="faq-page__category-heading">
                    <div className="faq-page__category-title-row">
                        <h2 id={`faq-cat-${category.id}`} className="faq-page__category-title">{category.title}</h2>
                        {category.badge && <span className="faq-page__badge">{category.badge}</span>}
                    </div>
                    {!searching && <p className="faq-page__category-intro">{category.intro}</p>}
                </div>
            </div>

            <ul className="faq-page__list">
                {items.map((item) => {
                    const open = searching || openIds.has(item.id);
                    const panelId = `faq-a-${category.id}-${item.id}`;
                    return (
                        <li key={item.id} className={`faq-page__item${open ? ' faq-page__item--open' : ''}`}>
                            <button
                                type="button"
                                className="faq-page__question"
                                aria-expanded={open}
                                aria-controls={panelId}
                                onClick={() => onToggle(item.id)}
                            >
                                <span>{item.question}</span>
                                <svg className="faq-page__chevron" viewBox="0 0 24 24" aria-hidden width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="m6 9 6 6 6-6" />
                                </svg>
                            </button>
                            <div id={panelId} className="faq-page__answer" role="region" hidden={!open}>
                                <p>{item.answer}</p>
                            </div>
                        </li>
                    );
                })}
            </ul>

            {!searching && (
                <div className="faq-page__category-footer">
                    {category.document && (
                        <button
                            type="button"
                            className="faq-page__doc-toggle"
                            aria-expanded={documentOpen}
                            aria-controls={documentId}
                            onClick={() => setDocumentOpen((v) => !v)}
                        >
                            {documentOpen ? labels.hideDocument : labels.showDocument}
                        </button>
                    )}
                    {category.id === 'vacation' && (
                        <Link to={routes.vacationSchedule} className="faq-page__link">
                            {labels.goToVacationSchedule}
                        </Link>
                    )}
                </div>
            )}

            {category.document && documentOpen && !searching && (
                <article id={documentId} className="faq-page__document">
                    <h3 className="faq-page__document-title">{category.document.title}</h3>
                    {category.document.paragraphs.map((p) => <p key={p}>{p}</p>)}
                    <ol>
                        {category.document.list.map((p) => <li key={p}>{p}</li>)}
                    </ol>
                    {category.document.closing.map((p) => <p key={p}>{p}</p>)}
                </article>
            )}
        </section>
    );
}

export function FaqPage() {
    const { locale } = useI18n();
    const content = useMemo(() => getFaqContent(locale), [locale]);
    const [query, setQuery] = useState('');
    const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

    const searching = query.trim().length > 0;
    const visibleCategories = useMemo(
        () =>
            content.categories
                .map((category) => ({ category, items: filterItems(category.items, query) }))
                .filter(({ items }) => items.length > 0),
        [content, query],
    );

    const toggle = (id: string) => {
        setOpenIds((prev) => {
            const next = new Set(prev);
            if (next.has(id))
                next.delete(id);
            else
                next.add(id);
            return next;
        });
    };

    return (
        <div className="faq-page">
            <main className="faq-page__main">
                <header className="faq-page__header">
                    <div className="faq-page__header-inner">
                        <div className="faq-page__header-start">
                            <AppBackButton className="app-back-btn" />
                            <AppHomeLogo withSeparator />
                            <div>
                                <h1 className="faq-page__title">{content.title}</h1>
                                <p className="faq-page__subtitle">{content.subtitle}</p>
                            </div>
                        </div>
                        <AppPageSettings />
                    </div>
                </header>

                <div className="faq-page__content">
                    <div className="faq-page__container">
                        <div className="faq-page__hero">
                            <div className="faq-page__hero-icon">
                                <IconFaq />
                            </div>
                            <h2 className="faq-page__hero-title">{content.heroTitle}</h2>
                            <p className="faq-page__hero-text">{content.heroText}</p>
                            <div className="faq-page__search">
                                <input
                                    type="search"
                                    className="faq-page__search-input"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder={content.searchPlaceholder}
                                    aria-label={content.searchPlaceholder}
                                />
                                {searching && (
                                    <button
                                        type="button"
                                        className="faq-page__search-clear"
                                        onClick={() => setQuery('')}
                                        aria-label={content.searchClear}
                                    >
                                        ×
                                    </button>
                                )}
                            </div>
                        </div>

                        {visibleCategories.length === 0 ? (
                            <p className="faq-page__empty">{content.noResults}</p>
                        ) : (
                            visibleCategories.map(({ category, items }) => (
                                <FaqCategorySection
                                    key={category.id}
                                    category={category}
                                    items={items}
                                    openIds={openIds}
                                    onToggle={toggle}
                                    searching={searching}
                                    labels={content}
                                />
                            ))
                        )}
                    </div>
                </div>
            </main>
        </div>
    );
}
