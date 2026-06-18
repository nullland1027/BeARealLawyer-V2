import { models } from '../../types';

const DAY_MS = 24 * 60 * 60 * 1000;

export function parseDate(value?: string): Date | null {
    if (!value) return null;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;

    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const date = new Date(year, month, day);
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
        return null;
    }
    return date;
}

export function projectStart(project: models.Project, today: Date): Date {
    return parseDate(project.tracking_start) || parseDate(project.created_at) || today;
}

export function projectEnd(project: models.Project, today: Date): Date {
    if (project.status !== '已结案') return today;
    return parseDate(project.closed_at) || today;
}

export function addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
}

export function startOfWeek(date: Date): Date {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = result.getDay() || 7;
    result.setDate(result.getDate() - day + 1);
    return result;
}

export function diffDays(start: Date, end: Date): number {
    const startUTC = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
    const endUTC = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
    return Math.round((endUTC - startUTC) / DAY_MS);
}

export function formatShortDate(date: Date): string {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export function formatDate(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}
