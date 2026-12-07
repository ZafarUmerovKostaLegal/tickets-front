import { useState } from 'react';
import type { StatsResponse } from '../api/filesApi';
import { formatBytes, formatDateTime } from '../lib/filesFormat';
import { Icon, useFm } from './fmShared';
import './DiskCard.css';

type Disk = NonNullable<StatsResponse['disk']>;
type Tree = NonNullable<StatsResponse['tree']>;

const LEVEL_ICON = { ok: 'check', warning: 'clock', critical: 'shield' } as const;

export function DiskCard({ disk, tree, fileBytes, onChanged, onRebuild }: {
    disk: Disk;
    tree?: Tree;
    fileBytes: number;
    onChanged: () => void;
    onRebuild: () => Promise<unknown>;
}) {
    const { tr, locale } = useFm();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const total = Math.max(1, disk.totalBytes);
    const files = Math.min(fileBytes, disk.usedBytes);
    const other = Math.max(0, disk.usedBytes - files);
    const pct = (value: number) => `${Math.max(0, Math.min(100, (value / total) * 100))}%`;
    const reserveAt = Math.max(0, total - disk.reserveBytes);
    const size = (value: number) => formatBytes(value, locale);
    const rebuild = async () => {
        setBusy(true);
        setError('');
        try {
            await onRebuild();
            onChanged();
        }
        catch (err) {
            setError(err instanceof Error ? err.message : tr('monitoringX.disk.rebuildError'));
        }
        finally {
            setBusy(false);
        }
    };

    return (
        <section className={`fm-mon-card fm-dcard is-${disk.level}`} aria-labelledby="fm-disk-title">
            <h3 id="fm-disk-title">
                <span className="fm-mon-card__ico" aria-hidden><Icon name="pulse" /></span>
                {tr('monitoringX.disk.title')}
                <span className={`fm-dcard__level is-${disk.level}`}>
                    <Icon name={LEVEL_ICON[disk.level]} />
                    {tr(`monitoringX.disk.level.${disk.level}`)}
                </span>
            </h3>

            <div className="fm-dcard__body">
                <div className="fm-dcard__main">
                    <p className="fm-dcard__headline">
                        <strong>{size(disk.freeBytes)}</strong>
                        <span>{tr('monitoringX.disk.freeOf', { total: size(disk.totalBytes), percent: String(Math.round(100 - disk.usedPercent)) })}</span>
                    </p>
                    <div
                        className="fm-dcard__bar"
                        role="img"
                        aria-label={tr('monitoringX.disk.barLabel', { used: String(disk.usedPercent), files: size(files), free: size(disk.freeBytes) })}
                    >
                        <i className="fm-dcard__seg is-files" style={{ width: pct(files) }} title={`${tr('monitoringX.disk.files')}: ${size(files)}`} />
                        <i className="fm-dcard__seg is-other" style={{ width: pct(other) }} title={`${tr('monitoringX.disk.other')}: ${size(other)}`} />
                        <span className="fm-dcard__reserve" style={{ left: pct(reserveAt) }} title={tr('monitoringX.disk.reserveHint', { size: size(disk.reserveBytes) })} />
                    </div>
                    <ul className="fm-dcard__legend">
                        <li><i className="is-files" />{tr('monitoringX.disk.files')}<b>{size(files)}</b></li>
                        <li><i className="is-other" />{tr('monitoringX.disk.other')}<b>{size(other)}</b></li>
                        <li><i className="is-free" />{tr('monitoringX.disk.free')}<b>{size(disk.freeBytes)}</b></li>
                        <li><i className="is-reserve" />{tr('monitoringX.disk.reserve')}<b>{size(disk.reserveBytes)}</b></li>
                    </ul>
                    {disk.level !== 'ok' ? (
                        <p className="fm-dcard__advice" role="status">
                            {tr(disk.level === 'critical' ? 'monitoringX.disk.adviceCritical' : 'monitoringX.disk.adviceWarning')}
                        </p>
                    ) : null}
                </div>

                {tree ? (
                    <div className="fm-dcard__tree">
                        <h4><Icon name="folderOpen" />{tr('monitoringX.disk.treeTitle')}</h4>
                        <p className="fm-dcard__hint">{tr('monitoringX.disk.treeHint')}</p>
                        <code className="fm-dcard__path" title={tree.root}>{tree.root}</code>
                        <dl>
                            <dt>{tr('monitoringX.disk.treeMatters')}</dt><dd>{tree.matters.toLocaleString(locale)}</dd>
                            <dt>{tr('monitoringX.disk.treeFiles')}</dt><dd>{tree.files.toLocaleString(locale)}</dd>
                            <dt>{tr('monitoringX.disk.treeSynced')}</dt><dd>{tree.lastSyncAt ? formatDateTime(tree.lastSyncAt, locale) : '—'}</dd>
                            {tree.pending ? <><dt>{tr('monitoringX.disk.treePending')}</dt><dd>{tree.pending}</dd></> : null}
                            {tree.errors ? <><dt>{tr('monitoringX.disk.treeErrors')}</dt><dd className="is-bad" title={tree.lastError}>{tree.errors}</dd></> : null}
                        </dl>
                        <button type="button" className="fm-btn" disabled={busy} onClick={() => void rebuild()}>
                            <Icon name="refresh" />{busy ? tr('monitoringX.disk.rebuilding') : tr('monitoringX.disk.rebuild')}
                        </button>
                        {error ? <p className="fm-dcard__error" role="alert">{error}</p> : null}
                    </div>
                ) : null}
            </div>
        </section>
    );
}
