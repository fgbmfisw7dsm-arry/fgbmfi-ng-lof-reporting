import React, { useState } from 'react';

export interface AppendixObservation {
  id: string;
  unitName: string;
  level: string;
  periodLabel: string;
  text: string;
}

export interface AppendixComment {
  id: string;
  unitName: string;
  level: string;
  dateLabel: string;
  eventType: string;
  text: string;
}

interface ReportsAppendixProps {
  observations: AppendixObservation[];
  comments: AppendixComment[];
}

/**
 * Read-only supporting narrative for the aggregate report: observations written
 * by subordinate levels plus the comments attached to individual submissions.
 */
const ReportsAppendix: React.FC<ReportsAppendixProps> = ({ observations, comments }) => {
  const [open, setOpen] = useState(false);
  const total = observations.length + comments.length;

  if (total === 0) return null;

  return (
    <section className="mt-8 bg-white rounded-[2rem] shadow-xl border border-gray-100 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        className="w-full flex items-center justify-between gap-4 p-6 text-left hover:bg-gray-50 transition-colors print:hidden"
      >
        <div>
          <h3 className="text-sm font-black text-fgbmfi-blue uppercase tracking-tight">
            Observations &amp; Comments from Submissions
          </h3>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-1">
            {observations.length} level observation{observations.length === 1 ? '' : 's'} · {comments.length} submission comment{comments.length === 1 ? '' : 's'}
          </p>
        </div>
        <span className="text-[10px] font-black uppercase tracking-widest text-fgbmfi-blue px-3 py-1.5 bg-fgbmfi-blue/5 rounded-xl">
          {open ? 'Hide' : 'Show'}
        </span>
      </button>

      <div className={`${open ? 'block' : 'hidden'} print:block px-6 pb-6`}>
        {observations.length > 0 && (
          <div className="mb-6">
            <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Sub-level Observations</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left text-gray-500">
                <thead className="text-[10px] text-gray-500 uppercase bg-gray-50">
                  <tr>
                    <th scope="col" className="px-4 py-2">Unit / Office</th>
                    <th scope="col" className="px-4 py-2">Level</th>
                    <th scope="col" className="px-4 py-2">Period</th>
                    <th scope="col" className="px-4 py-2">Observation</th>
                  </tr>
                </thead>
                <tbody>
                  {observations.map(observation => (
                    <tr key={observation.id} className="border-b border-gray-50 align-top">
                      <td className="px-4 py-3 font-bold text-gray-800">{observation.unitName}</td>
                      <td className="px-4 py-3 text-[11px] font-bold text-gray-500">{observation.level}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px] font-bold text-fgbmfi-blue">{observation.periodLabel}</td>
                      <td className="px-4 py-3 font-medium text-gray-600 whitespace-pre-line break-words">{observation.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {comments.length > 0 && (
          <div>
            <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Comments on Submissions</h4>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left text-gray-500">
                <thead className="text-[10px] text-gray-500 uppercase bg-gray-50">
                  <tr>
                    <th scope="col" className="px-4 py-2">Unit / Office</th>
                    <th scope="col" className="px-4 py-2">Level</th>
                    <th scope="col" className="px-4 py-2">Date</th>
                    <th scope="col" className="px-4 py-2">Event</th>
                    <th scope="col" className="px-4 py-2">Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {comments.map(comment => (
                    <tr key={comment.id} className="border-b border-gray-50 align-top">
                      <td className="px-4 py-3 font-bold text-gray-800">{comment.unitName}</td>
                      <td className="px-4 py-3 text-[11px] font-bold text-gray-500">{comment.level}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-[11px] font-bold text-fgbmfi-blue">{comment.dateLabel}</td>
                      <td className="px-4 py-3 text-[11px] font-bold text-gray-600">{comment.eventType}</td>
                      <td className="px-4 py-3 font-medium text-gray-600 whitespace-pre-line break-words">{comment.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

export default ReportsAppendix;
