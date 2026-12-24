import { randomUUID } from "node:crypto";
import pg from "pg";

const U = {
  web0: "https://cdn.cs50.net/web/2020/spring/lectures/0/lecture0-360p.mp4",
  web1: "https://cdn.cs50.net/web/2020/spring/lectures/1/lecture1-360p.mp4",
  web2: "https://cdn.cs50.net/web/2020/spring/lectures/2/lecture2-360p.mp4",
  web3: "https://cdn.cs50.net/web/2020/spring/lectures/3/lecture3-360p.mp4",
  web4: "https://cdn.cs50.net/web/2020/spring/lectures/4/lecture4-360p.mp4",
  web5: "https://cdn.cs50.net/web/2020/spring/lectures/5/lecture5-360p.mp4",
  web6: "https://cdn.cs50.net/web/2020/spring/lectures/6/lecture6-360p.mp4",
  web7: "https://cdn.cs50.net/web/2020/spring/lectures/7/lecture7-360p.mp4",
  web8: "https://cdn.cs50.net/web/2020/spring/lectures/8/lecture8-360p.mp4",
  csx1: "https://cdn.cs50.net/2025/fall/lectures/1/lecture1-360p.mp4",
  csx8: "https://cdn.cs50.net/2025/fall/lectures/8/lecture8-360p.mp4",
  csx9: "https://cdn.cs50.net/2025/fall/lectures/9/lecture9-360p.mp4",
  csx10: "https://cdn.cs50.net/2025/fall/lectures/10/lecture10-360p.mp4",
  py0: "https://cdn.cs50.net/python/2022/x/lectures/0/lecture0-360p.mp4",
  py2: "https://cdn.cs50.net/python/2022/x/lectures/2/lecture2-360p.mp4",
  py3: "https://cdn.cs50.net/python/2022/x/lectures/3/lecture3-360p.mp4",
  py4: "https://cdn.cs50.net/python/2022/x/lectures/4/lecture4-360p.mp4",
  py5: "https://cdn.cs50.net/python/2022/x/lectures/5/lecture5-360p.mp4",
  py6: "https://cdn.cs50.net/python/2022/x/lectures/6/lecture6-360p.mp4",
  py8: "https://cdn.cs50.net/python/2022/x/lectures/8/lecture8-360p.mp4",
  sql0: "https://cdn.cs50.net/sql/2023/x/lectures/0/lecture0-360p.mp4",
  sql1: "https://cdn.cs50.net/sql/2023/x/lectures/1/lecture1-360p.mp4",
  sql4: "https://cdn.cs50.net/sql/2023/x/lectures/4/lecture4-360p.mp4",
  sql6: "https://cdn.cs50.net/sql/2023/x/lectures/6/lecture6-360p.mp4",
  r1: "https://cdn.cs50.net/r/2024/x/lectures/1/lecture1-360p.mp4",
  r2: "https://cdn.cs50.net/r/2024/x/lectures/2/lecture2-360p.mp4",
  r4: "https://cdn.cs50.net/r/2024/x/lectures/4/lecture4-360p.mp4",
  r5: "https://cdn.cs50.net/r/2024/x/lectures/5/lecture5-360p.mp4",
  r6: "https://cdn.cs50.net/r/2024/x/lectures/6/lecture6-360p.mp4",
  r7: "https://cdn.cs50.net/r/2024/x/lectures/7/lecture7-360p.mp4",
  cy0: "https://cdn.cs50.net/cybersecurity/2023/x/lectures/0/lecture0-360p.mp4",
  cy2: "https://cdn.cs50.net/cybersecurity/2023/x/lectures/2/lecture2-360p.mp4",
  cy3: "https://cdn.cs50.net/cybersecurity/2023/x/lectures/3/lecture3-360p.mp4",
  biz0: "https://cdn.cs50.net/business/2025/x/lectures/0/lecture0-360p.mp4",
  biz4: "https://cdn.cs50.net/business/2025/x/lectures/4/lecture4-360p.mp4",
  biz5: "https://cdn.cs50.net/business/2025/x/lectures/5/lecture5-360p.mp4",
  biz6: "https://cdn.cs50.net/business/2025/x/lectures/6/lecture6-360p.mp4",
  biz7: "https://cdn.cs50.net/business/2025/x/lectures/7/lecture7-360p.mp4",
  biz8: "https://cdn.cs50.net/business/2025/x/lectures/8/lecture8-360p.mp4",
  ai0: "https://cdn.cs50.net/ai/2020/spring/lectures/0/lecture0-360p.mp4",
  ai1: "https://cdn.cs50.net/ai/2020/spring/lectures/1/lecture1-360p.mp4",
  ai2: "https://cdn.cs50.net/ai/2020/spring/lectures/2/lecture2-360p.mp4",
  ai3: "https://cdn.cs50.net/ai/2020/spring/lectures/3/lecture3-360p.mp4",
  ai4: "https://cdn.cs50.net/ai/2020/spring/lectures/4/lecture4-360p.mp4",
  ai5: "https://cdn.cs50.net/ai/2020/spring/lectures/5/lecture5-360p.mp4",
};

const DURATIONS = {
  [U.web0]: 7412, [U.web1]: 3195, [U.web2]: 4061, [U.web3]: 5944, [U.web4]: 6846,
  [U.web5]: 6685, [U.web6]: 6015, [U.web7]: 5638, [U.web8]: 5266,
  [U.ai0]: 6569, [U.ai1]: 6464, [U.ai2]: 6869, [U.ai3]: 6284, [U.ai4]: 6348, [U.ai5]: 6079,
  [U.csx1]: 8201, [U.csx8]: 7960, [U.csx9]: 7342, [U.csx10]: 3124,
  [U.py0]: 6326, [U.py2]: 4700, [U.py3]: 2675, [U.py4]: 5580, [U.py5]: 3054, [U.py6]: 5773, [U.py8]: 7697,
  [U.sql0]: 5995, [U.sql1]: 6320, [U.sql4]: 4760, [U.sql6]: 6180,
  [U.r1]: 5410, [U.r2]: 5780, [U.r4]: 4850, [U.r5]: 5120, [U.r6]: 4210, [U.r7]: 3105,
  [U.cy0]: 5190, [U.cy2]: 4980, [U.cy3]: 4860,
  [U.biz0]: 3510, [U.biz4]: 2970, [U.biz5]: 3340, [U.biz6]: 3420, [U.biz7]: 3290, [U.biz8]: 3480,
};

// Topic-matched direct MP4 streams (Harvard CS50 CC BY-NC-SA 4.0) for practice courses
const PRACTICE_VIDEOS = {
  "OER-CODE-CICD": [U.web7, U.web1, U.py5, U.r6, U.web8],
  "OER-CODE-CLOUD": [U.web8, U.biz5, U.sql6, U.biz7, U.cy2],
  "OER-CODE-DOCKER": [U.web8, U.web7, U.r7, U.cy3, U.biz8],
  "OER-CODE-HTML": [U.web0, U.csx8, U.biz6, U.web6, U.web5],
  "OER-CODE-CSS": [U.web0, U.web6, U.csx8, U.biz6, U.web5],
  "OER-CODE-JS": [U.web5, U.csx8, U.web6, U.web7, U.web0],
  "OER-CODE-REACT": [U.web6, U.web5, U.web0, U.web7, U.csx8],
  "OER-CODE-NODE": [U.web5, U.biz5, U.csx9, U.web7, U.web8],
  "OER-CODE-REST": [U.csx9, U.web3, U.biz5, U.web4, U.web7],
  "OER-CODE-SPRING": [U.web3, U.web4, U.py8, U.web7, U.web8],
  "OER-CODE-LINUX": [U.cy2, U.web1, U.csx1, U.web8, U.cy0],
  "OER-DATA-EXCEL": [U.r1, U.r2, U.r4, U.r5, U.biz0],
  "OER-DATA-PANDAS": [U.py6, U.py4, U.r2, U.r4, U.r5],
  "OER-DATA-POWERBI": [U.r5, U.r4, U.sql4, U.biz0, U.sql0],
};

function enrichModules(modules, videoList) {
  let idx = 0;
  let changed = false;
  const next = modules.map(mod => ({
    ...mod,
    lessons: (mod.lessons ?? []).map(lesson => {
      const currentIndex = idx++;
      const materials = (lesson.materials ?? []).map(mat => {
        if (mat.kind === "video" && !mat.durationSeconds && DURATIONS[mat.url]) {
          changed = true;
          return { ...mat, durationSeconds: DURATIONS[mat.url] };
        }
        return mat;
      });
      const hasVideo = materials.some(mat => mat.kind === "video");
      if (!hasVideo && videoList && videoList.length > 0) {
        const url = videoList[currentIndex % videoList.length];
        changed = true;
        materials.unshift({
          id: randomUUID(),
          title: `Video minh họa · ${lesson.title}`,
          kind: "video",
          url,
          published: true,
          ...(DURATIONS[url] ? { durationSeconds: DURATIONS[url] } : {}),
        });
      }
      return { ...lesson, materials };
    }),
  }));
  return { next, changed };
}

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required");
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("BEGIN");
  const { rows } = await client.query(`
    SELECT c.id, c.code, cc.modules, cc.published_modules
    FROM courses c
    JOIN course_curricula cc ON cc.course_id = c.id
  `);
  let updatedCourses = 0;
  for (const row of rows) {
    const videos = PRACTICE_VIDEOS[row.code];
    const pub = enrichModules(row.published_modules ?? [], videos);
    const draft = enrichModules(row.modules ?? [], videos);
    if (!pub.changed && !draft.changed) continue;
    // Keep video material IDs consistent between modules and published_modules
    const videoByLesson = new Map();
    for (const m of pub.next) {
      for (const l of m.lessons) {
        const v = l.materials.find(mat => mat.kind === "video");
        if (v) videoByLesson.set(l.id, v);
      }
    }
    const syncedDraft = draft.next.map(m => ({
      ...m,
      lessons: m.lessons.map(l => {
        const v = videoByLesson.get(l.id);
        if (!v) return l;
        return {
          ...l,
          materials: l.materials.map(mat => (mat.kind === "video" ? { ...v } : mat)),
        };
      }),
    }));
    await client.query(
      "UPDATE course_curricula SET modules=$2::jsonb, published_modules=$3::jsonb WHERE course_id=$1",
      [row.id, JSON.stringify(syncedDraft), JSON.stringify(pub.next)],
    );
    updatedCourses++;
  }
  await client.query("COMMIT");
  console.log(JSON.stringify({ updatedCourses }));
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
