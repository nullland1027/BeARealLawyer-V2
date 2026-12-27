import { useEffect, useRef, useState } from 'react';
import { ReadScanImage, SaveScanPDF, SelectScanImages } from '../../../wailsjs/go/main/App';
import {
    Corners, DetectionResult, Point, ScanRequest, ScanResponse, ScanResult,
    errorMessage, fitToA4, fullCorners, isValidQuad, loadPhoto, pixelsToCanvas, readPixels,
} from './scanProcessing';
import './ScanTool.css';

interface ScanPage {
    id: number;
    name: string;
    original: string;
    width: number;
    height: number;
    corners: Corners;
    detected: boolean;
    strength: number;
    rotation: number;
    revision: number;
    preview?: string;
    outputWidth?: number;
    outputHeight?: number;
}

function createScanner() {
    const worker = new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' });
    let sequence = 0;
    let failure: Error | undefined;
    const pending = new Map<number, { resolve: (result: ScanResult | DetectionResult) => void; reject: (error: Error) => void }>();
    worker.onmessage = (event: MessageEvent<ScanResponse>) => {
        const { id, result, error } = event.data;
        const request = pending.get(id);
        if (!request) return;
        pending.delete(id);
        if (error || !result) request.reject(new Error(error || '扫描处理失败'));
        else request.resolve(result);
    };
    worker.onerror = () => {
        failure = new Error('扫描引擎加载失败，请重新打开扫描工具');
        pending.forEach(request => request.reject(failure!));
        pending.clear();
    };
    return {
        request: <T extends ScanResult | DetectionResult>(request: Omit<Extract<ScanRequest, { type: 'detect' }>, 'id'> | Omit<Extract<ScanRequest, { type: 'render' }>, 'id'>): Promise<T> => {
            if (failure) return Promise.reject(failure);
            const id = ++sequence;
            return new Promise((resolve, reject) => {
                pending.set(id, { resolve: result => resolve(result as T), reject });
                worker.postMessage({ ...request, id }, [request.pixels.data.buffer]);
            });
        },
        dispose: () => {
            worker.terminate();
            pending.forEach(request => request.reject(new Error('扫描工具已关闭')));
            pending.clear();
        },
    };
}

function CropEditor({ page, disabled, onChange }: { page: ScanPage; disabled: boolean; onChange: (corners: Corners) => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const dragging = useRef<number | null>(null);
    const [moving, setMoving] = useState(false);
    const radius = Math.max(page.width, page.height) / 65;
    const points = page.corners.map(p => `${p.x * page.width},${p.y * page.height}`).join(' ');

    const moveCorner = (index: number, point: Point) => {
        const next = page.corners.map((p, i) => i === index ? {
            x: Math.max(0, Math.min(1, point.x)), y: Math.max(0, Math.min(1, point.y)),
        } : p) as Corners;
        if (isValidQuad(next)) onChange(next);
    };

    return (
        <svg ref={svg} className={`scan-crop ${moving ? 'moving' : ''}`} viewBox={`0 0 ${page.width} ${page.height}`}
            aria-label="文档裁切区域，拖动四角调整"
            onPointerMove={event => {
                if (dragging.current === null || disabled || !svg.current) return;
                const matrix = svg.current.getScreenCTM();
                if (!matrix) return;
                const point = svg.current.createSVGPoint();
                point.x = event.clientX; point.y = event.clientY;
                const local = point.matrixTransform(matrix.inverse());
                moveCorner(dragging.current, { x: local.x / page.width, y: local.y / page.height });
            }}
            onPointerUp={() => { dragging.current = null; setMoving(false); }}
            onPointerCancel={() => { dragging.current = null; setMoving(false); }}>
            <image href={page.original} width={page.width} height={page.height} preserveAspectRatio="none" />
            <path d={`M0,0 H${page.width} V${page.height} H0 Z M${page.corners.map(p => `${p.x * page.width},${p.y * page.height}`).join(' L')} Z`}
                fill="rgba(0,0,0,.48)" fillRule="evenodd" pointerEvents="none" />
            <polygon points={points} fill="none" stroke="#36a3ff" strokeWidth={radius / 5} pointerEvents="none" />
            {page.corners.map((p, index) => (
                <circle key={index} cx={p.x * page.width} cy={p.y * page.height} r={radius}
                    fill="#fff" stroke="#007bff" strokeWidth={radius / 4}
                    role="button" tabIndex={disabled ? -1 : 0} aria-label={`调整${['左上', '右上', '右下', '左下'][index]}角，方向键微调`}
                    onPointerDown={event => {
                        if (disabled) return;
                        event.preventDefault();
                        dragging.current = index; setMoving(true);
                        svg.current?.setPointerCapture(event.pointerId);
                    }}
                    onKeyDown={event => {
                        if (disabled || !event.key.startsWith('Arrow')) return;
                        event.preventDefault();
                        const delta = event.shiftKey ? .01 : .002;
                        moveCorner(index, {
                            x: p.x + (event.key === 'ArrowLeft' ? -delta : event.key === 'ArrowRight' ? delta : 0),
                            y: p.y + (event.key === 'ArrowUp' ? -delta : event.key === 'ArrowDown' ? delta : 0),
                        });
                    }} />
            ))}
        </svg>
    );
}

function A4Preview({ page }: { page: ScanPage }) {
    const layout = fitToA4(page.outputWidth!, page.outputHeight!);
    return (
        <svg className="scan-preview" viewBox={`0 0 ${layout.pageWidth} ${layout.pageHeight}`}
            role="img" aria-label="A4 扫描页面预览">
            <rect width={layout.pageWidth} height={layout.pageHeight} fill="#fff" />
            <image href={page.preview} x={layout.x} y={layout.y} width={layout.width} height={layout.height} />
        </svg>
    );
}

export function ScanTool({ onHome }: { onHome: () => void }) {
    const [pages, setPages] = useState<ScanPage[]>([]);
    const [selected, setSelected] = useState<number | null>(null);
    const [filename, setFilename] = useState('扫描文档.pdf');
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState('');
    const [error, setError] = useState('');
    const [savedPath, setSavedPath] = useState('');
    const [tab, setTab] = useState<'crop' | 'preview'>('crop');
    const scanner = useRef<ReturnType<typeof createScanner> | null>(null);
    const mounted = useRef(false);
    const nextPage = useRef(0);
    const page = pages.find(p => p.id === selected);

    useEffect(() => {
        mounted.current = true;
        scanner.current = createScanner();
        return () => { mounted.current = false; scanner.current?.dispose(); scanner.current = null; };
    }, []);

    // Debounce edits and discard old results so a preview always matches the current crop.
    useEffect(() => {
        if (!page || page.preview || busy) return;
        const current = page;
        let cancelled = false;
        const timer = window.setTimeout(async () => {
            try {
                const canvas = await loadPhoto(current.original);
                if (cancelled || !scanner.current) return;
                const result = await scanner.current.request<ScanResult>({ type: 'render', pixels: readPixels(canvas),
                    corners: current.corners, strength: current.strength, rotation: current.rotation });
                if (cancelled || !mounted.current) return;
                const preview = pixelsToCanvas(result.pixels).toDataURL('image/png');
                setPages(items => items.map(item => item.id === current.id && item.revision === current.revision
                    ? { ...item, preview, outputWidth: result.pixels.width, outputHeight: result.pixels.height } : item));
            } catch (err) {
                if (!cancelled && mounted.current) setError(errorMessage(err));
            }
        }, 220);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [page?.id, page?.revision, page?.preview, busy]);

    const updatePage = (patch: Partial<ScanPage>) => {
        setPages(items => items.map(item => item.id === selected
            ? { ...item, ...patch, revision: item.revision + 1, preview: undefined } : item));
        setError(''); setSavedPath('');
    };

    const importImages = async () => {
        if (busy || !scanner.current) return;
        setBusy(true); setError(''); setSavedPath('');
        const failures: string[] = [];
        let firstImported = true;
        try {
            const files = await SelectScanImages();
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                setProgress(`处理第 ${i + 1} / ${files.length} 张：${file.name}`);
                try {
                    const original = await ReadScanImage(file.path);
                    const canvas = await loadPhoto(original);
                    const detection = await scanner.current.request<DetectionResult>({ type: 'detect', pixels: readPixels(canvas) });
                    const result = await scanner.current.request<ScanResult>({ type: 'render', pixels: readPixels(canvas),
                        corners: detection.corners, strength: 60, rotation: 0 });
                    if (!mounted.current) return;
                    const item: ScanPage = { id: ++nextPage.current, name: file.name, original, width: canvas.width, height: canvas.height,
                        corners: detection.corners, detected: detection.detected, strength: 60, rotation: 0, revision: 0,
                        preview: pixelsToCanvas(result.pixels).toDataURL('image/png'),
                        outputWidth: result.pixels.width, outputHeight: result.pixels.height };
                    setPages(items => [...items, item]);
                    if (firstImported) { setSelected(item.id); firstImported = false; }
                } catch (err) { failures.push(`${file.name}：${errorMessage(err)}`); }
            }
            if (failures.length) setError(`以下图片未导入：${failures.join('；')}`);
        } catch (err) { if (mounted.current) setError(errorMessage(err)); }
        finally { if (mounted.current) { setBusy(false); setProgress(''); } }
    };

    const removePage = (id: number) => {
        const remaining = pages.filter(p => p.id !== id);
        setPages(remaining);
        if (selected === id) setSelected(remaining[0]?.id ?? null);
        setSavedPath('');
    };

    const movePage = (index: number, delta: number) => {
        const target = index + delta;
        if (target < 0 || target >= pages.length) return;
        const next = [...pages];
        [next[index], next[target]] = [next[target], next[index]];
        setPages(next); setSavedPath('');
    };

    const detectAgain = async () => {
        if (!page || !scanner.current || busy) return;
        setBusy(true); setError(''); setProgress('重新识别文档边缘…');
        try {
            const canvas = await loadPhoto(page.original);
            const result = await scanner.current.request<DetectionResult>({ type: 'detect', pixels: readPixels(canvas) });
            updatePage(result);
        } catch (err) { setError(errorMessage(err)); }
        finally { setBusy(false); setProgress(''); }
    };

    const exportPDF = async () => {
        if (!pages.length || busy || !scanner.current) return;
        if (!filename.trim() || /[/\\:*?"<>|]/.test(filename) || filename.trim().toLowerCase() === '.pdf') {
            setError('请输入有效的 PDF 文件名，不要包含路径或特殊字符'); return;
        }
        setBusy(true); setError(''); setSavedPath('');
        try {
            const { jsPDF } = await import('jspdf');
            let pdf: InstanceType<typeof jsPDF> | undefined;
            for (let i = 0; i < pages.length; i++) {
                setProgress(`生成 PDF：第 ${i + 1} / ${pages.length} 页`);
                let item = pages[i];
                if (!item.preview) {
                    const canvas = await loadPhoto(item.original);
                    const result = await scanner.current.request<ScanResult>({ type: 'render', pixels: readPixels(canvas),
                        corners: item.corners, strength: item.strength, rotation: item.rotation });
                    item = { ...item, preview: pixelsToCanvas(result.pixels).toDataURL('image/png'),
                        outputWidth: result.pixels.width, outputHeight: result.pixels.height };
                    setPages(items => items.map(p => p.id === item.id ? item : p));
                }
                const layout = fitToA4(item.outputWidth!, item.outputHeight!);
                if (!pdf) pdf = new jsPDF({ unit: 'mm', format: [210, 297], orientation: layout.orientation, compress: true });
                else pdf.addPage([210, 297], layout.orientation);
                pdf.addImage(item.preview!, 'PNG', layout.x, layout.y, layout.width, layout.height, undefined, 'FAST');
            }
            setProgress('选择文件名和保存位置…');
            const encoded = pdf!.output('datauristring').split(',')[1];
            const path = await SaveScanPDF(filename.trim(), encoded);
            if (path) setSavedPath(path);
        } catch (err) { setError(errorMessage(err)); }
        finally { setBusy(false); setProgress(''); }
    };

    return (
        <main className="scan-tool">
            <header className="scan-header">
                <div><button className="secondary" onClick={onHome} disabled={busy}>‹ 工具集</button><h1>图片转扫描 PDF</h1></div>
                <button onClick={importImages} disabled={busy}>+ 添加图片</button>
            </header>
            {error && <div className="scan-error" role="alert">{error}</div>}
            {progress && <div className="scan-progress" role="status">{progress}</div>}
            {pages.length === 0 ? (
                <div className="scan-empty">
                    <span aria-hidden="true">▤</span>
                    <h2>把文档照片变成扫描件</h2>
                    <p>选择一张或多张 JPG / PNG 图片，自动裁切背景并增强黑白对比。</p>
                    <button onClick={importImages} disabled={busy}>选择图片</button>
                    <p className="scan-muted">每张图片生成一页，导出前可以校正文档四角。</p>
                </div>
            ) : (
                <div className="scan-workspace">
                    <aside className="scan-pages" aria-label="PDF 页面顺序">
                        <h2>页面 <span>{pages.length}</span></h2>
                        <p className="scan-muted">按下方顺序合并</p>
                        <div className="scan-page-list">
                            {pages.map((item, index) => (
                                <div key={item.id} className={`scan-page-item ${selected === item.id ? 'selected' : ''}`}>
                                    <button className="scan-page-select" disabled={busy} onClick={() => setSelected(item.id)} aria-label={`第 ${index + 1} 页 ${item.name}`}>
                                        <img src={item.preview || item.original} alt="" />
                                        <span><strong>第 {index + 1} 页</strong><small title={item.name}>{item.name}</small></span>
                                    </button>
                                    <div className="scan-page-actions">
                                        <button className="secondary" disabled={busy || index === 0} onClick={() => movePage(index, -1)} aria-label={`上移第 ${index + 1} 页`}>↑</button>
                                        <button className="secondary" disabled={busy || index === pages.length - 1} onClick={() => movePage(index, 1)} aria-label={`下移第 ${index + 1} 页`}>↓</button>
                                        <button className="secondary" disabled={busy} onClick={() => removePage(item.id)} aria-label={`删除第 ${index + 1} 页`}>删除</button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </aside>
                    <section className="scan-editor">
                        {page && <>
                            <div className="scan-editor-toolbar">
                                <div className="view-switch">
                                    <button className={tab === 'crop' ? 'active' : ''} onClick={() => setTab('crop')}>裁切文档</button>
                                    <button className={tab === 'preview' ? 'active' : ''} onClick={() => setTab('preview')}>扫描预览</button>
                                </div>
                                <span className="scan-page-name" title={page.name}>{page.name}</span>
                            </div>
                            <p className="scan-hint">{tab === 'crop'
                                ? page.detected ? '已识别文档边缘。请检查四角，拖动圆点可调整裁切范围。' : '未能可靠识别边缘。请把四个圆点拖到文档四角。'
                                : 'A4 页面，等比例居中适配。请检查文字是否完整清晰。'}</p>
                            <div className="scan-canvas-area">
                                {tab === 'crop' ? <CropEditor page={page} disabled={busy} onChange={corners => updatePage({ corners })} />
                                    : page.preview ? <A4Preview page={page} />
                                        : <span className="scan-muted">{error ? '预览生成失败，请调整裁切范围或强度后重试' : '正在生成预览…'}</span>}
                            </div>
                            <div className="scan-adjustments">
                                <div className="scan-crop-actions">
                                    <button className="secondary" onClick={detectAgain} disabled={busy}>自动识别</button>
                                    <button className="secondary" onClick={() => updatePage({ corners: fullCorners(), detected: false })} disabled={busy}>保留整张</button>
                                    <button className="secondary" onClick={() => updatePage({ rotation: (page.rotation + 90) % 360 })} disabled={busy}>旋转 90°</button>
                                </div>
                                <label className="scan-strength">黑白增强 <span>{page.strength}</span>
                                    <input type="range" min="0" max="100" value={page.strength} disabled={busy}
                                        onChange={event => updatePage({ strength: Number(event.target.value) })} />
                                </label>
                            </div>
                        </>}
                    </section>
                </div>
            )}
            <footer className="scan-export">
                <div className="scan-export-fields">
                    <label htmlFor="scan-filename">PDF 文件名</label>
                    <input id="scan-filename" value={filename} disabled={busy} onChange={event => { setFilename(event.target.value); setSavedPath(''); }} placeholder="扫描文档.pdf" />
                    <span className="scan-muted">A4 纸张 · 导出后选择保存位置</span>
                    <button onClick={exportPDF} disabled={busy || !pages.length}>{busy ? '处理中…' : `导出 PDF${pages.length ? ` · ${pages.length} 页` : ''}`}</button>
                </div>
                {savedPath && <p className="scan-saved" role="status">已保存至：{savedPath}</p>}
            </footer>
        </main>
    );
}
