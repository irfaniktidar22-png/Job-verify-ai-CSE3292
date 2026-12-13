const express = require('express');
const { getDb } = require('../db/database');
const { DIVISIONS, ALL_DISTRICTS, TOTAL_DISTRICTS } = require('../data/bangladeshDistricts');

const router = express.Router();

router.get('/', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT district, division,
             COUNT(*) AS total,
             SUM(CASE WHEN status = 'VERIFIED' THEN 1 ELSE 0 END) AS verified,
             SUM(CASE WHEN status = 'FLAGGED' THEN 1 ELSE 0 END) AS flagged,
             SUM(CASE WHEN status = 'UNDER_REVIEW' THEN 1 ELSE 0 END) AS under_review,
             SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending,
             SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected
      FROM verifications
      GROUP BY district, division
    `)
    .all();

  const statsMap = new Map(rows.map((r) => [r.district, r]));

  const districtsWithStats = ALL_DISTRICTS.map((d) => {
    const stat = statsMap.get(d.name);
    return {
      ...d,
      stats: stat
        ? {
            total: stat.total,
            verified: stat.verified,
            flagged: stat.flagged,
            underReview: stat.under_review,
            pending: stat.pending,
            rejected: stat.rejected,
          }
        : { total: 0, verified: 0, flagged: 0, underReview: 0, pending: 0, rejected: 0 },
    };
  });

  const divisionsWithStats = DIVISIONS.map((div) => {
    const divDistricts = districtsWithStats.filter((d) => d.division === div.division);
    const totalCases = divDistricts.reduce((s, d) => s + d.stats.total, 0);
    const verifiedCases = divDistricts.reduce((s, d) => s + d.stats.verified, 0);
    return {
      division: div.division,
      districtCount: divDistricts.length,
      totalCases,
      verifiedCases,
      districts: divDistricts,
    };
  });

  return res.json({
    totalDistricts: TOTAL_DISTRICTS,
    totalDivisions: DIVISIONS.length,
    activeDistrictsCount: rows.length,
    divisions: divisionsWithStats,
    districts: districtsWithStats,
  });
});

module.exports = router;
