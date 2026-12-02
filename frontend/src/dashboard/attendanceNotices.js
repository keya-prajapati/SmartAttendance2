export function buildStaffNotices(data, goMark, goRecords) {
  if (data.loading) return [];
  const records = data.records.filter((r) => r.date && r.status);
  const today = records.filter((r) => r.date === data.todayKey);
  const total = data.students.length;
  const out = [];
  if (total > 0 && today.length < total) out.push({ id: "unmarked", text: `${total - today.length} student${total - today.length === 1 ? "" : "s"} not marked today`, onClick: goMark });
  const absent = today.filter((r) => r.status === "absent").length;
  if (absent > 0) out.push({ id: "absent", text: `${absent} student${absent === 1 ? "" : "s"} absent today`, onClick: goRecords });
  return out;
}
