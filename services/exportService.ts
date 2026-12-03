import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface NarrativeObservation {
  id?: string;
  unitName: string;
  level: string;
  periodLabel: string;
  text: string;
}

export interface NarrativeComment {
  id?: string;
  unitName: string;
  level: string;
  dateLabel: string;
  eventType: string;
  text: string;
}

export interface ReportNarrative {
  /** The viewed level's own monthly observation — rendered as the table's final row. */
  scopeObservation?: { label: string; text: string };
  /** Observations written by subordinate levels (appendix). */
  observations?: NarrativeObservation[];
  /** Comments attached to individual submissions (appendix). */
  comments?: NarrativeComment[];
}

const quoteCsv = (value: unknown): string => `"${String(value ?? '').replace(/"/g, '""')}"`;

export const exportService = {
  toPDF: (title: string, subTitle: string, dateRangeStr: string, isAggregated: boolean, data: any[], narrative?: ReportNarrative) => {
    if (data.length === 0) {
      alert('No data to export.');
      return;
    }

    const doc = new jsPDF();
    
    // Main Title
    doc.setFontSize(18);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(0, 51, 102); // FGBMFI Blue
    doc.text(title, 14, 22);

    // Sub-title (Role & Unit)
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(100, 100, 100);
    doc.text(subTitle, 14, 30);

    // Metadata (Date Range & Generation Date)
    doc.setFontSize(9);
    doc.setTextColor(150);
    doc.setFont("helvetica", "normal");
    doc.text(dateRangeStr, 14, 37);
    doc.text(`Generated on: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}`, 14, 42);

    const head = isAggregated 
        ? [['Name', 'Membership', 'Attendance', 'First Timers', 'Salvations', 'H.G. Baptism', 'Intentions', 'Offering']]
        : [['Date/Period', 'Membership', 'Attendance', 'First Timers', 'Salvations', 'H.G. Baptism', 'Intentions', 'Offering', 'Comments']];

    const body: any[] = data.map((row: any) => {
        if (isAggregated) {
            return [
                row.name || 'Summary',
                row.membershipCount?.toLocaleString() || 0,
                row.attendance?.toLocaleString() || 0,
                row.firstTimers?.toLocaleString() || 0,
                row.salvations?.toLocaleString() || 0,
                row.holyGhostBaptism?.toLocaleString() || 0,
                row.membershipIntention?.toLocaleString() || 0,
                row.offering?.toLocaleString() || 0
            ];
        } else {
             const dateStr = row.isEvent 
                ? new Date(row.date).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
                : `${row.month} ${row.year}`;
             return [
                dateStr,
                row.membershipCount?.toLocaleString() || 0,
                row.attendance?.toLocaleString() || 0,
                row.firstTimers?.toLocaleString() || 0,
                row.salvations?.toLocaleString() || 0,
                row.holyGhostBaptism?.toLocaleString() || 0,
                row.membershipIntention?.toLocaleString() || 0,
                row.offering?.toLocaleString() || 0,
                row.remarks || ''
            ];
        }
    });

    // The level's own observation becomes the final row of the report.
    if (narrative?.scopeObservation?.text) {
        body.push([{
            content: `LEVEL OBSERVATION — ${narrative.scopeObservation.label}\n${narrative.scopeObservation.text}`,
            colSpan: head[0].length,
            styles: {
                fillColor: [255, 249, 230],
                textColor: [40, 40, 40],
                fontStyle: 'normal',
                fontSize: 8,
                cellPadding: 4,
                overflow: 'linebreak'
            }
        }]);
    }

    autoTable(doc, {
        head: head,
        body: body,
        startY: 48,
        theme: 'grid',
        headStyles: { fillColor: [0, 51, 102], textColor: [255, 255, 255], fontStyle: 'bold' },
        styles: { fontSize: 8, cellPadding: 3 },
        didParseCell: (dataCell) => {
            // Check if the first cell (Name/Month) matches the Grand Total Summary identifier
            const cellValue = dataCell.row.raw ? (dataCell.row.raw as any)[0] : null;
            if (cellValue === 'GRAND TOTAL SUMMARY') {
                dataCell.cell.styles.fontStyle = 'bold';
                dataCell.cell.styles.fillColor = [0, 51, 102]; // FGBMFI Blue
                dataCell.cell.styles.textColor = [255, 255, 255]; // White
            }
        }
    });

    // Supporting narrative appendix.
    if (narrative?.observations?.length || narrative?.comments?.length) {
        const ensureSpace = (y: number): number => {
            if (y > doc.internal.pageSize.getHeight() - 30) {
                doc.addPage();
                return 20;
            }
            return y;
        };

        let nextY = ensureSpace(((doc as any).lastAutoTable?.finalY || 48) + 10);

        if (narrative.observations?.length) {
            doc.setFontSize(10);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(0, 51, 102);
            doc.text('SUB-LEVEL OBSERVATIONS', 14, nextY);

            autoTable(doc, {
                head: [['Unit / Office', 'Level', 'Period', 'Observation']],
                body: narrative.observations.map(o => [o.unitName, o.level, o.periodLabel, o.text]),
                startY: nextY + 3,
                theme: 'grid',
                headStyles: { fillColor: [0, 51, 102], textColor: [255, 255, 255], fontStyle: 'bold' },
                styles: { fontSize: 8, cellPadding: 3, valign: 'top' },
                columnStyles: { 3: { cellWidth: 95 } }
            });
            nextY = ensureSpace(((doc as any).lastAutoTable?.finalY || nextY) + 10);
        }

        if (narrative.comments?.length) {
            doc.setFontSize(10);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(0, 51, 102);
            doc.text('COMMENTS ON SUBMISSIONS', 14, nextY);

            autoTable(doc, {
                head: [['Unit / Office', 'Level', 'Date', 'Event', 'Comment']],
                body: narrative.comments.map(c => [c.unitName, c.level, c.dateLabel, c.eventType, c.text]),
                startY: nextY + 3,
                theme: 'grid',
                headStyles: { fillColor: [0, 51, 102], textColor: [255, 255, 255], fontStyle: 'bold' },
                styles: { fontSize: 8, cellPadding: 3, valign: 'top' },
                columnStyles: { 4: { cellWidth: 75 } }
            });
        }
    }

    doc.save(`${title.replace(/\s+/g, '_')}_Report.pdf`);
  },

  toCSV: (title: string, subTitle: string, dateRange: string, isAggregated: boolean, data: any[], narrative?: ReportNarrative) => {
    if (data.length === 0) {
        alert('No data to export.');
        return;
    }
    const headers = isAggregated 
        ? ['Name', 'Membership', 'Attendance', 'First Timers', 'Salvations', 'H.G. Baptism', 'Membership Intentions', 'Offering']
        : ['Date/Period', 'Membership', 'Attendance', 'First Timers', 'Salvations', 'H.G. Baptism', 'Membership Intentions', 'Offering', 'Comments'];
        
    // Add metadata rows at the top for context
    const csvRows = [
        `"REPORT: ${title.replace(/"/g, '""')}"`,
        `"OFFICE/UNIT: ${subTitle.replace(/"/g, '""')}"`,
        `"PERIOD: ${dateRange.replace(/"/g, '""')}"`,
        `"GENERATED: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/"/g, '""')}"`,
        '', // Empty spacer
        headers.join(','),
        ...data.map(row => {
            const dateStr = isAggregated ? (row.name || 'Summary') : (row.isEvent 
                ? new Date(row.date).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
                : `${row.month} ${row.year}`);
            
            const cells = [
                quoteCsv(dateStr),
                quoteCsv(row.membershipCount || 0),
                quoteCsv(row.attendance || 0),
                quoteCsv(row.firstTimers || 0),
                quoteCsv(row.salvations || 0),
                quoteCsv(row.holyGhostBaptism || 0),
                quoteCsv(row.membershipIntention || 0),
                quoteCsv(row.offering || 0)
            ];
            if (!isAggregated) cells.push(quoteCsv(row.remarks || ''));
            return cells.join(',');
        })
    ];

    if (narrative?.scopeObservation?.text || narrative?.observations?.length || narrative?.comments?.length) {
        csvRows.push('');

        if (narrative?.scopeObservation?.text) {
            csvRows.push(quoteCsv(`LEVEL OBSERVATION — ${narrative.scopeObservation.label}`));
            csvRows.push(quoteCsv(narrative.scopeObservation.text));
            csvRows.push('');
        }

        if (narrative?.observations?.length) {
            csvRows.push(quoteCsv('SUB-LEVEL OBSERVATIONS'));
            csvRows.push(['Unit / Office', 'Level', 'Period', 'Observation'].map(quoteCsv).join(','));
            narrative.observations.forEach(o => {
                csvRows.push([o.unitName, o.level, o.periodLabel, o.text].map(quoteCsv).join(','));
            });
            csvRows.push('');
        }

        if (narrative?.comments?.length) {
            csvRows.push(quoteCsv('COMMENTS ON SUBMISSIONS'));
            csvRows.push(['Unit / Office', 'Level', 'Date', 'Event', 'Comment'].map(quoteCsv).join(','));
            narrative.comments.forEach(c => {
                csvRows.push([c.unitName, c.level, c.dateLabel, c.eventType, c.text].map(quoteCsv).join(','));
            });
        }
    }
    
    const csvContent = csvRows.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `${title.replace(/\s+/g, '_')}_Registry.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
};
