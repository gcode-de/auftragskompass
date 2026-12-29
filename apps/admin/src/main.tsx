import { createRoot } from 'react-dom/client';
import '@fontsource-variable/nunito-sans';
// Nr. 47 (DESIGN-95): the stylesheet lives in ordered area files; their
// import order is the old styles.css order and keeps the cascade intact.
import './styles/01-base-forms-brand.css';
import './styles/02-settings-resources-contacts.css';
import './styles/03-dialogs-filters-calendar.css';
import './styles/04-menus-action-hierarchy-record.css';
import './styles/05-documents-tasks-workflows.css';
import './styles/06-editor-mail-offer-calendar.css';
import './styles/07-forms-dateien-documents.css';
import './styles/08-event-mail-resources-mailbox.css';
import './styles/09-compose-portal-logistics.css';
import './styles/10-workspaces.css';
import { App } from './App.js';
import { trackInputModality } from './input-modality.js';
const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
trackInputModality();
createRoot(root).render(<App />);
