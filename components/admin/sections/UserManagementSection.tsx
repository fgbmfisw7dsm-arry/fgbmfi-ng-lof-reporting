import React, { useState, useContext, useEffect, useMemo, useRef } from 'react';
import { User, Role } from '../../../types';
import { AuthContext } from '../../../context/AuthContext';
import { apiService } from '../../../services/apiService';
import Icon from '../../ui/Icon';
import HighlightedText from '../../ui/HighlightedText';
import { UserFormModal, ConfirmationModal } from '../AdminModals';
import UserRegistryToolbar from '../UserRegistryToolbar';
import { buildUnitMap, getUnitInfo, groupUsersByDesignation, matchUsersByName } from '../../../services/userSearch';

interface UserManagementSectionProps {
    orgData: any;
    users: User[];
    setUsers: (u: User[]) => void;
}

const UserManagementSection: React.FC<UserManagementSectionProps> = ({ orgData, users, setUsers }) => {
    const { user: currentUser } = useContext(AuthContext);
    const [modalOpen, setModalOpen] = useState(false);
    const [editingUser, setEditingUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [showArchived, setShowArchived] = useState(false);
    const [statusNote, setStatusNote] = useState<{msg: string, type: 'success' | 'error' | 'info' | 'delegated', showFix?: boolean} | null>(null);

    // Lookup state
    const [query, setQuery] = useState('');
    const [roleFilter, setRoleFilter] = useState<Role | ''>('');
    const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
    const searchRef = useRef<HTMLInputElement>(null);
    const [allowedUnitIds, setAllowedUnitIds] = useState<string[] | null>(null);

    const [deleteConfirm, setDeleteConfirm] = useState<{ isOpen: boolean; userId: string; userName: string }>({
        isOpen: false,
        userId: '',
        userName: ''
    });

    const [activationConfirm, setActivationConfirm] = useState<{ 
        isOpen: boolean; 
        userId: string; 
        userName: string; 
        action: 'deactivate' | 'reactivate' 
    }>({
        isOpen: false,
        userId: '',
        userName: '',
        action: 'deactivate'
    });

    useEffect(() => {
        // A different dataset needs a clean lookup, otherwise a stale query can
        // make the archived view look empty.
        setQuery('');
        setRoleFilter('');
        setCollapsedGroups({});
        refreshUserList();
    }, [showArchived]);

    // Filtering reshapes the groups, so never leave a matching group collapsed.
    useEffect(() => {
        setCollapsedGroups({});
    }, [query, roleFilter]);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            const isTyping = !!target && (
                target.tagName === 'INPUT' ||
                target.tagName === 'TEXTAREA' ||
                target.tagName === 'SELECT' ||
                target.isContentEditable
            );

            const isSearchShortcut = event.key === '/' || (event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey));
            if (!isTyping && isSearchShortcut) {
                event.preventDefault();
                searchRef.current?.focus();
                searchRef.current?.select();
                return;
            }

            if (event.key === 'Escape' && document.activeElement === searchRef.current) {
                setQuery('');
                searchRef.current?.blur();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // Which units this admin may assign. Mirrors the RLS scope so the form can
    // never offer a unit the database would refuse.
    useEffect(() => {
        let cancelled = false;

        const loadScope = async () => {
            if (!currentUser || currentUser.role === Role.NATIONAL_ADMIN) {
                if (!cancelled) setAllowedUnitIds(null);
                return;
            }
            try {
                const { descendantIds } = await apiService.getAllDescendantIds(currentUser.unitId);
                if (!cancelled) setAllowedUnitIds(descendantIds);
            } catch (error) {
                console.error("Admin scope resolution failed:", error);
                if (!cancelled) setAllowedUnitIds(null);
            }
        };

        loadScope();
        return () => { cancelled = true; };
    }, [currentUser]);

    const refreshUserList = async () => {
        setIsLoading(true);
        try {
            const dbUsers = showArchived
                ? await apiService.getArchivedUsers(currentUser || undefined)
                : await apiService.getUsers(currentUser || undefined);
            setUsers(dbUsers);
        } catch (error: any) {
            console.error("Registry load failure:", error);
            setStatusNote({ msg: `Registry Sync failed: ${error.message}`, type: 'error' });
        } finally {
            setIsLoading(false);
        }
    };

    const handleSaveUser = async (userToSave: User, originalId?: string) => {
        setIsLoading(true);
        setStatusNote(null);
        try {
            const isNew = !originalId;
            let finalUserId = originalId || userToSave.id;

            const previousEmail = (editingUser?.email || '').toLowerCase().trim();
            const nextEmail = (userToSave.email || '').toLowerCase().trim();
            const emailChanged = !isNew && !!previousEmail && !!nextEmail && previousEmail !== nextEmail;

            if (emailChanged) {
                // Auth identity first. If this fails we abort BEFORE touching the
                // profile, so the login email and the profile can never disagree.
                await apiService.updateLoginEmail(userToSave.id, nextEmail);
            }

            if (isNew) {
                try {
                    const authUser = await apiService.createNewUserAuth(userToSave.email);
                    if (!authUser) throw new Error("Could not create cloud authentication record.");
                    finalUserId = authUser.id;
                } catch (authErr: any) {
                    if (authErr.message === "ALREADY_EXISTS") {
                        throw new Error(`The email "${userToSave.email}" already has a login account.`);
                    }
                    throw authErr;
                }
            }

            const profileData = { ...userToSave, id: finalUserId };
            const syncStatus = await apiService.upsertUser(profileData);
            
            // If we were in archived view and just reactivated someone (role changed from FORMER_OFFICER)
            // or if we just updated an archived user, it's better to go back to active registry
            // to confirm they are now visible there.
            if (showArchived && userToSave.role !== Role.FORMER_OFFICER) {
                setShowArchived(false);
            } else {
                await refreshUserList();
            }
            
            setModalOpen(false);

            if (syncStatus === 'RLS_DELEGATED') {
                setStatusNote({ msg: `Account Provisioned. Officer will complete profile setup on login.`, type: 'delegated' });
            } else if (emailChanged) {
                setStatusNote({ msg: `Officer registry updated. The login email for ${userToSave.name} is now ${nextEmail}.`, type: 'success' });
            } else {
                setStatusNote({ msg: `Officer registry updated successfully.`, type: 'success' });
            }
        } catch (error: any) {
            let msg = error.message;
            const isAccessError = msg.includes("RLS") || msg.includes("Blocked") || msg.includes("permission");
            
            if (msg.includes("already has a login account")) {
                msg = `CRITICAL: The email "${userToSave.email}" is already registered in Supabase Auth. 
                       Since the previous officer was removed, you must either:
                       1. Use a different email for this new officer.
                       2. Contact the National Admin to permanently delete the old Auth account from the Supabase Dashboard.`;
            }
            setStatusNote({ msg, type: 'error', showFix: isAccessError });
        } finally {
            setIsLoading(false);
        }
    };

    const triggerDelete = (userId: string, userName: string) => {
        if (currentUser && userId === currentUser.id) {
            setStatusNote({ msg: "Security Policy: You cannot delete your own profile while logged in.", type: 'error' });
            return;
        }
        setDeleteConfirm({ isOpen: true, userId, userName });
    };

    const handleConfirmDelete = async () => {
        const { userId, userName } = deleteConfirm;
        setDeleteConfirm({ ...deleteConfirm, isOpen: false });
        setIsLoading(true);
        setStatusNote(null);
        try {
            await apiService.deleteUser(userId);
            setStatusNote({ msg: `Officer profile for ${userName} has been archived. Historical reports are preserved.`, type: 'success' });
            setUsers(users.filter(u => u.id !== userId));
            await refreshUserList();
        } catch (error: any) {
            const isAccessError = error.message.includes("Access Denied") || 
                                 error.message.includes("permission") || 
                                 error.message.includes("Cloud Security") ||
                                 error.message.includes("RLS") ||
                                 error.message.includes("Blocked");
            
            setStatusNote({ 
                msg: isAccessError ? `Action Blocked: ${error.message}` : error.message, 
                type: 'error',
                showFix: isAccessError
            });
            setIsLoading(false);
        }
    };

    const handleConfirmActivation = async () => {
        const { userId, userName, action } = activationConfirm;
        setActivationConfirm({ ...activationConfirm, isOpen: false });
        setIsLoading(true);
        setStatusNote(null);
        try {
            if (action === 'deactivate') {
                await apiService.deactivateUser(userId);
                setStatusNote({ msg: `Officer profile for ${userName} has been deactivated. They can no longer log in.`, type: 'success' });
            } else {
                await apiService.reactivateUser(userId);
                setStatusNote({ msg: `Officer profile for ${userName} has been reactivated.`, type: 'success' });
            }
            await refreshUserList();
        } catch (error: any) {
            setStatusNote({ msg: error.message, type: 'error' });
        } finally {
            setIsLoading(false);
        }
    };

    const handleResetPassword = async (userId: string, userName: string) => {
        setIsLoading(true);
        setStatusNote(null);
        try {
            await apiService.adminResetPassword(userId);
            setStatusNote({ msg: `Password for ${userName} has been reset to '123456'.`, type: 'success' });
        } catch (error: any) {
            console.error("Password reset failure:", error);
            setStatusNote({ 
                msg: `Password Reset Failed: ${error.message}. Ensure you have run the required SQL script in your Supabase Dashboard.`, 
                type: 'error',
                showFix: true
            });
        } finally {
            setIsLoading(false);
        }
    };

    // One lookup for every org unit, rebuilt only when the org data changes.
    const unitMap = useMemo(() => buildUnitMap(orgData), [orgData]);

    const filteredUsers = useMemo(() => {
        const byRole = roleFilter ? users.filter((u) => u.role === roleFilter) : users;
        return matchUsersByName(byRole, query);
    }, [users, roleFilter, query]);

    const groups = useMemo(() => groupUsersByDesignation(filteredUsers), [filteredUsers]);

    const scopeLabel = useMemo(() => {
        if (!currentUser) return '';
        if (currentUser.role === Role.NATIONAL_ADMIN) return 'Scope: National — all units';
        const unit = getUnitInfo(currentUser.unitId, unitMap);
        return `Scope: ${unit.name} subtree`;
    }, [currentUser, unitMap]);

    const clearFilters = () => {
        setQuery('');
        setRoleFilter('');
    };

    const toggleGroup = (role: Role) => {
        setCollapsedGroups((prev) => ({ ...prev, [role]: !prev[role] }));
    };

    const renderUserRow = (u: User) => {
        const unit = getUnitInfo(u.unitId, unitMap);
        return (
            <tr key={u.id} className={`group hover:bg-gray-50/50 transition-colors ${showArchived ? 'opacity-75' : ''}`}>
                <td className="px-6 py-4">
                    <div className="flex items-center">
                        <div className="flex-shrink-0">
                            <div className="text-sm font-bold text-gray-900">
                                <HighlightedText text={u.name} query={query} />
                            </div>
                            <div className="text-[10px] text-gray-400 font-medium">{u.email}</div>
                        </div>
                        {u.isActive === false && (
                            <span className="ml-3 px-2 py-0.5 bg-red-100 text-red-700 text-[8px] font-black uppercase rounded-full border border-red-200">
                                Inactive
                            </span>
                        )}
                    </div>
                    {u.isActive === false && u.deactivatedAt && (
                        <div className="text-[8px] text-red-400 mt-1 font-bold italic">
                            Paused: {new Date(u.deactivatedAt).toLocaleDateString()}
                        </div>
                    )}
                    {u.isActive !== false && u.reactivatedAt && (
                        <div className="text-[8px] text-green-400 mt-1 font-bold italic">
                            Reactivated: {new Date(u.reactivatedAt).toLocaleDateString()}
                        </div>
                    )}
                </td>
                <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded-md text-[10px] font-black uppercase ${
                        u.role === Role.FORMER_OFFICER 
                        ? 'bg-gray-100 text-gray-400' 
                        : 'bg-fgbmfi-blue/5 text-fgbmfi-blue'
                    }`}>
                        {u.role}
                    </span>
                </td>
                <td className="px-6 py-4 text-xs font-bold text-gray-500" title={unit.path}>
                    {unit.name}
                </td>
                <td className="px-6 py-4 text-right space-x-4 sticky right-0 bg-white group-hover:bg-gray-50 shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.10)]">
                    {!showArchived && (
                        <>
                            <button 
                                onClick={() => handleResetPassword(u.id, u.name)} 
                                disabled={isLoading}
                                className="text-[10px] font-black uppercase text-orange-500 hover:text-orange-700 disabled:opacity-30"
                                title="Reset user password to 123456"
                            >
                                Reset
                            </button>
                            <button 
                                onClick={() => setActivationConfirm({ isOpen: true, userId: u.id, userName: u.name, action: u.isActive === false ? 'reactivate' : 'deactivate' })} 
                                disabled={isLoading}
                                className={`text-[10px] font-black uppercase disabled:opacity-30 ${u.isActive === false ? 'text-green-600 hover:text-green-800' : 'text-gray-400 hover:text-gray-600'}`}
                                title={u.isActive === false ? "Reactivate account" : "Deactivate account"}
                            >
                                {u.isActive === false ? 'Reactivate' : 'Deactivate'}
                            </button>
                        </>
                    )}
                    <button 
                        onClick={() => { setEditingUser(u); setModalOpen(true); }} 
                        className={`text-[10px] font-black uppercase ${showArchived ? 'text-orange-600 hover:underline' : 'text-fgbmfi-blue hover:underline'}`}
                    >
                        {showArchived ? 'Reactivate' : 'Edit'}
                    </button>
                    {!showArchived && (
                        <button 
                            onClick={() => triggerDelete(u.id, u.name)} 
                            disabled={isLoading}
                            className="text-[10px] font-black uppercase text-red-400 hover:text-red-600 disabled:opacity-30"
                        >
                            Delete
                        </button>
                    )}
                </td>
            </tr>
        );
    };

    return (
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden relative min-h-[400px]">
            {isLoading && (
                <div className="absolute inset-0 bg-white/40 z-40 flex items-center justify-center backdrop-blur-sm">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-fgbmfi-blue"></div>
                </div>
            )}

            {statusNote && (
                <div className={`p-4 border-b ${
                    statusNote.type === 'error' ? 'bg-red-50 text-red-800 border-red-100' : 
                    statusNote.type === 'delegated' ? 'bg-blue-50 text-blue-800 border-blue-100' :
                    'bg-green-50 text-green-800 border-green-100'
                }`}>
                    <div className="flex justify-between items-center">
                        <div className="flex items-center text-xs font-black uppercase tracking-tight">
                            <Icon name={statusNote.type === 'error' ? 'close' : 'report'} className="w-4 h-4 mr-2" />
                            {statusNote.msg}
                        </div>
                        <button onClick={() => setStatusNote(null)} className="text-[10px] font-black uppercase opacity-50">Dismiss</button>
                    </div>
                    {statusNote.showFix && (
                        <div className="mt-3 p-3 bg-white/50 rounded-xl border border-red-100 text-[10px] text-red-900 leading-relaxed font-medium">
                            <p className="font-black text-[11px] mb-1">🔧 HOW TO FIX THIS:</p>
                            Your Admin account may be missing the required database permissions (RPC or RLS Policies) in Supabase. 
                            Please ensure you have run the latest SQL scripts provided in the technical manual in your Supabase SQL Editor.
                        </div>
                    )}
                </div>
            )}

            <div className="p-6 border-b flex flex-col sm:flex-row gap-4 sm:justify-between sm:items-center">
                 <div className="flex flex-wrap items-center gap-4">
                    <h3 className="text-sm font-black text-gray-400 uppercase tracking-widest">Officer Registry</h3>
                    <div className="h-4 w-[1px] bg-gray-200 hidden sm:block"></div>
                    <div
                        role="tablist"
                        aria-label="Registry view"
                        className="flex rounded-full bg-gray-100 p-1 border border-gray-200"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={!showArchived}
                            onClick={() => setShowArchived(false)}
                            className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-tight transition-all ${
                                !showArchived
                                ? 'bg-white text-fgbmfi-blue shadow-sm'
                                : 'text-gray-500 hover:text-gray-700'
                            }`}
                        >
                            Active Officers
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={showArchived}
                            onClick={() => setShowArchived(true)}
                            className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-tight transition-all ${
                                showArchived
                                ? 'bg-orange-500 text-white shadow-sm'
                                : 'text-gray-500 hover:text-orange-600'
                            }`}
                        >
                            Archived
                        </button>
                    </div>
                 </div>
                 <button onClick={() => { setEditingUser(null); setModalOpen(true); }} className="px-5 py-2.5 bg-fgbmfi-blue text-white text-xs font-black rounded-2xl shadow-lg flex items-center transition-transform hover:scale-105 self-start sm:self-auto">
                    <Icon name="plus" className="w-3 h-3 mr-2" /> Add New Officer
                 </button>
            </div>

            {showArchived && (
                <div className="px-6 py-3 bg-orange-50 border-b border-orange-100 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[10px] font-black uppercase tracking-tight text-orange-700">
                        Viewing archive — former officers only. They cannot sign in; their reports are preserved.
                    </span>
                    <button
                        type="button"
                        onClick={() => setShowArchived(false)}
                        className="flex items-center text-[10px] font-black uppercase tracking-widest text-orange-700 bg-white border border-orange-200 px-4 py-2 rounded-xl hover:bg-orange-100 transition-colors"
                    >
                        <Icon name="arrow-down" className="w-3 h-3 mr-2 rotate-90" />
                        Back to Active Officers
                    </button>
                </div>
            )}


            <UserRegistryToolbar
                query={query}
                onQueryChange={setQuery}
                role={roleFilter}
                onRoleChange={setRoleFilter}
                total={users.length}
                shown={filteredUsers.length}
                showArchived={showArchived}
                scopeLabel={scopeLabel}
                searchRef={searchRef}
                onClear={clearFilters}
            />

            <div className="overflow-auto max-h-[68vh]">
                <table className="min-w-full divide-y divide-gray-100">
                    <thead className="bg-gray-50 text-[10px] font-black uppercase text-gray-400 sticky top-0 z-20">
                        <tr>
                            <th className="px-6 py-4 text-left">Details</th>
                            <th className="px-6 py-4 text-left">Designation</th>
                            <th className="px-6 py-4 text-left">Assigned Unit</th>
                            <th className="px-6 py-4 text-right sticky right-0 z-30 bg-gray-50 shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.10)]">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-100">
                        {groups.length > 0 ? groups.map((group) => {
                            const isCollapsed = !!collapsedGroups[group.role];
                            return (
                                <React.Fragment key={group.role}>
                                    <tr className="bg-gray-100/70">
                                        <td colSpan={4} className="px-6 py-2">
                                            <button
                                                type="button"
                                                onClick={() => toggleGroup(group.role)}
                                                aria-expanded={!isCollapsed}
                                                className="flex items-center text-[10px] font-black uppercase tracking-widest text-gray-500 hover:text-fgbmfi-blue transition-colors"
                                            >
                                                <Icon
                                                    name="arrow-down"
                                                    className={`w-3 h-3 mr-2 transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
                                                />
                                                {group.role}
                                                <span className="ml-2 px-2 py-0.5 rounded-full bg-white border border-gray-200 text-[9px] text-gray-500">
                                                    {group.users.length}
                                                </span>
                                            </button>
                                        </td>
                                    </tr>
                                    {!isCollapsed && group.users.map(renderUserRow)}
                                </React.Fragment>
                            );
                        }) : (
                            <tr>
                                <td colSpan={4} className="px-6 py-20 text-center">
                                    {users.length === 0 ? (
                                        <span className="text-gray-300 font-bold uppercase text-[10px] tracking-widest">
                                            {showArchived ? 'No Archived Officers Found' : 'No Registered Officers Found'}
                                        </span>
                                    ) : (
                                        <div className="flex flex-col items-center gap-3">
                                            <span className="text-gray-400 font-bold uppercase text-[10px] tracking-widest">
                                                No officer matches "{query}"
                                            </span>
                                            <button
                                                type="button"
                                                onClick={clearFilters}
                                                className="px-4 py-2 text-[10px] font-black uppercase tracking-widest text-fgbmfi-blue bg-fgbmfi-blue/5 rounded-xl hover:bg-fgbmfi-blue/10 transition-colors"
                                            >
                                                Clear filters
                                            </button>
                                        </div>
                                    )}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <UserFormModal isOpen={modalOpen} onClose={() => setModalOpen(false)} onSave={handleSaveUser} user={editingUser} orgData={orgData} allowedUnitIds={allowedUnitIds} />
            
            <ConfirmationModal 
                isOpen={deleteConfirm.isOpen} 
                onClose={() => setDeleteConfirm({ ...deleteConfirm, isOpen: false })} 
                onConfirm={handleConfirmDelete} 
                title="Archive Officer Profile?" 
                message={`Are you sure you want to remove the officer profile for "${deleteConfirm.userName}"? 
                          This will archive their profile and block their access. 
                          IMPORTANT: All historical reports submitted by this officer will be PERMANENTLY PRESERVED in the system.`}
                confirmButtonText="Yes, Archive"
                confirmButtonClass="bg-orange-600"
            />

            <ConfirmationModal 
                isOpen={activationConfirm.isOpen} 
                onClose={() => setActivationConfirm({ ...activationConfirm, isOpen: false })} 
                onConfirm={handleConfirmActivation} 
                title={activationConfirm.action === 'deactivate' ? "Deactivate Officer Account?" : "Reactivate Officer Account?"} 
                message={activationConfirm.action === 'deactivate' 
                    ? `Are you sure you want to deactivate "${activationConfirm.userName}"? They will be unable to log into the portal until reactivated. Their data and profile will be preserved.`
                    : `Are you sure you want to reactivate the account for "${activationConfirm.userName}"?`
                }
                confirmButtonText={activationConfirm.action === 'deactivate' ? "Yes, Deactivate" : "Yes, Reactivate"}
                confirmButtonClass={activationConfirm.action === 'deactivate' ? "bg-gray-600" : "bg-fgbmfi-blue"}
            />
        </div>
    );
};
export default UserManagementSection;
