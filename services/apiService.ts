import { Role, DashboardStats, EventReport, LevelObservation, User, Region, District, Zone, Area, Chapter, EventType } from '../types';
import { supabase, supabaseUrl, supabaseKey } from './supabaseClient';
import { createClient } from '@supabase/supabase-js';

const REGISTRY_LIMIT = 10000;

const mapProfile = (p: any): User => ({
    id: p.id, name: p.name, username: p.username, email: p.email,
    phone: p.phone || '', password: '', role: p.role as Role, unitId: p.unit_id,
    isActive: p.is_active !== false,
    deactivatedAt: p.deactivated_at,
    reactivatedAt: p.reactivated_at
});

/**
 * SECURITY: resolves the unit ids an admin may read.
 * Returns null for National Admin (no clamp) and an explicit id list for
 * Regional/District Admins so the registry never over-fetches. RLS remains the
 * authoritative gate; this keeps the payload honest and small.
 * Resolved lazily (inside the call) because it depends on apiService itself.
 */
const resolveScopeIds = async (currentUser?: User): Promise<string[] | null> => {
    if (!currentUser || currentUser.role === Role.NATIONAL_ADMIN) return null;
    if (!currentUser.unitId) return [];
    const { descendantIds } = await apiService.getAllDescendantIds(currentUser.unitId);
    return descendantIds;
};

const mapLevelObservation = (o: any): LevelObservation => ({
    id: o.id,
    unitId: o.unit_id,
    authorId: o.author_id,
    authorName: o.author_name || '',
    officerRole: o.officer_role as Role,
    periodMonth: o.period_month,
    remarks: o.remarks || '',
    updatedAt: o.updated_at
});

/** Normalises a month input ('YYYY-MM' or 'YYYY-MM-DD') to the 1st of that month. */
const normalizeMonth = (periodMonth: string): string => {
    const match = /^(\d{4})-(\d{2})/.exec((periodMonth || '').trim());
    if (!match) throw new Error("A valid reporting month is required.");
    return `${match[1]}-${match[2]}-01`;
};

const monthStart = (isoDate?: string): string | null => {
    if (!isoDate) return null;
    const match = /^(\d{4})-(\d{2})/.exec(isoDate.trim());
    return match ? `${match[1]}-${match[2]}-01` : null;
};

const isMissingObservationSchema = (error: any): boolean => {
    const message = (error?.message || '').toLowerCase();
    return error?.code === '42P01'
        || error?.code === 'PGRST205'
        || message.includes('could not find the table')
        || message.includes('does not exist');
};

/**
 * The reports module stays live during the deploy window: if the remarks column
 * has not been added yet, the write is retried without it instead of failing.
 */
const isMissingRemarksColumn = (error: any): boolean => {
    const message = (error?.message || '').toLowerCase();
    return (error?.code === 'PGRST204' || error?.code === '42703')
        && message.includes('remarks');
};

const wipeRpcError = (error: any): Error => {
    const message = (error?.message || '').toLowerCase();
    if (error?.code === 'PGRST202' || message.includes('could not find the function')) {
        return new Error("Scoped wipe is not enabled on this database yet. Run supabase/admin_wipe_scope.sql in the Supabase SQL Editor, then retry.");
    }
    if (message.includes('access denied')) {
        return new Error(`Wipe blocked: ${error.message}`);
    }
    if (error?.code === '42501' || message.includes('permission denied')) {
        return new Error("Wipe blocked: your account does not have permission for that scope.");
    }
    return new Error(`Wipe failed: ${error?.message || 'Unknown error'}`);
};

const observationWriteError = (error: any): Error => {
    const message = (error?.message || '').toLowerCase();
    if (isMissingObservationSchema(error)) {
        return new Error("Level observations are not enabled on this database yet. Run supabase/level_observations.sql in the Supabase SQL Editor, then retry.");
    }
    if (error?.code === '42501' || message.includes('row-level security')) {
        return new Error("Action Blocked: you can only record an observation for your own office or chapter.");
    }
    if (error?.code === '23514' || message.includes('check constraint')) {
        return new Error("Observation rejected: use a valid month and between 1 and 2,000 characters.");
    }
    return new Error(`Observation Sync Failed: ${error?.message || 'Unknown error'}`);
};

export const apiService = {
  getUsers: async (currentUser?: User): Promise<User[]> => {
      const scopeIds = await resolveScopeIds(currentUser);
      if (scopeIds && scopeIds.length === 0) return [];

      // Filter out deactivated/deleted profiles
      let q = supabase
        .from('profiles')
        .select('*')
        .neq('role', Role.FORMER_OFFICER)
        .not('email', 'ilike', '%@archived.lof');

      if (scopeIds) q = q.in('unit_id', scopeIds);

      const { data, error } = await q
        .limit(REGISTRY_LIMIT)
        .order('name');

      if (error) throw new Error(`Registry Load Error: ${error.message}`);
      return (data || []).map(mapProfile);
  },

  getArchivedUsers: async (currentUser?: User): Promise<User[]> => {
      const scopeIds = await resolveScopeIds(currentUser);
      if (scopeIds && scopeIds.length === 0) return [];

      let q = supabase
        .from('profiles')
        .select('*')
        .or(`role.eq."${Role.FORMER_OFFICER}",email.ilike."%@archived.lof"`);

      if (scopeIds) q = q.in('unit_id', scopeIds);

      const { data, error } = await q
        .limit(REGISTRY_LIMIT)
        .order('name');

      if (error) throw new Error(`Archive Load Error: ${error.message}`);
      return (data || []).map(mapProfile);
  },

  createNewUserAuth: async (email: string) => {
      // Create a temporary, isolated client that DOES NOT persist session
      // This allows us to use the official signUp (which fixes schema errors)
      // WITHOUT logging out the Administrator.
      const tempSupabase = createClient(supabaseUrl, supabaseKey, {
          auth: {
              persistSession: false,
              autoRefreshToken: false,
              detectSessionInUrl: false
          }
      });

      const { data, error } = await tempSupabase.auth.signUp({
          email,
          password: '123456',
          options: { 
            data: { is_managed: true } 
          }
      });
      
      if (error) {
          if (error.message.toLowerCase().includes('already registered')) throw new Error("ALREADY_EXISTS");
          throw error;
      }
      
      return data.user;
  },

  upsertUser: async (user: User) => {
      if (!user.id || !user.unitId || !user.role) {
          throw new Error("Missing required profile fields.");
      }
      const isDeletedUsername = user.username.startsWith('deleted_');
      const payload: any = {
          id: user.id, 
          name: user.name || 'New Officer',
          username: (isDeletedUsername || !user.username ? user.email.split('@')[0] : user.username).toLowerCase().trim(),
          email: user.email.toLowerCase().trim(),
          role: user.role,
          unit_id: user.unitId.trim().toUpperCase(),
          phone: user.phone || '',
          is_active: user.isActive !== false
      };

      if (user.deactivatedAt) payload.deactivated_at = user.deactivatedAt;
      if (user.reactivatedAt) payload.reactivated_at = user.reactivatedAt;
      
      console.log("apiService: Upserting profile for", payload.email);
      const { error, data } = await supabase.from('profiles').upsert(payload, { onConflict: 'id' }).select();
      
      if (error) {
          console.error("apiService: Upsert error:", error);
          throw new Error(`Profile Sync Failed: ${error.message}`);
      }
      
      if (!data || data.length === 0) {
          throw new Error("Profile Sync Blocked: Row-Level Security (RLS) prevented this update. Ensure your Admin account has 'UPDATE' permissions for other profiles.");
      }
      
      return 'SUCCESS';
  },

  deleteUser: async (userId: string) => {
      // PERMANENT FIX FOR DATA LOSS: 
      // Instead of deleting the profile (which triggers cascade delete of reports),
      // we "deactivate" it by renaming and changing the email/username.
      // This preserves the UUID (id) so historical reports stay linked and visible.
      
      const { data: profile } = await supabase.from('profiles').select('email, name').eq('id', userId).single();
      
      if (!profile) throw new Error("Profile not found.");

      const deletedMarker = `deleted_${Date.now()}_${userId.substring(0, 8)}`;
      const payload = {
          name: `(Former) ${profile.name}`,
          email: `${deletedMarker}@archived.lof`,
          username: deletedMarker,
          role: Role.FORMER_OFFICER
      };

      console.log("apiService: Archiving profile for", userId);
      const { error, data } = await supabase.from('profiles').update(payload).eq('id', userId).select();
      
      if (error) {
          console.error("apiService: Deactivation error:", error);
          throw new Error(`Deactivation Failed: ${error.message}`);
      }
      
      if (!data || data.length === 0) {
          throw new Error("Deactivation Blocked: Row-Level Security (RLS) prevented this update. You may not have permission to modify this specific profile.");
      }

      // Also rebind the login identity to the archived placeholder. Without this
      // the officer's real address stays occupied inside auth.users, which is what
      // caused "already registered in Supabase Auth" when re-adding a former officer.
      try {
          await apiService.updateLoginEmail(userId, payload.email);
      } catch (authErr: any) {
          console.warn("apiService: Could not rebind the archived login email:", authErr.message);
      }

      return true;
  },

  deactivateUser: async (userId: string) => {
    const { error } = await supabase
      .from('profiles')
      .update({ 
        is_active: false, 
        deactivated_at: new Date().toISOString() 
      })
      .eq('id', userId);
    
    if (error) throw new Error(`Deactivation failed: ${error.message}`);
    return true;
  },

  reactivateUser: async (userId: string) => {
    const { error } = await supabase
      .from('profiles')
      .update({ 
        is_active: true, 
        reactivated_at: new Date().toISOString() 
      })
      .eq('id', userId);
    
    if (error) throw new Error(`Reactivation failed: ${error.message}`);
    return true;
  },

  adminResetPassword: async (userId: string) => {
      const { error } = await supabase.rpc('admin_reset_password', {
          target_user_id: userId,
          new_password: '123456'
      });
      if (error) throw error;
      return true;
  },

  /**
   * Changes the address an officer signs in with. Must hit auth.users, not just
   * profiles.email, or username login resolves to an address Auth does not know.
   * The RPC keeps auth + profiles in one transaction; the UUID is untouched so
   * report linkage and the officer's current session are unaffected.
   */
  updateLoginEmail: async (userId: string, newEmail: string) => {
      const normalizedEmail = newEmail.toLowerCase().trim();
      if (!normalizedEmail) throw new Error("A login email address is required.");

      const { error } = await supabase.rpc('admin_update_login_email', {
          target_user_id: userId,
          new_email: normalizedEmail
      });

      if (error) {
          const message = (error.message || '').toLowerCase();
          const code = (error as any).code;

          if (code === 'PGRST202' || message.includes('could not find the function')) {
              throw new Error("Login email updates are not enabled on this database. Run supabase/admin_update_login_email.sql in the Supabase SQL Editor, then retry.");
          }
          if (code === '23505' || message.includes('duplicate') || message.includes('unique') || message.includes('already registered')) {
              throw new Error(`The email "${normalizedEmail}" is already used by another login account.`);
          }
          if (message.includes('outside your jurisdiction') || message.includes('access denied')) {
              throw new Error(`Action Blocked: ${error.message}`);
          }
          throw new Error(`Login Email Update Failed: ${error.message}`);
      }

      return true;
  },

  getRegions: async (): Promise<Region[]> => {
    const { data, error } = await supabase.from('regions').select('*').limit(REGISTRY_LIMIT).order('name');
    if (error) throw new Error(`Region Sync Error: ${error.message}`);
    return (data || []).map(r => ({ id: r.id, name: r.name, nationalId: r.national_id || 'national' }));
  },

  getDistricts: async (regionId?: string): Promise<District[]> => {
    let q = supabase.from('districts').select('*').limit(REGISTRY_LIMIT).order('name');
    if (regionId) q = q.eq('region_id', regionId);
    const { data, error } = await q;
    if (error) throw new Error(`District Sync Error: ${error.message}`);
    return (data || []).map(d => ({ id: d.id, name: d.name, regionId: d.region_id }));
  },

  getZones: async (districtId?: string): Promise<Zone[]> => {
    let q = supabase.from('zones').select('*').limit(REGISTRY_LIMIT).order('name');
    if (districtId) q = q.eq('district_id', districtId);
    const { data, error } = await q;
    if (error) throw new Error(`Zone Sync Error: ${error.message}`);
    return (data || []).map(z => ({ id: z.id, name: z.name, districtId: z.district_id }));
  },

  getAreas: async (zoneId?: string): Promise<Area[]> => {
    let q = supabase.from('areas').select('*').limit(REGISTRY_LIMIT).order('name');
    if (zoneId) q = q.eq('zone_id', zoneId);
    const { data, error } = await q;
    if (error) throw new Error(`Area Sync Error: ${error.message}`);
    return (data || []).map(a => ({ id: a.id, name: a.name, zoneId: a.zone_id }));
  },

  getChapters: async (areaId?: string): Promise<Chapter[]> => {
    let q = supabase.from('chapters').select('*').limit(REGISTRY_LIMIT).order('name');
    if (areaId) q = q.eq('area_id', areaId);
    const { data, error } = await q;
    if (error) throw new Error(`Chapter Sync Error: ${error.message}`);
    return (data || []).map(c => ({ id: c.id, name: c.name, areaId: c.area_id }));
  },

  upsertRegion: async (r: Region) => {
    const { error } = await supabase.from('regions').upsert({ id: r.id, name: r.name, national_id: r.nationalId }, { onConflict: 'id' });
    if (error) throw error;
  },

  upsertDistrict: async (d: District) => {
    const { error } = await supabase.from('districts').upsert({ id: d.id, name: d.name, region_id: d.regionId }, { onConflict: 'id' });
    if (error) throw error;
  },

  upsertZone: async (z: Zone) => {
    const { error } = await supabase.from('zones').upsert({ id: z.id, name: z.name, district_id: z.districtId }, { onConflict: 'id' });
    if (error) throw error;
  },

  upsertArea: async (a: Area) => {
    const { error } = await supabase.from('areas').upsert({ id: a.id, name: a.name, zone_id: a.zoneId }, { onConflict: 'id' });
    if (error) throw error;
  },

  upsertChapter: async (c: Chapter) => {
    const { error } = await supabase.from('chapters').upsert({ id: c.id, name: c.name, area_id: c.areaId }, { onConflict: 'id' });
    if (error) throw error;
  },

  deleteRegion: (id: string) => supabase.from('regions').delete().eq('id', id),
  deleteDistrict: (id: string) => supabase.from('districts').delete().eq('id', id),
  deleteZone: (id: string) => supabase.from('zones').delete().eq('id', id),
  deleteArea: (id: string) => supabase.from('areas').delete().eq('id', id),
  deleteChapter: (id: string) => supabase.from('chapters').delete().eq('id', id),

  getEventTypes: async (): Promise<EventType[]> => {
    const { data, error } = await supabase.from('event_types').select('*').limit(REGISTRY_LIMIT).order('name');
    if (error) throw new Error(`Event Types Sync Error: ${error.message}`);
    return data || [];
  },
  updateEventReport: async (report: EventReport) => {
    const reportId = String(report.id).trim();
    if (!reportId) {
      throw new Error("Update failed: Missing report ID.");
    }

    const payload: any = {
        event_type: report.eventType,
        date_of_event: report.dateOfEvent,
        attendance: Number(report.attendance || 0),
        first_timers: Number(report.firstTimers || 0),
        salvations: Number(report.salvations || 0),
        holy_ghost_baptism: Number(report.holyGhostBaptism || 0),
        membership_intention: Number(report.membershipIntention || 0),
        offering: Number(report.offering || 0),
        membership_count: Number(report.membershipCount || 0),
        remarks: (report.remarks || '').trim() || null
    };

    const runUpdate = (body: any) => supabase
      .from('event_reports')
      .update(body)
      .eq('id', reportId);

    let { error, status } = await runUpdate(payload);

    // Deploy-window fallback: the row still saves, the comment is dropped.
    if (error && isMissingRemarksColumn(error)) {
      console.warn('event_reports.remarks is not deployed yet; updating without the comment.');
      const { remarks, ...withoutRemarks } = payload;
      ({ error, status } = await runUpdate(withoutRemarks));
    }
    
    if (error) {
      console.error('Supabase Update Error:', error);
      throw new Error(`Cloud Sync Error: ${error.message} (Status: ${status})`);
    }

    return 'SUCCESS';
  },
  deleteEventReport: async (reportId: string) => {
    const reportUuid = String(reportId).trim();
    if (!reportUuid) throw new Error("Delete failed: Missing report ID.");

    // Attempt Delete
    const { error, status } = await supabase
      .from('event_reports')
      .delete()
      .eq('id', reportUuid);
    
    if (error) {
      console.error('Supabase Delete Error:', error);
      throw new Error(`Deletion Failed: Database rejected the request. ${error.message}`);
    }

    return 'SUCCESS';
  },
  upsertEventType: async (et: EventType) => {
    const { error } = await supabase.from('event_types').upsert({ id: et.id, name: et.name }, { onConflict: 'id' });
    if (error) throw error;
  },
  deleteEventType: (id: string) => supabase.from('event_types').delete().eq('id', id),

  getAllDescendantIds: async (unitId: string): Promise<{ descendantIds: string[], chapterIds: string[] }> => {
    const normalizedUnitId = unitId.trim().toUpperCase();

    if (normalizedUnitId === 'NATIONAL') {
      const [regs, dists, zones, areas, chaps] = await Promise.all([
        supabase.from('regions').select('id').limit(REGISTRY_LIMIT),
        supabase.from('districts').select('id').limit(REGISTRY_LIMIT),
        supabase.from('zones').select('id').limit(REGISTRY_LIMIT),
        supabase.from('areas').select('id').limit(REGISTRY_LIMIT),
        supabase.from('chapters').select('id').limit(REGISTRY_LIMIT)
      ]);

      const allDescendants = [
        'NATIONAL',
        ...(regs.data || []).map((r: any) => r.id.trim().toUpperCase()),
        ...(dists.data || []).map((d: any) => d.id.trim().toUpperCase()),
        ...(zones.data || []).map((z: any) => z.id.trim().toUpperCase()),
        ...(areas.data || []).map((a: any) => a.id.trim().toUpperCase()),
        ...(chaps.data || []).map((c: any) => c.id.trim().toUpperCase())
      ];

      return { 
        descendantIds: Array.from(new Set(allDescendants)), 
        chapterIds: (chaps.data || []).map((c: any) => c.id.trim().toUpperCase()) 
      };
    }

    const [dists, zones, areas, chaps] = await Promise.all([
      supabase.from('districts').select('id, region_id').limit(REGISTRY_LIMIT),
      supabase.from('zones').select('id, district_id').limit(REGISTRY_LIMIT),
      supabase.from('areas').select('id, zone_id').limit(REGISTRY_LIMIT),
      supabase.from('chapters').select('id, area_id').limit(REGISTRY_LIMIT)
    ]);

    const descendantIds: string[] = [normalizedUnitId];
    const chapterIds: string[] = [];
    
    const crawl = (currId: string) => {
      const normCurr = currId.trim().toUpperCase();
      (dists.data as any[])?.filter(d => d.region_id.trim().toUpperCase() === normCurr).forEach(d => { descendantIds.push(d.id.trim().toUpperCase()); crawl(d.id); });
      (zones.data as any[])?.filter(z => z.district_id.trim().toUpperCase() === normCurr).forEach(z => { descendantIds.push(z.id.trim().toUpperCase()); crawl(z.id); });
      (areas.data as any[])?.filter(a => a.zone_id.trim().toUpperCase() === normCurr).forEach(a => { descendantIds.push(a.id.trim().toUpperCase()); crawl(a.id); });
      (chaps.data as any[])?.filter(c => c.area_id.trim().toUpperCase() === normCurr).forEach(c => { descendantIds.push(c.id.trim().toUpperCase()); chapterIds.push(c.id.trim().toUpperCase()); });
    };

    crawl(unitId);
    if ((chaps.data as any[])?.some(c => c.id.trim().toUpperCase() === normalizedUnitId)) {
        chapterIds.push(normalizedUnitId);
    }
    
    return { descendantIds: Array.from(new Set(descendantIds)), chapterIds: Array.from(new Set(chapterIds)) };
  },

  getDashboardData: async (role: Role, unitId: string, year: number = new Date().getFullYear()): Promise<DashboardStats> => {
    const normalizedUnitId = unitId.trim().toUpperCase();
    const { descendantIds, chapterIds } = await apiService.getAllDescendantIds(normalizedUnitId);

    const results = await Promise.all([
        apiService.getRegions(),
        apiService.getDistricts(),
        apiService.getZones(),
        apiService.getAreas(),
        apiService.getChapters(),
        supabase.from('event_reports').select('*').in('unit_id', descendantIds).gte('date_of_event', `${year}-01-01`).lte('date_of_event', `${year}-12-31`).limit(REGISTRY_LIMIT)
    ]);

    const regs = results[0] as Region[];
    const dists = results[1] as District[];
    const zones = results[2] as Zone[];
    const areas = results[3] as Area[];
    const chaps = results[4] as Chapter[];
    const allEvents = (results[5].data as any[]) || [];

    const stats = { totalAttendance: 0, totalFirstTimers: 0, totalSalvations: 0, totalHolyGhostBaptisms: 0, totalOfferings: 0, totalMembershipCount: 0, totalMembershipIntentions: 0 };
    
    // Membership logic: Latest value per chapter
    const latestMembershipByChapter: { [chapterId: string]: { date: number, count: number } } = {};

    allEvents.forEach(r => {
        stats.totalAttendance += (r.attendance || 0); stats.totalFirstTimers += (r.first_timers || 0);
        stats.totalSalvations += (r.salvations || 0); stats.totalHolyGhostBaptisms += (r.holy_ghost_baptism || 0);
        stats.totalOfferings += Number(r.offering || 0); stats.totalMembershipIntentions += (r.membership_intention || 0);
        
        // Track latest membership from events if applicable (some events might have membership count)
        const reportDate = new Date(r.date_of_event).getTime();
        const uid = r.unit_id.trim().toUpperCase();
        // Only consider it if it's a chapter (descendantIds includes chapters)
        if (chapterIds.includes(uid) && r.membership_count > 0) {
            if (!latestMembershipByChapter[uid] || reportDate > latestMembershipByChapter[uid].date) {
                latestMembershipByChapter[uid] = { date: reportDate, count: r.membership_count };
            }
        }
    });

    // Sum up latest membership counts
    stats.totalMembershipCount = Object.values(latestMembershipByChapter).reduce((sum, item) => sum + item.count, 0);

    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const growthTrend = months.map(m => ({ 
        name: m.substring(0, 3), 
        value: allEvents.filter(r => new Date(r.date_of_event).toLocaleString('default', { month: 'long' }) === m).reduce((sum, r) => sum + (r.attendance || 0), 0) || 0
    }));

    const breakdown: any[] = [];
    const getOfficeLabel = (r: Role) => {
        if (r === Role.NATIONAL_PRESIDENT || r === Role.NATIONAL_ADMIN || r === Role.NATIONAL_EXECUTIVE_COUNCIL) return "National Events";
        if (r === Role.REGIONAL_VICE_PRESIDENT || r === Role.REGIONAL_ADMIN || r === Role.REGIONAL_EXECUTIVE_COUNCIL) return "Regional Events";
        if (r === Role.DISTRICT_COORDINATOR || r === Role.DISTRICT_ADMIN || r === Role.DISTRICT_BOARD_MEMBER) return "District Events";
        if (r === Role.NATIONAL_DIRECTOR) return "Zonal Events";
        if (r === Role.FIELD_REPRESENTATIVE) return "Area Events";
        return "Office Events";
    };

    const directOfficeEvents = allEvents.filter(r => r.unit_id.trim().toUpperCase() === normalizedUnitId);
    const directOfficeTotal = directOfficeEvents.reduce((sum, r) => sum + (r.attendance || 0), 0);
    if (directOfficeTotal > 0 && role !== Role.CHAPTER_PRESIDENT) {
        breakdown.push({ name: getOfficeLabel(role), value: directOfficeTotal, unitId: normalizedUnitId, role: role });
    }

    const getUnitTotals = (targetId: string) => {
        const normTarget = targetId.trim().toUpperCase();
        const targetDescendants: string[] = [normTarget];
        const targetChapters: string[] = [];
        const localCrawl = (curr: string) => {
            const nc = curr.trim().toUpperCase();
            (dists as any[]).filter(d => d.regionId.trim().toUpperCase() === nc).forEach(d => { targetDescendants.push(d.id.trim().toUpperCase()); localCrawl(d.id); });
            (zones as any[]).filter(z => z.districtId.trim().toUpperCase() === nc).forEach(z => { targetDescendants.push(z.id.trim().toUpperCase()); localCrawl(z.id); });
            (areas as any[]).filter(a => a.zoneId.trim().toUpperCase() === nc).forEach(a => { targetDescendants.push(a.id.trim().toUpperCase()); localCrawl(a.id); });
            (chaps as any[]).filter(c => c.areaId.trim().toUpperCase() === nc).forEach(c => { targetDescendants.push(c.id.trim().toUpperCase()); targetChapters.push(c.id.trim().toUpperCase()); });
        };
        if (chaps.some(c => c.id.trim().toUpperCase() === normTarget)) targetChapters.push(normTarget);
        else localCrawl(targetId);
        const eTotal = allEvents.filter(r => targetDescendants.includes(r.unit_id.trim().toUpperCase())).reduce((sum, r) => sum + (r.attendance || 0), 0);
        return eTotal;
    };

    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const subUnitsBreakdown: any[] = [];
    if (normalizedUnitId === 'NATIONAL' || role === Role.NATIONAL_EXECUTIVE_COUNCIL) { regs.forEach(r => subUnitsBreakdown.push({ name: r.name, value: getUnitTotals(r.id), unitId: r.id, role: Role.REGIONAL_VICE_PRESIDENT })); }
    else if (role === Role.REGIONAL_VICE_PRESIDENT || role === Role.REGIONAL_ADMIN || role === Role.REGIONAL_EXECUTIVE_COUNCIL) { dists.filter(d => d.regionId.trim().toUpperCase() === normalizedUnitId).forEach(d => subUnitsBreakdown.push({ name: d.name, value: getUnitTotals(d.id), unitId: d.id, role: Role.DISTRICT_COORDINATOR })); }
    else if (role === Role.DISTRICT_COORDINATOR || role === Role.DISTRICT_ADMIN || role === Role.DISTRICT_BOARD_MEMBER) { zones.filter(z => z.districtId.trim().toUpperCase() === normalizedUnitId).forEach(z => subUnitsBreakdown.push({ name: z.name, value: getUnitTotals(z.id), unitId: z.id, role: Role.NATIONAL_DIRECTOR })); }
    else if (role === Role.NATIONAL_DIRECTOR) { areas.filter(a => a.zoneId.trim().toUpperCase() === normalizedUnitId).forEach(a => subUnitsBreakdown.push({ name: a.name, value: getUnitTotals(a.id), unitId: a.id, role: Role.FIELD_REPRESENTATIVE })); }
    else if (role === Role.FIELD_REPRESENTATIVE) { chaps.filter(c => c.areaId.trim().toUpperCase() === normalizedUnitId).forEach(c => subUnitsBreakdown.push({ name: c.name, value: getUnitTotals(c.id), unitId: c.id, role: Role.CHAPTER_PRESIDENT })); }

    subUnitsBreakdown.sort((a, b) => collator.compare(a.name, b.name));
    const finalBreakdown = [...breakdown, ...subUnitsBreakdown].filter(b => b.value > 0);
    return { ...stats, growthTrend, breakdown: finalBreakdown };
  },

  getChapterReports: async (f: any, user?: User) => {
    let targetUnitId = f.chapterId || f.areaId || f.zoneId || f.districtId || f.regionId || user?.unitId;
    if (!targetUnitId) return [];
    
    // SECURITY: Ensure targetUnitId is within user's downward scope
    if (user && user.unitId.trim().toUpperCase() !== 'NATIONAL') {
        const authorized = await apiService.getAllDescendantIds(user.unitId);
        if (!authorized.descendantIds.includes(targetUnitId.trim().toUpperCase())) {
            targetUnitId = user.unitId; // Override unauthorized selection
        }
    }

    const { descendantIds } = await apiService.getAllDescendantIds(targetUnitId);
    
    const { data: eventRes, error } = await supabase.from('event_reports').select('*').in('unit_id', descendantIds).limit(REGISTRY_LIMIT);
    if (error) throw error;

    const eventData = (eventRes || []).map(r => {
        const d = new Date(r.date_of_event);
        return {
            id: r.id,
            chapterId: r.unit_id,
            month: d.toLocaleString('default', { month: 'long' }),
            year: d.getFullYear(),
            membershipCount: r.membership_count || 0,
            attendance: r.attendance || 0,
            firstTimers: r.first_timers || 0,
            salvations: r.salvations || 0,
            holyGhostBaptism: r.holy_ghost_baptism || 0,
            membershipIntention: r.membership_intention || 0,
            offering: Number(r.offering || 0),
            remarks: r.remarks || '',
            date: d,
            isEvent: true,
            eventType: r.event_type
        };
    });

    let filtered = eventData;
    if (f.startDate) filtered = filtered.filter(r => r.date >= new Date(f.startDate));
    if (f.endDate) filtered = filtered.filter(r => r.date <= new Date(f.endDate));

    return filtered.sort((a, b) => b.date.getTime() - a.date.getTime());
  },

  getEventReports: async (f: any, user?: User) => {
    let targetUnitId = f.chapterId || f.areaId || f.zoneId || f.districtId || f.regionId || user?.unitId;
    if (!targetUnitId) return [];

    // SECURITY: Ensure targetUnitId is within user's downward scope
    if (user && user.unitId.trim().toUpperCase() !== 'NATIONAL') {
        const authorized = await apiService.getAllDescendantIds(user.unitId);
        if (!authorized.descendantIds.includes(targetUnitId.trim().toUpperCase())) {
            targetUnitId = user.unitId; // Override unauthorized selection
        }
    }

    const { descendantIds } = await apiService.getAllDescendantIds(targetUnitId);
    let q = supabase.from('event_reports').select('*').limit(REGISTRY_LIMIT);
    if (descendantIds.length > 0) q = q.in('unit_id', descendantIds);
    else q = q.eq('unit_id', 'NONE');
    if (f.startDate) q = q.gte('date_of_event', f.startDate);
    if (f.endDate) q = q.lte('date_of_event', f.endDate);
    if (f.reportingOfficerId) q = q.eq('reporting_officer_id', f.reportingOfficerId);
    const { data, error } = await q.order('date_of_event', { ascending: false });
    if (error) throw error;

    return (data || []).map(r => ({ 
        id: r.id, 
        reportingOfficerId: r.reporting_officer_id, 
        unitId: r.unit_id, 
        officerRole: r.officer_role as Role, 
        dateOfEvent: r.date_of_event, 
        eventType: r.event_type, 
        attendance: r.attendance || 0, 
        firstTimers: r.first_timers || 0, 
        salvations: r.salvations || 0, 
        holyGhostBaptism: r.holy_ghost_baptism || 0, 
        membershipIntention: r.membership_intention || 0, 
        offering: Number(r.offering || 0),
        membershipCount: r.membership_count || 0,
        remarks: r.remarks || ''
    }));
  },

  /**
   * Level observations for a unit subtree, aligned to whole months.
   * SECURITY: the requested unit is clamped to the caller's downward scope,
   * exactly like getEventReports. RLS remains the authoritative gate.
   */
  getLevelObservations: async (f: { unitId?: string; startDate?: string; endDate?: string }, user?: User): Promise<LevelObservation[]> => {
      const requestedUnitId = (f.unitId || user?.unitId || '').trim().toUpperCase();
      if (!requestedUnitId) return [];

      let targetUnitId = requestedUnitId;
      if (user && user.unitId.trim().toUpperCase() !== 'NATIONAL') {
          const authorized = await apiService.getAllDescendantIds(user.unitId);
          if (!authorized.descendantIds.includes(targetUnitId)) {
              targetUnitId = user.unitId.trim().toUpperCase();
          }
      }

      const { descendantIds } = await apiService.getAllDescendantIds(targetUnitId);
      if (descendantIds.length === 0) return [];

      let q = supabase
          .from('level_observations')
          .select('*')
          .in('unit_id', descendantIds)
          .limit(REGISTRY_LIMIT);

      const fromMonth = monthStart(f.startDate);
      const toMonth = monthStart(f.endDate);
      if (fromMonth) q = q.gte('period_month', fromMonth);
      if (toMonth) q = q.lte('period_month', toMonth);

      const { data, error } = await q.order('period_month', { ascending: true });
      if (error) {
          // A database without the new table must never break the Reports page.
          if (isMissingObservationSchema(error)) return [];
          throw error;
      }
      return (data || []).map(mapLevelObservation);
  },

  getLevelObservation: async (unitId: string, periodMonth: string): Promise<LevelObservation | null> => {
      const normalizedUnitId = (unitId || '').trim().toUpperCase();
      if (!normalizedUnitId) return null;

      const { data, error } = await supabase
          .from('level_observations')
          .select('*')
          .eq('unit_id', normalizedUnitId)
          .eq('period_month', normalizeMonth(periodMonth))
          .maybeSingle();

      if (error) {
          if (isMissingObservationSchema(error)) return null;
          throw error;
      }
      return data ? mapLevelObservation(data) : null;
  },

  saveLevelObservation: async (input: { unitId: string; periodMonth: string; remarks: string }, user?: User) => {
      if (!user) throw new Error("You must be signed in to record an observation.");

      const normalizedUnitId = (input.unitId || '').trim().toUpperCase();
      if (!normalizedUnitId || normalizedUnitId !== (user.unitId || '').trim().toUpperCase()) {
          throw new Error("Action Blocked: you can only record an observation for your own office or chapter.");
      }

      const text = (input.remarks || '').trim();
      if (!text) throw new Error("Enter the observation before saving.");
      if (text.length > 2000) throw new Error("Observation is too long (maximum 2,000 characters).");

      const { error } = await supabase.from('level_observations').upsert({
          unit_id: normalizedUnitId,
          author_id: user.id,
          author_name: user.name,
          officer_role: user.role,
          period_month: normalizeMonth(input.periodMonth),
          remarks: text,
          updated_at: new Date().toISOString()
      }, { onConflict: 'unit_id,period_month' });

      if (error) throw observationWriteError(error);
      return true;
  },

  deleteLevelObservation: async (unitId: string, periodMonth: string, user?: User) => {
      if (!user) throw new Error("You must be signed in to remove an observation.");

      const normalizedUnitId = (unitId || '').trim().toUpperCase();
      if (!normalizedUnitId || normalizedUnitId !== (user.unitId || '').trim().toUpperCase()) {
          throw new Error("Action Blocked: you can only remove an observation for your own office or chapter.");
      }

      const { error } = await supabase
          .from('level_observations')
          .delete()
          .eq('unit_id', normalizedUnitId)
          .eq('period_month', normalizeMonth(periodMonth));

      if (error) throw observationWriteError(error);
      return true;
  },

  archiveReportsByScope: async (scope: any, unitId: string, fromYear: number, toYear: number) => {
      // 'Archiving' performs a pre-wipe validation: data must exist and be
      // accessible before the destructive wipe is allowed. It counts both the
      // event reports and the monthly observations the wipe will remove.
      const { descendantIds } = await apiService.getAllDescendantIds(unitId);
      if (descendantIds.length === 0) throw new Error("No records found in this scope to archive/wipe.");

      const [reportResult, observationResult] = await Promise.all([
        supabase
          .from('event_reports')
          .select('id', { count: 'exact', head: true })
          .in('unit_id', descendantIds)
          .gte('date_of_event', `${fromYear}-01-01`)
          .lte('date_of_event', `${toYear}-12-31`),
        supabase
          .from('level_observations')
          .select('id', { count: 'exact', head: true })
          .in('unit_id', descendantIds)
          .gte('period_month', `${fromYear}-01-01`)
          .lte('period_month', `${toYear}-12-31`)
      ]);

      if (reportResult.error) throw new Error(`Archival validation failed: ${reportResult.error.message}`);

      let observationCount = 0;
      if (observationResult.error) {
          // A database without the observations table still validates reports.
          if (!isMissingObservationSchema(observationResult.error)) {
              throw new Error(`Archival validation failed: ${observationResult.error.message}`);
          }
      } else {
          observationCount = observationResult.count || 0;
      }

      const reportCount = reportResult.count || 0;
      if (reportCount + observationCount === 0) {
          throw new Error("No records found in this scope to archive/wipe.");
      }

      return { success: true, count: reportCount + observationCount, reportCount, observationCount };
  },

  deleteReportsByScope: async (_scope: any, unitId: string, fromYear: number, toYear: number) => {
      // SECURITY: the RPC re-checks the caller's admin role and jurisdiction and
      // deletes the reports + level observations in one transaction.
      const { data, error } = await supabase.rpc('admin_wipe_scope', {
          p_scope_unit: (unitId || 'national').trim(),
          p_from_year: fromYear,
          p_to_year: toYear
      });

      if (error) throw wipeRpcError(error);

      const result = (data || {}) as { reports?: number; observations?: number };
      const reportCount = Number(result.reports || 0);
      const observationCount = Number(result.observations || 0);

      return {
          success: true,
          count: reportCount + observationCount,
          reportCount,
          observationCount
      };
  },

  submitEventReport: async (r: any) => {
    const payload: any = {
        reporting_officer_id: r.reportingOfficerId, 
        unit_id: r.unitId.trim().toUpperCase(), 
        officer_role: r.officerRole, 
        date_of_event: r.dateOfEvent, 
        event_type: r.eventType, 
        attendance: Number(r.attendance || 0), 
        first_timers: Number(r.firstTimers || 0), 
        salvations: Number(r.salvations || 0), 
        holy_ghost_baptism: Number(r.holyGhostBaptism || 0), 
        membership_intention: Number(r.membershipIntention || 0), 
        membership_count: Number(r.membershipCount || 0),
        offering: Number(r.offering || 0),
        remarks: (r.remarks || '').trim() || null
    };

    let { error } = await supabase.from('event_reports').insert(payload);

    // Deploy-window fallback: the report still saves, the comment is dropped.
    if (error && isMissingRemarksColumn(error)) {
        console.warn('event_reports.remarks is not deployed yet; saving without the comment.');
        const { remarks, ...withoutRemarks } = payload;
        ({ error } = await supabase.from('event_reports').insert(withoutRemarks));
    }

    if (error) throw error;
  },

  // Legacy function to prevent build errors from phantom files
  submitChapterReport: async (r: any) => {
      return apiService.submitEventReport({
          ...r,
          unitId: r.unitId || r.chapterId,
          dateOfEvent: `${r.year}-${String(r.month).padStart(2, '0')}-01`,
          eventType: 'Chapter Meeting'
      });
  },

  clearAllData: async () => {
      // SECURITY: the RPC only permits a NATIONAL scope for a National Admin.
      const { data, error } = await supabase.rpc('admin_wipe_scope', {
          p_scope_unit: 'NATIONAL',
          p_from_year: 1900,
          p_to_year: 3000
      });

      if (error) throw wipeRpcError(error);

      const result = (data || {}) as { reports?: number; observations?: number };
      const reportCount = Number(result.reports || 0);
      const observationCount = Number(result.observations || 0);

      return {
          success: true,
          count: reportCount + observationCount,
          reportCount,
          observationCount
      };
  }
};
