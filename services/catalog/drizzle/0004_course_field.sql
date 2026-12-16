ALTER TABLE courses ADD COLUMN field varchar(80) DEFAULT '' NOT NULL;
--> statement-breakpoint
UPDATE courses SET field = CASE
    WHEN code LIKE 'OER-MATH-%' THEN 'Toán'
    WHEN code LIKE 'OER-DATA-%' OR code IN ('DEMO-SQL', 'DEMO-POWER-BI', 'DATA-ANALYSIS') THEN 'Dữ liệu'
    WHEN code LIKE 'OER-CODE-%' OR code IN ('DEMO-PYTHON', 'WEB-FULLSTACK') THEN 'Lập trình'
    WHEN code LIKE 'OER-BIZ-%' THEN 'Kinh doanh'
    WHEN code IN ('DEMO-FIGMA', 'GRAPHIC-DESIGN') THEN 'Thiết kế'
    WHEN code = 'OFFICE-BASIC' THEN 'Tin học văn phòng'
    ELSE field
END;
