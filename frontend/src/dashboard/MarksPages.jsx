import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Save, Send, Upload, Download, CheckCircle2, Undo2, Megaphone } from "lucide-react";
import { api, downloadCSV, fmtDate, Panel, Modal, RefreshButton, useNotify } from "./DashboardShared";
import { useApi, Sel, Err } from "./SchoolPages";

/* Marks Entry (Teacher), Marks Review (Admin), My Marks (Student). All data comes from the API (SQL Server). */

const STATUS_TONE = { "Not started": "none", Draft: "none", Submitted: "none", Returned: "absent", Verified: "present", Published: "present" };
const StatusPill = ({ status }) => <span className={`dash-pill ${STATUS_TONE[status] || "none"}`}>{status}</span>;
const EDITABLE = ["Not started", "Draft", "Returned"];
const when = (v) => (v ? `${fmtDate(String(v).slice(0, 10))} ${String(v).slice(11, 16)}` : "—");
const examLine = (h) => `${h.ExamType} · ${h.AcademicYear} · ${h.ClassName} - ${h.SectionName}`;

function MarksFacts({ head }) {
  return (
    <dl className="dash-kv">
      {[["Exam", head.ExamName], ["Subject", head.SubjectName], ["Class", `${head.ClassName} - ${head.SectionName}`],
        ["Max marks", head.MaxMarks], ["Passing marks", head.PassingMarks], ["Students", head.StudentCount]].map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd><strong>{v}</strong></dd></div>
      ))}
    </dl>
  );
}

/* quick CSV parser (quoted cells supported) */
function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ""));
}

/* ======================= TEACHER ======================= */
function TeacherSheet({ examSubjectId, onBack }) {
  const notify = useNotify();
  const sheet = useApi(`/marks/teacher/sheets/${examSubjectId}`);
  const head = sheet.data;
  const [draft, setDraft] = useState({}); // studentId -> { marks: "", absent: bool }
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [importInfo, setImportInfo] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!head) return;
    setDraft(Object.fromEntries(head.students.map((s) => [s.StudentID, { marks: s.MarksObtained == null ? "" : String(s.MarksObtained), absent: s.IsAbsent }])));
    setDirty(false);
  }, [head]);

  const editable = head ? EDITABLE.includes(head.Status) : false;
  const errorFor = (s) => {
    const d = draft[s.StudentID]; if (!d || d.absent || d.marks === "") return "";
    const n = Number(d.marks);
    if (!Number.isFinite(n)) return "Enter a number";
    if (n < 0 || n > head.MaxMarks) return `0 to ${head.MaxMarks} only`;
    if (Math.round(n * 100) / 100 !== n) return "Max 2 decimals";
    return "";
  };
  const invalidCount = head ? head.students.filter((s) => errorFor(s)).length : 0;
  const filled = head ? head.students.filter((s) => { const d = draft[s.StudentID]; return d && (d.absent || d.marks !== ""); }).length : 0;

  const setRow = (id, patch) => { setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } })); setDirty(true); };

  const save = async () => {
    const entries = head.students.map((s) => ({ studentId: s.StudentID, isAbsent: draft[s.StudentID].absent, marks: draft[s.StudentID].absent ? null : draft[s.StudentID].marks }));
    const r = await api(`/marks/teacher/sheets/${examSubjectId}`, { method: "PUT", body: { entries } });
    notify(r.message);
  };
  const doSave = async () => { setBusy("save"); try { await save(); await sheet.reload(); } catch (e) { notify(e.message, "error"); } setBusy(""); };
  const doSubmit = async () => {
    if (!window.confirm("Submit these marks for verification? You cannot edit them afterwards unless the admin sends them back.")) return;
    setBusy("submit");
    try {
      if (dirty) await save();
      notify((await api(`/marks/teacher/sheets/${examSubjectId}/submit`, { method: "POST", body: {} })).message);
      await sheet.reload();
    } catch (e) { notify(e.message, "error"); await sheet.reload(); }
    setBusy("");
  };

  const template = () => downloadCSV(`marks-${head.ExamName}-${head.SubjectName}.csv`.replace(/\s+/g, "_"),
    ["RollNumber", "Name", "Marks"], head.students.map((s) => [s.RollNumber, s.Name, s.IsAbsent ? "AB" : s.MarksObtained ?? ""]));

  const importCSV = async (file) => {
    if (!file) return;
    try {
      const rows = parseCSV(await file.text());
      if (!rows.length) throw new Error("The file is empty.");
      const header = rows[0].map((c) => c.toLowerCase().replace(/[^a-z]/g, ""));
      const rollIdx = header.findIndex((h) => h.startsWith("roll"));
      const markIdx = header.findIndex((h) => h.startsWith("mark"));
      if (rollIdx < 0 || markIdx < 0) throw new Error("CSV needs a RollNumber column and a Marks column. Use 'Download sheet' as the template.");
      const byRoll = new Map(head.students.map((s) => [String(s.RollNumber).trim().toLowerCase(), s.StudentID]));
      const next = { ...draft }; const unknown = []; const bad = []; let applied = 0;
      const seen = new Set();
      for (const r of rows.slice(1)) {
        const roll = (r[rollIdx] || "").toLowerCase(); const raw = (r[markIdx] ?? "").trim();
        if (!roll) continue;
        const id = byRoll.get(roll);
        if (!id) { unknown.push(r[rollIdx]); continue; }
        if (seen.has(id)) { bad.push(`${r[rollIdx]} (duplicate row)`); continue; }
        seen.add(id);
        if (raw === "") continue;
        if (/^(ab|absent|a)$/i.test(raw)) { next[id] = { marks: "", absent: true }; applied++; continue; }
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > head.MaxMarks || Math.round(n * 100) / 100 !== n) { bad.push(`${r[rollIdx]} (${raw})`); continue; }
        next[id] = { marks: String(n), absent: false }; applied++;
      }
      setDraft(next); setDirty(true); setImportInfo({ applied, unknown, bad });
    } catch (e) { notify(e.message, "error"); }
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <>
      <div className="dash-filters"><button className="dash-ghost-btn" onClick={onBack}><ArrowLeft size={14} /> All subjects</button><RefreshButton onClick={sheet.reload} busy={sheet.loading} /></div>
      {sheet.error ? <Err msg={sheet.error} /> : !head ? <div className="dash-empty">Loading students…</div> : (
        <>
          <Panel title="Enter Marks" sub={examLine(head)} right={<StatusPill status={head.Status} />}><MarksFacts head={head} /></Panel>
          {head.Status === "Returned" && <div className="dash-form-error" role="alert"><strong>Sent back by admin:</strong> {head.ReturnReason}</div>}
          {!editable && <div className="dash-empty">These marks are <strong>{head.Status.toLowerCase()}</strong> and locked{head.Status === "Submitted" ? " - waiting for admin verification" : ""}. Only the admin can send them back for editing.</div>}
          <Panel title="Students" sub={`${filled} of ${head.students.length} entered · Max ${head.MaxMarks} · Passing ${head.PassingMarks}`}
            right={editable && (
              <div className="dash-head-actions">
                <button className="dash-ghost-btn sm" onClick={template}><Download size={13} /> Download sheet</button>
                <button className="dash-ghost-btn sm" onClick={() => fileRef.current?.click()}><Upload size={13} /> Import CSV</button>
                <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => importCSV(e.target.files?.[0])} />
              </div>)}>
            {importInfo && (
              <div className="dash-muted" style={{ padding: "10px 20px" }}>
                CSV applied to {importInfo.applied} student{importInfo.applied === 1 ? "" : "s"} - review, then Save draft.
                {importInfo.unknown.length > 0 && <> Not in this class: {importInfo.unknown.join(", ")}.</>}
                {importInfo.bad.length > 0 && <> Skipped invalid: {importInfo.bad.join(", ")}.</>}
              </div>)}
            {!head.students.length ? <div className="dash-empty">No active students in {head.ClassName} - {head.SectionName}.</div> : (
              <div className="dash-table-wrap"><table className="dash-table">
                <thead><tr><th>Roll</th><th>Student</th><th>Marks (0 - {head.MaxMarks})</th><th>Absent</th><th>Status</th></tr></thead>
                <tbody>{head.students.map((s) => {
                  const d = draft[s.StudentID] || { marks: "", absent: false };
                  const err = errorFor(s);
                  const n = Number(d.marks);
                  const state = d.absent ? <span className="dash-pill absent">Absent</span> : d.marks === "" ? <span className="dash-pill none">Not entered</span>
                    : err ? <span className="dash-pill absent">{err}</span> : n >= head.PassingMarks ? <span className="dash-pill present">Pass</span> : <span className="dash-pill absent">Below passing</span>;
                  return (
                    <tr key={s.StudentID}>
                      <td>{s.RollNumber}</td><td className="strong">{s.Name}</td>
                      <td><input className="dash-marks-input" type="number" inputMode="decimal" min="0" max={head.MaxMarks} step="0.01" value={d.absent ? "" : d.marks}
                        disabled={!editable || d.absent} aria-label={`Marks for ${s.Name}`} aria-invalid={!!err} onChange={(e) => setRow(s.StudentID, { marks: e.target.value })} /></td>
                      <td><input type="checkbox" checked={d.absent} disabled={!editable} aria-label={`${s.Name} absent`} onChange={(e) => setRow(s.StudentID, { absent: e.target.checked, marks: e.target.checked ? "" : d.marks })} /></td>
                      <td>{state}</td>
                    </tr>);
                })}</tbody>
              </table></div>)}
            {editable && head.students.length > 0 && (
              <div className="dash-form-actions" style={{ padding: "14px 20px" }}>
                {invalidCount > 0 && <span className="dash-muted">Fix {invalidCount} invalid entr{invalidCount === 1 ? "y" : "ies"} first.</span>}
                <button className="dash-ghost-btn" disabled={!!busy || !dirty || invalidCount > 0} onClick={doSave}><Save size={14} /> {busy === "save" ? "Saving…" : "Save draft"}</button>
                <button className="dash-primary-btn" disabled={!!busy || invalidCount > 0 || filled < head.students.length} title={filled < head.students.length ? "Enter marks or Absent for every student" : ""} onClick={doSubmit}><Send size={14} /> {busy === "submit" ? "Submitting…" : "Submit for verification"}</button>
              </div>)}
          </Panel>
        </>)}
    </>
  );
}

export function TeacherMarksPage() {
  const list = useApi("/marks/teacher/sheets");
  const [openId, setOpenId] = useState(null);
  const rows = Array.isArray(list.data) ? list.data : [];
  if (openId) return <TeacherSheet examSubjectId={openId} onBack={() => { setOpenId(null); list.reload(); }} />;
  return (
    <Panel title="Marks Entry" sub={list.loading ? "Loading…" : `${rows.length} exam subject${rows.length === 1 ? "" : "s"} for your classes`} right={<RefreshButton onClick={list.reload} busy={list.loading} />}>
      {list.error ? <div className="dash-empty">{list.error}</div> : list.loading ? <div className="dash-empty">Loading…</div> : !rows.length ? (
        <div className="dash-empty">No exams are set up for your assigned classes and subjects yet.</div>
      ) : (
        <div className="dash-table-wrap"><table className="dash-table">
          <thead><tr><th>Exam</th><th>Class</th><th>Subject</th><th className="num">Max</th><th className="num">Passing</th><th className="num">Entered</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.ExamSubjectID}>
              <td className="strong">{r.ExamName}<div className="dash-muted">{r.ExamType} · {r.AcademicYear}</div></td>
              <td>{r.ClassName} - {r.SectionName}</td><td>{r.SubjectName}</td><td className="num">{r.MaxMarks}</td><td className="num">{r.PassingMarks}</td>
              <td className="num">{r.EnteredCount}/{r.StudentCount}</td><td><StatusPill status={r.Status} /></td>
              <td><button className="dash-primary-btn sm" onClick={() => setOpenId(r.ExamSubjectID)}>{EDITABLE.includes(r.Status) ? "Enter marks" : "View"}</button></td>
            </tr>))}</tbody>
        </table></div>)}
    </Panel>
  );
}

/* ======================= ADMIN ======================= */
function ReasonModal({ onClose, onSubmit }) {
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const go = async () => { setBusy(true); setError(""); try { await onSubmit(reason); } catch (e) { setError(e.message); setBusy(false); } };
  return (
    <Modal title="Send marks back to teacher" onClose={onClose}>
      <div className="dash-form">
        <label className="dash-field"><span>Reason (shown to the teacher)</span><textarea rows={4} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} style={{ width: "100%", padding: 10, border: "1px solid var(--d-line)", borderRadius: 6, background: "var(--d-bg)", color: "var(--d-ink)", font: "inherit" }} /></label>
        {error && <Err msg={error} />}
        <div className="dash-form-actions"><button className="dash-ghost-btn" onClick={onClose}>Cancel</button><button className="dash-primary-btn" disabled={busy || reason.trim().length < 3} onClick={go}>{busy ? "Sending…" : "Send back"}</button></div>
      </div>
    </Modal>
  );
}

function AdminSheet({ examSubjectId, onBack }) {
  const notify = useNotify();
  const sheet = useApi(`/marks/admin/sheets/${examSubjectId}`);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const head = sheet.data;
  const stats = useMemo(() => {
    if (!head) return null;
    const present = head.students.filter((s) => s.HasEntry && !s.IsAbsent);
    return { absent: head.students.filter((s) => s.IsAbsent).length, passed: present.filter((s) => s.MarksObtained >= head.PassingMarks).length, failed: present.filter((s) => s.MarksObtained < head.PassingMarks).length, missing: head.students.filter((s) => !s.HasEntry).length };
  }, [head]);
  const act = async (path, body, confirmMsg) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setBusy(true);
    try { notify((await api(`/marks/admin/sheets/${examSubjectId}/${path}`, { method: "POST", body: body || {} })).message); await sheet.reload(); }
    catch (e) { notify(e.message, "error"); await sheet.reload(); }
    setBusy(false);
  };
  return (
    <>
      <div className="dash-filters"><button className="dash-ghost-btn" onClick={onBack}><ArrowLeft size={14} /> All marks</button><RefreshButton onClick={sheet.reload} busy={sheet.loading} /></div>
      {sheet.error ? <Err msg={sheet.error} /> : !head ? <div className="dash-empty">Loading…</div> : (
        <>
          <Panel title="Marks Review" sub={examLine(head)} right={<StatusPill status={head.Status} />}>
            <MarksFacts head={head} />
            <dl className="dash-kv">
              <div><dt>Submitted</dt><dd>{head.SubmittedByName ? `${head.SubmittedByName} · ` : ""}{when(head.SubmittedAt)}</dd></div>
              <div><dt>Verified</dt><dd>{when(head.VerifiedAt)}</dd></div>
              <div><dt>Published</dt><dd>{when(head.PublishedAt)}</dd></div>
              {head.ReturnReason && head.Status === "Returned" && <div><dt>Sent back</dt><dd>{head.ReturnReason}</dd></div>}
            </dl>
            <div className="dash-form-actions" style={{ padding: "14px 20px" }}>
              {["Submitted", "Verified"].includes(head.Status) && <button className="dash-ghost-btn danger" disabled={busy} onClick={() => setReasonOpen(true)}><Undo2 size={14} /> Reject / Send back</button>}
              {head.Status === "Submitted" && <button className="dash-primary-btn" disabled={busy} onClick={() => act("verify")}><CheckCircle2 size={14} /> Verify</button>}
              {head.Status === "Verified" && <button className="dash-primary-btn" disabled={busy} onClick={() => act("publish", null, "Publish these marks? Students will be able to see them.")}><Megaphone size={14} /> Publish to students</button>}
              {["Not started", "Draft", "Returned"].includes(head.Status) && <span className="dash-muted">Waiting for the teacher to {head.Status === "Returned" ? "correct and resubmit" : "submit"} the marks.</span>}
              {head.Status === "Published" && <span className="dash-muted">Published - visible to students.</span>}
            </div>
          </Panel>
          <Panel title="Marks" sub={stats ? `${head.students.length} students · ${stats.passed} pass · ${stats.failed} below passing · ${stats.absent} absent${stats.missing ? ` · ${stats.missing} not entered` : ""}` : ""}>
            {!head.students.length ? <div className="dash-empty">No active students in this class and section.</div> : (
              <div className="dash-table-wrap"><table className="dash-table">
                <thead><tr><th>Roll</th><th>Student</th><th className="num">Marks / {head.MaxMarks}</th><th>Result</th></tr></thead>
                <tbody>{head.students.map((s) => (
                  <tr key={s.StudentID}><td>{s.RollNumber}</td><td className="strong">{s.Name}</td>
                    <td className="num">{s.IsAbsent ? "AB" : s.HasEntry ? s.MarksObtained : "—"}</td>
                    <td>{s.IsAbsent ? <span className="dash-pill absent">Absent</span> : !s.HasEntry ? <span className="dash-pill none">Not entered</span> : s.MarksObtained >= head.PassingMarks ? <span className="dash-pill present">Pass</span> : <span className="dash-pill absent">Below passing</span>}</td></tr>))}</tbody>
              </table></div>)}
          </Panel>
          {reasonOpen && <ReasonModal onClose={() => setReasonOpen(false)} onSubmit={async (reason) => { notify((await api(`/marks/admin/sheets/${examSubjectId}/return`, { method: "POST", body: { reason } })).message); setReasonOpen(false); await sheet.reload(); }} />}
        </>)}
    </>
  );
}

export function AdminMarksPage() {
  const classes = useApi("/classes"); const sections = useApi("/sections");
  const [status, setStatus] = useState("Submitted"); const [classId, setClassId] = useState(""); const [sectionId, setSectionId] = useState("");
  const list = useApi("/marks/admin/sheets", { status, classId, sectionId });
  const [openId, setOpenId] = useState(null);
  const rows = Array.isArray(list.data) ? list.data : [];
  const sectionOpts = (sections.data || []).filter((s) => String(s.ClassID) === String(classId)).map((s) => ({ value: s.SectionID, label: s.SectionName }));
  if (openId) return <AdminSheet examSubjectId={openId} onBack={() => { setOpenId(null); list.reload(); }} />;
  return (
    <Panel title="Marks Review" sub={list.loading ? "Loading…" : `${rows.length} exam subject${rows.length === 1 ? "" : "s"}`} right={<RefreshButton onClick={list.reload} busy={list.loading} />}>
      <div className="dash-filters">
        <Sel label="Status" value={status} onChange={setStatus} all="All statuses" options={["Submitted", "Verified", "Published", "Returned", "Draft", "Not started"].map((s) => ({ value: s, label: s }))} />
        <Sel label="Class" value={classId} onChange={(v) => { setClassId(v); setSectionId(""); }} all="All classes" options={(classes.data || []).map((c) => ({ value: c.ClassID, label: c.ClassName }))} />
        <Sel label="Section" value={sectionId} onChange={setSectionId} all="All sections" options={sectionOpts} />
      </div>
      {list.error ? <Err msg={list.error} /> : list.loading ? <div className="dash-empty">Loading…</div> : !rows.length ? <div className="dash-empty">{status ? `No marks with status "${status}".` : "No exam subjects found."}</div> : (
        <div className="dash-table-wrap"><table className="dash-table">
          <thead><tr><th>Exam</th><th>Class</th><th>Subject</th><th className="num">Entered</th><th>Status</th><th>Submitted</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.ExamSubjectID}><td className="strong">{r.ExamName}<div className="dash-muted">{r.AcademicYear}</div></td><td>{r.ClassName} - {r.SectionName}</td><td>{r.SubjectName}</td>
              <td className="num">{r.EnteredCount}/{r.StudentCount}</td><td><StatusPill status={r.Status} /></td><td>{when(r.SubmittedAt)}</td>
              <td><button className="dash-primary-btn sm" onClick={() => setOpenId(r.ExamSubjectID)}>Open</button></td></tr>))}</tbody>
        </table></div>)}
    </Panel>
  );
}

/* ======================= STUDENT ======================= */
export function StudentMarksPage() {
  const list = useApi("/marks/student/me");
  const rows = Array.isArray(list.data) ? list.data : [];
  return (
    <>
      <Panel title="My Marks" sub={list.loading ? "Loading…" : "Published exam marks"} right={<RefreshButton onClick={list.reload} busy={list.loading} />}>
        {list.error ? <div className="dash-empty">{list.error}</div> : list.loading ? <div className="dash-empty">Loading your marks…</div> : !rows.length && <div className="dash-empty">No marks have been published for you yet.</div>}
      </Panel>
      {rows.map((e) => (
        <Panel key={e.ExamID} title={e.ExamName} sub={`${e.ExamType} · ${e.AcademicYear}`}>
          <div className="dash-table-wrap"><table className="dash-table">
            <thead><tr><th>Subject</th><th className="num">Marks</th><th className="num">Max</th><th className="num">Passing</th><th>Result</th></tr></thead>
            <tbody>{e.subjects.map((s) => (
              <tr key={s.SubjectName}><td className="strong">{s.SubjectName}</td><td className="num">{s.IsAbsent ? "AB" : s.MarksObtained}</td><td className="num">{s.MaxMarks}</td><td className="num">{s.PassingMarks}</td>
                <td><span className={`dash-pill ${s.Result === "Pass" ? "present" : "absent"}`}>{s.Result}</span></td></tr>))}</tbody>
          </table></div>
        </Panel>))}
    </>
  );
}
