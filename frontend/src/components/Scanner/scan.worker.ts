import openCVURL from '@techstark/opencv-js/dist/opencv.js?url';
import { Corners, Pixels, Point, ScanRequest, ScanResponse, fullCorners, isValidQuad, orderCorners } from './scanProcessing';
import type { Mat } from '@techstark/opencv-js';

type OpenCV = typeof import('@techstark/opencv-js');
const scope = self as unknown as {
    cv: OpenCV | Promise<OpenCV>;
    onmessage: (event: MessageEvent<ScanRequest>) => void;
    postMessage: (message: ScanResponse, transfer?: Transferable[]) => void;
};
let cvPromise: Promise<OpenCV> | undefined;

function getOpenCV(): Promise<OpenCV> {
    if (!cvPromise) {
        cvPromise = (async () => {
            await import(/* @vite-ignore */ openCVURL);
            const module = await scope.cv;
            if (module.Mat) return module;
            await new Promise<void>(resolve => {
                (module as OpenCV & { onRuntimeInitialized: () => void }).onRuntimeInitialized = resolve;
            });
            return module;
        })();
    }
    return cvPromise;
}

function detectDocument(cv: OpenCV, pixels: Pixels) {
    const src = cv.matFromImageData(pixels as ImageData);
    const small = new cv.Mat(), gray = new cv.Mat(), edges = new cv.Mat(), bright = new cv.Mat();
    const contours = new cv.MatVector(), hierarchy = new cv.Mat();
    const kernel = cv.Mat.ones(3, 3, cv.CV_8U);
    try {
        const scale = Math.min(1, 1000 / Math.max(src.cols, src.rows));
        cv.resize(src, small, new cv.Size(Math.round(src.cols * scale), Math.round(src.rows * scale)), 0, 0, cv.INTER_AREA);
        cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY);
        cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
        cv.Canny(gray, edges, 40, 130);
        cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel);
        cv.threshold(gray, bright, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
        cv.morphologyEx(bright, bright, cv.MORPH_CLOSE, kernel);

        let best: Corners | null = null;
        let bestScore = 0;
        const frameArea = small.cols * small.rows;
        // Edge contours cover dark and light paper; bright-region contours help faint borders.
        for (const mask of [edges, bright]) {
            cv.findContours(mask, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
            for (let i = 0; i < contours.size(); i++) {
                const contour = contours.get(i), approx = new cv.Mat();
                try {
                    const area = Math.abs(cv.contourArea(contour));
                    if (area < frameArea * .15 || area > frameArea * .98) continue;
                    const perimeter = cv.arcLength(contour, true);
                    for (const epsilon of [.02, .035, .05]) {
                        cv.approxPolyDP(contour, approx, perimeter * epsilon, true);
                        if (approx.rows !== 4 || !cv.isContourConvex(approx)) continue;
                        const points: Point[] = [];
                        for (let j = 0; j < 4; j++) points.push({
                            x: approx.data32S[j * 2] / (small.cols - 1),
                            y: approx.data32S[j * 2 + 1] / (small.rows - 1),
                        });
                        const corners = orderCorners(points);
                        if (!isValidQuad(corners)) continue;
                        const quadArea = Math.abs(cv.contourArea(approx));
                        // Prefer large, well-fitting quadrilaterals over irregular background shapes.
                        const score = quadArea * Math.min(area / quadArea, quadArea / area);
                        if (score > bestScore) { best = corners; bestScore = score; }
                        break;
                    }
                } finally { contour.delete(); approx.delete(); }
            }
        }
        if (best) {
            // Contour pixels sit on the paper/background boundary. Move slightly inward
            // so thresholding does not turn the remaining background edge into a black rim.
            const center = best.reduce((c, p) => ({ x: c.x + p.x / 4, y: c.y + p.y / 4 }), { x: 0, y: 0 });
            best = best.map(p => ({ x: p.x + (center.x - p.x) * .006, y: p.y + (center.y - p.y) * .006 })) as Corners;
        }
        return { corners: best ?? fullCorners(), detected: !!best };
    } finally {
        [src, small, gray, edges, bright, contours, hierarchy, kernel].forEach(mat => mat.delete());
    }
}

function renderDocument(cv: OpenCV, pixels: Pixels, corners: Corners, strength: number, rotation: number) {
    if (!isValidQuad(corners)) throw new Error('裁切范围无效，请重新调整文档四角');
    const src = cv.matFromImageData(pixels as ImageData);
    const source = corners.map(p => ({ x: p.x * (src.cols - 1), y: p.y * (src.rows - 1) }));
    const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
    const width = Math.max(2, Math.round(Math.max(distance(source[0], source[1]), distance(source[3], source[2]))));
    const height = Math.max(2, Math.round(Math.max(distance(source[0], source[3]), distance(source[1], source[2]))));
    const srcPoints = cv.matFromArray(4, 1, cv.CV_32FC2, source.flatMap(p => [p.x, p.y]));
    const dstPoints = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, width - 1, 0, width - 1, height - 1, 0, height - 1]);
    const transform = cv.getPerspectiveTransform(srcPoints, dstPoints);
    const warped = new cv.Mat(), gray = new cv.Mat(), smallLight = new cv.Mat(), background = new cv.Mat(), binary = new cv.Mat();
    const rgba = new cv.Mat(), rotated = new cv.Mat();
    try {
        cv.warpPerspective(src, warped, transform, new cv.Size(width, height), cv.INTER_LINEAR, cv.BORDER_REPLICATE);
        cv.cvtColor(warped, gray, cv.COLOR_RGBA2GRAY);
        // Remove broad lighting gradients before thresholding, including shadows on paper.
        // Estimate only the illumination at low resolution; preserve full-size text pixels.
        const lightScale = Math.min(1, 512 / Math.max(width, height));
        cv.resize(gray, smallLight, new cv.Size(Math.max(2, Math.round(width * lightScale)), Math.max(2, Math.round(height * lightScale))), 0, 0, cv.INTER_AREA);
        cv.GaussianBlur(smallLight, smallLight, new cv.Size(0, 0), Math.max(3, Math.max(smallLight.cols, smallLight.rows) / 80));
        cv.resize(smallLight, background, new cv.Size(width, height), 0, 0, cv.INTER_LINEAR);
        cv.divide(gray, background, gray, 255);
        const blockSize = Math.max(3, Math.round(Math.min(width, height) / 40) | 1);
        const offset = 22 - Math.max(0, Math.min(100, strength)) * .18;
        cv.adaptiveThreshold(gray, binary, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, blockSize, offset);
        cv.cvtColor(binary, rgba, cv.COLOR_GRAY2RGBA);
        let output: Mat = rgba;
        if (rotation === 90 || rotation === 180 || rotation === 270) {
            const code = rotation === 90 ? cv.ROTATE_90_CLOCKWISE : rotation === 180 ? cv.ROTATE_180 : cv.ROTATE_90_COUNTERCLOCKWISE;
            cv.rotate(rgba, rotated, code);
            output = rotated;
        }
        // Copy before releasing WASM memory; transfer only the owned buffer to the UI.
        return { pixels: { width: output.cols, height: output.rows, data: new Uint8ClampedArray(output.data) } };
    } finally {
        [src, srcPoints, dstPoints, transform, warped, gray, smallLight, background, binary, rgba, rotated].forEach(mat => mat.delete());
    }
}

// Serialize work during WASM initialization and keep CPU-heavy processing off the UI thread.
let queue = Promise.resolve();
scope.onmessage = event => {
    const request = event.data;
    queue = queue.then(async () => {
        try {
            const cv = await getOpenCV();
            if (request.type === 'detect') {
                scope.postMessage({ id: request.id, result: detectDocument(cv, request.pixels) });
            } else {
                const result = renderDocument(cv, request.pixels, request.corners, request.strength, request.rotation);
                scope.postMessage({ id: request.id, result }, [result.pixels.data.buffer]);
            }
        } catch (error) {
            scope.postMessage({ id: request.id, error: error instanceof Error ? error.message : '扫描处理失败，请重试' });
        }
    });
};
