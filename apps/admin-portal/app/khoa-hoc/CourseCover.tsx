import Image from "next/image";
import "./course-cover.css";

const spriteCovers = new Set(["DEMO-PYTHON", "DEMO-SQL", "DEMO-POWER-BI", "DEMO-FIGMA"]);
const openCourseCovers = new Set([
  "OER-BIZ-CS50BUSINESS", "OER-BIZ-FINANCE", "OER-BIZ-MICROECONOMICS", "OER-BIZ-STARTUP", "OER-BIZ-VENTURES",
  "OER-CODE-ALGORITHMS", "OER-CODE-ALGORITHMS-ADV", "OER-CODE-CS50CYBER", "OER-CODE-CS50P", "OER-CODE-CS50WEB", "OER-CODE-CS50X",
  "OER-DATA-COMPUTATIONAL", "OER-DATA-CS50AI", "OER-DATA-CS50R", "OER-DATA-CS50SQL", "OER-DATA-DEEP-LEARNING", "OER-DATA-STATISTICS",
  "OER-MATH-CALCULUS", "OER-MATH-LINEAR-ALGEBRA", "OER-MATH-PROBABILITY",
  "OER-CODE-CICD", "OER-CODE-CLOUD", "OER-CODE-CSS", "OER-CODE-DOCKER", "OER-CODE-HTML", "OER-CODE-JS",
  "OER-CODE-LINUX", "OER-CODE-NODE", "OER-CODE-REACT", "OER-CODE-REST", "OER-CODE-SPRING",
  "OER-DATA-EXCEL", "OER-DATA-PANDAS", "OER-DATA-POWERBI",
]);

export default function CourseCover({ code, sizes }: { code: string; sizes?: string }) {
  const art = openCourseCovers.has(code);
  return (
    <span
      className={art ? "course-cover course-cover-art" : "course-cover"}
      data-cover={!art && spriteCovers.has(code) ? code : undefined}
      aria-hidden="true"
    >
      {art && <Image src={`/course-covers/${code.toLowerCase()}-v6.webp`} alt="" fill sizes={sizes} unoptimized={!sizes} />}
      <span className="course-cover-brand" />
    </span>
  );
}
