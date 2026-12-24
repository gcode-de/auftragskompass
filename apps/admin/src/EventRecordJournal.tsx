import {
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { EventNotes } from './EventNotes.js';
import type { TaskCreateRequest } from './Tasks.js';
import type { Area, Detail } from './event-record-types.js';

// DESIGN-98: notes and logbook follow contact and place, so a phone reads the
// facts first; wide frames keep them under the overview.
export function EventRecordJournal({
  data,
  csrfToken,
  taskRequestFocus,
  setTaskCreateRequest,
  setTaskFocus,
  noteTaskLinks,
  setArea,
}: {
  data: Detail;
  csrfToken: string;
  taskRequestFocus: RefObject<boolean>;
  setTaskCreateRequest: Dispatch<SetStateAction<TaskCreateRequest | null>>;
  setTaskFocus: Dispatch<
    SetStateAction<{ id: string; request: number } | null>
  >;
  noteTaskLinks: Record<string, string>;
  setArea: (area: Area) => void;
}) {
  const sourceSequence = useRef(0);
  const activityPanel = useRef<HTMLDivElement>(null);
  function time(value: string | null) {
    return value
      ? new Intl.DateTimeFormat('de-DE', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: data.event.timeZone,
        }).format(new Date(value))
      : 'Noch offen';
  }
  return (
    <div className="event-detail-stack">
      {/* UI-PARITY-02/04, QW3: dated notes and the logbook belong to
    the details main column, like Bookitup's Notizen and Logbuch. */}
      <EventNotes
        eventId={data.event.id}
        csrfToken={csrfToken}
        onCreateTask={(request) => {
          // DESIGN-58: the prefilled form lives in the task area.
          taskRequestFocus.current = true;
          setTaskCreateRequest({ id: Date.now(), ...request });
          setArea('tasks');
        }}
        taskLinks={noteTaskLinks}
        onOpenTask={(taskId) => {
          taskRequestFocus.current = true;
          setArea('tasks');
          setTaskFocus({
            id: taskId,
            request: ++sourceSequence.current,
          });
        }}
      />
      <div
        className="event-detail-section"
        role="region"
        aria-labelledby="event-panel-activity"
        tabIndex={-1}
        ref={activityPanel}
      >
        <h4 id="event-panel-activity">Logbuch</h4>
        {!data.activities.length && <p>Noch keine Aktivitäten.</p>}
        {/* UI-PARITY-05: a timeline like Bookitup's logbook - the
          newest entry first, what happened above when it did. */}
        <ol className="event-logbook">
          {[...data.activities].reverse().map((activity) => (
            <li
              key={activity.id}
              data-kind={activity.kind}
              data-status={activity.nextStatus ?? undefined}
            >
              <span>
                {activity.description}
                {activity.eventVersion === null
                  ? ' (Historischer Eintrag; frühere Details unbekannt)'
                  : ''}
              </span>
              <time dateTime={activity.occurredAt}>
                {time(activity.occurredAt)}
              </time>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
