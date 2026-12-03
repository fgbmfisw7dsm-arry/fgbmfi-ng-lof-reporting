import React, { useContext, useEffect, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { DataContext } from '../../context/DataContext';
import { apiService } from '../../services/apiService';
import { LevelObservation } from '../../types';

interface LevelObservationCardProps {
  unitId: string;
  unitLabel?: string;
  /** 'YYYY-MM'. Defaults to the current month. */
  defaultMonth?: string;
  variant?: 'card' | 'plain';
  onSaved?: () => void;
  onClose?: () => void;
}

const currentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const monthLabel = (month: string) => {
  const [year, m] = month.split('-').map(Number);
  if (!year || !m) return month;
  return new Date(year, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};

const LevelObservationCard: React.FC<LevelObservationCardProps> = ({
  unitId,
  unitLabel,
  defaultMonth,
  variant = 'card',
  onSaved,
  onClose,
}) => {
  const { user } = useContext(AuthContext);
  const { refreshData } = useContext(DataContext);
  const [month, setMonth] = useState((defaultMonth || currentMonth()).slice(0, 7));
  const [remarks, setRemarks] = useState('');
  const [existing, setExisting] = useState<LevelObservation | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!unitId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setMessage('');
      setIsError(false);
      // Never carry one month's text into another month.
      setRemarks('');
      setExisting(null);
      try {
        const found = await apiService.getLevelObservation(unitId, month);
        if (!active) return;
        setExisting(found);
        setRemarks(found?.remarks || '');
      } catch (err) {
        if (!active) return;
        setIsError(true);
        setMessage(err instanceof Error ? err.message : 'Could not load the observation.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [unitId, month]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!remarks.trim()) {
      setIsError(true);
      setMessage('Enter the observation before saving.');
      return;
    }

    setSaving(true);
    setMessage('');
    setIsError(false);
    try {
      await apiService.saveLevelObservation({
        unitId,
        periodMonth: month,
        remarks,
      }, user);
      const refreshed = await apiService.getLevelObservation(unitId, month);
      setExisting(refreshed);
      setRemarks(refreshed?.remarks || remarks.trim());
      setIsError(false);
      setMessage('Observation saved.');
      refreshData();
      if (onSaved) onSaved();
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : 'Could not save the observation.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!user || !existing) {
      setRemarks('');
      return;
    }
    if (!window.confirm(`Remove the observation for ${monthLabel(month)}? This cannot be undone.`)) return;

    setSaving(true);
    setMessage('');
    setIsError(false);
    try {
      await apiService.deleteLevelObservation(unitId, month, user);
      setExisting(null);
      setRemarks('');
      setMessage('Observation removed.');
      refreshData();
      if (onSaved) onSaved();
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : 'Could not remove the observation.');
    } finally {
      setSaving(false);
    }
  };

  const body = (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="w-full sm:w-56">
          <label htmlFor="observation-month" className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 px-1">
            Reporting Month
          </label>
          <input
            id="observation-month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="mt-1 block w-full px-4 py-2.5 bg-white border border-gray-200 rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-fgbmfi-blue focus:border-transparent sm:text-sm font-bold"
          />
        </div>
        {existing && (
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
            Last updated
            {existing.updatedAt ? ` ${new Date(existing.updatedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}
            {existing.authorName ? ` · ${existing.authorName}` : ` · ${existing.officerRole}`}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="observation-remarks" className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 px-1">
          Summary Observation for {monthLabel(month)}
        </label>
        <textarea
          id="observation-remarks"
          rows={4}
          maxLength={2000}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder="Summarise this level's performance for the month — key wins, shortfalls, follow-up actions…"
          disabled={loading}
          className="mt-1 block w-full px-4 py-3 bg-white border border-gray-200 rounded-xl shadow-sm focus:outline-none focus:ring-2 focus:ring-fgbmfi-blue focus:border-transparent sm:text-sm font-medium resize-y disabled:bg-gray-50"
        />
        <div className="flex justify-end mt-1">
          <span className="text-[10px] font-bold text-gray-400">{remarks.length}/2000</span>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-3 pt-2">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="py-3 px-6 border border-gray-200 text-[10px] font-black uppercase tracking-widest rounded-xl text-gray-500 hover:bg-gray-50 transition-all disabled:opacity-50"
          >
            Close
          </button>
        )}
        {existing && (
          <button
            type="button"
            onClick={handleClear}
            disabled={saving || loading}
            className="py-3 px-6 border border-red-100 text-[10px] font-black uppercase tracking-widest rounded-xl text-fgbmfi-red hover:bg-red-50 transition-all disabled:opacity-50"
          >
            Remove
          </button>
        )}
        <button
          type="submit"
          disabled={saving || loading || !remarks.trim()}
          className="py-3 px-8 text-[10px] font-black uppercase tracking-widest rounded-xl text-white bg-fgbmfi-blue hover:bg-blue-800 shadow-lg transition-all disabled:bg-gray-300"
        >
          {saving ? 'Saving…' : existing ? 'Update Observation' : 'Save Observation'}
        </button>
      </div>

      {message && (
        <div className={`p-3 rounded-xl text-[11px] font-bold text-center border ${isError ? 'bg-red-50 border-red-100 text-red-700' : 'bg-green-50 border-green-100 text-green-700'}`}>
          {message}
        </div>
      )}
    </form>
  );

  if (variant === 'plain') return body;

  return (
    <div className="bg-white p-8 rounded-3xl shadow-xl border border-gray-100">
      <div className="mb-6 border-b border-gray-100 pb-4">
        <h2 className="text-xl font-black text-fgbmfi-blue uppercase tracking-tight">Level Observation</h2>
        <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mt-1">
          {unitLabel ? `${unitLabel} · ` : ''}Monthly summary shown as the last row of your report
        </p>
      </div>
      {body}
    </div>
  );
};

export default LevelObservationCard;
