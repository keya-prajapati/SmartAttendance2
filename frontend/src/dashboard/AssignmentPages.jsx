import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardList, Download, Eye, FileText, Plus, Save, Send, Trash2, Upload, X } from "lucide-react";
import { API, api, Panel, RefreshButton, useNotify } from "./DashboardShared";
import { Err, Sel, useApi } from "./SchoolPages";

const MAX_BYTES = 8 * 1024 * 1024;
const ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.zip";
const stamp = (s) => (s ? new Date(s).toLocaleString() : "—");
const localDate = (s) => { if (!s) return ""; const d = new Date(s); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const num = (v) => (v == null ? "—" : Number(v));

function readFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error("Choose a file first."));
    if (file.size > MAX_BYTES) return reject(new Error("File is too large (maximum 8 MB)."));
    const r = new FileReader();
    r.onload = () => resolve({ name: file.name, data: r.result });
    r.onerror = () => reject(new Error("Could not read the file."));
    r.readAsDataURL(file);
  });
}

/* Files are protected by the JWT, so they are fetched with the token and saved as a blob. */
async function downloadFile(path, fallbackName) {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } });
  if (!res.ok) { let m = "Could not download the file."; try { m = (await res.json()).message || m; } catch { /* not json */ } throw new Error(m); }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") || "";
  const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = m ? decodeURIComponent(m[1]) : fallbackName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const pillClass = (s) => (["Graded", "Published", "Submitted", "SUBMITTED", "COMPLETED"].includes(s) ? "present" : ["Late", "LATE_SUBMITTED", "OVERDUE"].includes(s) ? "absent" : "");

function FileLink({ path, name, notify }) {
  return <button type="button" className="dash-link-btn" onClick={() => downloadFile(path, name).catch((e) => notify(e.message, "error"))}><Download size={14} /> {name}</button>;
}

/* ================= TEACHER ================= */
function AssignmentEditor({ initial, assignments, onClose, onSaved }) {
  const [f, setF] = useState(() => ({
    title: initial?.Title || "", instructions: initial?.Instructions || "", classId: String(initial?.ClassID || ""), sectionId: String(initial?.SectionID || ""),
    subjectId: String(initial?.SubjectID || ""), publishAt: localDate(initial?.PublishAt), dueAt: localDate(initial?.DueAt), maxMarks: initial?.MaxMarks != null ? String(Number(initial.MaxMarks)) : "",
  }));
  const [file, setFile] = useState(null); const [removeOld, setRemoveOld] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const groups = useMemo(() => {
    const m = new Map();
    for (const a of assignments) {
      const k = String(a.ClassID); if (!m.has(k)) m.set(k, { name: a.ClassName, sections: new Map() });
      const c = m.get(k); if (!c.sections.has(String(a.SectionID))) c.sections.set(String(a.SectionID), { name: a.SectionName, subjects: [] });
      c.sections.get(String(a.SectionID)).subjects.push({ id: a.SubjectID, name: a.SubjectName });
    }
    return m;
  }, [assignments]);
  const classOpts = [...groups].map(([value, c]) => ({ value, label: c.name }));
  const sectionOpts = [...(groups.get(f.classId)?.sections || [])].map(([value, s]) => ({ value, label: s.name }));
  const subjectOpts = (groups.get(f.classId)?.sections.get(f.sectionId)?.subjects || []).map((s) => ({ value: s.id, label: s.name }));
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = async (publish) => {
    setBusy(true); setError("");
    try {
      if (f.publishAt && f.dueAt && new Date(f.dueAt) < new Date(f.publishAt)) throw new Error("Due date cannot be before the publish date.");
      const body = { ...f };
      if (file) body.attachment = await readFile(file); else if (removeOld) body.removeAttachment = true;
      let id = initial?.AssignmentID;
      if (initial) await api(`/assignments/teacher/${id}`, { method: "PUT", body }); else id = (await api("/assignments/teacher", { method: "POST", body })).assignmentId;
      if (publish) await api(`/assignments/teacher/${id}/publish`, { method: "POST" });
      await onSaved(publish ? "Assignment published." : "Draft saved.");
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return <div className="quiz-overlay" role="dialog" aria-modal="true" aria-label={initial ? "Edit draft assignment" : "Create assignment"}><div className="quiz-editor">
    <div className="quiz-editor-head"><div><h2>{initial ? "Edit draft" : "Create assignment"}</h2><p>Students see it from the publish date once it is published.</p></div><button className="dash-icon-btn" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
    <div className="quiz-editor-body"><div className="dash-form">
      <label className="dash-field"><span>Title</span><input maxLength="160" value={f.title} onChange={(e) => set("title", e.target.value)} /></label>
      <label className="dash-field"><span>Instructions (optional)</span><textarea rows="4" maxLength="4000" value={f.instructions} onChange={(e) => set("instructions", e.target.value)} /></label>
      <div className="dash-form-grid">
        <Sel label="Class" value={f.classId} onChange={(v) => setF((x) => ({ ...x, classId: v, sectionId: "", subjectId: "" }))} options={classOpts} all="Select class" required />
        <Sel label="Section" value={f.sectionId} onChange={(v) => setF((x) => ({ ...x, sectionId: v, subjectId: "" }))} options={sectionOpts} all="Select section" required />
        <Sel label="Subject" value={f.subjectId} onChange={(v) => set("subjectId", v)} options={subjectOpts} all="Select subject" required />
      </div>
      <div className="dash-form-grid">
        <label className="dash-field"><span>Publish date and time</span><input type="datetime-local" value={f.publishAt} onChange={(e) => set("publishAt", e.target.value)} required /></label>
        <label className="dash-field"><span>Due date and time</span><input type="datetime-local" value={f.dueAt} min={f.publishAt || undefined} onChange={(e) => set("dueAt", e.target.value)} required /></label>
        <label className="dash-field"><span>Maximum marks</span><input type="number" min="0.01" step="0.01" value={f.maxMarks} onChange={(e) => set("maxMarks", e.target.value)} /></label>
      </div>
      <label className="dash-field"><span>Attachment (optional, max 8 MB)</span>
        <input type="file" accept={ACCEPT} onChange={(e) => { setFile(e.target.files[0] || null); setRemoveOld(false); }} />
        {initial?.AttachmentName && !file && !removeOld && <small>Current: {initial.AttachmentName} · <button type="button" className="dash-link-btn" onClick={() => setRemoveOld(true)}>Remove</button></small>}
        {removeOld && <small>The current attachment will be removed on save.</small>}
      </label>
      {error && <Err msg={error} />}
      <div className="dash-form-actions"><button className="dash-ghost-btn" onClick={onClose}>Cancel</button>
        <button className="dash-ghost-btn" disabled={busy} onClick={() => save(false)}><Save size={16} />{busy ? "Saving…" : "Save draft"}</button>
        <button className="dash-primary-btn" disabled={busy} onClick={() => save(true)}><Send size={16} />{busy ? "Saving…" : "Publish"}</button></div>
    </div></div></div></div>;
}

function GradeRow({ a, row, onSaved, notify }) {
  const [marks, setMarks] = useState(row.MarksAwarded != null ? String(Number(row.MarksAwarded)) : "");
  const [feedback, setFeedback] = useState(row.Feedback || ""); const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api(`/assignments/teacher/${a.AssignmentID}/submissions/${row.SubmissionID}/grade`, { method: "PUT", body: { marks, feedback } }); notify("Marks and feedback saved."); await onSaved(); }
    catch (e) { notify(e.message, "error"); } finally { setBusy(false); }
  };
  const status = row.AssignmentStatus;
  return <tr>
    <td className="strong">{row.StudentName}</td><td>{row.RollNumber}</td>
    <td><span className={`dash-pill ${pillClass(status)}`}>{status}</span></td>
    <td>{row.SubmissionID ? <><FileLink path={`/assignments/teacher/${a.AssignmentID}/submissions/${row.SubmissionID}/file`} name={row.FileName} notify={notify} /><br /><small>{stamp(row.SubmittedAt)}{row.ResubmitCount ? ` · resubmitted ${row.ResubmitCount}×` : ""}</small></> : "—"}</td>
    <td>{row.SubmissionID ? <input type="number" min="0" max={Number(a.MaxMarks)} step="0.01" style={{ width: 86 }} value={marks} onChange={(e) => setMarks(e.target.value)} aria-label={`Marks for ${row.StudentName}`} /> : "—"} {row.SubmissionID && <small>/ {Number(a.MaxMarks)}</small>}</td>
    <td>{row.SubmissionID ? <input maxLength="2000" style={{ minWidth: 160 }} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Feedback" aria-label={`Feedback for ${row.StudentName}`} /> : "—"}</td>
    <td>{row.SubmissionID && <button className="dash-primary-btn" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>}</td>
  </tr>;
}

function SubmissionsModal({ assignment, onClose, notify }) {
  const [data, setData] = useState(null); const [error, setError] = useState("");
  const load = useCallback(async () => { try { setData(await api(`/assignments/teacher/${assignment.AssignmentID}/submissions`)); setError(""); } catch (e) { setError(e.message); } }, [assignment.AssignmentID]);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);
  return <div className="quiz-overlay"><div className="quiz-modal">
    <div className="quiz-editor-head"><div><h2>{assignment.Title}</h2><p>{assignment.ClassName} / {assignment.SectionName} · {assignment.SubjectName} · Due {stamp(assignment.DueAt)} · Max {Number(assignment.MaxMarks)}</p></div><button className="dash-icon-btn" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
    {error ? <div className="dash-empty">{error}</div> : !data ? <div className="dash-empty">Loading submissions…</div> : !data.rows.length ? <div className="dash-empty">No students in this class and section.</div> :
      <div className="dash-table-wrap"><table className="dash-table"><thead><tr><th>Student</th><th>Roll no.</th><th>Status</th><th>Submission</th><th>Marks</th><th>Feedback</th><th></th></tr></thead>
        <tbody>{data.rows.map((r) => <GradeRow key={`${r.StudentID}-${r.SubmissionID}-${r.GradedAt}`} a={data.assignment} row={r} onSaved={load} notify={notify} />)}</tbody></table></div>}
  </div></div>;
}

export function TeacherAssignmentsPage() {
  const notify = useNotify(); const list = useApi("/assignments/teacher"); const mine = useApi("/teacher/my-classes");
  const [editor, setEditor] = useState(null); const [viewing, setViewing] = useState(null);
  const act = async (fn, msg) => { try { await fn(); notify(msg); list.reload(); } catch (e) { notify(e.message, "error"); } };
  return <><Panel title="Assignments" sub="Create homework for your assigned classes and subjects" right={<div className="quiz-actions"><RefreshButton onClick={list.reload} busy={list.loading} /><button className="dash-primary-btn" onClick={() => setEditor({ new: true })}><Plus size={16} /> Create assignment</button></div>}>
    {list.loading ? <div className="dash-empty">Loading assignments…</div> : list.error ? <div className="dash-empty">{list.error}</div> : !list.data?.length ? <div className="dash-empty">No assignments yet. Create a draft to get started.</div> :
      <div className="dash-table-wrap"><table className="dash-table"><thead><tr><th>Assignment</th><th>Class / Section</th><th>Subject</th><th>Publish</th><th>Due</th><th>Marks</th><th>Submitted</th><th>Graded</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{list.data.map((a) => <tr key={a.AssignmentID}>
          <td className="strong">{a.Title}{a.AttachmentName && <><br /><small><FileText size={12} /> {a.AttachmentName}</small></>}</td><td>{a.ClassName} / {a.SectionName}</td><td>{a.SubjectName}</td>
          <td>{stamp(a.PublishAt)}</td><td>{stamp(a.DueAt)}</td><td>{Number(a.MaxMarks)}</td><td>{a.SubmissionCount} / {a.StudentCount}</td><td>{a.GradedCount}</td>
          <td><span className={`dash-pill ${pillClass(a.Status)}`}>{a.Status}</span></td>
          <td><div className="quiz-actions">
            {a.Status === "Draft" && <button className="dash-ghost-btn" onClick={async () => { try { setEditor(await api(`/assignments/teacher/${a.AssignmentID}`)); } catch (e) { notify(e.message, "error"); } }}>Edit</button>}
            {a.Status === "Draft" && <button className="dash-ghost-btn" onClick={() => act(() => api(`/assignments/teacher/${a.AssignmentID}/publish`, { method: "POST" }), "Assignment published.")}>Publish</button>}
            {a.Status === "Draft" && <button className="dash-ghost-btn" onClick={() => { if (window.confirm("Delete this draft assignment?")) act(() => api(`/assignments/teacher/${a.AssignmentID}`, { method: "DELETE" }), "Draft deleted."); }}><Trash2 size={15} /> Delete</button>}
            {a.Status === "Published" && <button className="dash-ghost-btn" onClick={() => setViewing(a)}><Eye size={15} /> Submissions</button>}
          </div></td></tr>)}</tbody></table></div>}
  </Panel>
  {editor && <AssignmentEditor initial={editor.new ? null : editor} assignments={mine.data || []} onClose={() => setEditor(null)} onSaved={async (m) => { setEditor(null); notify(m); await list.reload(); }} />}
  {viewing && <SubmissionsModal assignment={viewing} notify={notify} onClose={() => { setViewing(null); list.reload(); }} />}</>;
}

/* ================= STUDENT ================= */
function StudentCard({ a, notify, onChanged }) {
  const [file, setFile] = useState(null); const [busy, setBusy] = useState(false); const [key, setKey] = useState(0);
  const submitted = !!a.SubmissionID;
  const canSubmit = a.CanSubmit;
  const submit = async () => {
    setBusy(true);
    try { const r = await api(`/assignments/student/${a.AssignmentID}/submit`, { method: "POST", body: { file: await readFile(file) } }); notify(r.message); setFile(null); setKey((k) => k + 1); await onChanged(); }
    catch (e) { notify(e.message, "error"); await onChanged(); } finally { setBusy(false); }
  };
  return <article className="quiz-list-card"><div className="quiz-list-main"><div className="quiz-badge"><ClipboardList size={20} /></div><div>
    <h3>{a.Title}</h3><p>{a.SubjectName} · {a.ClassName} / {a.SectionName}</p>
    {a.Instructions && <p style={{ whiteSpace: "pre-wrap" }}>{a.Instructions}</p>}
    {a.AttachmentName && <p><FileLink path={`/assignments/student/${a.AssignmentID}/file`} name={a.AttachmentName} notify={notify} /></p>}
    <small>Due {stamp(a.DueAt)} · Max marks {Number(a.MaxMarks)}</small>
    {submitted && <p><small>Your file: <FileLink path={`/assignments/student/${a.AssignmentID}/submission/file`} name={a.SubmissionFileName} notify={notify} /> · submitted {stamp(a.SubmittedAt)}{a.IsLate ? " (late)" : ""}</small></p>}
    {a.GradedAt && <p><strong>Marks: {num(a.MarksAwarded)} / {Number(a.MaxMarks)}</strong>{a.Feedback && <><br />Feedback: {a.Feedback}</>}</p>}
    {canSubmit ? <div className="quiz-actions" style={{ marginTop: 8 }}><input key={key} type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files[0] || null)} aria-label="Choose file to submit" />
      <button className="dash-primary-btn" disabled={busy || !file} onClick={submit}><Upload size={16} /> {busy ? "Uploading…" : submitted ? "Resubmit" : a.Overdue ? "Submit late" : "Submit"}</button></div>
      : submitted ? <p><small>Resubmission closed — the due date has passed.</small></p> : null}
  </div></div><div className="quiz-card-side"><span className={`dash-pill ${pillClass(a.AssignmentStatus)}`}>{a.AssignmentStatus}</span></div></article>;
}

export function StudentAssignmentsPage() {
  const notify = useNotify(); const list = useApi("/assignments/student"); const rows = list.data || [];
  return <Panel title="Assignments" sub="Homework for your class and section" right={<RefreshButton onClick={list.reload} busy={list.loading} />}>
    {list.loading ? <div className="dash-empty">Loading assignments…</div> : list.error ? <div className="dash-empty">{list.error}</div> : !rows.length ? <div className="dash-empty">There are no assignments for your class and section.</div> :
      <div className="quiz-card-list">{rows.map((a) => <StudentCard key={a.AssignmentID} a={a} notify={notify} onChanged={list.reload} />)}</div>}
  </Panel>;
}

/* ================= ADMIN ================= */
export function AdminAssignmentOverview() {
  const classes = useApi("/classes"), sections = useApi("/sections"), subjects = useApi("/subjects");
  const [filters, setFilters] = useState({ classId: "", sectionId: "", subjectId: "" });
  const list = useApi("/assignments/admin", filters, [filters.classId, filters.sectionId, filters.subjectId]);
  const sectionOpts = (sections.data || []).filter((s) => !filters.classId || String(s.ClassID) === filters.classId).map((s) => ({ value: s.SectionID, label: s.SectionName }));
  const rows = list.data || [];
  return <Panel title="Assignment overview" sub="Homework across the school" right={<RefreshButton onClick={list.reload} busy={list.loading} />}>
    <div className="dash-filters">
      <Sel label="Class" value={filters.classId} onChange={(v) => setFilters((x) => ({ ...x, classId: v, sectionId: "" }))} options={(classes.data || []).map((c) => ({ value: c.ClassID, label: c.ClassName }))} />
      <Sel label="Section" value={filters.sectionId} onChange={(v) => setFilters((x) => ({ ...x, sectionId: v }))} options={sectionOpts} />
      <Sel label="Subject" value={filters.subjectId} onChange={(v) => setFilters((x) => ({ ...x, subjectId: v }))} options={(subjects.data || []).map((s) => ({ value: s.SubjectID, label: s.SubjectName }))} />
    </div>
    {list.loading ? <div className="dash-empty">Loading assignments…</div> : list.error ? <div className="dash-empty">{list.error}</div> : !rows.length ? <div className="dash-empty">No assignments match these filters.</div> :
      <div className="dash-table-wrap"><table className="dash-table"><thead><tr><th>Assignment</th><th>Class / Section</th><th>Subject</th><th>Teacher ID</th><th>Publish</th><th>Due</th><th>Max</th><th>Status</th><th>Submitted</th><th>Late</th><th>Graded</th></tr></thead>
        <tbody>{rows.map((a) => <tr key={a.AssignmentID}><td className="strong">{a.Title}</td><td>{a.ClassName} / {a.SectionName}</td><td>{a.SubjectName}</td><td>{a.CreatedByUserID}</td>
          <td>{stamp(a.PublishAt)}</td><td>{stamp(a.DueAt)}</td><td>{Number(a.MaxMarks)}</td><td><span className={`dash-pill ${pillClass(a.Status)}`}>{a.Status}</span></td>
          <td>{a.SubmissionCount} / {a.StudentCount}</td><td>{a.LateCount}</td><td>{a.GradedCount} / {a.SubmissionCount}</td></tr>)}</tbody></table></div>}
  </Panel>;
}
