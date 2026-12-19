export type Demand = { resourceId: string; quantity: number };
export type ResourceSet = { id: string; name: string; demand: Demand[] };
type Unit = {
  unitId: string;
  resourceId: string;
  available: boolean;
  reason: string | null;
  conflicts: unknown[];
};

export function suggestResources(
  sets: ResourceSet[],
  units: Unit[],
  hasDate: boolean,
  protectedUnits: Set<string>,
  selected = new Set<string>(),
) {
  if (!hasDate)
    return { units: [], reason: 'Zuerst ein Eventdatum eintragen.' };
  if (!sets.length)
    return {
      units: [],
      reason: 'Keine verknüpften Produktpositionen vorhanden.',
    };
  if (sets.length !== 1)
    return {
      units: [],
      reason: 'Mehrere Dokumente kommen infrage. Produkt manuell wählen.',
    };
  const demand = sets[0]!.demand;
  if (!demand.length)
    return { units: [], reason: 'Keine Ressourcen verknüpft.' };
  const result: string[] = [];
  for (const row of demand) {
    const matching = units.filter((unit) => unit.resourceId === row.resourceId);
    const already = matching.filter((unit) => selected.has(unit.unitId));
    if (
      already.some(
        (unit) => !unit.available || unit.reason || unit.conflicts.length,
      )
    )
      return {
        units: [],
        reason:
          'Eine gewählte Einheit ist belegt oder vorgemerkt. Auswahl prüfen.',
      };
    const free = matching.filter(
      (unit) =>
        unit.available &&
        !unit.reason &&
        !unit.conflicts.length &&
        !selected.has(unit.unitId) &&
        !protectedUnits.has(unit.unitId),
    );
    const need = Math.max(0, row.quantity - already.length);
    if (free.length < need)
      return {
        units: [],
        reason: 'Nicht genügend freie Einheiten ohne Konflikt verfügbar.',
      };
    result.push(...free.slice(0, need).map((unit) => unit.unitId));
  }
  return {
    units: result,
    reason: result.length
      ? ''
      : 'Die benötigten Einheiten sind bereits ausgewählt.',
  };
}
