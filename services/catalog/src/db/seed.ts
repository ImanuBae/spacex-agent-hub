import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { demoOffers } from "@spacex/contracts";
import { coursePackages, courses } from "./schema.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
}

const pool = new pg.Pool({ connectionString });
const db = drizzle(pool);

try {
    await db
        .insert(courses)
        .values({
            code: "OFFICE-BASIC",
            name: "Tin học văn phòng cơ bản",
            field: "Tin học văn phòng",
            description: "Word, Excel, PowerPoint",
            goal: "Sử dụng Office trong công việc",
            level: "beginner",
            deliveryModes: ["onsite", "online"],
            branchIds: [],
            priceVnd: 1500000,
            status: "draft",
        })
        .onConflictDoNothing({ target: courses.code });

    // --- Thêm 3 khóa học nữa ---
    await db
        .insert(courses)
        .values({
            code: "GRAPHIC-DESIGN",
            name: "Thiết kế đồ hoạ với Canva & Photoshop",
            field: "Thiết kế",
            description: "Canva, Photoshop cơ bản, thiết kế banner",
            goal: "Tự thiết kế ấn phẩm truyền thông",
            level: "beginner",
            deliveryModes: ["onsite"],
            branchIds: [],
            priceVnd: 2000000,
            status: "active",
        })
        .onConflictDoNothing({ target: courses.code });

    await db
        .insert(courses)
        .values({
            code: "DATA-ANALYSIS",
            name: "Phân tích dữ liệu với Excel nâng cao",
            field: "Dữ liệu",
            description: "Pivot, Power Query, Dashboard",
            goal: "Xử lý và trực quan hóa dữ liệu",
            level: "intermediate",
            deliveryModes: ["onsite", "online"],
            branchIds: [],
            priceVnd: 3000000,
            status: "active",
        })
        .onConflictDoNothing({ target: courses.code });

    await db
        .insert(courses)
        .values({
            code: "WEB-FULLSTACK",
            name: "Lập trình Web Fullstack",
            field: "Lập trình",
            description: "HTML, CSS, JS, React, Node.js",
            goal: "Xây dựng ứng dụng web hoàn chỉnh",
            level: "advanced",
            deliveryModes: ["online"],
            branchIds: [],
            priceVnd: 5000000,
            status: "draft",
        })
        .onConflictDoNothing({ target: courses.code });

    const fields: Record<string, string> = { "DEMO-PYTHON": "Lập trình", "DEMO-SQL": "Dữ liệu", "DEMO-POWER-BI": "Dữ liệu", "DEMO-FIGMA": "Thiết kế" };
    await db.insert(courses).values(demoOffers.map(({ code, name, level, deliveryModes, description, goal, priceVnd }) => ({
        code, name, level, deliveryModes: [...deliveryModes], description, goal, priceVnd, branchIds: [],
        field: fields[code] ?? "",
        status: "active", policyText: "DEMO · Khóa học mẫu dùng trong danh mục thử nghiệm.",
    }))).onConflictDoNothing({ target: courses.code });

    const seedCourses = await db
        .select({ id: courses.id, code: courses.code })
        .from(courses)
        .where(inArray(courses.code, ["OFFICE-BASIC", "GRAPHIC-DESIGN", "DATA-ANALYSIS", ...demoOffers.map(offer => offer.code)]));

    const courseMap = new Map(seedCourses.map((c) => [c.code, c.id]));
    function courseId(code: string) {
        const id = courseMap.get(code);
        if (!id) throw new Error(`Seed course not found: ${code}`);
        return id;
    }

    // --- Thêm 3 gói ---
    await db
        .insert(coursePackages)
        .values([
            {
                courseId: courseId("OFFICE-BASIC"),
                code: "OFFICE-12",
                name: "Gói 12 buổi",
                sessionCount: 12,
                priceVnd: 1500000,
                status: "draft",
            },
            {
                courseId: courseId("GRAPHIC-DESIGN"),
                code: "GRAPHIC-8",
                name: "Gói 8 buổi",
                sessionCount: 8,
                priceVnd: 2000000,
                status: "active",
            },
            {
                courseId: courseId("DATA-ANALYSIS"),
                code: "DATA-16",
                name: "Gói 16 buổi chuyên sâu",
                sessionCount: 16,
                priceVnd: 3000000,
                status: "active",
            },
            ...demoOffers.map(({ code, packageCode, sessions, priceVnd }) => ({
                courseId: courseId(code), code: packageCode, name: `Gói ${sessions} buổi`,
                sessionCount: sessions, priceVnd, status: "active" as const,
                policyText: "DEMO · Học phí áp dụng cho toàn bộ số buổi của gói.",
            })),
        ])
        .onConflictDoNothing({ target: coursePackages.code });

    console.log("Seed completed: 8 course codes, 7 package codes");
} finally {
    await pool.end();
}

