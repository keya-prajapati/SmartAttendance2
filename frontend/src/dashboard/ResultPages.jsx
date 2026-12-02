import { useEffect, useMemo, useState } from "react";
import { Printer, Save, Eye, FileText } from "lucide-react";
import { api, fmtDate, Panel, Modal, Tabs, RefreshButton, useNotify } from "./DashboardShared";
import { useBranding } from "./brandingContext";
import { useApi, Sel, Err } from "./SchoolPages";

/* Result Management UI. Student: My Results (exam results + history, annual result & rank, report card).
   Admin: Results & Ranks (weightages + rules, annual results with calculation breakdown, report cards).
   Every number shown here is calculated by the server from PUBLISHED marks - nothing is computed or invented here. */

const POLICY_LABEL = {
  EXCLUDE_AND_REWEIGHT: "Exclude and re-weight",
  COUNT_AS_ZERO: "Count as zero",
};
const VIS_LABEL = {
  TOP_3_PLUS_OWN_RANK: "Top 3 + own rank",
  OWN_RANK_ONLY: "Own rank only",
  FULL_LEADERBOARD: "Full leaderboard",
};
const STATUS_LABEL = { SCORED: "Scored", ABSENT: "Absent", NOT_PUBLISHED: "Not published", NOT_APPLICABLE: "Not applicable" };

const num = (v, d = 2) => (v === null || v === undefined ? "—" : Number(v).toFixed(d).replace(/\.?0+$/, "") || "0");
const pct = (v) => (v === null || v === undefined ? "—" : `${Number(v).toFixed(2)}%`);
const dashv = (v) => (v === null || v === undefined || v === "" ? "—" : v);
const resultTone = (r) => (r === "Pass" ? "present" : r === "Fail" || r === "Absent" ? "absent" : "none");
const ResultPill = ({ result }) => (result ? <span className={`dash-pill ${resultTone(result)}`}>{result}</span> : <span className="dash-muted">—</span>);
const yearOptions = (list) => (list || []).map((y) => ({ value: y, label: y }));
const rankText = (r) => (r ? `${r.rank}${r.tied ? " (tied)" : ""}` : "—");

/* How an annual percentage was calculated (shared by Student and Admin) */
function PolicyNote({ settings }) {
  return (
    <p className="dash-muted res-note">
      Annual % = Σ (effective weight × exam %) ÷ 100. Missing / not-published / not-applicable results: <strong>{POLICY_LABEL[settings.missingPolicy]}</strong>.
      Absent: <strong>{POLICY_LABEL[settings.absentPolicy]}</strong> (always shown as “Absent”, never as a real 0 mark).
    </p>
  );
}

function BreakdownTable({ subjects }) {
  return (
    <div className="dash-stack">
      {subjects.map((s) => (
        <section key={s.subjectId} className="res-break">
          <h3>
            {s.subjectName}
            <span className="res-break-sum">
              {s.annualPercentage === null ? "No published marks yet" : `Annual ${pct(s.annualPercentage)} · pass line ${pct(s.passThreshold)} · ${s.result || "—"}`}
            </span>
          </h3>
          <div className="dash-table-wrap"><table className="dash-table">
            <thead><tr><th>Exam</th><th className="num">Weight</th><th>Status</th><th className="num">Marks</th><th className="num">Exam %</th><th className="num">Effective weight</th><th className="num">Adds</th></tr></thead>
            <tbody>{s.components.map((c) => (
              <tr key={c.examName} className={c.counted ? "" : "res-dim"}>
                <td className="strong">{c.examName}</td>
                <td className="num">{num(c.weightage)}%</td>
                <td>
                  {STATUS_LABEL[c.status]}
                  {c.status !== "SCORED" && <small className="res-sub"> · {c.treatedAs === "ZERO" ? "counted as 0" : "excluded"}{c.reason && c.status !== "ABSENT" ? ` (${c.reason})` : ""}</small>}
                </td>
                <td className="num">{c.status === "ABSENT" ? "AB" : c.marks === null ? "—" : `${num(c.marks)} / ${num(c.maxMarks)}`}</td>
                <td className="num">{c.percentage === null ? "—" : pct(c.percentage)}</td>
                <td className="num">{c.counted ? `${num(c.effectiveWeight)}%` : "—"}</td>
                <td className="num">{c.counted ? num(c.contribution) : "—"}</td>
              </tr>))}
            </tbody>
          </table></div>
        </section>
      ))}
    </div>
  );
}

function AnnualSummary({ annual }) {
  return (
    <>
      <div className="dash-table-wrap"><table className="dash-table">
        <thead><tr><th>Subject</th><th className="num">Annual score (out of 100)</th><th className="num">Annual %</th><th>Grade</th><th>Result</th></tr></thead>
        <tbody>
          {annual.subjects.map((s) => (
            <tr key={s.subjectId}>
              <td className="strong">{s.subjectName}{s.hasAbsent && <small className="res-sub"> · absent in an exam</small>}</td>
              <td className="num">{s.annualPercentage === null ? "—" : num(s.annualPercentage)}</td>
              <td className="num">{pct(s.annualPercentage)}</td>
              <td>{dashv(s.grade)}</td>
              <td>{s.annualPercentage === null ? <span className="dash-muted">Awaiting published marks</span> : <ResultPill result={s.result} />}</td>
            </tr>))}
          <tr className="res-total">
            <td className="strong">Total</td><td className="num">{num(annual.total)} / {num(annual.maxTotal)}</td><td className="num">{pct(annual.percentage)}</td><td>{dashv(annual.grade)}</td><td><ResultPill result={annual.result} /></td>
          </tr>
        </tbody>
      </table></div>
      {annual.provisional && <p className="dash-muted res-note">Provisional: some weighted exams or subjects are not published yet, so this result may change when more marks are published.</p>}
    </>
  );
}

/* ======================= REPORT CARD (print-friendly) ======================= */
export function ReportCard({ card }) {
  // scope the print stylesheet to this page only (other dashboard pages print exactly as before)
  useEffect(() => {
    document.body.classList.add("printing-report");
    return () => document.body.classList.remove("printing-report");
  }, []);
  const { student, annual, rank, attendance } = card;
  const branding = useBranding();
  const examNames = annual ? (annual.subjects[0] ? annual.subjects[0].components.map((c) => c.examName) : []) : [];
  return (
    <article className="report-card">
      <header className="rc-head">
        <div><h1>Report Card</h1><p>Academic Year {card.academicYear}</p></div>
        <div className="rc-school">{branding.logoDataUrl && <img src={branding.logoDataUrl} alt="" />}{branding.schoolName || "School Name"}<br /><small>{[branding.address, branding.phone, branding.email].filter(Boolean).join(" · ") || "Attendance Portal"}</small></div>
      </header>
      <dl className="rc-facts">
        <div><dt>Student</dt><dd>{dashv(student.name)}</dd></div>
        <div><dt>Roll Number</dt><dd>{dashv(student.rollNumber)}</dd></div>
        <div><dt>Class &amp; Section</dt><dd>{student.className ? `${student.className} - ${student.sectionName}` : "—"}</dd></div>
        <div><dt>Attendance</dt><dd>{attendance && attendance.percentage !== null ? `${pct(attendance.percentage)} (${attendance.present}/${attendance.total})` : "—"}</dd></div>
      </dl>

      {!annual ? <p className="rc-empty">{card.message}</p> : (
        <>
          <h2>Subject-wise Annual Result</h2>
          <table className="rc-table">
            <thead><tr><th>Subject</th>{examNames.map((n) => <th key={n} className="num">{n}</th>)}<th className="num">Annual %</th><th className="num">Score /100</th><th>Grade</th><th>Result</th></tr></thead>
            <tbody>
              {annual.subjects.map((s) => (
                <tr key={s.subjectId}>
                  <td>{s.subjectName}</td>
                  {s.components.map((c) => <td key={c.examName} className="num">{c.status === "ABSENT" ? "AB" : c.marks === null ? "—" : `${num(c.marks)}/${num(c.maxMarks)}`}</td>)}
                  <td className="num">{pct(s.annualPercentage)}</td><td className="num">{num(s.annualPercentage)}</td><td>{dashv(s.grade)}</td><td>{dashv(s.result)}</td>
                </tr>))}
            </tbody>
            <tfoot><tr><td>Total</td><td colSpan={examNames.length} /><td className="num">{pct(annual.percentage)}</td><td className="num">{num(annual.total)} / {num(annual.maxTotal)}</td><td>{dashv(annual.grade)}</td><td>{dashv(annual.result)}</td></tr></tfoot>
          </table>
          <p className="rc-small">AB = Absent. “—” = not published / not applicable. Weightages: {card.weights.map((w) => `${w.examName} ${num(w.weightage)}%`).join(" · ")}. Missing results: {POLICY_LABEL[card.settings.missingPolicy]}; Absent: {POLICY_LABEL[card.settings.absentPolicy]}.{annual.provisional ? " Provisional - some marks are not published yet." : ""}</p>

          <div className="rc-summary">
            <div><span>Overall Percentage</span><strong>{pct(annual.percentage)}</strong></div>
            <div><span>Overall Grade</span><strong>{dashv(annual.grade)}</strong></div>
            <div><span>Final Result</span><strong>{dashv(annual.result)}</strong></div>
            <div><span>Overall Rank</span><strong>{rank ? `My Rank: ${rankText(rank)} of ${rank.totalStudents}` : "Rank not available yet"}</strong></div>
          </div>
          {!rank && card.rankDetail && <p className="rc-small">{card.rankDetail}</p>}
        </>
      )}

      {card.examPerformance && card.examPerformance.length > 0 && (
        <>
          <h2>Exam-wise Performance</h2>
          <table className="rc-table">
            <thead><tr><th>Exam</th><th>Type</th><th className="num">Weightage</th><th className="num">Marks</th><th className="num">%</th><th>Grade</th><th>Result</th></tr></thead>
            <tbody>{card.examPerformance.map((x) => (
              <tr key={x.examId}>
                <td>{x.examName}{x.publishedSubjects < x.totalSubjects ? ` (${x.publishedSubjects}/${x.totalSubjects} subjects published)` : ""}</td><td>{x.examType}</td>
                <td className="num">{x.weightage === null ? "—" : `${num(x.weightage)}%`}</td>
                <td className="num">{num(x.totalObtained)} / {num(x.totalMax)}</td><td className="num">{pct(x.percentage)}</td><td>{dashv(x.grade)}</td><td>{dashv(x.result)}</td>
              </tr>))}
            </tbody>
          </table>
        </>
      )}
      <footer className="rc-foot">Generated on {new Date(card.generatedAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} from published marks and recorded attendance. Attendance is the overall percentage across all recorded lectures.</footer>
    </article>
  );
}

function ReportCardView({ card, loading, error, reload, extraRight }) {
  return (
    <>
      <Panel title="Report Card" sub="Calculated from published marks and recorded attendance"
        right={<div className="dash-head-actions no-print">{extraRight}<RefreshButton onClick={reload} busy={loading} />
          <button className="dash-primary-btn sm" disabled={!card || !card.available} onClick={() => window.print()}><Printer size={14} /> Print / Save as PDF</button></div>}>
        {error ? <Err msg={error} /> : loading && !card ? <div className="dash-empty">Loading report card…</div> : null}
        {card && !card.available && <div className="dash-empty">{card.message}</div>}
      </Panel>
      {card && card.available && <ReportCard card={card} />}
    </>
  );
}

/* ======================= STUDENT ======================= */
function ExamResultsTab() {
  const list = useApi("/results/student/me");
  const [year, setYear] = useState("");
  const [openId, setOpenId] = useState(null);
  const exams = useMemo(() => (list.data && list.data.exams) || [], [list.data]);
  const years = (list.data && list.data.academicYears) || [];
  const shown = exams.filter((e) => !year || e.academicYear === year);
  const open = shown.find((e) => e.examId === openId) || shown[0] || null;
  return (
    <>
      <Panel title="Exam Results" sub={list.loading ? "Loading…" : "Published exams only · newest first"} right={<RefreshButton onClick={list.reload} busy={list.loading} />}>
        <div className="dash-filters"><Sel label="Academic year" value={year} onChange={(v) => { setYear(v); setOpenId(null); }} all="All years" options={yearOptions(years)} /></div>
        {list.error ? <Err msg={list.error} /> : list.loading ? <div className="dash-empty">Loading your results…</div> : !shown.length ? <div className="dash-empty">No exam results have been published for you yet.</div> : (
          <div className="dash-table-wrap"><table className="dash-table">
            <thead><tr><th>Exam</th><th>Type</th><th>Year</th><th className="num">Total</th><th className="num">%</th><th>Grade</th><th>Result</th><th /></tr></thead>
            <tbody>{shown.map((e) => (
              <tr key={e.examId} className={open && open.examId === e.examId ? "res-selected" : ""}>
                <td className="strong">{e.examName}{!e.complete && <small className="res-sub"> · {e.publishedSubjects}/{e.totalSubjects} subjects published</small>}</td>
                <td>{e.examType}</td><td>{e.academicYear}</td>
                <td className="num">{num(e.totalObtained)} / {num(e.totalMax)}</td><td className="num">{pct(e.percentage)}</td><td>{dashv(e.grade)}</td><td><ResultPill result={e.result} /></td>
                <td><button className="dash-ghost-btn sm" onClick={() => setOpenId(e.examId)}><Eye size={13} /> View</button></td>
              </tr>))}
            </tbody>
          </table></div>
        )}
      </Panel>
      {open && (
        <Panel title={open.examName} sub={`${open.examType} · ${open.academicYear} · ${open.className} - ${open.sectionName}${open.publishedAt ? ` · published ${fmtDate(open.publishedAt)}` : ""}`}>
          <div className="dash-table-wrap"><table className="dash-table">
            <thead><tr><th>Subject</th><th className="num">Marks</th><th className="num">Max</th><th className="num">Passing</th><th className="num">%</th><th>Grade</th><th>Result</th></tr></thead>
            <tbody>
              {open.subjects.map((s) => (
                <tr key={s.subjectName}>
                  <td className="strong">{s.subjectName}</td><td className="num">{s.isAbsent ? "AB" : num(s.marksObtained)}</td><td className="num">{num(s.maxMarks)}</td><td className="num">{num(s.passingMarks)}</td>
                  <td className="num">{pct(s.percentage)}</td><td>{dashv(s.grade)}</td><td><ResultPill result={s.result} /></td>
                </tr>))}
              <tr className="res-total"><td className="strong">Total</td><td className="num">{num(open.totalObtained)}</td><td className="num">{num(open.totalMax)}</td><td /><td className="num">{pct(open.percentage)}</td><td>{dashv(open.grade)}</td><td><ResultPill result={open.result} /></td></tr>
            </tbody>
          </table></div>
          {open.absentCount > 0 && <p className="dash-muted res-note">Absent in {open.absentCount} subject{open.absentCount === 1 ? "" : "s"}. Absent is shown as “AB”, not as zero marks.</p>}
        </Panel>
      )}
    </>
  );
}

function AnnualTab() {
  const [year, setYear] = useState("");
  const d = useApi("/results/student/annual", { academicYear: year });
  const data = d.data;
  const lb = data && data.leaderboard;
  return (
    <>
      <Panel title="Annual Result & Rank" sub="Combines all published exams using the school's configured weightages" right={<RefreshButton onClick={d.reload} busy={d.loading} />}>
        <div className="dash-filters"><Sel label="Academic year" value={year || (data && data.academicYear) || ""} onChange={setYear} all="Latest" options={yearOptions(data && data.academicYears)} /></div>
        {d.error ? <Err msg={d.error} /> : d.loading && !data ? <div className="dash-empty">Loading annual result…</div> : data && (!data.annual || !data.annual.hasData) ? <div className="dash-empty">{data.message}</div> : null}
      </Panel>
      {data && data.annual && data.annual.hasData && (
        <>
          <Panel title="Annual Result" sub={`${data.academicYear} · ${data.className} - ${data.sectionName}`}>
            <AnnualSummary annual={data.annual} />
          </Panel>
          <Panel title="Your Rank" sub="Calculated from annual percentage among classmates with a complete published result">
            {data.rank ? (
              <div className="res-rank">
                <div><span>Your rank</span><strong>{`My Rank: ${rankText(data.rank)} of ${data.rank.totalStudents}`}</strong></div>
                <div><span>Students ranked</span><strong>{data.rank.totalStudents}</strong></div>
                <div><span>Annual %</span><strong>{pct(data.rank.percentage)}</strong></div>
              </div>
            ) : <div className="dash-empty">{data.rankMessage || "Rank not available yet"}{data.rankDetail ? ` — ${data.rankDetail}` : ""}</div>}
            {lb && lb.entries.length > 0 && (
              <div className="dash-table-wrap"><table className="dash-table">
                <thead><tr><th>Rank</th><th>Student</th><th className="num">Annual %</th></tr></thead>
                <tbody>{lb.entries.map((e) => (
                  <tr key={`${e.rank}-${e.name}`} className={e.isOwn ? "res-selected" : ""}><td className="strong">{e.rank}{e.tied ? " (tied)" : ""}</td><td>{e.name}{e.isOwn ? " (you)" : ""}</td><td className="num">{pct(e.percentage)}</td></tr>))}
                </tbody>
              </table></div>
            )}
            {lb && lb.visibility === "TOP_3_PLUS_OWN_RANK" && <p className="dash-muted res-note">Showing the top 3 and your own rank. Students with equal percentage share the same rank.</p>}
            {lb && lb.visibility === "OWN_RANK_ONLY" && <p className="dash-muted res-note">The school shows each student only their own rank.</p>}
          </Panel>
          <Panel title="How your annual result was calculated" sub="Per subject, per exam">
            <div className="res-pad"><PolicyNote settings={data.settings} /><BreakdownTable subjects={data.annual.subjects} /></div>
          </Panel>
        </>
      )}
    </>
  );
}

function StudentReportCardTab() {
  const [year, setYear] = useState("");
  const d = useApi("/results/student/report-card", { academicYear: year });
  return (
    <>
      <ReportCardView card={d.data} loading={d.loading} error={d.error} reload={d.reload}
        extraRight={<Sel label="" value={year || (d.data && d.data.academicYear) || ""} onChange={setYear} all="Latest year" options={yearOptions(d.data && d.data.academicYears)} />} />
    </>
  );
}

/* Stand-alone Student Report Card page (same component as the "Report Card" tab inside My Results; nothing duplicated). */
export const StudentReportCardPage = StudentReportCardTab;

export function StudentResultsPage() {
  const [tab, setTab] = useState("results");
  return (
    <>
      <div className="no-print"><Tabs value={tab} onChange={setTab} tabs={[{ key: "results", label: "Exam Results" }, { key: "annual", label: "Annual Result & Rank" }, { key: "card", label: "Report Card" }]} /></div>
      {tab === "results" && <ExamResultsTab />}
      {tab === "annual" && <AnnualTab />}
      {tab === "card" && <StudentReportCardTab />}
    </>
  );
}

/* ======================= ADMIN ======================= */
function ConfigTab({ year, classId }) {
  if (!year || !classId) return <Panel title="Weightages & Rules"><div className="dash-empty">Select an academic year and class.</div></Panel>;
  return <ConfigEditor year={year} classId={classId} />;
}

function ConfigEditor({ year, classId }) {
  const cfg = useApi("/results/admin/config", { academicYear: year, classId });
  const [version, setVersion] = useState(0); // bump after a save so the form re-initialises from the freshly saved rules
  if (cfg.error) return <Panel title="Weightages & Rules"><Err msg={cfg.error} /></Panel>;
  if (!cfg.data) return <Panel title="Weightages & Rules"><div className="dash-empty">Loading…</div></Panel>;
  return <ConfigForm key={`${year}-${classId}-${version}`} year={year} classId={classId} data={cfg.data} onSaved={async () => { await cfg.reload(); setVersion((v) => v + 1); }} />;
}

function ConfigForm({ year, classId, data, onSaved }) {
  const notify = useNotify();
  const [weights, setWeights] = useState(() => Object.fromEntries(data.weightages.map((w) => [w.examName, String(w.weightage)])));
  const [settings, setSettings] = useState(() => ({ ...data.settings }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const rows = [...data.exams.map((e) => ({ examName: e.examName, examType: e.examType, sections: e.sections, published: e.publishedSheets, sheets: e.subjectSheets })),
    ...data.weightages.filter((w) => !w.examExists).map((w) => ({ examName: w.examName, examType: "—", sections: 0, published: 0, sheets: 0, missing: true }))];
  const hundredths = rows.reduce((a, r) => { const v = Number(weights[r.examName]); return a + (Number.isFinite(v) && weights[r.examName] !== "" ? Math.round(v * 100) : 0); }, 0);
  const total = hundredths / 100;
  const ok = hundredths === 10000;

  const save = async () => {
    setErr("");
    const list = rows.filter((r) => weights[r.examName] !== undefined && weights[r.examName] !== "" && Number(weights[r.examName]) !== 0 && !r.missing).map((r) => ({ examName: r.examName, weightage: Number(weights[r.examName]) }));
    setBusy(true);
    try { notify((await api("/results/admin/config", { method: "PUT", body: { academicYear: year, classId: Number(classId), weightages: list, settings } })).message); await onSaved(); }
    catch (e) { setErr(e.message); notify(e.message, "error"); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Panel title="Exam Weightages" sub={`${data.className} · ${year} · weights apply to every section of this class, matched by exam name`}
        right={<button className="dash-primary-btn sm" disabled={!ok || busy} onClick={save}><Save size={14} /> {busy ? "Saving…" : "Save rules"}</button>}>
        {!rows.length ? <div className="dash-empty">No exams exist for this class in {year}. Create exams first (Exams page).</div> : (
          <div className="dash-table-wrap"><table className="dash-table">
            <thead><tr><th>Exam</th><th>Type</th><th className="num">Sections</th><th className="num">Published sheets</th><th className="num">Weightage %</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.examName}>
                <td className="strong">{r.examName}{r.missing && <small className="res-sub"> · exam no longer exists</small>}</td><td>{r.examType}</td><td className="num">{r.sections}</td><td className="num">{r.published} / {r.sheets}</td>
                <td className="num"><input type="number" min="0" max="100" step="0.01" className="res-wt" value={weights[r.examName] ?? ""} placeholder="0" disabled={r.missing}
                  onChange={(e) => setWeights((w) => ({ ...w, [r.examName]: e.target.value }))} aria-label={`Weightage for ${r.examName}`} /></td>
              </tr>))}
              <tr className="res-total"><td className="strong" colSpan={4}>Total (must be exactly 100%)</td><td className={`num ${ok ? "res-ok" : "res-bad"}`}>{total.toFixed(2)}%</td></tr>
            </tbody>
          </table></div>
        )}
        <p className="dash-muted res-note">An exam left empty (or 0) is not part of the Annual Result. Only PUBLISHED marks are ever used. Nothing here changes marks entry, verification or publishing.</p>
        <Err msg={err} />
      </Panel>
      <Panel title="Calculation & Visibility Rules" sub="Applied to this class and academic year">
        <div className="dash-form-grid res-pad">
          <label className="dash-field"><span>Missing / not-published / not-applicable</span>
            <select value={settings.missingPolicy} onChange={(e) => setSettings((s) => ({ ...s, missingPolicy: e.target.value }))}>
              {data.options.missingPolicies.map((p) => <option key={p} value={p}>{POLICY_LABEL[p]} ({p})</option>)}</select></label>
          <label className="dash-field"><span>Absent (kept as “Absent”, never a real 0)</span>
            <select value={settings.absentPolicy} onChange={(e) => setSettings((s) => ({ ...s, absentPolicy: e.target.value }))}>
              {data.options.missingPolicies.map((p) => <option key={p} value={p}>{POLICY_LABEL[p]} ({p})</option>)}</select></label>
          <label className="dash-field"><span>What students see of the leaderboard</span>
            <select value={settings.rankVisibility} onChange={(e) => setSettings((s) => ({ ...s, rankVisibility: e.target.value }))}>
              {data.options.rankVisibilities.map((p) => <option key={p} value={p}>{VIS_LABEL[p]} ({p})</option>)}</select></label>
        </div>
        <p className="dash-muted res-note res-pad">Exclude and re-weight: a result that is missing is left out and the remaining weights are scaled back up to 100%. Count as zero: it stays in with 0%, shown as “counted as 0”. {data.settingsSaved ? "" : "Defaults are in use until you save."}</p>
      </Panel>
    </>
  );
}

function BreakdownModal({ year, student, onClose }) {
  const d = useApi(`/results/admin/annual/student/${student.studentId}`, { academicYear: year });
  const data = d.data;
  return (
    <Modal title={`Annual calculation - ${student.name}`} onClose={onClose}>
      <div className="res-pad">
        {d.error ? <Err msg={d.error} /> : !data ? <div className="dash-empty">Loading…</div> : !data.annual || !data.annual.hasData ? <div className="dash-empty">{data.message}</div> : (
          <>
            <p><strong>Roll {student.rollNumber}</strong> · Annual {pct(data.annual.percentage)} · Grade {dashv(data.annual.grade)} · {data.annual.result} · {data.rank ? `Rank ${rankText(data.rank)} of ${data.rank.totalStudents}` : "Not ranked (incomplete published results)"}</p>
            <PolicyNote settings={data.settings} />
            <p className="dash-muted res-note">Weightages: {data.weights.map((w) => `${w.examName} ${num(w.weightage)}%`).join(" · ")}</p>
            <BreakdownTable subjects={data.annual.subjects} />
          </>
        )}
      </div>
    </Modal>
  );
}

function AnnualResultsTab({ year, classId, sectionId, onCard }) {
  if (!year || !classId || !sectionId) return <Panel title="Annual Results"><div className="dash-empty">Select an academic year, class and section.</div></Panel>;
  return <AnnualResultsList year={year} classId={classId} sectionId={sectionId} onCard={onCard} />;
}

function AnnualResultsList({ year, classId, sectionId, onCard }) {
  const d = useApi("/results/admin/annual", { academicYear: year, classId, sectionId });
  const [view, setView] = useState(null);
  const data = d.data;
  return (
    <>
      <Panel title="Annual Results & Ranks" right={<RefreshButton onClick={d.reload} busy={d.loading} />}
        sub={!data ? "Loading…" : `${data.rows.filter((r) => r.hasData).length} of ${data.enrolledStudents} enrolled students have a result · rank visibility for students: ${VIS_LABEL[data.settings.rankVisibility]}`}>
        {d.error ? <Err msg={d.error} /> : !data ? <div className="dash-empty">Loading annual results…</div> : !data.configured ? <div className="dash-empty">Weightages are not configured for this class and year. Set them in “Weightages & Rules”.</div> : !data.rows.length ? <div className="dash-empty">No student has published marks for the weighted exams yet.</div> : (
          <>
            <div className="dash-table-wrap"><table className="dash-table">
              <thead><tr><th>Rank</th><th>Roll</th><th>Student</th><th className="num">Total</th><th className="num">Annual %</th><th>Grade</th><th>Result</th><th>Notes</th><th /></tr></thead>
              <tbody>{data.rows.map((r) => (
                <tr key={r.studentId}>
                  <td className="strong">{r.rank !== null && r.rank !== undefined ? `${r.rank}${r.tied ? " (tied)" : ""}` : "—"}</td><td>{dashv(r.rollNumber)}</td><td className="strong">{r.name}</td>
                  <td className="num">{r.hasData ? `${num(r.total)} / ${num(r.maxTotal)}` : "—"}</td><td className="num">{pct(r.percentage)}</td><td>{dashv(r.grade)}</td><td><ResultPill result={r.result} /></td>
                  <td>{r.provisional && <span className="dash-pill none">Provisional</span>} {r.hasData && !r.rankEligible && <span className="dash-pill none">Not ranked</span>} {r.hasAbsent && <span className="dash-pill absent">Absent in exam</span>}</td>
                  <td><div className="dash-head-actions">
                    <button className="dash-ghost-btn sm" onClick={() => setView(r)}><Eye size={13} /> Breakdown</button>
                    <button className="dash-ghost-btn sm" onClick={() => onCard(r)}><FileText size={13} /> Report card</button>
                  </div></td>
                </tr>))}
              </tbody>
            </table></div>
            <p className="dash-muted res-note">Ranks are calculated live from published marks (never stored). Equal annual percentage = equal rank (1, 2, 2, 4). Only students with a complete published annual result are ranked, within this year, class and section. Total students ranked: {data.totalRanked}.{data.totalRanked === 0 ? " Not enough published results to calculate ranks yet." : ""}</p>
          </>
        )}
      </Panel>
      {view && <BreakdownModal year={year} student={view} onClose={() => setView(null)} />}
    </>
  );
}

function AdminCardTab({ year, student, onBack }) {
  const d = useApi(`/results/admin/report-card/${student.studentId}`, { academicYear: year });
  return <ReportCardView card={d.data} loading={d.loading} error={d.error} reload={d.reload} extraRight={<button className="dash-ghost-btn" onClick={onBack}>Back to results</button>} />;
}

export function AdminResultsPage() {
  const classes = useApi("/classes");
  const sections = useApi("/sections");
  const years = useApi("/results/admin/years");
  const [tab, setTab] = useState("annual");
  const [year, setYear] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [card, setCard] = useState(null);
  const sectionOpts = (sections.data || []).filter((s) => String(s.ClassID) === String(classId)).map((s) => ({ value: s.SectionID, label: s.SectionName }));

  if (card) return <AdminCardTab year={year} student={card} onBack={() => setCard(null)} />;
  return (
    <>
      <Panel title="Results & Ranks" sub="Annual result weightages, rules, ranks and report cards - from published marks only">
        <div className="dash-filters">
          <Sel label="Academic year" value={year} onChange={setYear} all="Select year" options={yearOptions(years.data)} />
          <Sel label="Class" value={classId} onChange={(v) => { setClassId(v); setSectionId(""); }} all="Select class" options={(classes.data || []).map((c) => ({ value: c.ClassID, label: c.ClassName }))} />
          {tab === "annual" && <Sel label="Section" value={sectionId} onChange={setSectionId} all="Select section" options={sectionOpts} />}
        </div>
        <Tabs value={tab} onChange={setTab} tabs={[{ key: "annual", label: "Annual Results & Ranks" }, { key: "config", label: "Weightages & Rules" }]} />
      </Panel>
      {tab === "annual" ? <AnnualResultsTab year={year} classId={classId} sectionId={sectionId} onCard={setCard} /> : <ConfigTab year={year} classId={classId} />}
    </>
  );
}
