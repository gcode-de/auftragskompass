export type InquiryValues = {
  eventDate: string;
  location: string;
  package: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
};
export type ReviewStand = {
  date: string;
  venue: string;
  package: string;
  contact: { name: string; email: string; phone: string } | null;
};
export type ReviewKey = keyof ReviewStand;
export function inquiryReview(original: InquiryValues, current: ReviewStand) {
  const contactName = [original.firstName, original.lastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
  const requested: Record<ReviewKey, string> = {
    date: original.eventDate.trim(),
    venue: original.location.trim(),
    package: original.package.trim(),
    contact: [contactName, original.email.trim(), original.phone.trim()]
      .filter(Boolean)
      .join(' · '),
  };
  const contact = current.contact;
  const normalize = (value: string) =>
    value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');
  const contactMatches =
    !!contact &&
    (!contactName || normalize(contactName) === normalize(contact.name)) &&
    (!original.email.trim() ||
      normalize(original.email) === normalize(contact.email)) &&
    (!original.phone.trim() ||
      normalize(original.phone) === normalize(contact.phone));
  const present: Record<ReviewKey, string> = {
    date: current.date,
    venue: current.venue,
    package: current.package,
    contact: contact
      ? [contact.name, contact.email, contact.phone].filter(Boolean).join(' · ')
      : '',
  };
  return (['date', 'venue', 'package', 'contact'] as const).map((key) => ({
    key,
    requested: requested[key],
    current: present[key],
    state: !requested[key]
      ? present[key]
        ? 'same'
        : 'missing'
      : (
            key === 'contact'
              ? contactMatches
              : normalize(requested[key]) === normalize(present[key])
          )
        ? 'same'
        : 'different',
  }));
}
export function inquiryFollowUp(rows: ReturnType<typeof inquiryReview>) {
  const labels: Record<ReviewKey, string> = {
    date: 'Veranstaltungsdatum',
    venue: 'Veranstaltungsort',
    package: 'gewünschtes Fotobox-Paket',
    contact: 'Kontaktdaten',
  };
  const missing = rows
    .filter((row) => row.state === 'missing')
    .map((row) => labels[row.key]);
  return missing.length
    ? 'Vielen Dank für Ihre Anfrage. Bitte teilen Sie uns noch folgende Angaben mit: ' +
        missing.join(', ') +
        '.'
    : '';
}
