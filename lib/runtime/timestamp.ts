const RFC3339_TIMESTAMP =
  /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/;

function daysInMonth(year: number, month: number) {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * PostgreSQL serializes timestamptz values with an explicit numeric offset,
 * while browser-created values commonly use Z. Both are valid RFC 3339 wire
 * timestamps and must survive runtime validation.
 */
export function isRfc3339Timestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 20 || value.length > 35) {
    return false;
  }
  const match = RFC3339_TIMESTAMP.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return (
    day <= daysInMonth(year, month) &&
    Number.isFinite(Date.parse(value))
  );
}
