import { useId, useRef, useState } from 'react';
import type { Condition, LayoutItem } from './inquiry-form-style.js';

// FORM-03: Bookitup's Formular tab. Elements are reordered by dragging or
// with the arrow buttons, edited inline and removed; removed fields, text
// elements and ready-made layouts are added from the toolbar. The fields the
// intake needs (locked) stay in the form and required.

export type DefinitionField = {
  name: string;
  label: string;
  type: string;
  required: boolean;
  locked: boolean;
};
const texts = {
  heading: 'Überschrift',
  label: 'Etikette',
  paragraph: 'Absatz',
} as const;
// FORM-05b: a step starts a new page of the form; at most ten.
const stepLimit = 10;
// FORM-05c: conditions wait for an earlier own choice.
type Choice = Extract<LayoutItem, { kind: 'custom' }>;
const answersOf = (source: Choice) =>
  source.type === 'checkbox' ? ['Ja'] : source.options;
const sourcesBefore = (layout: LayoutItem[], index: number) =>
  layout
    .slice(0, index)
    .filter(
      (item): item is Choice => item.kind === 'custom' && item.type !== 'text',
    );
/** Items whose condition lost its source or answer; the server refuses them. */
export function brokenConditions(layout: LayoutItem[]) {
  return layout.flatMap((item, index) => {
    if (!('when' in item) || !item.when) return [];
    const { key, value } = item.when;
    const source = sourcesBefore(layout, index).find(
      (other) => other.key === key,
    );
    return source && answersOf(source).includes(value) ? [] : [item.label];
  });
}
/** Pages without a field; the server refuses such a layout. */
export function emptySteps(layout: LayoutItem[]) {
  const pages: { title: string; inputs: number }[] = [];
  layout.forEach((item, index) => {
    if (item.kind === 'step')
      pages.push({ title: item.text || `Schritt ${index + 1}`, inputs: 0 });
    else {
      if (!pages.length) pages.push({ title: 'Erster Schritt', inputs: 0 });
      if (item.kind === 'field' || item.kind === 'custom')
        pages.at(-1)!.inputs += 1;
    }
  });
  return pages.filter((page) => !page.inputs).map((page) => page.title);
}
// FORM-04: own fields with a stable random key; at most ten per form.
const own = {
  text: 'Eigenes Textfeld',
  select: 'Eigene Auswahl',
  checkbox: 'Eigene Checkbox',
  multiselect: 'Eigene Mehrfachauswahl',
} as const;
type Own = Extract<LayoutItem, { kind: 'custom' }>;
const ownLimit = 10;
function ownKey() {
  const digits = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return 'c_' + Array.from(bytes, (byte) => digits[byte % 36]).join('');
}
const typeNames: Record<string, string> = {
  text: 'Text',
  email: 'E-Mail',
  date: 'Datum',
  tel: 'Telefon',
  select: 'Auswahl',
  textarea: 'Mehrzeiliger Text',
  checkbox: 'Checkbox',
  multiselect: 'Mehrfachauswahl',
};
const field = (
  definition: DefinitionField,
  width: LayoutItem['width'],
): LayoutItem => ({
  kind: 'field',
  name: definition.name,
  label: definition.label,
  placeholder: '',
  required: definition.required,
  width,
});

/** Ready-made layouts from the definition's fields. */
export function readyLayouts(fields: DefinitionField[]) {
  const by = (name: string) => fields.find((f) => f.name === name);
  const pick = (...names: [string, LayoutItem['width']][]) =>
    names.flatMap(([name, width]) => {
      const definition = by(name);
      return definition ? [field(definition, width)] : [];
    });
  return {
    standard: {
      title: 'Ausführlich',
      layout: pick(
        ['firstName', 'half'],
        ['lastName', 'half'],
        ['email', 'half'],
        ['eventDate', 'half'],
        ['phone', 'half'],
        ['location', 'half'],
        ['package', 'full'],
        ['comment', 'full'],
      ),
    },
    sections: {
      title: 'Mit Abschnitten',
      layout: [
        { kind: 'heading', text: 'Über dich', width: 'full' },
        ...pick(
          ['firstName', 'half'],
          ['lastName', 'half'],
          ['email', 'half'],
          ['phone', 'half'],
        ),
        { kind: 'heading', text: 'Deine Veranstaltung', width: 'full' },
        ...pick(
          ['eventDate', 'half'],
          ['location', 'half'],
          ['package', 'full'],
          ['comment', 'full'],
        ),
      ] as LayoutItem[],
    },
    compact: {
      title: 'Kompakt',
      layout: pick(
        ['firstName', 'half'],
        ['lastName', 'half'],
        ['email', 'half'],
        ['eventDate', 'half'],
        ['comment', 'full'],
      ),
    },
  };
}

export function InquiryLayoutBuilder({
  layout,
  fields,
  onChange,
}: {
  layout: LayoutItem[];
  fields: DefinitionField[];
  onChange: (layout: LayoutItem[]) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [addition, setAddition] = useState('');
  const [ready, setReady] = useState('');
  const dragged = useRef<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const definition = (name: string) => fields.find((f) => f.name === name);
  const title = (item: LayoutItem) =>
    item.kind === 'field' || item.kind === 'custom' ? item.label : item.text;
  const owned = layout.filter((item) => item.kind === 'custom').length;
  const steps = layout.filter((item) => item.kind === 'step').length;
  const empty = emptySteps(layout);
  const broken = brokenConditions(layout);
  const available = fields.filter(
    (f) =>
      !layout.some((item) => item.kind === 'field' && item.name === f.name),
  );
  const layouts = readyLayouts(fields);

  function move(from: number, to: number, focus?: 'up' | 'down') {
    if (to < 0 || to >= layout.length || from === to) return;
    const next = [...layout];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    onChange(next);
    setOpen((current) => (current === from ? to : current));
    setAnnouncement(
      `${title(item!)} steht jetzt an Position ${to + 1} von ${next.length}.`,
    );
    // Keep the keyboard on the moved element's button.
    if (focus)
      requestAnimationFrame(() => {
        const row = list.current?.children[to];
        const button = row?.querySelector<HTMLButtonElement>(
          `[data-move='${focus}']:not(:disabled)`,
        );
        (
          button ?? row?.querySelector<HTMLButtonElement>('[data-move]')
        )?.focus();
      });
  }
  function update(index: number, item: LayoutItem) {
    onChange(layout.map((current, i) => (i === index ? item : current)));
  }
  function remove(index: number) {
    const item = layout[index]!;
    const key = item.kind === 'custom' ? item.key : null;
    // What depended on a removed choice is shown always again.
    onChange(
      layout
        .filter((_, i) => i !== index)
        .map((other) =>
          'when' in other && other.when && other.when.key === key
            ? withWhen(other, undefined)
            : other,
        ),
    );
    setOpen(null);
    setAnnouncement(`${title(item)} wurde entfernt.`);
  }
  function add() {
    const known = definition(addition);
    const ownType = addition.startsWith('own-')
      ? (addition.slice(4) as Own['type'])
      : null;
    const item: LayoutItem = known
      ? field(known, known.type === 'textarea' ? 'full' : 'half')
      : ownType
        ? {
            kind: 'custom',
            key: ownKey(),
            type: ownType,
            label: own[ownType],
            options: ['select', 'multiselect'].includes(ownType)
              ? ['Möglichkeit 1', 'Möglichkeit 2']
              : [],
            placeholder: '',
            required: false,
            width: 'full',
          }
        : addition === 'step'
          ? { kind: 'step', text: `Schritt ${steps + 2}`, width: 'full' }
          : {
              kind: addition as keyof typeof texts,
              text: texts[addition as keyof typeof texts],
              width: 'full',
            };
    onChange([...layout, item]);
    setAddition('');
    setOpen(layout.length);
    setAnnouncement(`${title(item)} wurde am Ende hinzugefügt.`);
  }

  return (
    <section className="inquiry-builder" aria-labelledby={id + '-heading'}>
      <h3 id={id + '-heading'}>Felder</h3>
      <p>
        Ziehe Elemente an die gewünschte Stelle oder nutze die Pfeile. Vorname,
        Nachname, E-Mail und Veranstaltungsdatum braucht der Eingang; sie
        bleiben Pflichtfelder.
      </p>
      <div className="inquiry-builder-tools">
        <div className="inquiry-builder-tool">
          <label className="field">
            <span>Element hinzufügen</span>
            <select
              value={addition}
              onChange={(event) => setAddition(event.target.value)}
            >
              <option value="">Element wählen …</option>
              {available.length > 0 && (
                <optgroup label="Felder">
                  {available.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.label}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Eigene Felder">
                {Object.entries(own).map(([type, text]) => (
                  <option
                    key={type}
                    value={'own-' + type}
                    disabled={owned >= ownLimit}
                  >
                    {text.replace('Eigene ', '').replace('Eigenes ', '')}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Text">
                {Object.entries(texts).map(([kind, text]) => (
                  <option key={kind} value={kind}>
                    {text}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Aufbau">
                <option value="step" disabled={steps >= stepLimit}>
                  Neuer Schritt
                </option>
              </optgroup>
            </select>
          </label>
          <button
            type="button"
            className="secondary-action"
            disabled={!addition || layout.length >= 30}
            onClick={add}
          >
            Hinzufügen
          </button>
        </div>
        <div className="inquiry-builder-tool">
          <label className="field">
            <span>Vorgefertigtes Layout</span>
            <select
              value={ready}
              onChange={(event) => setReady(event.target.value)}
            >
              <option value="">Layout wählen …</option>
              {Object.entries(layouts).map(([key, value]) => (
                <option key={key} value={key}>
                  {value.title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="secondary-action"
            disabled={!ready}
            onClick={() => {
              const chosen = layouts[ready as keyof typeof layouts];
              onChange(chosen.layout);
              setReady('');
              setOpen(null);
              setAnnouncement(`Layout „${chosen.title}“ übernommen.`);
            }}
          >
            Übernehmen
          </button>
        </div>
      </div>
      <ol className="inquiry-builder-items" ref={list}>
        {layout.map((item, index) => {
          const known =
            item.kind === 'field' ? definition(item.name) : undefined;
          const kind =
            item.kind === 'field'
              ? (typeNames[known?.type ?? ''] ?? 'Feld')
              : item.kind === 'custom'
                ? 'Eigenes Feld: ' + typeNames[item.type]
                : item.kind === 'step'
                  ? 'Neuer Schritt – beginnt eine neue Seite'
                  : texts[item.kind];
          const name = title(item);
          return (
            <li
              key={
                item.kind === 'field'
                  ? item.name
                  : item.kind === 'custom'
                    ? item.key
                    : `${item.kind}-${index}`
              }
              data-open={open === index || undefined}
              data-step={item.kind === 'step' || undefined}
              onDragOver={(event) => {
                if (dragged.current !== null) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged.current !== null) move(dragged.current, index);
                dragged.current = null;
              }}
            >
              <div className="inquiry-item-head">
                <span
                  className="inquiry-item-grip"
                  aria-hidden="true"
                  title="Zum Verschieben ziehen"
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData(
                      'application/x-auftragskompass-form-item',
                      String(index),
                    );
                    dragged.current = index;
                  }}
                  onDragEnd={() => (dragged.current = null)}
                >
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    fill="currentColor"
                  >
                    <circle cx="6" cy="4" r="1" />
                    <circle cx="10" cy="4" r="1" />
                    <circle cx="6" cy="8" r="1" />
                    <circle cx="10" cy="8" r="1" />
                    <circle cx="6" cy="12" r="1" />
                    <circle cx="10" cy="12" r="1" />
                  </svg>
                </span>
                <span className="inquiry-item-summary">
                  <strong>{name}</strong>
                  <span>
                    {item.kind === 'field' || item.kind === 'custom'
                      ? [kind, item.required ? 'Pflichtfeld' : 'Optional'].join(
                          ' · ',
                        )
                      : kind}
                    {item.width === 'half' && item.kind !== 'step'
                      ? ' · Halbe Breite'
                      : ''}
                    {'when' in item && item.when ? ' · Bedingt' : ''}
                  </span>
                </span>
                <span className="inquiry-item-actions">
                  <button
                    type="button"
                    className="tertiary-action"
                    data-move="up"
                    aria-label={`${name} nach oben`}
                    disabled={index === 0}
                    onClick={() => move(index, index - 1, 'up')}
                  >
                    <span aria-hidden="true">↑</span>
                  </button>
                  <button
                    type="button"
                    className="tertiary-action"
                    data-move="down"
                    aria-label={`${name} nach unten`}
                    disabled={index === layout.length - 1}
                    onClick={() => move(index, index + 1, 'down')}
                  >
                    <span aria-hidden="true">↓</span>
                  </button>
                  <button
                    type="button"
                    className="tertiary-action"
                    aria-expanded={open === index}
                    aria-controls={`${id}-item-${index}`}
                    aria-label={`${name} bearbeiten`}
                    onClick={() =>
                      setOpen((current) => (current === index ? null : index))
                    }
                  >
                    Bearbeiten
                  </button>
                  {known?.locked ? (
                    <span aria-hidden="true" />
                  ) : (
                    <button
                      type="button"
                      className="tertiary-action"
                      aria-label={`${name} entfernen`}
                      onClick={() => remove(index)}
                    >
                      Entfernen
                    </button>
                  )}
                </span>
              </div>
              {open === index && (
                <div className="inquiry-item-editor" id={`${id}-item-${index}`}>
                  {item.kind === 'custom' ? (
                    <>
                      <OwnEditor
                        item={item}
                        onChange={(next) => update(index, next)}
                      />
                      <ConditionEditor
                        layout={layout}
                        index={index}
                        when={item.when}
                        onChange={(when) => update(index, withWhen(item, when))}
                      />
                    </>
                  ) : item.kind === 'field' ? (
                    <>
                      <Input
                        label="Beschriftung"
                        value={item.label}
                        required
                        onChange={(label) => update(index, { ...item, label })}
                      />
                      <Input
                        label="Platzhalter"
                        value={item.placeholder}
                        onChange={(placeholder) =>
                          update(index, { ...item, placeholder })
                        }
                      />
                      <label className="inquiry-item-check">
                        <input
                          type="checkbox"
                          checked={item.required}
                          disabled={known?.locked}
                          aria-describedby={
                            known?.locked ? `${id}-locked-${index}` : undefined
                          }
                          onChange={(event) =>
                            update(index, {
                              ...item,
                              required: event.target.checked,
                            })
                          }
                        />
                        <span>Pflichtfeld</span>
                      </label>
                      {known?.locked && (
                        <p className="field-hint" id={`${id}-locked-${index}`}>
                          Der Eingang braucht dieses Feld; es bleibt Pflicht.
                        </p>
                      )}
                      {!known?.locked && (
                        <ConditionEditor
                          layout={layout}
                          index={index}
                          when={item.when}
                          onChange={(when) =>
                            update(index, withWhen(item, when))
                          }
                        />
                      )}
                    </>
                  ) : (
                    <Input
                      label={
                        item.kind === 'step' ? 'Titel des Schritts' : 'Text'
                      }
                      value={item.text}
                      required
                      multiline={item.kind === 'paragraph'}
                      onChange={(text) => update(index, { ...item, text })}
                    />
                  )}
                  {item.kind !== 'step' && (
                    <label className="field">
                      <span>Breite</span>
                      <select
                        value={item.width}
                        onChange={(event) =>
                          update(index, {
                            ...item,
                            width: event.target.value as LayoutItem['width'],
                          })
                        }
                      >
                        <option value="full">Ganze Zeile</option>
                        <option value="half">Halbe Zeile (zweispaltig)</option>
                      </select>
                    </label>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {broken.length > 0 && (
        <p className="inquiry-builder-warning" role="alert">
          Eine Bedingung braucht davor die gewählte Auswahl mit dieser Antwort.
          Bitte prüfen: {broken.join(', ')}.
        </p>
      )}
      {empty.length > 0 && (
        <p className="inquiry-builder-warning" role="alert">
          Jeder Schritt braucht mindestens ein Feld. Ohne Feld:{' '}
          {empty.join(', ')}.
        </p>
      )}
      <p className="sr-only" role="status">
        {announcement}
      </p>
    </section>
  );
}

function withWhen<T extends LayoutItem>(item: T, when: Condition | undefined) {
  const next = { ...item } as T & { when?: Condition };
  if (when) next.when = when;
  else delete next.when;
  return next;
}

/** FORM-05c: "Anzeigen: Immer / Nur wenn …" with the awaited answer. */
function ConditionEditor({
  layout,
  index,
  when,
  onChange,
}: {
  layout: LayoutItem[];
  index: number;
  when: Condition | undefined;
  onChange: (when: Condition | undefined) => void;
}) {
  const id = useId();
  const sources = sourcesBefore(layout, index);
  const source = sources.find((item) => item.key === when?.key);
  if (!sources.length && !when)
    return (
      <p className="field-hint">
        Bedingt anzeigen lässt sich ein Feld, wenn davor eine eigene Auswahl,
        Checkbox oder Mehrfachauswahl steht.
      </p>
    );
  return (
    <div className="inquiry-condition">
      <label className="field" htmlFor={id + '-source'}>
        <span>Anzeigen</span>
        <select
          id={id + '-source'}
          value={when?.key ?? ''}
          onChange={(event) => {
            const next = sources.find(
              (item) => item.key === event.target.value,
            );
            onChange(
              next ? { key: next.key, value: answersOf(next)[0]! } : undefined,
            );
          }}
        >
          <option value="">Immer</option>
          {sources.map((item) => (
            <option key={item.key} value={item.key}>
              Nur wenn „{item.label}“ …
            </option>
          ))}
        </select>
      </label>
      {when && source && (
        <label className="field" htmlFor={id + '-value'}>
          <span>… diese Antwort hat</span>
          <select
            id={id + '-value'}
            value={when.value}
            onChange={(event) =>
              onChange({ key: when.key, value: event.target.value })
            }
          >
            {answersOf(source).map((answer) => (
              <option key={answer} value={answer}>
                {answer}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function OwnEditor({
  item,
  onChange,
}: {
  item: Own;
  onChange: (item: Own) => void;
}) {
  const choice = item.type === 'select' || item.type === 'multiselect';
  const [options, setOptions] = useState(item.options.join('\n'));
  return (
    <>
      <Input
        label="Beschriftung"
        value={item.label}
        required
        onChange={(label) => onChange({ ...item, label })}
      />
      {(item.type === 'text' || item.type === 'select') && (
        <Input
          label="Platzhalter"
          value={item.placeholder}
          onChange={(placeholder) => onChange({ ...item, placeholder })}
        />
      )}
      {choice && (
        <Input
          label="Möglichkeiten"
          hint="Eine Möglichkeit pro Zeile, höchstens 20."
          value={options}
          required
          multiline
          onChange={(text) => {
            setOptions(text);
            const lines = [
              ...new Set(
                text
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean),
              ),
            ].slice(0, 20);
            onChange({ ...item, options: lines.map((l) => l.slice(0, 100)) });
          }}
        />
      )}
      <label className="inquiry-item-check">
        <input
          type="checkbox"
          checked={item.required}
          onChange={(event) =>
            onChange({ ...item, required: event.target.checked })
          }
        />
        <span>Pflichtfeld</span>
      </label>
    </>
  );
}

function Input({
  label,
  value,
  onChange,
  required,
  multiline,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  multiline?: boolean;
  hint?: string;
}) {
  const id = useId();
  const props = {
    id,
    value,
    required,
    'aria-describedby': hint ? id + '-hint' : undefined,
    maxLength: label === 'Text' ? 400 : label === 'Möglichkeiten' ? 2100 : 100,
    onChange: (event: { target: { value: string } }) =>
      onChange(event.target.value),
  };
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required ? ' *' : ''}
      </label>
      {multiline ? <textarea rows={3} {...props} /> : <input {...props} />}
      {hint && (
        <small id={id + '-hint'} className="field-hint">
          {hint}
        </small>
      )}
    </div>
  );
}
