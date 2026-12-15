export const DOC_TYPE_OPTIONS = [
  { value: 'NID_FRONT', label: 'NID Card (Front)' },
  { value: 'NID_BACK', label: 'NID Card (Back)' },
  { value: 'SSC_HSC_CERTIFICATE', label: 'SSC / HSC Certificate' },
  { value: 'UNIVERSITY_DEGREE', label: 'University Degree / Transcript' },
  { value: 'EXPERIENCE_LETTER', label: 'Job Experience Letter' },
  { value: 'OTHER', label: 'Other Document' },
];

export function formatDocType(docType) {
  const match = DOC_TYPE_OPTIONS.find((item) => item.value === docType);
  return match ? match.label : docType;
}
