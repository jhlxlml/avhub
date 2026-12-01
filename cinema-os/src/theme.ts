export type ThemeMode = 'dark' | 'light';

export type ThemeSpec = {
  id: string;
  name: string;
  desc: string;
  mode: ThemeMode;
  preview: {
    bg: string;
    rail: string;
    card: string;
    heroFrom: string;
    heroTo: string;
    accent: string;
  };
};

export const THEMES: readonly ThemeSpec[] = [
  {
    id: 'dark',
    name: '石墨夜色',
    desc: '低眩光深色影院',
    mode: 'dark',
    preview: { bg: '#111517', rail: '#161b1e', card: '#1c2226', heroFrom: '#26342c', heroTo: '#171d20', accent: '#bfd3b7' },
  },
  {
    id: 'midnight',
    name: '午夜星海',
    desc: '深邃靛蓝 · 冰蓝光晕',
    mode: 'dark',
    preview: { bg: '#0b1120', rail: '#10182b', card: '#17223a', heroFrom: '#1d3a6b', heroTo: '#0f172a', accent: '#60a5fa' },
  },
  {
    id: 'amber',
    name: '胶片琥珀',
    desc: '暖黑暗房 · 鎏金胶片',
    mode: 'dark',
    preview: { bg: '#14110f', rail: '#1c1713', card: '#26201a', heroFrom: '#543514', heroTo: '#1c1510', accent: '#f59e0b' },
  },
  {
    id: 'violet',
    name: '霓虹极光',
    desc: '星云深紫 · 柔紫电光',
    mode: 'dark',
    preview: { bg: '#120f1c', rail: '#191429', card: '#231d38', heroFrom: '#45267a', heroTo: '#18122b', accent: '#a78bfa' },
  },
  {
    id: 'crimson',
    name: '绯红影院',
    desc: '天鹅绒幕 · 绯红聚光',
    mode: 'dark',
    preview: { bg: '#140e10', rail: '#1d1316', card: '#291a1f', heroFrom: '#661d31', heroTo: '#1b1115', accent: '#fb7185' },
  },
  {
    id: 'light',
    name: '温暖纸色',
    desc: '通透日间美术馆',
    mode: 'light',
    preview: { bg: '#f5f7f4', rail: '#eaeee9', card: '#ffffff', heroFrom: '#d6e3d8', heroTo: '#edf2ed', accent: '#567650' },
  },
  {
    id: 'sakura',
    name: '樱雾晨光',
    desc: '柔粉暖白 · 玫瑰莓红',
    mode: 'light',
    preview: { bg: '#fdf6f7', rail: '#f7e9ec', card: '#ffffff', heroFrom: '#f9d3dd', heroTo: '#fceef1', accent: '#e11d48' },
  },
  {
    id: 'ocean',
    name: '晴空蔚蓝',
    desc: '清透云白 · 钴海晴空',
    mode: 'light',
    preview: { bg: '#f3f8fc', rail: '#e6f0f9', card: '#ffffff', heroFrom: '#cbe2fb', heroTo: '#eaf3fc', accent: '#2563eb' },
  },
] as const;

export const getThemeSpec = (id: string) => THEMES.find(t => t.id === id) ?? THEMES[0];
export const isLightTheme = (id: string) => getThemeSpec(id).mode === 'light';
