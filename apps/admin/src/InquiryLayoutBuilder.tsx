import { useId, useRef, useState } from 'react';
import type { LayoutItem } from './inquiry-form-style.js';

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
const typeNames: Record<string, string> = {
  text: 'Text',
  email: 'E-Mail',
  date: 'Datum',
  tel: 'Telefon',
  select: 'Auswahl',
  textarea: 'Mehrzeiliger Text',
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
    item.kind === 'field' ? item.label : item.text;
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
    onChange(layout.filter((_, i) => i !== index));
    setOpen(null);
    setAnnouncement(`${title(item)} wurde entfernt.`);
  }
  function add() {
    const known = definition(addition);
    const item: LayoutItem = known
      ? field(known, known.type === 'textarea' ? 'full' : 'half')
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
              <optgroup label="Text">
                {Object.entries(texts).map(([kind, text]) => (
                  <option key={kind} value={kind}>
                    {text}
                  </option>
                ))}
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
          const name = title(item);
          return (
            <li
              key={item.kind === 'field' ? item.name : `${item.kind}-${index}`}
              data-open={open === index || undefined}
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
                    {item.kind === 'field'
                      ? [
                          typeNames[known?.type ?? ''] ?? 'Feld',
                          item.required ? 'Pflichtfeld' : 'Optional',
                        ].join(' · ')
                      : texts[item.kind]}
                    {item.width === 'half' ? ' · Halbe Breite' : ''}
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
                  {item.kind === 'field' ? (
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
                    </>
                  ) : (
                    <Input
                      label="Text"
                      value={item.text}
                      required
                      multiline={item.kind === 'paragraph'}
                      onChange={(text) => update(index, { ...item, text })}
                    />
                  )}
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
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" role="status">
        {announcement}
      </p>
    </section>
  );
}

function Input({
  label,
  value,
  onChange,
  required,
  multiline,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  multiline?: boolean;
}) {
  const id = useId();
  const props = {
    id,
    value,
    required,
    maxLength: label === 'Text' ? 400 : 100,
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
    </div>
  );
}
