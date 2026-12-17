import { expect, test } from 'vitest';
import { eventOpenPoints } from '../../apps/admin/src/event-next-action.js';

test('conflicts stay first and closed events have no suggested actions', () => {
  const event = {
    status: 'booked',
    eventDate: null,
    primaryContactId: null,
    resources: { conflict: true, assigned: 1 },
  };
  expect(eventOpenPoints(event).map((point) => point.key)).toEqual([
    'conflict',
    'date',
    'contact',
  ]);
  expect(eventOpenPoints({ ...event, status: 'cancelled' })).toEqual([]);
});

test('only recorded facts produce suggestions and tasks retain their target', () => {
  const event = {
    status: 'booked',
    eventDate: '2031-07-12',
    primaryContactId: 'fictional-contact',
  };
  expect(eventOpenPoints(event)).toEqual([]);
  expect(
    eventOpenPoints({
      ...event,
      resources: { conflict: false, assigned: 0 },
    })[0]?.key,
  ).toBe('resource');
  expect(
    eventOpenPoints({
      ...event,
      status: 'option',
      resources: { conflict: false, assigned: 0 },
    }),
  ).toEqual([]);
  expect(
    eventOpenPoints({ ...event, resources: { conflict: false, assigned: 1 } }, [
      {
        id: 'fictional-task',
        title: 'Fiktive Rückfrage',
        dueDate: '2031-07-01',
      },
    ]),
  ).toEqual([
    {
      key: 'task:fictional-task',
      label: 'Fiktive Rückfrage',
      reason: 'Offene Aufgabe · 1. Juli 2031',
      area: 'tasks',
      taskId: 'fictional-task',
    },
  ]);
});

test('unavailable events have no suggested actions', () => {
  expect(
    eventOpenPoints({
      status: 'unavailable',
      eventDate: null,
      primaryContactId: null,
    }),
  ).toEqual([]);
});
