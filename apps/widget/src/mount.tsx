import { createRoot, type Root } from 'react-dom/client';
import { InquiryForm } from './InquiryForm.js';
import { loadPublishedSettings } from './published-settings.js';
import './inquiry-form.css';
export function mountInquiryForm(
  host: HTMLElement,
  options: { gatewayOrigin: string },
) {
  const gatewayOrigin = options.gatewayOrigin;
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
    void loadPublishedSettings(gatewayOrigin).then((settings) => {
      if (!mounted) return;
      fallback.remove();
      root = createRoot(container);
      root.render(
        <InquiryForm gatewayOrigin={gatewayOrigin} settings={settings} />,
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
