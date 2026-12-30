import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

let cachedDivisions = null;

export default function DistrictSelector({
  value,
  onChange,
  includeAllOption = false,
  label = 'District (Bangladesh)',
  className = '',
  id = 'district',
  name = 'district',
  disabled = false,
}) {
  const [divisions, setDivisions] = useState(cachedDivisions || []);

  useEffect(() => {
    if (cachedDivisions) return;
    apiRequest('/api/districts')
      .then((res) => {
        cachedDivisions = res.divisions || [];
        setDivisions(cachedDivisions);
      })
      .catch(() => {});
  }, []);

  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-1 block text-xs font-medium text-gray-700">
          {label}
        </label>
      )}
      <select
        id={id}
        name={name}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500"
      >
        {includeAllOption && <option value="ALL">All 64 Districts</option>}
        {divisions.map((div) => (
          <optgroup key={div.division} label={`${div.division} Division (${div.districtCount})`}>
            {div.districts.map((dist) => (
              <option key={dist.name} value={dist.name}>
                {dist.name} ({dist.division})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
