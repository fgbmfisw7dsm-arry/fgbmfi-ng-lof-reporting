import { Role } from './types';

// Authentic FGBMFI logo — served as a static asset from /public (logo-fgbmfi.png)
export const LOGO_URL = '/logo-fgbmfi.png';

export const ROLES = Object.values(Role).filter(r => r !== Role.FORMER_OFFICER);

export const STORAGE_KEYS = {
    REGIONS: 'fgbmfi_regions',
    DISTRICTS: 'fgbmfi_districts',
    ZONES: 'fgbmfi_zones',
    AREAS: 'fgbmfi_areas',
    CHAPTERS: 'fgbmfi_chapters',
    USERS: 'fgbmfi_users',
    CHAPTER_REPORTS: 'fgbmfi_chapter_reports',
    EVENT_REPORTS: 'fgbmfi_event_reports',
};

// Mock data arrays are now empty as the app uses Supabase
export const MOCK_REGIONS: any[] = [];
export const MOCK_DISTRICTS: any[] = [];
export const MOCK_ZONES: any[] = [];
export const MOCK_AREAS: any[] = [];
export const MOCK_CHAPTERS: any[] = [];
export const MOCK_USERS: any[] = [];
export const MOCK_CHAPTER_REPORTS: any[] = [];
export const MOCK_EVENT_REPORTS: any[] = [];

export const saveData = (key: string, data: any) => {};