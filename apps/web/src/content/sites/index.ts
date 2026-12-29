import type { BilingualText } from '@lm/shared';
import { dromaraboali } from './dromaraboali';
import { lava } from './lava';

/** What every clinic site has; each layout adds its own sections. */
export interface SiteBase {
  layout: 'doctor' | 'aesthetic';
  theme: { ink: string; gold: string; bg: string; soft: string };
  name: BilingualText;
  tagline: BilingualText;
  mark?: 'omar' | 'lava';
  links: Partial<Record<'whatsapp' | 'instagram' | 'facebook' | 'tiktok', string>>;
  phones: string[];
  areas: { title: BilingualText; text: BilingualText }[];
  hero: { title: BilingualText; text: BilingualText };
  footerNote?: string;
  footerAbout: BilingualText;
}

export const SITES: Record<string, SiteBase> = { dromaraboali, lava };
