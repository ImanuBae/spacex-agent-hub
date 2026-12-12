import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { z } from "zod";
import { demoOffers } from "@spacex/contracts";
import { hashPassword } from "../../services/identity/dist/password.js";
import { loadLearners } from "./load-learners.mjs";

const env = process.env;
const { SEED_ADMIN_EMAIL: adminEmail, DEMO_STUDENT_EMAIL: studentEmail } = env;
const demoEmail = z.email().refine(email => email.endsWith(".test"), "Demo email must end in .test");
demoEmail.parse(adminEmail);
demoEmail.parse(studentEmail);
const studentId = z.uuid().parse(env.DEMO_STUDENT_ID);
const branchId = z.uuid().parse(env.CHAT_BRANCH_ID);
const openCourses = env.DEMO_OPEN_COURSES === "true";
const ungrantedId = openCourses ? z.uuid().parse(env.DEMO_UNGRANTED_STUDENT_ID) : null;

function seed(service, database, command = "db:seed") {
  const result = spawnSync("npm", ["run", command], {
    cwd: `/app/services/${service}`, env: { ...env, DATABASE_URL: env[`${database}_DATABASE_URL`] }, stdio: "inherit",
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${service} ${command} failed`);
}
for (const service of ["identity", "org", "catalog"]) seed(service, service.toUpperCase());
if (openCourses) seed("catalog", "CATALOG", "db:seed:open-courses");

const identity = new pg.Pool({ connectionString: env.IDENTITY_DATABASE_URL });
const catalog = new pg.Pool({ connectionString: env.CATALOG_DATABASE_URL });
const classes = new pg.Pool({ connectionString: env.CLASS_DATABASE_URL });
async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await work(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
try {
  const admin = (await identity.query("SELECT id FROM accounts WHERE email=$1 AND active AND role='center_director'", [adminEmail])).rows[0];
  assert.equal(admin?.id, env.SEED_ADMIN_ID, "Demo admin must match the configured operations owner");
  const learners = [{ id: studentId, learnerId: "d1000000-0000-4000-8000-000000000001", email: studentEmail },
    ...(ungrantedId ? [{ id: ungrantedId, learnerId: "d1000000-0000-4000-8000-000000000002", email: "lms-no-access@example.test" }] : []),
    ...(env.DEMO_LOAD_STUDENTS === "true" ? loadLearners : [])];
  const passwordHash = await hashPassword(randomBytes(32).toString("hex"));
  const learnerName = openCourses ? "DEMO · Học viên LMS" : "DEMO · Học viên Python";
  await transaction(identity, async client => {
    for (const { id, email, learnerId } of learners) {
      await client.query(`INSERT INTO accounts(id,email,name,password_hash,role,branch_ids)
        VALUES($1,$2,$5,$3,'student',ARRAY[$4::uuid]) ON CONFLICT(id) DO NOTHING`, [id, email, passwordHash, branchId, learnerName]);
      const account = await client.query("SELECT 1 FROM accounts WHERE id=$1 AND email=$2 AND active AND role='student' AND $3=ANY(branch_ids)", [id, email, branchId]);
      assert.equal(account.rowCount, 1, "Demo student ID conflicts with an existing account");
      await client.query(`INSERT INTO learner_identities(account_id,learner_id,branch_id,verified_by)
        VALUES($1,$2,$3,$4) ON CONFLICT(account_id,learner_id) DO NOTHING`, [id, learnerId, branchId, admin.id]);
    }
  });
  if (openCourses) {
    await catalog.query(`UPDATE course_packages SET status='closed' WHERE status='active' AND code=ANY($1)`,
      [["GRAPHIC-8", "DATA-16", ...demoOffers.map(({ packageCode }) => packageCode)]]);
    console.log(`Open courses and ${learners.length} learner accounts seeded`);
  } else {
    await seedPythonClass();
    console.log(`Demo Python class and ${learners.length} learner accounts seeded`);
  }
} finally { await Promise.all([identity.end(), catalog.end(), classes.end()]); }

async function seedPythonClass() {
  const pkg = (await catalog.query(`SELECT id, course_id, session_count FROM course_packages WHERE code='DEMO-PYTHON-8'`)).rows[0];
  assert(pkg, "DEMO-PYTHON-8 package missing");
  await transaction(classes, async client => {
    const classId = "d2000000-0000-4000-8000-000000000001", teacherId = "d3000000-0000-4000-8000-000000000001";
    const inserted = await client.query(`INSERT INTO classes(id,code,name,course_id,package_id,branch_id,teacher_id,mode,
      online_url,capacity,minimum_size,registration_closes_at,decision_at,status,session_count)
      VALUES($1,'DEMO-PYTHON-ONLINE','DEMO · Python cơ bản',$2,$3,$4,$5,'online','https://example.test/python',
        12,0,clock_timestamp()+interval '10 days',clock_timestamp()+interval '11 days','OPEN',$6)
      ON CONFLICT(id) DO NOTHING`, [classId, pkg.course_id, pkg.id, branchId, teacherId, pkg.session_count]);
    if (inserted.rowCount) await client.query(`INSERT INTO sessions(id,class_id,teacher_id,starts_at,ends_at)
      SELECT gen_random_uuid(),$1,$2,start_at,start_at+interval '1 hour'
      FROM generate_series(now()+interval '12 days',now()+interval '12 days'+($3::int-1)*interval '1 day',interval '1 day') AS start_at`,
    [classId, teacherId, pkg.session_count]);
  });
}
