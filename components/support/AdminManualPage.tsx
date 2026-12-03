
import React, { useState } from 'react';
import Icon from '../ui/Icon';
import { jsPDF } from 'jspdf';

const AdminManualPage: React.FC = () => {
  const [isExporting, setIsExporting] = useState(false);

  const handleExportPDF = async () => {
    setIsExporting(true);
    try {
        const doc = new jsPDF();
        let y = 20;
        const margin = 14;
        const contentWidth = 180;

        // Title
        doc.setFont("helvetica", "bold");
        doc.setFontSize(18);
        doc.setTextColor(0, 51, 102); // FGBMFI Blue
        doc.text("FGBMFI Nigeria LOF Reporting App - Admin Manual", margin, y);
        y += 15;

        // Helper function for adding text
        const addSectionTitle = (title: string) => {
            if (y > 270) { doc.addPage(); y = 20; }
            doc.setFont("helvetica", "bold");
            doc.setFontSize(14);
            doc.setTextColor(183, 28, 28); // FGBMFI Red
            doc.text(title, margin, y);
            y += 8;
        };

        const addSubTitle = (title: string) => {
             if (y > 270) { doc.addPage(); y = 20; }
             doc.setFont("helvetica", "bold");
             doc.setFontSize(12);
             doc.setTextColor(0, 0, 0);
             doc.text(title, margin, y);
             y += 6;
        };

        const addParagraph = (text: string) => {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(10);
            doc.setTextColor(50, 50, 50);
            const lines = doc.splitTextToSize(text, contentWidth);
            if (y + (lines.length * 5) > 280) { doc.addPage(); y = 20; }
            doc.text(lines, margin, y);
            y += (lines.length * 5) + 4;
        };

        const addBullet = (text: string) => {
             doc.setFont("helvetica", "normal");
             doc.setFontSize(10);
             doc.setTextColor(50, 50, 50);
             const lines = doc.splitTextToSize(`• ${text}`, contentWidth);
             if (y + (lines.length * 5) > 280) { doc.addPage(); y = 20; }
             doc.text(lines, margin, y);
             y += (lines.length * 5) + 2;
        };

        // CONTENT GENERATION
        addParagraph("Recent updates: officer search and designation filters, scoped registry visibility, safe login-email changes, clearer deactivate/archive flows, and read-only visibility of submission comments and monthly level observations.");

        addSectionTitle("1. Administration");
        addSubTitle("User Management");
        addBullet("Officer Registry: switch between the Active Officers and Archived tabs. Archived officers cannot sign in; their reports are preserved.");
        addBullet("Find an officer: type a name in the search box (press / or Ctrl/Cmd+K to focus it, Esc to clear) and/or filter by designation. The result count updates as you type.");
        addBullet("Scoped visibility: National Admins see the whole registry; Regional and District Admins see only their own jurisdiction.");
        addBullet("Add User: Click + Add New Officer, fill in the details, assign a Role, and link the officer to an Organizational Unit.");
        addBullet("Edit: Use the Edit action to change name, phone, role, unit, or login email.");
        addBullet("Login Email: Changing an email asks you to confirm 'Change Login Email?'. The officer signs in with the new address from their next login; their account, reports and current session are unaffected. Make sure the officer knows the new address.");
        addBullet("Reset Password: Click Reset to restore the default password (123456); ask the officer to change it after signing in.");
        addBullet("Deactivate: Temporarily suspends an account. The officer is marked Inactive, cannot sign in, and is signed out at the next security check (within about five minutes). Use Reactivate to restore access.");
        addBullet("Delete (Archive): Permanently removes an officer from active service, signs them out immediately, keeps their historical reports, and frees their email address for reuse.");
        
        addSubTitle("Organizational Setup");
        addBullet("Add/Edit Units: Create new Chapters, Areas, Zones, etc.");
        addBullet("Linking: Ensure you link units to the correct Parent (e.g., Link an Area to a Zone).");

        addSubTitle("Maintenance & Archiving");
        addBullet("Scoped Maintenance Console: Perform targeted data cleanup for specific Regions, Districts, or National scope.");
        addBullet("Archive Step: Select a scope and year range, then click 'Archive Data'. This is a safety confirmation, not a backup file — download any PDF/CSV exports you need first.");
        addBullet("Wipe Step: After archival, the 'Wipe Original Data' button becomes active. Click it to permanently delete the selected records.");
        addBullet("What is removed: event reports, the comments attached to them, and the monthly level observations for the selected scope and years.");
        addBullet("Atomic wipe: reports and observations are removed together in one transaction, so the period is left clean rather than half-deleted.");
        addBullet("Global System Wipe: Use with extreme caution. This wipes ALL event reports across the entire organization while preserving users and setup.");
        y += 5;

        addSectionTitle("2. Career Path: Promotions & Archiving");
        addSubTitle("Officer Promotions");
        addParagraph("When an officer is promoted (e.g., from Chapter President to Field Representative), their account remains the same.");
        addBullet("Edit the officer in User Management.");
        addBullet("Change their 'Designated Office' and 'Assigned Organizational Unit'.");
        addBullet("The officer's dashboard and forms will update instantly without requiring a logout.");

        addSubTitle("Deactivating (Temporary)");
        addParagraph("Use Deactivate when an officer is temporarily unavailable but remains part of the team:");
        addBullet("Click 'Deactivate' on the officer's row and confirm.");
        addBullet("They are marked Inactive, cannot sign in, and are signed out at the next security check (within about five minutes).");
        addBullet("Click 'Reactivate' to restore access without changing their role, unit or reports.");

        addSubTitle("Archiving (Permanent)");
        addParagraph("Use Delete (Archive) to remove an officer from active service while preserving their historical reports:");
        addBullet("Click 'Delete' on the officer's row and confirm 'Yes, Archive'.");
        addBullet("Their profile is archived, their access is revoked immediately, and their reports stay linked to them.");
        addBullet("Their real login email is released so it can be reused by a new account.");

        addSubTitle("Reactivation");
        addParagraph("If a former officer returns to service:");
        addBullet("Open the 'Archived' tab in the Officer Registry.");
        addBullet("Locate the officer and click 'Reactivate'.");
        addBullet("Restore their real email and assign their new role/unit.");
        addBullet("The system will automatically switch you back to the active registry upon saving.");
        y += 5;

        addSectionTitle("3. Reports Oversight (Read-Only)");
        addParagraph("Admins can review the narrative officers submit but cannot edit it on their behalf.");
        addBullet("Level Observation: The final row of each level's report shows that level's monthly summary observation.");
        addBullet("Observations & Comments: Expand the panel below the report table to read subordinate observations and the comments attached to individual submissions.");
        addBullet("Exports: PDF and CSV exports include the observation row, the Comments column for event-level tables, and the appendix.");
        addBullet("Ownership: Only the officer currently posted at a unit can add, edit or remove that level's observation. If it is wrong, ask the officer to correct it, or fix their posting in User Management.");
        addBullet("Visibility: Officers only see their own unit and everything beneath it, matching the report scoping rules.");
        y += 5;

        addSectionTitle("Troubleshooting for Admins");
        addBullet("Fictitious Data? Use the Danger Zone 'Wipe Global Registry Data' action to remove system defaults.");
        addBullet("Empty Dashboard? Ensure you are viewing the current year.");
        addBullet("Level observations not saving? Confirm the latest database script (supabase/level_observations.sql) has been run in the Supabase SQL Editor.");
        addBullet("Officer cannot see 'Add Observation'? Only posting roles (NP, RVP, DC, ND, FR, CP) can record one, and only for their own assigned unit.");
        addBullet("Year-end wipe blocked or 'not enabled'? Run the latest database script (supabase/admin_wipe_scope.sql) in the Supabase SQL Editor. Regional and District Admins can only wipe their own jurisdiction; the global wipe is National Admin only.");
        addBullet("Re-added officer reported as 'already registered'? Archiving releases the old login email; if the message persists, the old auth account predates the fix — run the archived-email release script or use another address.");
        y += 5;

        addSectionTitle("4. Mobile Administration");
        addParagraph("The Admin Panel is optimized for mobile. Tabs and tables can be scrolled horizontally to access all management features and action buttons.");
        y += 5;

        doc.save('LOF_Admin_Manual.pdf');
        setIsExporting(false);

    } catch (e) {
        console.error("PDF Export failed", e);
        alert("Failed to export PDF.");
        setIsExporting(false);
    }
  };

  return (
    <div className="bg-white p-8 rounded-lg shadow-md max-w-4xl mx-auto">
      <div className="flex justify-between items-center mb-6 border-b pb-4">
        <h1 className="text-3xl font-bold text-gray-800">Admin Manual</h1>
        <button 
            type="button"
            onClick={handleExportPDF}
            disabled={isExporting}
            className="flex items-center px-4 py-2 bg-fgbmfi-red text-white rounded-md hover:bg-red-800 transition-colors shadow-sm cursor-pointer disabled:opacity-50"
        >
            <Icon name="book-open" className="w-5 h-5 mr-2" />
            {isExporting ? 'Generating PDF...' : 'Export to PDF'}
        </button>
      </div>
      
      <div id="manual-content" className="prose max-w-none text-gray-700">
        <h1 style={{color: '#003366', fontSize: '24px', fontWeight: 'bold', marginBottom: '16px'}}>FGBMFI Nigeria LOF Reporting App – Admin Manual</h1>

        <p style={{backgroundColor: '#FFF8E1', border: '1px solid #FFE0B2', borderRadius: '8px', padding: '12px', marginBottom: '8px'}}>
            <strong>Recent updates:</strong> officer search and designation filters, scoped registry visibility, safe login-email changes, clearer deactivate/archive flows, and read-only visibility of submission comments and monthly level observations.
        </p>
        
        <h2 style={{color: '#B71C1C', fontSize: '20px', marginTop: '24px', marginBottom: '12px', fontWeight: 'bold'}}>1. Administration</h2>
        <p>Navigate to the <strong>Admin</strong> tab.</p>

        <h3 style={{fontSize: '18px', fontWeight: 'bold', marginTop: '16px', marginBottom: '8px'}}>User Management</h3>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li><strong>Registry views:</strong> Switch between <strong>Active Officers</strong> and <strong>Archived</strong>. Archived officers cannot sign in; their reports are preserved.</li>
            <li><strong>Find an officer:</strong> Type a name in the search box (press <code>/</code> or <code>Ctrl/⌘+K</code> to focus it, <code>Esc</code> to clear) and/or filter by designation. The result count updates as you type.</li>
            <li><strong>Scoped visibility:</strong> National Admins see the whole registry; Regional and District Admins see only their own jurisdiction.</li>
            <li><strong>Add User:</strong> Click <strong>+ Add New Officer</strong>, fill in details, assign a Role, and link to an Organizational Unit.</li>
            <li><strong>Edit:</strong> Use the <strong>Edit</strong> action to change name, phone, role, unit, or login email.</li>
            <li><strong>Login Email:</strong> Changing an email asks you to confirm <strong>Change Login Email?</strong> The officer signs in with the new address from their next login; their account, reports and current session are unaffected. Make sure the officer knows the new address.</li>
            <li><strong>Reset Password:</strong> Click <strong>Reset</strong> next to a user to restore the default password (<code>123456</code>); ask the officer to change it after signing in.</li>
            <li><strong>Deactivate:</strong> Temporarily suspends an account. The officer is marked <strong>Inactive</strong>, cannot sign in, and is signed out at the next security check (within about five minutes). Use <strong>Reactivate</strong> to restore access.</li>
            <li><strong>Delete (Archive):</strong> Permanently removes an officer from active service, signs them out immediately, keeps their historical reports, and frees their email address for reuse.</li>
        </ul>

        <h3 style={{fontSize: '18px', fontWeight: 'bold', marginTop: '16px', marginBottom: '8px'}}>Organizational Setup</h3>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li>Manage the hierarchy of the fellowship.</li>
            <li><strong>Add/Edit Units:</strong> Create new Chapters, Areas, Zones, etc.</li>
            <li><strong>Linking:</strong> When creating a unit, ensure you link it to the correct <strong>Parent</strong> (e.g., Link an Area to a Zone).</li>
        </ul>

        <h3 style={{fontSize: '18px', fontWeight: 'bold', marginTop: '16px', marginBottom: '8px'}}>Maintenance & Archiving</h3>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li><strong>Scoped Maintenance Console:</strong> Allows for targeted deletion of reporting data for specific scopes (National, Region, District) and year ranges.</li>
            <li><strong>Archive Step:</strong> Select your target scope and year range, then click <strong>Archive Data</strong>. This is a safety confirmation, not a backup file — download any PDF/CSV exports you need first.</li>
            <li><strong>Wipe Step:</strong> Once archival is confirmed, the <strong>Wipe Original Data</strong> button will activate. Clicking this permanently removes the selected records from the cloud registry.</li>
            <li><strong>What is removed:</strong> Event reports, their comments, and the monthly level observations for the selected scope and years.</li>
            <li><strong>Atomic wipe:</strong> Reports and observations are removed together in one transaction, so the period is left clean rather than half-deleted.</li>
            <li><strong>Global System Wipe (Danger):</strong> Use this only for a full system reset. It wipes all event reports across the entire organization but preserves user accounts and organizational structure. <strong>This cannot be undone.</strong></li>
        </ul>

        <h2 style={{color: '#B71C1C', fontSize: '20px', marginTop: '24px', marginBottom: '12px', fontWeight: 'bold'}}>2. Career Path: Promotions & Archiving</h2>
        <p>The system supports the natural evolution of an officer's service within the Fellowship.</p>

        <h3 style={{fontSize: '18px', fontWeight: 'bold', marginTop: '16px', marginBottom: '8px'}}>Officer Promotions</h3>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li>When an officer is promoted (e.g., from Chapter President to Field Representative), their account remains the same.</li>
            <li><strong>Action:</strong> Edit the officer in User Management, change their "Designated Office" and "Assigned Organizational Unit," and save.</li>
            <li>The officer's dashboard and forms will update instantly without requiring a logout.</li>
        </ul>

        <h3 style={{fontSize: '18px', fontWeight: 'bold', marginTop: '16px', marginBottom: '8px'}}>Deactivating (Temporary)</h3>
        <p>Use <strong>Deactivate</strong> when an officer is temporarily unavailable but remains part of the team:</p>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li>Click <strong>Deactivate</strong> on the officer's row and confirm.</li>
            <li>They are marked <strong>Inactive</strong>, cannot sign in, and are signed out at the next security check (within about five minutes).</li>
            <li>Click <strong>Reactivate</strong> to restore access without changing their role, unit or reports.</li>
        </ul>

        <h3 style={{fontSize: '18px', fontWeight: 'bold', marginTop: '16px', marginBottom: '8px'}}>Archiving (Permanent)</h3>
        <p>Use <strong>Delete (Archive)</strong> to remove an officer from active service while preserving their historical reports:</p>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li>Click <strong>Delete</strong> on the officer's row and confirm <strong>Yes, Archive</strong>.</li>
            <li>Their profile is archived, access is revoked immediately, and their reports stay linked to them.</li>
            <li>Their real login email is released so it can be reused by a new account.</li>
        </ul>

        <h3 style={{fontSize: '18px', fontWeight: 'bold', marginTop: '16px', marginBottom: '8px'}}>Reactivation</h3>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li>If a former officer returns to service:</li>
            <li><strong>Action:</strong> Open the <strong>Archived</strong> tab in the Officer Registry, locate the officer, and click <strong>Reactivate</strong>.</li>
            <li>Restore their real email and assign their new role/unit. The system will automatically switch you back to the active registry upon saving.</li>
        </ul>

        <h2 style={{color: '#B71C1C', fontSize: '20px', marginTop: '24px', marginBottom: '12px', fontWeight: 'bold'}}>3. Reports Oversight (Read-Only)</h2>
        <p>Admins can review the narrative officers submit but cannot edit it on their behalf.</p>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li><strong>Level Observation:</strong> The final row of each level's report shows that level's monthly summary observation.</li>
            <li><strong>Observations &amp; Comments:</strong> Expand the panel below the report table to read subordinate observations and the comments attached to individual submissions.</li>
            <li><strong>Exports:</strong> PDF and CSV exports include the observation row, the Comments column for event-level tables, and the appendix.</li>
            <li><strong>Ownership:</strong> Only the officer currently posted at a unit can add, edit or remove that level's observation. If it is wrong, ask the officer to correct it, or fix their posting in User Management.</li>
            <li><strong>Visibility:</strong> Officers only see their own unit and everything beneath it, matching the report scoping rules.</li>
        </ul>

        <h2 style={{color: '#B71C1C', fontSize: '20px', marginTop: '24px', marginBottom: '12px', fontWeight: 'bold'}}>4. Mobile Administration</h2>
        <p>The Admin Panel is optimized for mobile management:</p>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li><strong>Horizontal Scrolling:</strong> The Admin Panel tabs (User Management, Org Setup, etc.) can be scrolled <strong>horizontally</strong> if they do not fit on your screen.</li>
            <li><strong>Table Scrolling:</strong> The Officer Registry and Organizational Registry tables support horizontal scrolling to ensure all details and action buttons (Edit/Delete) are accessible.</li>
            <li><strong>Responsive Grids:</strong> The Organizational Setup grid stacks vertically on smaller screens for easier navigation.</li>
        </ul>

        <h2 style={{color: '#B71C1C', fontSize: '20px', marginTop: '24px', marginBottom: '12px', fontWeight: 'bold'}}>Troubleshooting for Admins</h2>
        <ul style={{marginLeft: '20px', listStyleType: 'disc'}}>
            <li><strong>Fictitious Data?</strong> If you see sample data after a system reset, use the Danger Zone <strong>Wipe Global Registry Data</strong> action to remove the system defaults.</li>
            <li><strong>Removing Individual Records:</strong> To delete specific incorrect or zero-entry reports, use the <strong>My Submissions</strong> view in the Reports tab and click the <strong>red trash icon</strong> next to the record.</li>
            <li><strong>Empty Dashboard?</strong> Ensure you are viewing the current year, as the dashboard filters for the current year by default. Check "My Reports" for historical data.</li>
            <li><strong>Level observations not saving?</strong> Confirm the latest database script (<code>supabase/level_observations.sql</code>) has been run in the Supabase SQL Editor.</li>
            <li><strong>Officer cannot see "Add Observation"?</strong> Only posting roles (NP, RVP, DC, ND, FR, CP) can record one, and only for their own assigned unit.</li>
            <li><strong>Year-end wipe blocked or "not enabled"?</strong> Run the latest database script (<code>supabase/admin_wipe_scope.sql</code>) in the Supabase SQL Editor. Regional and District Admins can only wipe their own jurisdiction; the global wipe is National Admin only.</li>
            <li><strong>Re-added officer reported as "already registered"?</strong> Archiving releases the old login email; if the message persists, the old auth account predates the fix — run the archived-email release script or use another address.</li>
        </ul>
      </div>
    </div>
  );
};

export default AdminManualPage;
