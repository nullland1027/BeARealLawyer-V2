export interface Point { x: number; y: number }
export type Corners = [Point, Point, Point, Point];
export interface Pixels { width: number; height: number; data: Uint8ClampedArray }
export interface ScanResult { pixels: Pixels }
export interface DetectionResult { corners: Corners; detected: boolean }
export type ScanRequest =
    | { id: number; type: 'detect'; pixels: Pixels }
    | { id: number; type: 'render'; pixels: Pixels; corners: Corners; strength: number; rotation: number };
export type ScanResponse = { id: number; result?: ScanResult | DetectionResult; error?: string };

export function fitToA4(width: number, height: number) {
    const orientation = width > height ? 'landscape' : 'portrait';
    const pageWidth = orientation === 'landscape' ? 297 : 210;
    const pageHeight = orientation === 'landscape' ? 210 : 297;
    const scale = Math.min(pageWidth / width, pageHeight / height);
    const imageWidth = width * scale, imageHeight = height * scale;
    return { orientation, pageWidth, pageHeight, width: imageWidth, height: imageHeight,
        x: (pageWidth - imageWidth) / 2, y: (pageHeight - imageHeight) / 2 } as const;
}

export function fullCorners(): Corners {
    return [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
}

// Consistent clockwise order: top-left, top-right, bottom-right, bottom-left.
export function orderCorners(points: Point[]): Corners {
    const center = points.reduce((c, p) => ({ x: c.x + p.x / 4, y: c.y + p.y / 4 }), { x: 0, y: 0 });
    const sorted = [...points].sort((a, b) =>
        Math.atan2(a.y - center.y, a.x - center.x) - Math.atan2(b.y - center.y, b.x - center.x));
    const start = sorted.reduce((best, p, index) =>
        p.x + p.y < sorted[best].x + sorted[best].y ? index : best, 0);
    return [...sorted.slice(start), ...sorted.slice(0, start)] as Corners;
}

export function isValidQuad(points: Corners): boolean {
    if (points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) return false;
    let area = 0;
    for (let i = 0; i < 4; i++) {
        const a = points[i], b = points[(i + 1) % 4], c = points[(i + 2) % 4];
        // Reject crossing edges and almost collapsed corners before perspective warping.
        if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) < .0001) return false;
        area += a.x * b.y - b.x * a.y;
    }
    return area > .02;
}

export async function loadPhoto(dataURL: string): Promise<HTMLCanvasElement> {
    const image = new Image();
    image.src = dataURL;
    // Browsers apply JPEG EXIF orientation when decoding a photo.
    await image.decode();
    const scale = Math.min(1, 3508 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法读取图片');
    // Transparent PNG regions should become paper white, not black.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
}

export function readPixels(canvas: HTMLCanvasElement): Pixels {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法读取图片');
    return context.getImageData(0, 0, canvas.width, canvas.height);
}

export function pixelsToCanvas(pixels: Pixels): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法生成扫描预览');
    context.putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
    return canvas;
}

export function errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (typeof error === 'string') return error;
    return '处理失败，请重试';
}
