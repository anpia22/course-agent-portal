// Placeholders a template may use, filled in for each student before sending
export const PLACEHOLDERS = [
  ['student_name', "The student's name"],
  ['staff_name', 'Your name'],
  ['university', "The student's university"],
  ['course', "The student's course"],
];

// A placeholder with no value is left as it is, so it can be seen and replaced by hand
export const fillTemplate = (text, values) => String(text || '').replace(
  /\{\{\s*(\w+)\s*\}\}/g,
  (match, key) => values[key] || match
);
