import { AnimatedLink } from '@shared/ui';
import { getUserEditUrl } from '@shared/config';
import { useI18n } from '@shared/i18n';
import type { TimeUserRow as TimeUserRowType } from '@entities/time-tracking/model/types';
import { resolveTimeTrackingPositionColor } from '@entities/time-tracking/lib/positionMeta';

function fmtHM(decimalHours: number): string {
    const totalMinutes = Math.round(decimalHours * 60);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${h}:${String(m).padStart(2, '0')}`;
}

type TimeUserRowProps = {
    user: TimeUserRowType;
    index: number;
    isActionsOpen: boolean;
    onActionsToggle: (id: string) => void;
    onActionsClose: () => void;
    actionsMenuRef: React.RefObject<HTMLDivElement | null>;
    onOpenProjectAccess?: (user: TimeUserRowType) => void;
    /** Staff without a portal account only: their archive flag is not synced from Microsoft. */
    onToggleArchive?: (user: TimeUserRowType) => void;
    onDelete?: (user: TimeUserRowType) => void;
};

export function TimeUserRow({ user, index, isActionsOpen, onActionsToggle, onActionsClose, actionsMenuRef, onOpenProjectAccess, onToggleArchive, onDelete, }: TimeUserRowProps) {
    const manual = user.isManual === true;
    const { t } = useI18n();
    const billablePct = user.hours > 0 ? (user.billableHours / user.hours) * 100 : 0;
    const positionColor = resolveTimeTrackingPositionColor(user.position);
    const rowTitle = user.hours > 0
        ? t('timeTrackingPage.users.row.hoursTooltip')
            .replace('{billable}', fmtHM(user.billableHours))
            .replace('{nonBillable}', fmtHM(user.hours - user.billableHours))
        : undefined;
    return (<div className={`time-users__row ${isActionsOpen ? 'time-users__row--menu-open' : ''}`} style={{ ['--time-row-delay' as string]: `${0.25 + index * 0.03}s` }}>
      <div className="time-users__cell time-users__cell--user">
        <span className="time-users__status" aria-hidden data-online={user.isOnline ? 'true' : 'false'}/>
        <AnimatedLink to={getUserEditUrl(Number(user.id))} className="time-users__avatar-link" tabIndex={-1} aria-hidden>
          <span className="time-users__avatar">
            {user.avatarUrl ? <img src={user.avatarUrl} alt=""/> : user.initials}
          </span>
        </AnimatedLink>
        <div className="time-users__user-text">
          <AnimatedLink to={getUserEditUrl(Number(user.id))} className="time-users__name time-users__name--link">
            {user.name}
          </AnimatedLink>
          {(user.isManual || user.isArchived) && (<span className="time-users__badges">
              {user.isManual ? (<span className="time-users__badge time-users__badge--manual">{t('timeTrackingPage.users.badge.noAuth')}</span>) : null}
              {user.isManual && user.isArchived ? (<span className="time-users__badge time-users__badge--archived">{t('timeTrackingPage.users.badge.archived')}</span>) : null}
            </span>)}
          {user.position ? (
            <span
              className="time-users__position"
              title={user.position}
              style={positionColor ? { color: positionColor } : undefined}
            >
              {user.position}
            </span>
          ) : null}
        </div>
      </div>
      <div className="time-users__cell time-users__cell--hours">
        <div className="time-users__hours-block">
          <span className="time-users__hours-value">{fmtHM(user.hours)}</span>
          {user.hours > 0 ? (<div className={`time-users__row-bar${billablePct >= 100 ? ' time-users__row-bar--full-billable' : ''}`} style={{ ['--time-row-billable-pct' as string]: `${billablePct}%` }} title={rowTitle}>
              <span className="time-users__row-bar-segment time-users__row-bar-segment--billable"/>
              <span className="time-users__row-bar-segment time-users__row-bar-segment--non-billable"/>
            </div>) : (<div className="time-users__row-bar time-users__row-bar--empty" aria-hidden/>)}
        </div>
      </div>
      <div className="time-users__cell time-users__cell--util">{user.utilizationPercent}%</div>
      <div className="time-users__cell time-users__cell--cap">{user.capacity.toFixed(2)}</div>
      <div className="time-users__cell time-users__cell--billable">{fmtHM(user.billableHours)}</div>
      <div className="time-users__cell time-users__cell--actions" ref={isActionsOpen ? actionsMenuRef : undefined}>
        <button type="button" className={`time-users__actions-btn ${isActionsOpen ? 'time-users__actions-btn--open' : ''}`} aria-haspopup="menu" aria-expanded={isActionsOpen} onClick={() => onActionsToggle(user.id)}>
          {t('timeTrackingPage.users.row.actions')}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6"/>
          </svg>
        </button>
        {isActionsOpen && (<div className="time-users__actions-menu" role="menu">
            <AnimatedLink to={getUserEditUrl(Number(user.id))} className="time-users__actions-menu-item" role="menuitem" onClick={onActionsClose}>
              {t('timeTrackingPage.users.row.edit')}
            </AnimatedLink>
            {onOpenProjectAccess && (<button type="button" className="time-users__actions-menu-item" role="menuitem" onClick={() => {
                    onOpenProjectAccess(user);
                    onActionsClose();
                }}>
                {t('timeTrackingPage.users.row.projectAccess')}
              </button>)}
            {manual && onToggleArchive ? (<button type="button" className="time-users__actions-menu-item" role="menuitem" onClick={() => {
                    onActionsClose();
                    onToggleArchive(user);
                }}>
                {user.isArchived ? t('timeTrackingPage.users.row.fromArchive') : t('timeTrackingPage.users.row.toArchive')}
              </button>) : null}
            {manual && onDelete ? (<button type="button" className="time-users__actions-menu-item time-users__actions-menu-item--danger" role="menuitem" onClick={() => {
                    onActionsClose();
                    onDelete(user);
                }}>
                {t('timeTrackingPage.users.row.delete')}
              </button>) : null}
          </div>)}
      </div>
    </div>);
}
