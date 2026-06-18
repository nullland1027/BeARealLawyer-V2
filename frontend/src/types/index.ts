// Re-export types from wailsjs for convenience
export { models } from '../../wailsjs/go/models';

// Status constants
export const STATUSES = ["等待接手", "正在处理", "已交付", "已结案"] as const;
export type StatusType = typeof STATUSES[number];

export const GANTT_COLORS = [
    { value: 'red', label: '红', hex: '#e74c3c', text: '#ffffff' },
    { value: 'orange', label: '橙', hex: '#f39c12', text: '#ffffff' },
    { value: 'yellow', label: '黄', hex: '#f1c40f', text: '#4a3b00' },
    { value: 'green', label: '绿', hex: '#2ecc71', text: '#ffffff' },
    { value: 'blue', label: '蓝', hex: '#3498db', text: '#ffffff' },
    { value: 'indigo', label: '靛', hex: '#4b61d1', text: '#ffffff' },
    { value: 'violet', label: '紫', hex: '#9b59b6', text: '#ffffff' },
] as const;

// Toast types
export type ToastType = 'error' | 'success' | 'info';

export interface ToastMessage {
    id: string;
    message: string;
    type: ToastType;
}
