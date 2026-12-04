import { inquiryFormV1 } from '@auftragskompass/core/inquiry-form-definition';
import {
  isInquiryFormLayout,
  type InquiryFormSettings,
} from '@auftragskompass/core/inquiry-form-settings';

/**
 * FORM-02: the form's published settings from the public gateway. Any
 * failure, a slow answer or an unexpected shape keeps the built-in form.
 */
export async function loadPublishedSettings(
  gatewayOrigin: string,
  formId: string = inquiryFormV1.id,
): Promise<InquiryFormSettings | undefined> {
  try {
    const url = new URL(gatewayOrigin);
    if (url.protocol !== 'https:') return undefined;
    const response = await fetch(
      url.origin + '/public/v1/forms/' + encodeURIComponent(formId),
      {
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
      },
    );
    if (!response.ok) return undefined;
    const value = (await response.json()) as {
      settings?: InquiryFormSettings;
    };
    const settings = value.settings;
    return settings &&
      typeof settings.submitLabel === 'string' &&
      typeof settings.thankYouText === 'string' &&
      typeof settings.thankYouUrl === 'string' &&
      typeof settings.style?.form === 'object' &&
      typeof settings.style.field === 'object' &&
      typeof settings.style.button === 'object' &&
      (settings.layout === undefined ||
        (Array.isArray(settings.layout) &&
          isInquiryFormLayout(settings.layout)))
      ? settings
      : undefined;
  } catch {
    return undefined;
  }
}

/** Opens the operator's thank-you page (a module seam for tests). */
export function openThankYouPage(url: string) {
  window.location.assign(url);
}
