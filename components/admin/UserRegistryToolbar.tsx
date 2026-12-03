import React from 'react';
import { Role } from '../../types';
import { ROLES } from '../../constants';

interface UserRegistryToolbarProps {
  query: string;
  onQueryChange: (value: string) => void;
  role: Role | '';
  onRoleChange: (role: Role | '') => void;
  total: number;
  shown: number;
  showArchived: boolean;
  scopeLabel: string;
  searchRef: React.RefObject<HTMLInputElement | null>;
  onClear: () => void;
}

/**
 * Lookup bar for the Officer Registry: name search, designation filter, live
 * result count and a scope reminder. Purely presentational — the section owns
 * the filtering state so the toolbar can stay dumb.
 */
export const UserRegistryToolbar: React.FC<UserRegistryToolbarProps> = ({
  query,
  onQueryChange,
  role,
  onRoleChange,
  total,
  shown,
  showArchived,
  scopeLabel,
  searchRef,
  onClear,
}) => {
  const hasFilters = query.trim().length > 0 || role !== '';

  return (
    <div className="px-6 py-4 border-b border-gray-100 bg-gray-50/40 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <svg
            className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z" />
          </svg>

          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search officer by name…"
            aria-label="Search officers by name"
            className="w-full pl-10 pr-14 py-2.5 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-700 placeholder:font-medium placeholder:text-gray-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-fgbmfi-blue focus:border-transparent transition-all"
          />

          <kbd
            className="hidden sm:block absolute right-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[9px] font-black text-gray-400 bg-gray-100 border border-gray-200 rounded"
            aria-hidden="true"
          >
            /
          </kbd>
        </div>

        {!showArchived && (
          <select
            value={role}
            onChange={(event) => onRoleChange(event.target.value as Role | '')}
            aria-label="Filter by designation"
            className={`w-full sm:w-72 px-4 py-2.5 bg-white border border-gray-200 rounded-xl shadow-sm text-sm font-bold focus:outline-none focus:ring-2 focus:ring-fgbmfi-blue focus:border-transparent transition-all ${
              role ? 'text-fgbmfi-blue' : 'text-gray-500'
            }`}
          >
            <option value="">All designations</option>
            {ROLES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        )}

        {hasFilters && (
          <button
            type="button"
            onClick={onClear}
            className="px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-gray-500 bg-white border border-gray-200 rounded-xl hover:text-fgbmfi-blue hover:border-fgbmfi-blue/30 transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-black uppercase tracking-tight">
        <span className="text-gray-400">{scopeLabel}</span>
        <span className={shown === total ? 'text-gray-400' : 'text-fgbmfi-blue'}>
          Showing {shown} of {total} {showArchived ? 'archived officers' : 'officers'}
        </span>
      </div>
    </div>
  );
};

export default UserRegistryToolbar;
