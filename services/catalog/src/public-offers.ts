export const sellableOffer = "(c.status='active' AND p.status='active' AND p.price_vnd>0 AND (c.code NOT LIKE 'OER-%' OR p.self_study))";
export const effectiveOffer = "p.effective_at<=statement_timestamp() AND c.effective_at<=statement_timestamp()";
export const listedOffer = `p.status='active' AND c.status='active' AND ${effectiveOffer}`;
export const publicOfferColumns = `p.id AS "packageId",p.code AS "packageCode",p.name AS "packageName",
  c.id AS "courseId",c.code AS "courseCode",c.name AS "courseName",c.goal,c.description,c.level,c.learning,
  c.delivery_modes AS "deliveryModes",c.branch_ids AS "branchIds",p.price_vnd AS "priceVnd",
  p.session_count AS "sessionCount",p.self_study AS "selfStudy",${sellableOffer} AS sellable`;
