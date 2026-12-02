import { useCallback, useEffect, useMemo, useState } from "react";
import { Users, ClipboardCheck, Bell, Settings, UserCircle } from "lucide-react";
import { api, toList, Shell, Panel, StatCards, RefreshButton, dash, fmtDate } from "./DashboardShared";
import { SettingsPage } from "./DashboardPages";

const NAV = [
  { key: "overview", label: "My Children", icon: Users },
  { key: "attendance", label: "Attendance History", icon: ClipboardCheck },
  { key: "notifications", label: "Notifications", icon: Bell },
  { key: "profile", label: "Profile", icon: UserCircle },
  { key: "settings", label: "Settings", icon: Settings },
];

export default function ParentDashboard({ user, onUserChange, onLogout }) {
  const [children, setChildren] = useState([]);
  const [history, setHistory] = useState([]);
  const [parentNotifications, setParentNotifications] = useState([]);
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const loadChildren = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const rows = toList(await api("/parents/me/children"));
      setChildren(rows);
      setSelected((current) => rows.some((r) => String(r.studentId) === current) ? current : String(rows[0]?.studentId || ""));
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);
  const loadNotifications = useCallback(async () => {
    try {
      const data = await api("/notifications?limit=100");
      setParentNotifications((data.notifications || []).filter((n) => n.type === "Absence"));
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) loadChildren(); });
    return () => { active = false; };
  }, [loadChildren]);
  useEffect(() => {
    if (page !== "notifications") return;
    let active = true;
    queueMicrotask(() => { if (active) loadNotifications(); });
    return () => { active = false; };
  }, [page, loadNotifications]);
  useEffect(() => {
    if (!selected) return undefined;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setBusy(true);
      api(`/parents/me/children/${encodeURIComponent(selected)}/attendance`)
        .then((rows) => { if (active) setHistory(toList(rows)); })
        .catch((e) => { if (active) { setHistory([]); setError(e.message); } })
        .finally(() => { if (active) setBusy(false); });
    });
    return () => { active = false; };
  }, [selected]);
  const child = children.find((c) => String(c.studentId) === selected);
  const absenceCount = history.filter((r) => r.Status === "Absent").length;
  const attendance = child?.percentage == null ? "—" : `${child.percentage}%`;
  const notices = useMemo(() => children.filter((c) => c.latestAbsence).map((c) => ({ id: `absence-${c.studentId}`, text: `${c.name} was absent on ${fmtDate(c.latestAbsence)}`, onClick: () => { setSelected(String(c.studentId)); setPage("attendance"); } })), [children]);
  const cards = [
    { label: "Linked children", value: loading ? "…" : children.length, tone: "accent" },
    { label: "Attendance", value: loading ? "…" : attendance, tone: "ok" },
    { label: "Absences recorded", value: busy ? "…" : absenceCount, tone: "bad" },
    { label: "Latest absence", value: child?.latestAbsence ? fmtDate(child.latestAbsence) : "—", tone: "gold" },
  ];
  const open = (key) => setPage(key);
  return <Shell nav={NAV} page={page} onPage={open} user={user} onLogout={onLogout} notices={notices}>
    {error && <div className="dash-error" role="alert"><span>{error}</span><button onClick={loadChildren}>Retry</button></div>}
    {page === "settings" || page === "profile" ? <SettingsPage user={user} onUserChange={onUserChange} onLogout={onLogout} /> : <>
      {page === "overview" && <>
        <StatCards items={cards} />
        <Panel title="My children" sub="Only students linked to your parent account are shown." right={<RefreshButton onClick={loadChildren} busy={loading} />}>
          {loading ? <div className="dash-empty">Loading linked children…</div> : !children.length ? <div className="dash-empty">No children are linked to this account yet. Contact the school office.</div> : <div className="dash-table-wrap"><table className="dash-table"><thead><tr><th>Student</th><th>Class</th><th>Section</th><th>Attendance</th><th>Present</th><th>Absent</th><th /></tr></thead><tbody>{children.map((c) => <tr key={c.studentId}><td className="strong">{c.name}<small className="dash-muted">Roll {c.rollNumber}</small></td><td>{dash(c.className || c.classNumber)}</td><td>{dash(c.section)}</td><td>{c.percentage == null ? "—" : `${c.percentage}%`}</td><td>{c.present}</td><td>{c.absent}</td><td><button className="dash-ghost-btn sm" onClick={() => { setSelected(String(c.studentId)); setPage("attendance"); }}>View attendance</button></td></tr>)}</tbody></table></div>}
        </Panel>
      </>}
      {page === "attendance" && <Panel title="Attendance history" sub="Attendance records for your linked children." right={<label className="dash-field"><span>Child</span><select value={selected} onChange={(e) => setSelected(e.target.value)}>{children.map((c) => <option key={c.studentId} value={c.studentId}>{c.name} · {c.className || c.classNumber}-{c.section}</option>)}</select></label>}>
        {!children.length ? <div className="dash-empty">No linked children are available.</div> : busy ? <div className="dash-empty">Loading attendance…</div> : !history.length ? <div className="dash-empty">No attendance has been recorded yet.</div> : <div className="dash-table-wrap"><table className="dash-table"><thead><tr><th>Date</th><th>Class</th><th>Section</th><th>Subject</th><th>Period</th><th>Status</th></tr></thead><tbody>{history.map((r) => <tr key={r.AttendanceID}><td>{fmtDate(r.Date)}</td><td>{dash(r.ClassNumber)}</td><td>{dash(r.SectionName)}</td><td>{dash(r.Subject)}</td><td>{dash(r.Period)}</td><td><span className={`dash-pill ${String(r.Status).toLowerCase()}`}>{r.Status}</span></td></tr>)}</tbody></table></div>}
      </Panel>}
      {page === "notifications" && <Panel title="Absence notifications" sub="In-app notices created from recorded attendance." right={<RefreshButton onClick={loadNotifications} busy={false} />}>
        {!parentNotifications.length ? <div className="dash-empty">There are no recent absence notifications.</div> : <div className="dash-stack">{parentNotifications.map((n) => <div className="dash-action" key={n.id}><strong>{n.title}</strong><span>{n.message}</span><small>{n.createdAt}</small>{!n.isRead && <button className="dash-link-btn" onClick={async () => { try { await api(`/notifications/${n.id}/read`, { method: "PATCH" }); setParentNotifications((items) => items.map((item) => item.id === n.id ? { ...item, isRead: true } : item)); } catch (e) { setError(e.message); } }}>Mark as read</button>}</div>)}</div>}
      </Panel>}
    </>}
  </Shell>;
}
