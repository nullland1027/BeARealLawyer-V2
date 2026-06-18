import { useEffect, useMemo, useState } from 'react';
import { GANTT_COLORS, models } from '../../types';
import {
    addDays,
    diffDays,
    formatDate,
    formatShortDate,
    parseDate,
    projectEnd,
    projectStart,
    startOfWeek,
} from './dateUtils';
import './Gantt.css';

interface GanttProps {
    projects: models.Project[];
    onEdit: (project: models.Project) => void;
}

type GanttScale = 'week' | 'month';

const LABEL_WIDTH = 280;
const DAY_WIDTH: Record<GanttScale, number> = { week: 18, month: 6 };

function startOfToday() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function Gantt({ projects, onEdit }: GanttProps) {
    const [showClosed, setShowClosed] = useState(false);
    const [scale, setScale] = useState<GanttScale>('week');
    const [today, setToday] = useState(startOfToday);

    useEffect(() => {
        const timer = window.setInterval(() => {
            const current = startOfToday();
            setToday(previous => previous.getTime() === current.getTime() ? previous : current);
        }, 60_000);
        return () => window.clearInterval(timer);
    }, []);

    const visibleProjects = useMemo(() => {
        return projects
            .filter(project => showClosed || project.status !== '已结案')
            .sort((a, b) => projectStart(a, today).getTime() - projectStart(b, today).getTime());
    }, [projects, showClosed, today]);

    const range = useMemo(() => {
        let earliest = addDays(today, -28);
        let latest = today;
        if (visibleProjects.length > 0) {
            earliest = visibleProjects.reduce((min, project) => {
                const start = projectStart(project, today);
                return start < min ? start : min;
            }, today);
            latest = visibleProjects.reduce((max, project) => {
                const end = projectEnd(project, today);
                return end > max ? end : max;
            }, today);
        }

        const start = startOfWeek(earliest);
        const end = addDays(latest, 14);
        return { start, end, days: diffDays(start, end) + 1 };
    }, [visibleProjects, today]);

    const dayWidth = DAY_WIDTH[scale];
    const timelineWidth = Math.max(range.days * dayWidth, 700);
    const labels = useMemo(() => {
        const result: Array<{ date: Date; label: string }> = [];
        for (let date = new Date(range.start); date <= range.end; date = addDays(date, 1)) {
            if (scale === 'week' && date.getDay() === 1) {
                result.push({ date, label: formatShortDate(date) });
            }
            if (scale === 'month' && (date.getTime() === range.start.getTime() || date.getDate() === 1)) {
                result.push({ date, label: `${date.getFullYear()}年${date.getMonth() + 1}月` });
            }
        }
        return result;
    }, [range.start, range.end, scale]);

    const todayOffset = diffDays(range.start, today) * dayWidth;

    return (
        <section className="gantt-panel">
            <div className="gantt-controls">
                <label className="gantt-checkbox">
                    <input
                        type="checkbox"
                        checked={showClosed}
                        onChange={event => setShowClosed(event.target.checked)}
                    />
                    显示已结案
                </label>
                <div className="gantt-scale" aria-label="时间轴缩放">
                    <button className={scale === 'week' ? 'active' : ''} onClick={() => setScale('week')}>周</button>
                    <button className={scale === 'month' ? 'active' : ''} onClick={() => setScale('month')}>月</button>
                </div>
                <span className="gantt-summary">{visibleProjects.length} 个案件</span>
            </div>

            <div className="gantt-scroll">
                <div className="gantt-canvas" style={{ width: LABEL_WIDTH + timelineWidth }}>
                    <div className="gantt-today-line" style={{ left: LABEL_WIDTH + todayOffset }}>
                        <span>今天</span>
                    </div>

                    <div className="gantt-header">
                        <div className="gantt-project-header" style={{ width: LABEL_WIDTH }}>案件</div>
                        <div className="gantt-timeline-header" style={{ width: timelineWidth }}>
                            {labels.map(({ date, label }) => (
                                <span
                                    key={formatDate(date)}
                                    style={{ left: diffDays(range.start, date) * dayWidth }}
                                >
                                    {label}
                                </span>
                            ))}
                        </div>
                    </div>

                    {visibleProjects.length === 0 ? (
                        <div className="gantt-empty">当前筛选下没有案件</div>
                    ) : visibleProjects.map(project => {
                        const start = projectStart(project, today);
                        const end = projectEnd(project, today);
                        const safeEnd = end < start ? start : end;
                        const left = Math.max(0, diffDays(range.start, start) * dayWidth);
                        const width = Math.max(dayWidth, (diffDays(start, safeEnd) + 1) * dayWidth);
                        const missingClosedAt = project.status === '已结案' && !parseDate(project.closed_at);
                        const selectedColor = GANTT_COLORS.find(color => color.value === project.gantt_color);

                        return (
                            <div className="gantt-row" key={project.id}>
                                <button
                                    className="gantt-project-cell"
                                    style={{ width: LABEL_WIDTH }}
                                    onClick={() => onEdit(project)}
                                    title={project.name}
                                >
                                    <span className={`gantt-status status-${project.status}`}></span>
                                    <span className="gantt-project-copy">
                                        <strong>{project.name || '未命名案件'}</strong>
                                        <small>{project.lawyer || '未填写承办律师'} · {project.status}</small>
                                    </span>
                                </button>
                                <div
                                    className="gantt-timeline-row"
                                    style={{
                                        width: timelineWidth,
                                        backgroundSize: `${dayWidth}px 100%`,
                                    }}
                                >
                                    <button
                                        className={`gantt-bar status-${project.status} ${missingClosedAt ? 'missing-end' : ''}`}
                                        style={{
                                            left,
                                            width,
                                            ...(selectedColor ? {
                                                backgroundColor: selectedColor.hex,
                                                color: selectedColor.text,
                                            } : {}),
                                        }}
                                        onClick={() => onEdit(project)}
                                        title={`${formatDate(start)} 至 ${missingClosedAt ? '待补结案日期' : formatDate(safeEnd)}`}
                                    >
                                        <span>{project.stage || project.status}</span>
                                        {missingClosedAt && <em>待补结案日期</em>}
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
