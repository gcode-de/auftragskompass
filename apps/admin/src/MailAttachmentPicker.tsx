import { useState } from 'react';

type Item = { id: string; label: string; detail: string };
type Group = { label: string; items: Item[]; unavailable?: boolean };

export function MailAttachmentPicker({
  groups,
  onAdd,
  onCancel,
  onUpload,
}: {
  groups: Group[];
  onAdd: (ids: string[]) => void;
  onCancel: () => void;
  onUpload?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  return (
    <div className="mail-picker">
      <label>
        Anhänge suchen
        <input
          type="search"
          value={query}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="mail-picker-results">
        {groups.map((group) => {
          const items = group.items.filter((item) =>
            (item.label + ' ' + item.detail)
              .toLocaleLowerCase('de')
              .includes(query.trim().toLocaleLowerCase('de')),
          );
          return (
            <fieldset key={group.label}>
              <legend>{group.label}</legend>
              {group.unavailable && (
                <p role="status">Diese Dateien konnten nicht geladen werden.</p>
              )}
              {items.map((item) => (
                <div className="mail-picker-row" key={item.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(item.id)}
                      onChange={() => toggle(item.id)}
                    />
                    <span>
                      {item.label}
                      <small>{item.detail}</small>
                    </span>
                  </label>
                  {!selected.length && (
                    <button
                      type="button"
                      className="secondary-action"
                      aria-label={`${item.label} direkt anhängen`}
                      onClick={() => onAdd([item.id])}
                    >
                      Direkt
                    </button>
                  )}
                </div>
              ))}
              {!items.length && !group.unavailable && (
                <p>{query ? 'Keine Treffer' : 'Keine weiteren Dateien'}</p>
              )}
            </fieldset>
          );
        })}
      </div>
      {onUpload && (
        <button
          type="button"
          className="secondary-action"
          disabled={selected.length > 0}
          onClick={onUpload}
        >
          Vom Computer hochladen …
        </button>
      )}
      <div className="mail-picker-actions">
        <button type="button" className="secondary-action" onClick={onCancel}>
          Abbrechen
        </button>
        <button
          type="button"
          className="primary-action"
          disabled={!selected.length}
          onClick={() => onAdd(selected)}
        >
          {selected.length}{' '}
          {selected.length === 1 ? 'Anhang hinzufügen' : 'Anhänge hinzufügen'}
        </button>
      </div>
    </div>
  );
}
