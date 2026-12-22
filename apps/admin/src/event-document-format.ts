// DESIGN-95 (UX-Review Nr. 47): the tenant-zone formatters shared by the
// document list and the payment form. Pure functions, no component state.
export function date(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium',
    timeZone,
  }).format(new Date(value));
}
// A stored deadline is already a tenant-local calendar day. Parsing it as an
// instant would shift it west of UTC, so it is formatted from its parts.
export function plainDate(value: string) {
  const [year, month, day] = value.split('-');
  return day + '.' + month + '.' + year;
}
// An acceptance instant is a real point in time, read in the tenant zone.
export function stamp(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(value));
}
