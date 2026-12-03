import React from 'react';

export interface ObservationEntry {
  periodLabel: string;
  text: string;
}

interface LevelObservationPanelProps {
  unitLabel?: string;
  observations: ObservationEntry[];
  canEdit?: boolean;
  onEdit?: () => void;
}

const LevelObservationPanel: React.FC<LevelObservationPanelProps> = ({
  unitLabel,
  observations,
  canEdit = false,
  onEdit,
}) => {
  const hasEntries = observations.length > 0;

  return (
    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[10px] font-black uppercase tracking-widest text-fgbmfi-blue/70 mb-1">
          Level Observation{unitLabel ? ` — ${unitLabel}` : ''}
        </p>
        {hasEntries ? (
          observations.map((entry, index) => (
            <p
              key={`${entry.periodLabel}-${index}`}
              className="text-sm text-gray-700 font-medium leading-relaxed whitespace-pre-line break-words"
            >
              {observations.length > 1 && (
                <span className="font-black text-fgbmfi-blue mr-2">{entry.periodLabel}:</span>
              )}
              {entry.text}
            </p>
          ))
        ) : (
          <p className="text-xs font-bold text-gray-400">
            No observation recorded{canEdit ? ' for this period yet.' : ' for this period.'}
          </p>
        )}
      </div>
      {canEdit && onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="shrink-0 px-4 py-2 text-[10px] font-black uppercase tracking-widest rounded-xl border border-fgbmfi-blue/20 text-fgbmfi-blue hover:bg-fgbmfi-blue/5 transition-all print:hidden"
        >
          {hasEntries ? 'Edit Observation' : 'Add Observation'}
        </button>
      )}
    </div>
  );
};

export default LevelObservationPanel;
