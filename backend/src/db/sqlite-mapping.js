export function toSqliteBool(booleanValue) {
  if (booleanValue) {
    return 1;
  }
  return 0;
}

export function fromSqliteBool(intValue) {
  return intValue === 1;
}

export function mapRows(rows, mapRow) {
  const results = [];
  for (let index = 0; index < rows.length; index = index + 1) {
    results.push(mapRow(rows[index]));
  }
  return results;
}
