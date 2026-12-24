// C031.1: entry of the standalone availability widget. Importing the script
// registers the custom element so a plain HTML snippet can embed it (WK-01).
import { AvailabilityCalendar } from './availability-calendar.js';

export { AvailabilityCalendar };

if (
  typeof customElements !== 'undefined' &&
  !customElements.get('ak-availability-calendar')
)
  customElements.define('ak-availability-calendar', AvailabilityCalendar);
