import { inquiryFormV1 } from '@auftragskompass/core/inquiry-form-definition';

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

/**
 * Tells the host page's Google Tag Manager that an inquiry was received. The
 * event carries only the form identity and the page path, never an input or
 * the submission id; consent is GTM's job. Tracking never affects the form.
 */
export function trackInquirySent() {
  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: 'anfrage_gesendet',
      inquiryFormId: inquiryFormV1.id,
      inquiryFormVersion: inquiryFormV1.version,
      pagePath: location.pathname,
    });
  } catch {
    // The host page's dataLayer is not ours; a failure stays silent.
  }
}
