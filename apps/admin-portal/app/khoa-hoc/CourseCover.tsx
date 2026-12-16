import Image from "next/image";
import "./course-cover.css";

const spriteCovers = new Set(["DEMO-PYTHON", "DEMO-SQL", "DEMO-POWER-BI", "DEMO-FIGMA"]);
const openCourseCovers = new Set([
  "OER-BIZ-CS50BUSINESS", "OER-BIZ-FINANCE", "OER-BIZ-MICROECONOMICS", "OER-BIZ-STARTUP", "OER-BIZ-VENTURES",
  "OER-CODE-ALGORITHMS", "OER-CODE-ALGORITHMS-ADV", "OER-CODE-CS50CYBER", "OER-CODE-CS50P", "OER-CODE-CS50WEB", "OER-CODE-CS50X",
  "OER-DATA-COMPUTATIONAL", "OER-DATA-CS50AI", "OER-DATA-CS50R", "OER-DATA-CS50SQL", "OER-DATA-DEEP-LEARNING", "OER-DATA-STATISTICS",
  "OER-MATH-CALCULUS", "OER-MATH-LINEAR-ALGEBRA", "OER-MATH-PROBABILITY",
]);

export default function CourseCover({ code }: { code: string }) {
  if (openCourseCovers.has(code)) {
    return (
      <span className="course-cover course-cover-art" aria-hidden="true">
        <Image src={`/course-covers/${code.toLowerCase()}-v2.webp`} alt="" fill unoptimized />
      </span>
    );
  }

  return <span className="course-cover" data-cover={spriteCovers.has(code) ? code : undefined} aria-hidden="true" />;
}
