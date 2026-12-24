import type { CatalogInsightsSource, CourseInsights, InsightEnrollment, InsightIdentity, InsightMovement, InsightsFilter } from "@spacex/contracts";

const day = (at: string) => new Date(Date.parse(at) + 7 * 3600000).toISOString().slice(0, 10);
const shift = (date: string, n: number) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
const ratio = (n: number, d: number) => d ? n / d : null;
const distinct = <T>(rows: T[], key: (row: T) => string | null) => new Set(rows.map(key).filter(k => k !== null)).size;

export function courseInsights(f: InsightsFilter, catalog: CatalogInsightsSource, enrollments: InsightEnrollment[],
  movements: InsightMovement[], identities: InsightIdentity[], branches: string[] | null, now = Date.now()): CourseInsights {
  const scoped = branches !== null;
  const course = (id: string) => !f.courseId || f.courseId === id;
  const pack = (id: string) => !f.packageId || f.packageId === id;
  const branch = (id: string | null) => !scoped || id !== null && branches.includes(id);
  const names = new Map(catalog.courses.map(c => [c.id, c.name]));
  const allViews = catalog.views.filter(v => v.dataset === f.dataset);
  const aliases = new Map<string, Set<string>>();
  for (const v of allViews) if (v.visitorId && v.accountId) {
    const ids = aliases.get(v.visitorId) ?? new Set<string>(); ids.add(v.accountId); aliases.set(v.visitorId, ids);
  }
  const viewer = (v: typeof allViews[number]) => v.accountId ? "a:" + v.accountId : v.visitorId
    ? aliases.get(v.visitorId)?.size === 1 ? "a:" + [...aliases.get(v.visitorId)!][0] : "b:" + v.visitorId : null;
  const viewMap = new Map(allViews.map(v => [v.id, v]));
  const allOrders = enrollments.filter(e => e.dataset === f.dataset && branch(e.branchId) && course(e.courseId) && pack(e.packageId) &&
    (!f.classId || f.classId === e.classId));
  const orders = allOrders.filter(e => !f.source || (e.journeyId && viewMap.get(e.journeyId)?.source === f.source));
  const byId = new Map(orders.map(e => [e.id, e]));
  const inRange = (at: string | null, start = f.start, end = f.end) => at !== null && day(at) >= start && day(at) <= end;
  const countDays = Math.round((Date.parse(f.end) - Date.parse(f.start)) / 86400000) + 1;
  const previousStart = shift(f.start, -countDays), previousEnd = shift(f.start, -1);
  const views = (start: string, end: string) => allViews.filter(v => inRange(v.at, start, end) && course(v.courseId) && pack(v.packageId) && (!f.source || f.source === v.source));
  const favoriteBalance = (end: string) => {
    const states = new Map<string, boolean>();
    for (const e of catalog.favorites) if (e.dataset === f.dataset && course(e.courseId) && day(e.at) <= end)
      states.set(e.accountId + "/" + e.courseId, e.active);
    return [...states.values()].filter(Boolean).length;
  };
  const cash = (start: string, end: string, courseId?: string) => {
    let received = 0n, refunded = 0n;
    for (const m of movements) if (m.dataset === f.dataset && inRange(m.at, start, end) && branch(m.branchId)) {
      const e = m.enrollmentId && byId.get(m.enrollmentId);
      if (e && (!courseId || e.courseId === courseId)) { received += BigInt(m.received); refunded += BigInt(m.refunded); }
    }
    return { received: String(received), refunded: String(refunded), net: String(received - refunded) };
  };
  const totals = (start: string, end: string): CourseInsights["totals"] => {
    const rows = views(start, end), measured = end >= day(catalog.measuredSince);
    return { views: scoped || !measured ? null : rows.length, viewers: scoped || !measured ? null : distinct(rows, viewer),
      favorites: scoped || !measured ? null : favoriteBalance(end),
      confirmed: orders.filter(e => inRange(e.confirmedAt, start, end)).length, net: cash(start, end).net };
  };
  const currentViews = views(f.start, f.end);
  const identified = currentViews.filter(v => viewer(v) !== null);
  const frequencies = new Map<string, { n: number; sessions: Set<string> }>();
  for (const v of identified) {
    const id = viewer(v)!, row = frequencies.get(id) ?? { n: 0, sessions: new Set<string>() };
    row.n++; if (v.sessionId) row.sessions.add(v.sessionId); frequencies.set(id, row);
  }
  const frequency = [...frequencies.values()];
  const returning = frequency.filter(v => v.sessions.size >= 2).length;
  const cohorts = new Map<string, typeof allViews[number]>();
  // Choose the first eligible view before applying the source filter.
  for (const v of allViews) if (inRange(v.at) && course(v.courseId) && pack(v.packageId) && viewer(v) && v.availability === "available") {
    const key = viewer(v) + "/" + v.packageId;
    if (!cohorts.has(key)) cohorts.set(key, v);
  }
  const people = new Map<string, { source: typeof allViews[number]["source"]; stage: number; pending: boolean; at: string }>();
  for (const first of cohorts.values()) {
    const until = Date.parse(first.at) + 7 * 86400000;
    const within = (at: string | null, after: string) => at !== null && Date.parse(at) >= Date.parse(after) && Date.parse(at) <= until;
    let stage = 0;
    for (const e of allOrders) {
      const linked = e.journeyId && viewMap.get(e.journeyId);
      if (!linked || e.packageId !== first.packageId || linked.packageId !== first.packageId || viewer(linked) !== viewer(first) || !within(e.previewAt, first.at)) continue;
      let depth = 1;
      if (within(e.orderedAt, e.previewAt!)) {
        depth = 2;
        if (within(e.confirmedAt, e.orderedAt!)) depth = 3;
      }
      stage = Math.max(stage, depth);
    }
    const key = viewer(first) + "/" + first.courseId, old = people.get(key);
    const pending = until > now;
    if (!old || Number(old.pending) > Number(pending) || old.pending === pending && stage > old.stage)
      people.set(key, { source: first.source, stage, pending, at: first.at });
  }
  const mature = [...people.values()].filter(p => !p.pending && (!f.source || p.source === f.source));
  const eligible = mature.length, confirmed = mature.filter(p => p.stage === 3).length;
  const funnelAvailable = !scoped && f.end >= day(catalog.measuredSince);
  const daily: CourseInsights["daily"] = [];
  if (!scoped) for (let d = f.start; d <= f.end; d = shift(d, 1)) {
    if (d < day(catalog.measuredSince)) continue;
    const rows = currentViews.filter(v => day(v.at) === d);
    const favorites = catalog.favorites.filter(e => e.dataset === f.dataset && course(e.courseId) && day(e.at) === d);
    daily.push({ day: d, views: rows.length, viewers: distinct(rows, viewer), favorites: favoriteBalance(d),
      added: favorites.filter(e => e.active).length, removed: favorites.filter(e => !e.active).length });
  }
  const courses = catalog.courses.filter(c => course(c.id) && (!f.packageId || catalog.packages.some(p => p.id === f.packageId && p.courseId === c.id))).map(c => {
    const rows = currentViews.filter(v => v.courseId === c.id);
    return { ...c, views: scoped ? 0 : rows.length, viewers: scoped ? 0 : distinct(rows, viewer),
      confirmed: orders.filter(e => e.courseId === c.id && inRange(e.confirmedAt)).length, ...cash(f.start, f.end, c.id) };
  }).sort((a, b) => b.views - a.views || b.confirmed - a.confirmed);
  return {
    updatedAt: new Date(now).toISOString(), measuredSince: catalog.measuredSince,
    coveredDays: Math.max(0, Math.round((Date.parse(f.end) - Date.parse(day(catalog.measuredSince) > f.start ? day(catalog.measuredSince) : f.start)) / 86400000) + 1),
    periodDays: countDays, scope: scoped ? "Chỉ đăng ký và dòng tiền thuộc chi nhánh được cấp. Lượt xem, yêu thích và phễu chưa gắn chi nhánh được ẩn." : "Toàn trung tâm",
    favoriteScope: "Yêu thích theo khóa, không lọc theo gói hoặc nguồn.", funnelAvailable,
    unassignedReceived: !scoped && !f.courseId && !f.packageId && !f.source ? String(movements.filter(m => m.dataset === f.dataset && !m.enrollmentId && inRange(m.at)).reduce((s, m) => s + BigInt(m.received), 0n)) : "0",
    totals: totals(f.start, f.end), previous: totals(previousStart, previousEnd), daily, courses,
    packages: catalog.packages.filter(p => course(p.courseId)),
    viewers: { accounts: scoped ? 0 : [...frequencies.keys()].filter(k => k.startsWith("a:")).length,
      browsers: scoped ? 0 : [...frequencies.keys()].filter(k => k.startsWith("b:")).length,
      identifiedViews: scoped ? 0 : identified.length, average: scoped ? null : ratio(identified.length, frequencies.size),
      once: scoped ? 0 : frequency.filter(v => v.n === 1).length, twice: scoped ? 0 : frequency.filter(v => v.n >= 2 && v.n <= 3).length,
      often: scoped ? 0 : frequency.filter(v => v.n >= 4).length, returning: scoped ? 0 : returning, returnRate: scoped ? null : ratio(returning, frequencies.size) },
    funnel: { eligible: funnelAvailable ? eligible : 0, preview: funnelAvailable ? mature.filter(p => p.stage >= 1).length : 0,
      ordered: funnelAvailable ? mature.filter(p => p.stage >= 2).length : 0, confirmed: funnelAvailable ? confirmed : 0,
      pending: funnelAvailable ? [...people.values()].filter(p => p.pending && (!f.source || p.source === f.source)).length : 0,
      rate: funnelAvailable ? ratio(confirmed, eligible) : null, unlinked: orders.filter(e => inRange(e.confirmedAt) && (!e.journeyId || !viewMap.has(e.journeyId))).length,
      open: scoped ? 0 : currentViews.filter(v => v.availability === "open").length },
    sources: ["home", "catalog", "search", "advisor", "direct", "unknown"].map(source => {
      const cohort = mature.filter(p => p.source === source), converted = cohort.filter(p => p.stage === 3).length;
      return { source: source as typeof allViews[number]["source"], views: scoped ? 0 : currentViews.filter(v => v.source === source).length,
        eligible: funnelAvailable ? cohort.length : 0, confirmed: funnelAvailable ? converted : 0, rate: funnelAvailable ? ratio(converted, cohort.length) : null };
    }),
    availability: scoped ? [] : courses.map(c => ({ courseId: c.id, name: c.name,
      ...Object.fromEntries(["available", "full", "no_class", "closed", "unknown", "open"].map(k => [k, currentViews.filter(v => v.courseId === c.id && v.availability === k).length]))
    })) as CourseInsights["availability"],
    activation: courses.map(c => {
      const people = new Map<string, { started: boolean; activity: Set<string> }>();
      for (const e of orders) {
        const identity = identities.find(i => i.learnerId === e.learnerId && i.branchId === e.branchId);
        if (e.courseId !== c.id || !inRange(e.effectiveAt) || !catalog.measurable.includes(c.id) || Date.parse(e.effectiveAt!) + 7 * 86400000 > now) continue;
        const person = e.learnerId ?? e.id;
        const rows = catalog.activities.filter(a => identity && a.accountId === identity.accountId && a.courseId === c.id &&
          Date.parse(a.at) >= Date.parse(e.effectiveAt!) && Date.parse(a.at) <= Date.parse(e.effectiveAt!) + 7 * 86400000);
        const row = people.get(person) ?? { started: false, activity: new Set<string>() };
        row.started ||= rows.length > 0; rows.forEach(a => row.activity.add(a.at)); people.set(person, row);
      }
      const started = [...people.values()].filter(p => p.started).length;
      const sessions = [...people.values()].map(p => {
        const times = [...p.activity].map(Date.parse).sort((a, b) => a - b);
        return times.filter((t, i) => i === 0 || t - times[i - 1] > 1800000).length;
      });
      return { courseId: c.id, name: names.get(c.id)!, eligible: people.size, started, rate: ratio(started, people.size), sessions: {
        zero: sessions.filter(n => n === 0).length, once: sessions.filter(n => n === 1).length,
        twice: sessions.filter(n => n >= 2 && n <= 3).length, often: sessions.filter(n => n >= 4).length,
      } };
    }),
  };
}
