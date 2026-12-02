import { useState } from "react";
import { Plus, Pencil, Trash2, ArrowLeft, ClipboardList } from "lucide-react";
import { api, fmtDate, Panel, Tabs, Modal, RefreshButton, useNotify } from "./DashboardShared";
import { useApi, Sel, Err, lectureTime } from "./SchoolPages";

/* Exam Management + Exam Timetable. All data comes from the Node/Express API (SQL Server). No mock data. */

const EXAM_TYPES = ["Unit Test", "Mid Term", "Final", "Practical", "Other"];
const dayName = (key) => new Date(`${key}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long" });
const dateRange = (e) => `${fmtDate(e.StartDate)} – ${fmtDate(e.EndDate)}`;
const classSection = (e) => `${e.ClassName} - ${e.SectionName}`;

function yearOptions(extra) {
  const now = new Date();
  const start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1; // academic year starts in April
  const list = [start - 1, start, start + 1].map((y) => `${y}-${y + 1}`);
  if (extra && !list.includes(extra)) list.push(extra);
  return list.sort();
}
const currentYear = () => {
  const now = new Date();
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-${y + 1}`;
};

/* ---------------- Admin: create / edit exam ---------------- */
function ExamFormModal({ exam, classes, sections, onClose, onSaved }) {
  const [f, setF] = useState({
    academicYear: exam?.AcademicYear || currentYear(), examName: exam?.ExamName || "", examType: exam?.ExamType || "",
    classId: exam?.ClassID ?? "", sectionId: exam?.SectionID ?? "", startDate: exam?.StartDate || "", endDate: exam?.EndDate || "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (v) => setF((c) => ({ ...c, [k]: v }));
  const sectionOpts = sections.filter((s) => String(s.ClassID) === String(f.classId)).map((s) => ({ value: s.SectionID, label: s.SectionName }));
  const ready = f.examName.trim() && f.examType && f.classId && f.sectionId && f.startDate && f.endDate;
  const save = async () => {
    setBusy(true); setError("");
    try {
      const r = exam ? await api(`/exams/admin/${exam.ExamID}`, { method: "PUT", body: f }) : await api("/exams/admin", { method: "POST", body: f });
      await onSaved(r.message);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return (
    <Modal title={exam ? "Edit Exam" : "Create Exam"} onClose={onClose}>
      <div className="dash-form">
        <div className="dash-form-grid">
          <Sel label="Academic year" value={f.academicYear} onChange={set("academicYear")} all="Select year" options={yearOptions(f.academicYear).map((y) => ({ value: y, label: y }))} />
          <Sel label="Exam type" value={f.examType} onChange={set("examType")} all="Select type" options={EXAM_TYPES.map((t) => ({ value: t, label: t }))} />
        </div>
        <label className="dash-field"><span>Exam name</span><input type="text" maxLength={100} value={f.examName} placeholder="e.g. Mid Term Examination" onChange={(e) => set("examName")(e.target.value)} /></label>
        <div className="dash-form-grid">
          <Sel label="Class" value={f.classId} onChange={(v) => setF((c) => ({ ...c, classId: v, sectionId: "" }))} all="Select class" options={classes.map((c) => ({ value: c.ClassID, label: c.ClassName }))} />
          <Sel label="Section" value={f.sectionId} onChange={set("sectionId")} all="Select section" options={sectionOpts} />
          <label className="dash-field"><span>Start date</span><input type="date" value={f.startDate} onChange={(e) => set("startDate")(e.target.value)} /></label>
          <label className="dash-field"><span>End date</span><input type="date" min={f.startDate || undefined} value={f.endDate} onChange={(e) => set("endDate")(e.target.value)} /></label>
        </div>
        {error && <Err msg={error} />}
        <div className="dash-form-actions">
          <button className="dash-ghost-btn" onClick={onClose}>Cancel</button>
          <button className="dash-primary-btn" disabled={busy || !ready} onClick={save}>{busy ? "Saving…" : exam ? "Save changes" : "Create exam"}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Admin: subjects tab ---------------- */
function MarksModal({ title, subjectName, initial, onClose, onSubmit }) {
  const [max, setMax] = useState(initial ? String(initial.MaxMarks) : "");
  const [pass, setPass] = useState(initial ? String(initial.PassingMarks) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try { await onSubmit({ maxMarks: max, passingMarks: pass }); } catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <div className="dash-form">
        <div className="dash-muted">{subjectName}</div>
        <div className="dash-form-grid">
          <label className="dash-field"><span>Max marks</span><input type="number" min="0" step="0.01" value={max} onChange={(e) => setMax(e.target.value)} /></label>
          <label className="dash-field"><span>Passing marks</span><input type="number" min="0" step="0.01" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
        </div>
        {error && <Err msg={error} />}
        <div className="dash-form-actions">
          <button className="dash-ghost-btn" onClick={onClose}>Cancel</button>
          <button className="dash-primary-btn" disabled={busy || max === "" || pass === ""} onClick={go}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </Modal>
  );
}

function SubjectsTab({ exam, reload }) {
  const notify = useNotify();
  // subjects load automatically from the exam's Class + Section (TeacherAssignments)
  const avail = useApi("/exams/admin/available-subjects", { classId: exam.ClassID, sectionId: exam.SectionID });
  const [modal, setModal] = useState(null); // {mode:"add", subject} | {mode:"edit", row}
  const used = new Set(exam.subjects.map((s) => Number(s.SubjectID)));
  const remaining = (avail.data || []).filter((s) => !used.has(Number(s.SubjectID)));

  const remove = async (row) => {
    if (!window.confirm(`Remove ${row.SubjectName} from this exam?`)) return;
    try { notify((await api(`/exams/admin/${exam.ExamID}/subjects/${row.ExamSubjectID}`, { method: "DELETE" })).message); await reload(); }
    catch (e) { notify(e.message, "error"); }
  };
  const submit = async (body) => {
    const r = modal.mode === "add"
      ? await api(`/exams/admin/${exam.ExamID}/subjects`, { method: "POST", body: { ...body, subjectId: modal.subject.SubjectID } })
      : await api(`/exams/admin/${exam.ExamID}/subjects/${modal.row.ExamSubjectID}`, { method: "PUT", body });
    notify(r.message); setModal(null); await reload();
  };

  return (
    <>
      <Panel title="Exam Subjects" sub="Subjects of this class and section with max and passing marks">
        {!exam.subjects.length ? <div className="dash-empty">No subjects configured yet.</div> : (
          <div className="dash-table-wrap"><table className="dash-table">
            <thead><tr><th>Subject</th><th className="num">Max marks</th><th className="num">Passing marks</th><th /></tr></thead>
            <tbody>{exam.subjects.map((s) => (
              <tr key={s.ExamSubjectID}>
                <td className="strong">{s.SubjectName}</td><td className="num">{s.MaxMarks}</td><td className="num">{s.PassingMarks}</td>
                <td><div className="dash-head-actions">
                  <button className="dash-ghost-btn sm" onClick={() => setModal({ mode: "edit", row: s })}><Pencil size={13} /> Edit</button>
                  <button className="dash-ghost-btn sm danger" onClick={() => remove(s)}><Trash2 size={13} /> Remove</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
      <Panel title="Add Subject" sub={`Subjects assigned to ${classSection(exam)}`} right={<RefreshButton onClick={avail.reload} busy={avail.loading} />}>
        {avail.error ? <Err msg={avail.error} /> : avail.loading ? <div className="dash-empty">Loading subjects…</div> : !(avail.data || []).length ? (
          <div className="dash-empty">No subjects are assigned to this class and section yet. Add them in Teacher Assignments first.</div>
        ) : !remaining.length ? <div className="dash-empty">All subjects of this class and section are already added.</div> : (
          <div className="dash-filters">
            {remaining.map((s) => <button key={s.SubjectID} className="dash-ghost-btn sm" onClick={() => setModal({ mode: "add", subject: s })}><Plus size={13} /> {s.SubjectName}</button>)}
          </div>
        )}
      </Panel>
      {modal && <MarksModal title={modal.mode === "add" ? "Add subject to exam" : "Edit marks"} subjectName={modal.mode === "add" ? modal.subject.SubjectName : modal.row.SubjectName}
        initial={modal.mode === "edit" ? modal.row : null} onClose={() => setModal(null)} onSubmit={submit} />}
    </>
  );
}

/* ---------------- Admin: timetable tab ---------------- */
function SlotModal({ exam, slot, onClose, onSaved }) {
  const taken = new Set(exam.timetable.filter((t) => t.ExamTimetableID !== slot?.ExamTimetableID).map((t) => Number(t.ExamSubjectID)));
  const options = exam.subjects.filter((s) => !taken.has(Number(s.ExamSubjectID)));
  const [f, setF] = useState({ examSubjectId: slot?.ExamSubjectID ?? "", examDate: slot?.ExamDate || "", startTime: slot?.StartTime || "", endTime: slot?.EndTime || "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k) => (v) => setF((c) => ({ ...c, [k]: v }));
  const save = async () => {
    setBusy(true); setError("");
    try {
      const r = slot ? await api(`/exams/admin/${exam.ExamID}/timetable/${slot.ExamTimetableID}`, { method: "PUT", body: f }) : await api(`/exams/admin/${exam.ExamID}/timetable`, { method: "POST", body: f });
      await onSaved(r.message);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return (
    <Modal title={slot ? "Edit timetable entry" : "Add timetable entry"} onClose={onClose}>
      <div className="dash-form">
        <Sel label="Subject" value={f.examSubjectId} onChange={set("examSubjectId")} all="Select subject" options={options.map((s) => ({ value: s.ExamSubjectID, label: s.SubjectName }))} />
        <label className="dash-field"><span>Date</span><input type="date" min={exam.StartDate} max={exam.EndDate} value={f.examDate} onChange={(e) => set("examDate")(e.target.value)} /></label>
        <div className="dash-form-grid">
          <label className="dash-field"><span>Start time</span><input type="time" value={f.startTime} onChange={(e) => set("startTime")(e.target.value)} /></label>
          <label className="dash-field"><span>End time</span><input type="time" value={f.endTime} onChange={(e) => set("endTime")(e.target.value)} /></label>
        </div>
        {error && <Err msg={error} />}
        <div className="dash-form-actions">
          <button className="dash-ghost-btn" onClick={onClose}>Cancel</button>
          <button className="dash-primary-btn" disabled={busy || !f.examSubjectId || !f.examDate || !f.startTime || !f.endTime} onClick={save}>{busy ? "Saving…" : "Save entry"}</button>
        </div>
      </div>
    </Modal>
  );
}

function BulkTimetablePanel({ exam, reload }) {
  const notify = useNotify();
  const scheduled = new Set(exam.timetable.map((t) => Number(t.ExamSubjectID)));
  const pending = exam.subjects.filter((s) => !scheduled.has(Number(s.ExamSubjectID)));
  const [sel, setSel] = useState({}); // examSubjectId -> true
  const [rows, setRows] = useState({}); // examSubjectId -> {examDate,startTime,endTime}
  const [bulk, setBulk] = useState({ examDate: "", startTime: "", endTime: "" });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState([]);
  const [error, setError] = useState("");
  if (!pending.length) return null;
  const chosen = pending.filter((s) => sel[s.ExamSubjectID]);
  const row = (id) => rows[id] || { examDate: "", startTime: "", endTime: "" };
  const setRow = (id, k, v) => setRows((r) => ({ ...r, [id]: { ...row(id), [k]: v } }));
  const toggle = (id) => setSel((c) => ({ ...c, [id]: !c[id] }));
  const allOn = chosen.length === pending.length;
  const toggleAll = () => setSel(allOn ? {} : Object.fromEntries(pending.map((s) => [s.ExamSubjectID, true])));
  const apply = () => setRows((r) => {
    const n = { ...r };
    chosen.forEach((s) => {
      const cur = n[s.ExamSubjectID] || { examDate: "", startTime: "", endTime: "" };
      n[s.ExamSubjectID] = { examDate: bulk.examDate || cur.examDate, startTime: bulk.startTime || cur.startTime, endTime: bulk.endTime || cur.endTime };
    });
    return n;
  });
  const complete = chosen.length > 0 && chosen.every((s) => { const r = row(s.ExamSubjectID); return r.examDate && r.startTime && r.endTime; });
  const save = async () => {
    setBusy(true); setError(""); setErrors([]);
    try {
      const entries = chosen.map((s) => ({ examSubjectId: s.ExamSubjectID, ...row(s.ExamSubjectID) }));
      const r = await api(`/exams/admin/${exam.ExamID}/timetable/bulk`, { method: "POST", body: { entries } });
      notify(r.message); setSel({}); setRows({}); await reload();
    } catch (e) {
      setError(e.message);
      setErrors(Array.isArray(e.errors) ? e.errors : (e.data && Array.isArray(e.data.errors) ? e.data.errors : []));
      notify("Timetable not saved. Fix the highlighted subjects.", "error");
    } finally { setBusy(false); }
  };
  const failed = new Set(errors.map((x) => Number(x.examSubjectId)));
  return (
    <Panel title="Bulk Timetable Entry" sub="Select subjects, set date and time for each, then save them all together">
      <div className="dash-table-wrap"><table className="dash-table">
        <thead><tr><th><input type="checkbox" checked={allOn} onChange={toggleAll} aria-label="Select all subjects" /></th><th>Subject</th><th>Exam Date</th><th>Start Time</th><th>End Time</th></tr></thead>
        <tbody>{pending.map((s) => {
          const id = s.ExamSubjectID, on = !!sel[id], r = row(id);
          return (
            <tr key={id} style={failed.has(Number(id)) ? { background: "rgba(220,38,38,0.08)" } : undefined}>
              <td><input type="checkbox" checked={on} onChange={() => toggle(id)} aria-label={`Select ${s.SubjectName}`} /></td>
              <td className="strong">{s.SubjectName}</td>
              <td><input type="date" disabled={!on} min={exam.StartDate} max={exam.EndDate} value={r.examDate} onChange={(e) => setRow(id, "examDate", e.target.value)} /></td>
              <td><input type="time" disabled={!on} value={r.startTime} onChange={(e) => setRow(id, "startTime", e.target.value)} /></td>
              <td><input type="time" disabled={!on} value={r.endTime} onChange={(e) => setRow(id, "endTime", e.target.value)} /></td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <div className="dash-filters" style={{ marginTop: 12 }}>
        <label className="dash-field"><span>Date</span><input type="date" min={exam.StartDate} max={exam.EndDate} value={bulk.examDate} onChange={(e) => setBulk((b) => ({ ...b, examDate: e.target.value }))} /></label>
        <label className="dash-field"><span>Start time</span><input type="time" value={bulk.startTime} onChange={(e) => setBulk((b) => ({ ...b, startTime: e.target.value }))} /></label>
        <label className="dash-field"><span>End time</span><input type="time" value={bulk.endTime} onChange={(e) => setBulk((b) => ({ ...b, endTime: e.target.value }))} /></label>
        <button className="dash-ghost-btn" disabled={!chosen.length || (!bulk.examDate && !bulk.startTime && !bulk.endTime)} onClick={apply}>Apply date/time to selected subjects</button>
      </div>
      {error && <Err msg={error} />}
      {errors.length > 0 && <ul className="dash-form-error">{errors.map((x, i) => <li key={i}><b>{x.subjectName}</b>: {x.message}</li>)}</ul>}
      <div className="dash-form-actions">
        <span className="dash-muted">{chosen.length} selected</span>
        <button className="dash-primary-btn" disabled={busy || !complete} onClick={save}>{busy ? "Saving…" : "Save Timetable"}</button>
      </div>
    </Panel>
  );
}

function TimetableTab({ exam, reload }) {
  const notify = useNotify();
  const [modal, setModal] = useState(null); // {} = add, row = edit
  const remove = async (t) => {
    if (!window.confirm(`Remove ${t.SubjectName} from the timetable?`)) return;
    try { notify((await api(`/exams/admin/${exam.ExamID}/timetable/${t.ExamTimetableID}`, { method: "DELETE" })).message); await reload(); }
    catch (e) { notify(e.message, "error"); }
  };
  const unscheduled = exam.subjects.filter((s) => !exam.timetable.some((t) => Number(t.ExamSubjectID) === Number(s.ExamSubjectID)));
  return (
    <>
      <Panel title="Exam Timetable" sub={`${dateRange(exam)} · ${unscheduled.length ? `${unscheduled.length} subject${unscheduled.length === 1 ? "" : "s"} not scheduled` : exam.subjects.length ? "All subjects scheduled" : "No subjects configured"}`}
        right={<button className="dash-primary-btn sm" disabled={!unscheduled.length} onClick={() => setModal({})}><Plus size={14} /> Add entry</button>}>
        {!exam.subjects.length ? <div className="dash-empty">Add subjects to this exam first (Subjects tab).</div> : !exam.timetable.length ? <div className="dash-empty">No timetable entries yet.</div> : (
          <div className="dash-table-wrap"><table className="dash-table">
            <thead><tr><th>Date</th><th>Day</th><th>Subject</th><th>Time</th><th /></tr></thead>
            <tbody>{exam.timetable.map((t) => (
              <tr key={t.ExamTimetableID}>
                <td>{fmtDate(t.ExamDate)}</td><td>{dayName(t.ExamDate)}</td><td className="strong">{t.SubjectName}</td><td>{lectureTime(t.StartTime, t.EndTime)}</td>
                <td><div className="dash-head-actions">
                  <button className="dash-ghost-btn sm" onClick={() => setModal(t)}><Pencil size={13} /> Edit</button>
                  <button className="dash-ghost-btn sm danger" onClick={() => remove(t)}><Trash2 size={13} /> Remove</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
      <BulkTimetablePanel exam={exam} reload={reload} />
      {modal && <SlotModal exam={exam} slot={modal.ExamTimetableID ? modal : null} onClose={() => setModal(null)} onSaved={async (m) => { setModal(null); notify(m); await reload(); }} />}
    </>
  );
}

function ExamDetail({ examId, onBack }) {
  const detail = useApi(`/exams/admin/${examId}`);
  const [tab, setTab] = useState("subjects");
  const exam = detail.data;
  return (
    <>
      <div className="dash-filters">
        <button className="dash-ghost-btn" onClick={onBack}><ArrowLeft size={14} /> All exams</button>
        <RefreshButton onClick={detail.reload} busy={detail.loading} />
      </div>
      {detail.error ? <Err msg={detail.error} /> : !exam ? <div className="dash-empty">Loading exam…</div> : (
        <>
          <Panel title={exam.ExamName} sub={`${exam.ExamType} · ${exam.AcademicYear} · ${classSection(exam)} · ${dateRange(exam)}`}>
            <Tabs tabs={[{ key: "subjects", label: "Subjects & Marks" }, { key: "timetable", label: "Timetable" }]} value={tab} onChange={setTab} />
          </Panel>
          {tab === "subjects" ? <SubjectsTab exam={exam} reload={detail.reload} /> : <TimetableTab exam={exam} reload={detail.reload} />}
        </>
      )}
    </>
  );
}

/* ---------------- Admin: exam list ---------------- */
export function AdminExamsPage() {
  const notify = useNotify();
  const classes = useApi("/classes");
  const sections = useApi("/sections");
  const [year, setYear] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const list = useApi("/exams/admin", { academicYear: year, classId, sectionId });
  const [editing, setEditing] = useState(null); // {} = new
  const [openId, setOpenId] = useState(null);
  const rows = Array.isArray(list.data) ? list.data : [];
  const sectionOpts = (sections.data || []).filter((s) => String(s.ClassID) === String(classId)).map((s) => ({ value: s.SectionID, label: s.SectionName }));

  if (openId) return <ExamDetail examId={openId} onBack={() => { setOpenId(null); list.reload(); }} />;

  const remove = async (e) => {
    if (!window.confirm(`Delete "${e.ExamName}" (${classSection(e)})? Its subjects, timetable and any unpublished marks will also be deleted.`)) return;
    try { notify((await api(`/exams/admin/${e.ExamID}`, { method: "DELETE" })).message); list.reload(); }
    catch (err) { notify(err.message, "error"); }
  };

  return (
    <>
      <Panel title="Exams" sub={list.loading ? "Loading…" : `${rows.length} exam${rows.length === 1 ? "" : "s"}`}
        right={<button className="dash-primary-btn sm" onClick={() => setEditing({})}><Plus size={14} /> Create exam</button>}>
        <div className="dash-filters">
          <Sel label="Academic year" value={year} onChange={setYear} all="All years" options={yearOptions().map((y) => ({ value: y, label: y }))} />
          <Sel label="Class" value={classId} onChange={(v) => { setClassId(v); setSectionId(""); }} all="All classes" options={(classes.data || []).map((c) => ({ value: c.ClassID, label: c.ClassName }))} />
          <Sel label="Section" value={sectionId} onChange={setSectionId} all="All sections" options={sectionOpts} />
          <RefreshButton onClick={list.reload} busy={list.loading} />
        </div>
        {list.error ? <Err msg={list.error} /> : list.loading ? <div className="dash-empty">Loading exams…</div> : !rows.length ? <div className="dash-empty">No exams created yet.</div> : (
          <div className="dash-table-wrap"><table className="dash-table">
            <thead><tr><th>Exam</th><th>Type</th><th>Year</th><th>Class</th><th>Dates</th><th className="num">Subjects</th><th className="num">Scheduled</th><th /></tr></thead>
            <tbody>{rows.map((e) => (
              <tr key={e.ExamID}>
                <td className="strong">{e.ExamName}</td><td>{e.ExamType}</td><td>{e.AcademicYear}</td><td>{classSection(e)}</td><td>{dateRange(e)}</td>
                <td className="num">{e.SubjectCount}</td><td className="num">{e.TimetableCount}</td>
                <td><div className="dash-head-actions">
                  <button className="dash-primary-btn sm" onClick={() => setOpenId(e.ExamID)}><ClipboardList size={13} /> Manage</button>
                  <button className="dash-ghost-btn sm" onClick={() => setEditing(e)}><Pencil size={13} /> Edit</button>
                  <button className="dash-ghost-btn sm danger" onClick={() => remove(e)}><Trash2 size={13} /> Delete</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
      {editing && <ExamFormModal exam={editing.ExamID ? editing : null} classes={classes.data || []} sections={sections.data || []} onClose={() => setEditing(null)}
        onSaved={async (m) => { setEditing(null); notify(m); list.reload(); }} />}
    </>
  );
}

/* ---------------- Teacher (read only: only own Class + Section + Subject) ---------------- */
export function TeacherExamsPage() {
  const list = useApi("/exams/teacher/me");
  const rows = Array.isArray(list.data) ? list.data : [];
  return (
    <>
      <Panel title="My Exams" sub={list.loading ? "Loading…" : `${rows.length} exam${rows.length === 1 ? "" : "s"} for your classes and subjects`} right={<RefreshButton onClick={list.reload} busy={list.loading} />}>
        {list.error ? <div className="dash-empty">{list.error}</div> : list.loading ? <div className="dash-empty">Loading exams…</div> : !rows.length && <div className="dash-empty">No exams are scheduled for your assigned classes and subjects.</div>}
      </Panel>
      {rows.map((e) => (
        <Panel key={e.ExamID} title={e.ExamName} sub={`${e.ExamType} · ${e.AcademicYear} · ${classSection(e)} · ${dateRange(e)}`}>
          <div className="dash-table-wrap"><table className="dash-table">
            <thead><tr><th>Subject</th><th className="num">Max marks</th><th className="num">Passing marks</th><th>Date</th><th>Time</th></tr></thead>
            <tbody>{e.subjects.map((s) => {
              const t = e.timetable.find((x) => Number(x.ExamSubjectID) === Number(s.ExamSubjectID));
              return <tr key={s.ExamSubjectID}><td className="strong">{s.SubjectName}</td><td className="num">{s.MaxMarks}</td><td className="num">{s.PassingMarks}</td>
                <td>{t ? `${fmtDate(t.ExamDate)} (${dayName(t.ExamDate)})` : "Not scheduled"}</td><td>{t ? lectureTime(t.StartTime, t.EndTime) : "—"}</td></tr>;
            })}</tbody>
          </table></div>
        </Panel>
      ))}
    </>
  );
}

/* ---------------- Student (read only: own Class + Section timetable) ---------------- */
export function StudentExamsPage() {
  const list = useApi("/exams/student/me");
  const rows = Array.isArray(list.data) ? list.data : [];
  return (
    <>
      <Panel title="Exam Timetable" sub={list.loading ? "Loading…" : `${rows.length} exam${rows.length === 1 ? "" : "s"} for your class and section`} right={<RefreshButton onClick={list.reload} busy={list.loading} />}>
        {list.error ? <div className="dash-empty">{list.error}</div> : list.loading ? <div className="dash-empty">Loading exam timetable…</div> : !rows.length && <div className="dash-empty">No exams have been scheduled for your class yet.</div>}
      </Panel>
      {rows.map((e) => (
        <Panel key={e.ExamID} title={e.ExamName} sub={`${e.ExamType} · ${e.AcademicYear} · ${dateRange(e)}`}>
          {!e.timetable.length ? <div className="dash-empty">Timetable not published yet.</div> : (
            <div className="dash-table-wrap"><table className="dash-table">
              <thead><tr><th>Date</th><th>Day</th><th>Subject</th><th>Time</th></tr></thead>
              <tbody>{e.timetable.map((t) => <tr key={t.ExamTimetableID}><td>{fmtDate(t.ExamDate)}</td><td>{dayName(t.ExamDate)}</td><td className="strong">{t.SubjectName}</td><td>{lectureTime(t.StartTime, t.EndTime)}</td></tr>)}</tbody>
            </table></div>
          )}
        </Panel>
      ))}
    </>
  );
}
