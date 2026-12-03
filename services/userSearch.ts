import { Role, User } from '../types';

/**
 * Pure helpers for the Officer Registry lookup.
 *
 * Design notes:
 * - Search is NAME-ONLY by product decision. Everything is normalised (case and
 *   diacritics) so "Ọlá" and "ola" are the same search, and multi-token queries
 *   are AND-ed so "ada lagos" style phrasing never needs quoted syntax.
 * - Unit resolution is precomputed once per org-data change instead of scanning
 *   the org arrays for every table row on every render.
 * - Nothing here talks to Supabase, so it stays trivially testable and could be
 *   pushed behind a server-side query later without touching the UI.
 */

export type UnitLevel = 'National' | 'Region' | 'District' | 'Zone' | 'Area' | 'Chapter' | 'Unit';

export interface UnitInfo {
  id: string;
  name: string;
  /** Display name followed by its ancestor chain, used for disambiguating repeats. */
  path: string;
  level: UnitLevel;
}

export interface DesignationGroup {
  role: Role;
  users: User[];
}

/** Shape of the org registry handed down by AdminPage (kept loose to match the existing `any`). */
export interface OrgRegistry {
  regions?: { id: string; name: string; nationalId?: string }[];
  districts?: { id: string; name: string; regionId: string }[];
  zones?: { id: string; name: string; districtId: string }[];
  areas?: { id: string; name: string; zoneId: string }[];
  chapters?: { id: string; name: string; areaId: string }[];
}

export const NATIONAL_UNIT_ID = 'NATIONAL';
export const NATIONAL_UNIT_LABEL = 'National HQ';

/** Case- and accent-insensitive key used for every comparison. */
export const normalizeText = (value: string): string =>
  (value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const normalizeUnitKey = (unitId?: string): string => (unitId ?? '').trim().toUpperCase();

export const tokenizeQuery = (query: string): string[] =>
  normalizeText(query).split(/\s+/).filter(Boolean);

/**
 * Builds one lookup for every organisational unit, keyed by UPPERCASE id.
 * Fixes the previous `unitId === 'national'` case mismatch: profiles are stored
 * uppercase (`upsertUser`), so that comparison never matched and National
 * officers rendered as a raw "NATIONAL" string.
 */
export const buildUnitMap = (orgData?: OrgRegistry): Map<string, UnitInfo> => {
  const map = new Map<string, UnitInfo>();
  if (!orgData) return map;

  const regions = orgData.regions ?? [];
  const districts = orgData.districts ?? [];
  const zones = orgData.zones ?? [];
  const areas = orgData.areas ?? [];
  const chapters = orgData.chapters ?? [];

  const regionById = new Map(regions.map((r) => [normalizeUnitKey(r.id), r]));
  const districtById = new Map(districts.map((d) => [normalizeUnitKey(d.id), d]));
  const zoneById = new Map(zones.map((z) => [normalizeUnitKey(z.id), z]));
  const areaById = new Map(areas.map((a) => [normalizeUnitKey(a.id), a]));

  const regionPath = (id?: string): string[] => {
    const region = regionById.get(normalizeUnitKey(id));
    return region ? [region.name] : [];
  };
  const districtPath = (id?: string): string[] => {
    const district = districtById.get(normalizeUnitKey(id));
    return district ? [...regionPath(district.regionId), district.name] : [];
  };
  const zonePath = (id?: string): string[] => {
    const zone = zoneById.get(normalizeUnitKey(id));
    return zone ? [...districtPath(zone.districtId), zone.name] : [];
  };
  const areaPath = (id?: string): string[] => {
    const area = areaById.get(normalizeUnitKey(id));
    return area ? [...zonePath(area.zoneId), area.name] : [];
  };

  map.set(NATIONAL_UNIT_ID, {
    id: NATIONAL_UNIT_ID,
    name: NATIONAL_UNIT_LABEL,
    path: NATIONAL_UNIT_LABEL,
    level: 'National',
  });

  regions.forEach((r) => {
    const path = regionPath(r.id);
    map.set(normalizeUnitKey(r.id), { id: normalizeUnitKey(r.id), name: r.name, path: path.join(' ') || r.name, level: 'Region' });
  });
  districts.forEach((d) => {
    const path = districtPath(d.id);
    map.set(normalizeUnitKey(d.id), { id: normalizeUnitKey(d.id), name: d.name, path: path.join(' ') || d.name, level: 'District' });
  });
  zones.forEach((z) => {
    const path = zonePath(z.id);
    map.set(normalizeUnitKey(z.id), { id: normalizeUnitKey(z.id), name: z.name, path: path.join(' ') || z.name, level: 'Zone' });
  });
  areas.forEach((a) => {
    const path = areaPath(a.id);
    map.set(normalizeUnitKey(a.id), { id: normalizeUnitKey(a.id), name: a.name, path: path.join(' ') || a.name, level: 'Area' });
  });
  chapters.forEach((c) => {
    const path = [...areaPath(c.areaId), c.name];
    map.set(normalizeUnitKey(c.id), { id: normalizeUnitKey(c.id), name: c.name, path: path.join(' ') || c.name, level: 'Chapter' });
  });

  return map;
};

/** Always returns something renderable, even for a unit that no longer exists. */
export const getUnitInfo = (unitId: string | undefined, unitMap: Map<string, UnitInfo>): UnitInfo => {
  const key = normalizeUnitKey(unitId);
  if (key === NATIONAL_UNIT_ID) {
    return unitMap.get(NATIONAL_UNIT_ID) ?? {
      id: NATIONAL_UNIT_ID,
      name: NATIONAL_UNIT_LABEL,
      path: NATIONAL_UNIT_LABEL,
      level: 'National',
    };
  }
  return (
    unitMap.get(key) ?? {
      id: key,
      name: key || 'Unassigned',
      path: key,
      level: 'Unit',
    }
  );
};

/**
 * Name-only match. Every token must appear somewhere in the normalised name; the
 * result is ordered so the best match surfaces first:
 *   0 — the whole query is a prefix of the name ("ada ok" -> "Ada Okonkwo")
 *   1 — some word starts with a token ("ok" -> "Ada Okonkwo")
 *   2 — some token is a substring ("konk" -> "Ada Okonkwo")
 */
export const matchUsersByName = (users: User[], query: string): User[] => {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return users;

  const phrase = tokens.join(' ');
  const scored: { user: User; score: number; index: number }[] = [];

  users.forEach((user, index) => {
    const name = normalizeText(user.name);
    if (!tokens.every((token) => name.includes(token))) return;

    const words = name.split(/\s+/).filter(Boolean);
    let score = 2;
    if (name.startsWith(phrase)) score = 0;
    else if (tokens.some((token) => words.some((word) => word.startsWith(token)))) score = 1;

    scored.push({ user, score, index });
  });

  scored.sort((a, b) => a.score - b.score || a.index - b.index);
  return scored.map((entry) => entry.user);
};

/**
 * Registry grouping order — mirrors the org hierarchy rather than the enum
 * declaration order so groups read National -> Chapter.
 */
export const DESIGNATION_ORDER: Role[] = [
  Role.NATIONAL_ADMIN,
  Role.NATIONAL_PRESIDENT,
  Role.NATIONAL_EXECUTIVE_COUNCIL,
  Role.REGIONAL_ADMIN,
  Role.REGIONAL_VICE_PRESIDENT,
  Role.REGIONAL_EXECUTIVE_COUNCIL,
  Role.DISTRICT_ADMIN,
  Role.DISTRICT_COORDINATOR,
  Role.DISTRICT_BOARD_MEMBER,
  Role.NATIONAL_DIRECTOR,
  Role.FIELD_REPRESENTATIVE,
  Role.CHAPTER_PRESIDENT,
  Role.FORMER_OFFICER,
];

/** Buckets officers by designation, preserving the incoming (name-sorted) order. */
export const groupUsersByDesignation = (users: User[]): DesignationGroup[] => {
  const buckets = new Map<Role, User[]>();
  users.forEach((user) => {
    const bucket = buckets.get(user.role);
    if (bucket) bucket.push(user);
    else buckets.set(user.role, [user]);
  });

  const groups: DesignationGroup[] = [];
  DESIGNATION_ORDER.forEach((role) => {
    const bucket = buckets.get(role);
    if (bucket && bucket.length > 0) {
      groups.push({ role, users: bucket });
      buckets.delete(role);
    }
  });
  buckets.forEach((bucket, role) => groups.push({ role, users: bucket }));

  return groups;
};
