import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { CourseInput, CurriculumInput, isOpenCourse } from "@spacex/contracts";

const price = 1_000;
const lessonsPerModule = 25;
const offers = JSON.parse(await readFile(new URL("./open-courses.json", import.meta.url), "utf8"));
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const lessonCount = offers.reduce((sum, offer) => sum + offer.lessons.length, 0);
if (offers.length !== 20 || lessonCount !== 536 || !offers.every(offer => isOpenCourse(offer.code) && offer.lessons.length)
    || new Set(offers.map(offer => offer.code)).size !== offers.length) {
  throw new Error("Expected 20 distinct open courses with 536 lessons");
}

function material(title, url, kind = "link") {
  return { id: randomUUID(), title, url, kind, published: true };
}

function curriculum(offer) {
  const lessons = offer.lessons.map(({ title, video, page, documents }, index) => ({
    id: randomUUID(), title, published: true,
    body: `Bài giảng tiếng Anh từ ${offer.source}. Học liệu được giới thiệu theo giấy phép CC BY-NC-SA 4.0.`,
    materials: [
      ...(video ? [material(title, video, "video")] : []),
      material("Bài học tại nguồn", page),
      ...documents.map(([url, label]) => material(label, url)),
      ...(index % lessonsPerModule === 0 ? [
        ...offer.documents.map(([url, label]) => material(label, url)),
        material("Giáo trình gốc", offer.url),
        material("Giấy phép học liệu", offer.license),
      ] : []),
    ],
  }));
  const modules = [];
  for (let start = 0; start < lessons.length; start += lessonsPerModule) {
    modules.push({
      id: randomUUID(), published: true,
      title: lessons.length > lessonsPerModule ? `Bài ${start + 1}–${Math.min(start + lessonsPerModule, lessons.length)}` : "Bài giảng",
      lessons: lessons.slice(start, start + lessonsPerModule),
    });
  }
  return JSON.stringify(CurriculumInput.parse({ version: 0, publish: true, modules }).modules);
}

const imports = offers.map(offer => ({ ...offer, modules: curriculum(offer) }));
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("BEGIN");
  for (const { code, name, level, field, goal, source, lessons, modules } of imports) {
    const policy = "Học liệu mở phi thương mại. Giá hiển thị chỉ dùng trong demo.";
    await client.query(`INSERT INTO courses(code,name,description,level,goal,delivery_modes,price_vnd,status,policy_text,field)
      VALUES($1,$2,$3,$4,$5,ARRAY['online'],$6,'active',$7,$8)
      ON CONFLICT(code) DO UPDATE SET field=EXCLUDED.field,updated_at=statement_timestamp()
      WHERE courses.field='' AND EXCLUDED.field<>''`,
    [code, name, `Video và tài liệu tiếng Anh từ ${source}. ${policy}`, level, goal, price, policy, CourseInput.shape.field.unwrap().parse(field)]);
    const { rows: [{ id }] } = await client.query("SELECT id FROM courses WHERE code=$1", [code]);
    await client.query(`INSERT INTO course_packages(course_id,code,name,session_count,price_vnd,status,policy_text)
      VALUES($1,$2,'Học liệu mở',$3,$4,'active',$5) ON CONFLICT(code) DO NOTHING`,
    [id, `${code}-ONLINE`, lessons.length, price, policy]);
    await client.query(`INSERT INTO course_curricula(course_id,version,modules,published_version,published_modules)
      VALUES($1,1,$2,1,$2) ON CONFLICT(course_id) DO NOTHING`, [id, modules]);
  }
  await client.query("COMMIT");
  console.log(`Open course catalog ready: ${imports.length} courses, ${lessonCount} lessons.`);
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
