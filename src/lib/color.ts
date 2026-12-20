import type { AccentId } from '../types';

export interface AccentDefinition {
  label: string;
  hex: string;
  rgb: string;
  hover: string;
  soft: string;
}

export const ACCENTS: Record<AccentId, AccentDefinition> = {
  violet: {
    label: 'Violet',
    hex: '#8b5cf6',
    rgb: '139, 92, 246',
    hover: '#7c3aed',
    soft: 'rgba(139, 92, 246, 0.18)',
  },
  blue: {
    label: 'Blue',
    hex: '#3b82f6',
    rgb: '59, 130, 246',
    hover: '#2563eb',
    soft: 'rgba(59, 130, 246, 0.18)',
  },
  teal: {
    label: 'Teal',
    hex: '#14b8a6',
    rgb: '20, 184, 166',
    hover: '#0d9488',
    soft: 'rgba(20, 184, 166, 0.18)',
  },
  rose: {
    label: 'Rose',
    hex: '#f43f5e',
    rgb: '244, 63, 94',
    hover: '#e11d48',
    soft: 'rgba(244, 63, 94, 0.18)',
  },
  amber: {
    label: 'Amber',
    hex: '#f59e0b',
    rgb: '245, 158, 11',
    hover: '#d97706',
    soft: 'rgba(245, 158, 11, 0.18)',
  },
};
