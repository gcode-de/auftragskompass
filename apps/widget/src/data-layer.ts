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
export function trackInquirySent(
  then?: () => void,
  formId: string = inquiryFormV1.id,
) {
  // FORM-02: a thank-you page opens after GTM ran the event's tags (its
  // eventCallback), at the latest after two seconds without GTM.
  let done = false;
  const next = () => {
    if (done || !then) return;
    done = true;
    then();
  };
  if (then) setTimeout(next, 2000);
  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: 'anfrage_gesendet',
      inquiryFormId: formId,
      inquiryFormVersion: inquiryFormV1.version,
      pagePath: location.pathname,
      ...(then ? { eventCallback: next, eventTimeout: 2000 } : {}),
    });
  } catch {
    // The host page's dataLayer is not ours; a failure stays silent.
  }
}
