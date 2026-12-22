import { expect, test } from 'vitest';
import { availabilityWidgetEmbedFromEnv } from '../../packages/core/src/availability-widget.js';

// C033.1: the Code area's embed addresses follow the FORM-05a deployment
// rules: https only, no credentials, the gateway stays a bare origin and the
// widget script URL may carry a path or a cache-version query. Everything
// here is synthetic.
test('the embed addresses come from the deployment environment', () => {
  expect(
    availabilityWidgetEmbedFromEnv({
      AK_GATEWAY_ORIGIN: 'https://gateway.example.invalid',
      AK_AVAILABILITY_WIDGET_URL:
        'https://www.example.invalid/availability-widget/availability-widget.js',
    }),
  ).toEqual({
    gatewayOrigin: 'https://gateway.example.invalid',
    scriptUrl:
      'https://www.example.invalid/availability-widget/availability-widget.js',
  });
});

test('a cache-versioned script URL passes through unchanged', () => {
  expect(
    availabilityWidgetEmbedFromEnv({
      AK_AVAILABILITY_WIDGET_URL:
        'https://www.example.invalid/availability-widget/availability-widget.js?v=2',
    }),
  ).toEqual({
    gatewayOrigin: null,
    scriptUrl:
      'https://www.example.invalid/availability-widget/availability-widget.js?v=2',
  });
});

test('missing, unsafe or malformed addresses stay null placeholders', () => {
  expect(availabilityWidgetEmbedFromEnv({})).toEqual({
    gatewayOrigin: null,
    scriptUrl: null,
  });
  expect(
    availabilityWidgetEmbedFromEnv({
      AK_GATEWAY_ORIGIN: 'http://gateway.example.invalid',
      AK_AVAILABILITY_WIDGET_URL:
        'https://user:pass@www.example.invalid/widget.js',
    }),
  ).toEqual({ gatewayOrigin: null, scriptUrl: null });
  // The gateway stays a bare origin: a path there is not an origin.
  expect(
    availabilityWidgetEmbedFromEnv({
      AK_GATEWAY_ORIGIN: 'https://gateway.example.invalid/api',
    }),
  ).toEqual({ gatewayOrigin: null, scriptUrl: null });
  expect(
    availabilityWidgetEmbedFromEnv({ AK_AVAILABILITY_WIDGET_URL: 'widget.js' }),
  ).toEqual({ gatewayOrigin: null, scriptUrl: null });
});
