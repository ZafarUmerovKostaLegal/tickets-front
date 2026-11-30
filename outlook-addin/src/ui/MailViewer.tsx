import { useEffect, useRef, useState } from 'react';
import { emailPreview, type EmailPreview } from '../api';
import { formatSize } from './panels';
import { Icon } from './icons';

function frameDocument(html: string, dark: boolean): string {
  const scheme = dark ? 'color-scheme: light;' : '';
  return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>html,body{margin:0;padding:0;background:#fff;color:#1f1d1b;${scheme}}body{padding:12px;font:13px/1.45 "Segoe UI",system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}pre{white-space:pre-wrap}</style></head><body>${html}</body></html>`;
}

function textToHtml(text: string): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<pre style="font:inherit;margin:0">${escaped}</pre>`;
}

export function MailViewer({ documentId, name, onClose, onOpenHub }: {
  documentId: string;
  name: string;
  onClose: () => void;
  onOpenHub: () => void;
}) {
  const [mail, setMail] = useState<EmailPreview | null>(null);
  const [error, setError] = useState('');
  const [height, setHeight] = useState(240);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    emailPreview(documentId)
      .then((data) => {
        if (alive)
          setMail(data);
      })
      .catch((reason: unknown) => {
        if (alive)
          setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      alive = false;
    };
  }, [documentId]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape')
        onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fit = () => {
    try {
      const doc = frameRef.current?.contentDocument;
      if (doc)
        setHeight(Math.max(120, Math.ceil(doc.body.scrollHeight) + 2));
    } catch {
    }
  };

  const body = mail ? (mail.html.trim() ? mail.html : textToHtml(mail.text || '')) : '';
  const dark = document.body.dataset.theme === 'dark';

  return (
    <div className="kf-sheet kf-mailview" role="dialog" aria-modal="true" aria-label="Письмо">
      <header className="kf-sheet__head">
        <button ref={closeRef} type="button" className="kf-iconbtn" aria-label="Назад" onClick={onClose}><Icon name="back" /></button>
        <h1 className="kf-mailview__title" title={mail?.subject || name}>{mail?.subject || name}</h1>
        <button type="button" className="kf-iconbtn" aria-label="Открыть в Kosta Hub" title="Открыть в Kosta Hub" onClick={onOpenHub}><Icon name="open" /></button>
      </header>

      {error ? <p className="kf-alert kf-alert--error" role="alert">Не удалось открыть письмо: {error}</p> : null}
      {!mail && !error ? <div className="kf-boot"><span className="kf-spinner" aria-hidden="true" />Загружаем письмо…</div> : null}

      {mail ? (
        <>
          <dl className="kf-mailview__meta">
            {mail.from ? <><dt>От</dt><dd>{mail.from}</dd></> : null}
            {mail.to ? <><dt>Кому</dt><dd>{mail.to}</dd></> : null}
            {mail.cc ? <><dt>Копия</dt><dd>{mail.cc}</dd></> : null}
            {mail.date ? <><dt>Дата</dt><dd>{mail.date}</dd></> : null}
          </dl>
          {mail.attachments.length ? (
            <ul className="kf-mailview__files" aria-label="Вложения">
              {mail.attachments.map((file) => (
                <li key={file.index}>
                  <Icon name="clip" size={13} />
                  <span className="kf-attach__name">{file.name}</span>
                  <span className="kf-attach__size">{formatSize(file.size)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <iframe
            ref={frameRef}
            className="kf-mailview__body"
            title="Текст письма"
            sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
            srcDoc={frameDocument(body, dark)}
            style={{ height }}
            onLoad={fit}
          />
        </>
      ) : null}
    </div>
  );
}
