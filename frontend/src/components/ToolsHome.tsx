import './ToolsHome.css';

export function ToolsHome({ onSelect }: { onSelect: (tool: 'cases' | 'scan') => void }) {
    return (
        <main className="tools-home">
            <header className="tools-header"><span>韩律师 · 工具集</span></header>
            <div className="tools-intro">
                <p className="tools-eyebrow">BE A REAL LAWYER</p>
                <h1>日常工作，从这里开始</h1>
                <p>管理案件，整理文档。</p>
            </div>
            <div className="tools-grid">
                <button className="tool-card" onClick={() => onSelect('cases')}>
                    <span className="tool-icon" aria-hidden="true">⚖</span>
                    <h2>案件管理</h2>
                    <p>通过看板和甘特图，跟踪案件进展与关联文件。</p>
                    <span className="tool-enter">打开案件管理 <span>→</span></span>
                </button>
                <button className="tool-card" onClick={() => onSelect('scan')}>
                    <span className="tool-icon" aria-hidden="true">▤</span>
                    <h2>图片转扫描 PDF</h2>
                    <p>裁掉照片背景，拉正文档，生成清晰的黑白扫描件。</p>
                    <span className="tool-enter">开始扫描 <span>→</span></span>
                </button>
            </div>
            <p className="tools-local">图片处理和文件保存均在本机完成。</p>
        </main>
    );
}
