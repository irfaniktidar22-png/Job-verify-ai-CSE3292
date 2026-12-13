import React, { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { apiRequest } from '../api/client';

let cachedDistricts = null;

export default function DistrictSelector({
  value,
  onChange,
  includeAllOption = false,
  label = 'District (All 64 Districts of Bangladesh)',
  className = '',
}) {
  const [divisions, setDivisions] = useState(cachedDistricts || []);

  useEffect(() => {
    if (cachedDistricts) return;
    apiRequest('/api/districts')
      .then((res) => {
        cachedDistricts = res.divisions || [];
        setDivisions(cachedDistricts);
      })
      .catch(() => {});
  }, []);

  return (
    <div className={className}>
      {label && (
        <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <MapPin className="h-3.5 w-3.5 text-emerald-700" />
          {label}
        </label>
      )}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
      >
        {includeAllOption && <option value="ALL">All 64 Districts (Bangladesh)</option>}
        {divisions.map((div) => (
          <optgroup key={div.division} label={`${div.division} Division (${div.districtCount} Districts)`}>
            {div.districts.map((dist) => (
              <option key={dist.name} value={dist.name}>
                {dist.name} — {dist.division}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
