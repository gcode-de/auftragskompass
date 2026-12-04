import { createRoot, type Root } from 'react-dom/client';
import { InquiryForm } from './InquiryForm.js';
import { loadPublishedSettings } from './published-settings.js';
import {
  inquiryFormIdPattern,
  inquiryFormV1,
} from '@auftragskompass/core/inquiry-form-definition';
import './inquiry-form.css';
export function mountInquiryForm(
  host: HTMLElement,
  options: { gatewayOrigin: string; formId?: string },
) {
  const gatewayOrigin = options.gatewayOrigin;
  // FORM-05a: each managed form embeds with its own id.
  const formId = options.formId ?? inquiryFormV1.id;
  if (!new RegExp(inquiryFormIdPattern).test(formId))
    throw new Error('Inquiry form unavailable');
  const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  if (shadowRoot.childNodes.length) throw new Error('Inquiry form unavailable');
  const link = document.createElement('link'),
    fallback = document.createElement('p'),
    container = document.createElement('div'),
    sourceUrl = import.meta.url;
  let root: Root | undefined;
  link.rel = 'stylesheet';
  link.href = new URL('inquiry-widget.css', sourceUrl).href;
  fallback.setAttribute('role', 'status');
  fallback.textContent = 'Formular wird geladen …';
  let mounted = true;
  link.onload = () => {
    link.onload = null;
    link.onerror = null;
    // FORM-02: the published texts and look; without them the built-in form.
    void loadPublishedSettings(gatewayOrigin, formId).then((settings) => {
      if (!mounted) return;
      // Only the built-in form exists without a published revision.
      if (!settings && formId !== inquiryFormV1.id) {
        fallback.setAttribute('role', 'alert');
        fallback.textContent =
          'Das Formular ist momentan nicht verfügbar. Bitte versuchen Sie es später erneut.';
        return;
      }
      fallback.remove();
      root = createRoot(container);
      root.render(
        <InquiryForm
          gatewayOrigin={gatewayOrigin}
          formId={formId}
          settings={settings}
        />,
      );
    });
  };
  link.onerror = () => {
    fallback.setAttribute('role', 'alert');
    fallback.textContent =
      'Das Formular konnte nicht geladen werden. Bitte öffnen Sie die Seite erneut.';
  };
  shadowRoot.append(link, fallback, container);
  return {
    unmount() {
      mounted = false;
      link.onload = null;
      link.onerror = null;
      root?.unmount();
      shadowRoot.replaceChildren();
    },
  };
}
