import { roundTimeReportHours2 } from './invoiceTimeReportModel';

export type RateFixDetail = {
    rowKind: string;
    /** Часы как есть (могут быть неокруглённые, например 37 мин = 0.6167). */
    hoursNum: number;
    amtNum: number;
    rateNum: number;
    /** Ставка из карточки сотрудника на дату работы, в валюте счёта. */
    cardRate?: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function reproducesAmount(rate: number, shownHours: number, amount: number): boolean {
    return rate > 0 && Math.abs(round2(rate * shownHours) - round2(amount)) <= 0.011;
}

export function rateMatchingShownHours(d: RateFixDetail): number {
    if (d.rowKind !== 'time' || !(d.hoursNum > 0) || !(d.amtNum > 0))
        return d.rateNum;
    const shown = roundTimeReportHours2(d.hoursNum);
    if (!(shown > 0) || reproducesAmount(d.rateNum, shown, d.amtNum))
        return d.rateNum;
    const card = d.cardRate != null && d.cardRate > 0 ? round2(d.cardRate) : 0;
    if (reproducesAmount(card, shown, d.amtNum))
        return card;
    const derivedFromRawHours = d.rateNum > 0 && Math.abs(d.rateNum - round2(d.amtNum / d.hoursNum)) <= 0.011;
    if (derivedFromRawHours) {
        const byShown = round2(d.amtNum / shown);
        if (reproducesAmount(byShown, shown, d.amtNum))
            return byShown;
    }
    return d.rateNum;
}
