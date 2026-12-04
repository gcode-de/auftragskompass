import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import {
  inquiryFormV1,
  phonePattern,
  type InquirySubmission,
} from '@auftragskompass/core/inquiry-form-definition';
import {
  createInquirySubmission,
  InquiryClientError,
} from './inquiry-client.js';
import { trackInquirySent } from './data-layer.js';
import { openThankYouPage } from './published-settings.js';
import {
  defaultInquiryFormLayout,
  inquiryFormPages,
  inquiryFormStyle,
  type CustomInquiryField,
  type InquiryFormSettings,
} from '@auftragskompass/core/inquiry-form-settings';
const lengths: Partial<Record<keyof InquirySubmission['fields'], number>> = {
  firstName: 100,
  lastName: 100,
  email: 254,
  phone: 60,
  location: 200,
  comment: 5000,
};
const autocomplete: Partial<Record<keyof InquirySubmission['fields'], string>> =
  {
    firstName: 'given-name',
    lastName: 'family-name',
    email: 'email',
    phone: 'tel',
  };
const messages: Record<InquiryClientError['reason'], string> = {
  invalid:
    'Das Formular ist momentan nicht verfügbar. Bitte versuchen Sie es später erneut.',
  rejected:
    'Bitte prüfen Sie Ihre Angaben, insbesondere E-Mail-Adresse und Datum, und senden Sie die Anfrage erneut.',
  conflict:
    'Der Eingang konnte nicht eindeutig bestätigt werden. Bitte versuchen Sie denselben Versand erneut.',
  rate_limited:
    'Bitte warten Sie etwas und versuchen Sie denselben Versand erneut. Ihre Angaben bleiben hier erhalten.',
  unavailable:
    'Der Eingang ist noch unklar. Ihre Angaben bleiben auf dieser Seite erhalten. Bitte senden Sie dieselbe Anfrage erneut.',
};
type Own = CustomInquiryField;
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const phone = new RegExp(phonePattern);
function fieldError(control: Control): string | undefined {
  if (
    control.validity.valueMissing ||
    (control.required && !control.value.trim())
  )
    return 'Bitte füllen Sie dieses Pflichtfeld aus.';
  if (control.name === 'phone' && !phone.test(control.value))
    return 'Bitte geben Sie eine Telefonnummer mit Ziffern und üblichen Sonderzeichen ein.';
  if (control.validity.typeMismatch && control.name === 'email')
    return 'Bitte geben Sie eine gültige E-Mail-Adresse ein.';
  if (control.name === 'eventDate' && !control.validity.valid)
    return 'Bitte geben Sie ein gültiges Datum ein.';
  if (!control.validity.valid) return 'Bitte prüfen Sie Ihre Eingabe.';
  return undefined;
}
/** FORM-04: own fields; a multiple choice is a group of checkboxes. */
function ownError(form: HTMLFormElement, item: Own): string | undefined {
  if (item.type === 'multiselect')
    return item.required &&
      !form.querySelector(`input[name="${item.key}"]:checked`)
      ? 'Bitte wählen Sie mindestens eine Möglichkeit.'
      : undefined;
  const control = form.elements.namedItem(item.key) as Control;
  if (item.type === 'checkbox')
    return item.required && !(control as HTMLInputElement).checked
      ? 'Bitte bestätigen Sie diese Angabe.'
      : undefined;
  return fieldError(control);
}
function ownAnswers(form: HTMLFormElement, own: Own[]) {
  const data = new FormData(form);
  return Object.fromEntries(
    own.map((item) => [
      item.key,
      item.type === 'checkbox'
        ? data.has(item.key)
        : item.type === 'multiselect'
          ? data.getAll(item.key).map(String)
          : String(data.get(item.key) ?? ''),
    ]),
  ) as NonNullable<InquirySubmission['custom']>;
}
/** FORM-02: published settings change texts, look and the thank-you page. */
export function InquiryForm({
  gatewayOrigin,
  formId = inquiryFormV1.id,
  settings,
}: {
  gatewayOrigin: string;
  formId?: string;
  settings?: InquiryFormSettings | undefined;
}) {
  const look = settings
    ? (inquiryFormStyle(settings.style) as CSSProperties)
    : undefined;
  // FORM-03: the published order, labels and widths; removed fields are
  // neither shown nor sent.
  const layout = settings?.layout ?? defaultInquiryFormLayout;
  const shown = layout.flatMap((item) =>
    item.kind === 'field'
      ? [
          {
            ...inquiryFormV1.fields.find((f) => f.name === item.name)!,
            label: item.label,
            required: item.required,
          },
        ]
      : [],
  );
  const own = layout.filter((item): item is Own => item.kind === 'custom');
  // Controls in layout order, for focusing the first error.
  const order = layout.flatMap((item) =>
    item.kind === 'field'
      ? [item.name as string]
      : item.kind === 'custom'
        ? [item.key]
        : [],
  );
  // FORM-05b: one page per step; the controls each page validates.
  const pages = inquiryFormPages(layout);
  const names = (items: typeof layout) =>
    items.flatMap((item) =>
      item.kind === 'field'
        ? [item.name as string]
        : item.kind === 'custom'
          ? [item.key]
          : [],
    );
  const pageOf = (name: string) =>
    Math.max(
      0,
      pages.findIndex((page) => names(page.items).includes(name)),
    );
  const [current, setCurrent] = useState(0);
  const last = current === pages.length - 1;
  const stepHeading = useRef<HTMLElement | null>(null);
  const stepTitle = useRef<HTMLElement | null>(null);
  const turned = useRef(false);
  const id = useId(),
    attempt = useRef<ReturnType<typeof createInquirySubmission> | null>(null),
    active = useRef(true),
    focusError = useRef<Control | null>(null),
    feedback = useRef<HTMLParagraphElement>(null);
  const [state, setState] = useState<
      'editing' | 'sending' | 'uncertain' | 'received'
    >('editing'),
    [error, setError] = useState<InquiryClientError['reason'] | null>(null),
    [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>(
      {},
    );
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (error || state === 'received') feedback.current?.focus();
  }, [error, state]);
  useEffect(() => {
    focusError.current?.focus();
    focusError.current = null;
  }, [fieldErrors]);
  // A new step takes the focus to its title, never on the first render.
  useEffect(() => {
    if (!turned.current) return;
    turned.current = false;
    // The step's title, else its count, so the new step is announced.
    (pages[current]!.step ? stepTitle.current : stepHeading.current)?.focus();
  }, [current]);
  function check(form: HTMLFormElement, scope: string[]) {
    const errors: Partial<Record<string, string>> = {};
    for (const field of shown) {
      if (!scope.includes(field.name)) continue;
      const control = form.elements.namedItem(field.name) as Control;
      const message = fieldError(control);
      if (message) errors[field.name] = message;
    }
    for (const item of own) {
      if (!scope.includes(item.key)) continue;
      const message = ownError(form, item);
      if (message) errors[item.key] = message;
    }
    const firstName = form.elements.namedItem('firstName') as Control;
    const lastName = form.elements.namedItem('lastName') as Control;
    if (
      scope.includes('lastName') &&
      Array.from(firstName.value.trim() + ' ' + lastName.value.trim()).length >
        200
    )
      errors.lastName =
        'Vor- und Nachname dürfen zusammen höchstens 200 Zeichen lang sein.';
    return errors;
  }
  /** Shows the errors; false when the first one needs fixing first. */
  function report(
    form: HTMLFormElement,
    errors: Partial<Record<string, string>>,
  ) {
    const first = order.find((name) => errors[name]);
    if (first) {
      const page = pageOf(first);
      // The error's control takes the focus, not the step title.
      if (page !== current) setCurrent(page);
      focusError.current = form.querySelector<Control>(`[name="${first}"]`);
    }
    setFieldErrors((previous) => ({ ...previous, ...errors }));
    return !first;
  }
  function turn(form: HTMLFormElement, to: number) {
    if (
      to > current &&
      !report(form, check(form, names(pages[current]!.items)))
    )
      return;
    turned.current = true;
    setCurrent(to);
  }
  if (state === 'received')
    return (
      <section className="ak-inquiry" aria-label="Fotobox-Anfrage" style={look}>
        <p role="status" ref={feedback} tabIndex={-1} className="ak-feedback">
          {settings?.thankYouText ||
            'Vielen Dank. Ihre Anfrage ist eingegangen. Wir melden uns innerhalb von 24 Stunden!'}
        </p>
      </section>
    );
  return (
    <section className="ak-inquiry" aria-label="Fotobox anfragen" style={look}>
      <form
        noValidate
        aria-busy={state === 'sending'}
        onBlur={(event) => {
          const control = event.target as unknown as Control;
          const item = own.find((o) => o.key === control.name);
          if (item?.type === 'multiselect') return;
          if (!item && !shown.some((field) => field.name === control.name))
            return;
          const message = item
            ? ownError(event.currentTarget, item)
            : fieldError(control);
          setFieldErrors((previous) => ({
            ...previous,
            [control.name]: message,
          }));
        }}
        onInput={(event) => {
          const control = event.target as unknown as Control;
          const item = own.find((o) => o.key === control.name);
          if (!item && !shown.some((field) => field.name === control.name))
            return;
          const form = event.currentTarget;
          setFieldErrors((previous) =>
            (control.value && item?.type !== 'multiselect') ||
            previous[control.name]
              ? {
                  ...previous,
                  [control.name]: item
                    ? ownError(form, item)
                    : fieldError(control),
                }
              : previous,
          );
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (state === 'sending') return;
          const form = event.currentTarget;
          // Enter on an earlier step moves on instead of sending.
          if (!last) {
            turn(form, current + 1);
            return;
          }
          if (!attempt.current) {
            const errors = check(form, order);
            setFieldErrors({});
            if (!report(form, errors)) return;
          }
          try {
            if (!attempt.current) {
              const data = new FormData(form),
                fields = Object.fromEntries(
                  inquiryFormV1.fields.map((field) => [
                    field.name,
                    String(data.get(field.name) ?? ''),
                  ]),
                ) as InquirySubmission['fields'];
              attempt.current = createInquirySubmission(
                gatewayOrigin,
                fields,
                String(data.get('website') ?? ''),
                ownAnswers(form, own),
                formId,
              );
            }
          } catch {
            setError('invalid');
            return;
          }
          setError(null);
          setState('sending');
          void attempt.current
            .send()
            .then(() => {
              if (!active.current) return;
              form.reset();
              attempt.current = null;
              setState('received');
              const page = settings?.thankYouUrl;
              // The thank-you page follows once the tag manager took the event.
              if (page?.startsWith('https://'))
                trackInquirySent(() => openThankYouPage(page), formId);
              else trackInquirySent(undefined, formId);
            })
            .catch((failure: unknown) => {
              if (!active.current) return;
              const reason =
                failure instanceof InquiryClientError
                  ? failure.reason
                  : 'unavailable';
              if (reason === 'rejected') {
                attempt.current = null;
                setState('editing');
              } else setState('uncertain');
              setError(reason);
            });
        }}
      >
        <fieldset disabled={state === 'sending'}>
          <legend>{inquiryFormV1.title}</legend>
          <p id={id + '-required'} className="ak-hint">
            Mit * markierte Felder sind Pflichtangaben.
          </p>
          {pages.length > 1 && (
            <div className="ak-steps">
              <p
                className="ak-step-count"
                id={id + '-step'}
                tabIndex={-1}
                ref={(element) => {
                  stepHeading.current = element;
                }}
              >
                Schritt {current + 1} von {pages.length}
              </p>
              <progress
                max={pages.length}
                value={current + 1}
                aria-labelledby={id + '-step'}
              />
            </div>
          )}
          {pages.map((page, number) => (
            <div key={number} className="ak-page" hidden={number !== current}>
              {page.step && (
                <h3
                  className="ak-step-title"
                  tabIndex={-1}
                  ref={(element) => {
                    if (number === current) stepTitle.current = element;
                  }}
                >
                  {page.step.text}
                </h3>
              )}
              <div className="ak-fields">
                {page.items.map((item) => {
                  const index = layout.indexOf(item);
                  const wide = item.width === 'full' ? ' ak-wide' : '';
                  if (item.kind === 'heading')
                    return (
                      <h3 key={index} className={'ak-heading' + wide}>
                        {item.text}
                      </h3>
                    );
                  if (item.kind === 'custom')
                    return (
                      <OwnField
                        key={item.key}
                        item={item}
                        id={id + '-' + item.key}
                        wide={wide}
                        error={fieldErrors[item.key]}
                        required={id + '-required'}
                        locked={state === 'uncertain'}
                      />
                    );
                  if (item.kind !== 'field')
                    return (
                      <p key={index} className={'ak-' + item.kind + wide}>
                        {item.text}
                      </p>
                    );
                  const field = shown.find((f) => f.name === item.name)!;
                  const described =
                    [
                      field.required ? id + '-required' : '',
                      fieldErrors[field.name]
                        ? id + '-' + field.name + '-error'
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined;
                  const common = {
                    id: id + '-' + field.name,
                    name: field.name,
                    required: field.required,
                    'aria-invalid': fieldErrors[field.name] ? true : undefined,
                    'aria-describedby': described,
                  };
                  return (
                    <div key={field.name} className={'ak-field' + wide}>
                      <label htmlFor={id + '-' + field.name}>
                        {field.label}
                        {field.required ? (
                          <>
                            {' '}
                            <span className="ak-required">*</span>
                          </>
                        ) : (
                          ' (optional)'
                        )}
                      </label>
                      {field.type === 'textarea' ? (
                        <textarea
                          {...common}
                          readOnly={state === 'uncertain'}
                          rows={4}
                          maxLength={lengths[field.name]}
                          placeholder={item.placeholder || undefined}
                        />
                      ) : field.type === 'select' ? (
                        <select
                          {...common}
                          defaultValue=""
                          disabled={state === 'uncertain'}
                        >
                          <option value="">
                            {item.placeholder || 'Noch nicht entschieden'}
                          </option>
                          {field.options.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          {...common}
                          type={field.type}
                          readOnly={state === 'uncertain'}
                          maxLength={lengths[field.name]}
                          placeholder={item.placeholder || undefined}
                          autoComplete={autocomplete[field.name]}
                          pattern={
                            ['firstName', 'lastName'].includes(field.name)
                              ? '.*\\S.*'
                              : undefined
                          }
                          min={field.type === 'date' ? '0001-01-01' : undefined}
                          max={field.type === 'date' ? '9999-12-31' : undefined}
                        />
                      )}
                      {fieldErrors[field.name] && (
                        <p
                          className="ak-field-error"
                          id={id + '-' + field.name + '-error'}
                        >
                          {fieldErrors[field.name]}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="ak-website" aria-hidden="true">
            <label htmlFor={id + '-website'}>Website</label>
            <input
              id={id + '-website'}
              name="website"
              type="text"
              autoComplete="off"
              tabIndex={-1}
              maxLength={200}
            />
          </div>
          <p className="ak-privacy">
            {inquiryFormV1.privacyNotice}{' '}
            <a href={inquiryFormV1.privacyUrl}>Datenschutzerklärung</a>
          </p>
        </fieldset>
        <p ref={feedback} role="alert" tabIndex={-1} className="ak-error">
          {error ? messages[error] : ''}
        </p>
        <div className="ak-actions">
          {current > 0 && state !== 'sending' && state !== 'uncertain' && (
            <button
              type="button"
              className="ak-back"
              onClick={(event) => turn(event.currentTarget.form!, current - 1)}
            >
              Zurück
            </button>
          )}
          {last ? (
            <button type="submit" disabled={state === 'sending'}>
              {state === 'sending'
                ? 'Wird gesendet …'
                : state === 'uncertain'
                  ? 'Erneut senden'
                  : (settings?.submitLabel ?? inquiryFormV1.submitLabel)}
            </button>
          ) : (
            // Enter on an earlier step moves on, like this button.
            <button type="submit">Weiter</button>
          )}
        </div>
        <p role="status" className="ak-progress">
          {state === 'sending'
            ? 'Die Anfrage wird gesendet. Bitte lassen Sie diese Seite geöffnet.'
            : ''}
        </p>
      </form>
    </section>
  );
}

function OwnField({
  item,
  id,
  wide,
  error,
  required,
  locked,
}: {
  item: Own;
  id: string;
  wide: string;
  error: string | undefined;
  required: string;
  locked: boolean;
}) {
  const mark = item.required ? (
    <>
      {' '}
      <span className="ak-required">*</span>
    </>
  ) : (
    ' (optional)'
  );
  const described =
    [item.required ? required : '', error ? id + '-error' : '']
      .filter(Boolean)
      .join(' ') || undefined;
  const message = error && (
    <p className="ak-field-error" id={id + '-error'}>
      {error}
    </p>
  );
  if (item.type === 'multiselect')
    return (
      <fieldset
        className={'ak-field ak-choices' + wide}
        aria-describedby={described}
        disabled={locked}
      >
        <legend>
          {item.label}
          {mark}
        </legend>
        {item.options.map((option, index) => (
          <label key={option} className="ak-check">
            <input
              type="checkbox"
              name={item.key}
              value={option}
              id={index ? undefined : id}
            />
            <span>{option}</span>
          </label>
        ))}
        {message}
      </fieldset>
    );
  if (item.type === 'checkbox')
    return (
      <div className={'ak-field' + wide}>
        <label className="ak-check">
          <input
            type="checkbox"
            id={id}
            name={item.key}
            required={item.required}
            disabled={locked}
            aria-invalid={error ? true : undefined}
            aria-describedby={described}
          />
          <span>
            {item.label}
            {mark}
          </span>
        </label>
        {message}
      </div>
    );
  const common = {
    id,
    name: item.key,
    required: item.required,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': described,
  };
  return (
    <div className={'ak-field' + wide}>
      <label htmlFor={id}>
        {item.label}
        {mark}
      </label>
      {item.type === 'select' ? (
        <select {...common} defaultValue="" disabled={locked}>
          <option value="">{item.placeholder || 'Bitte wählen'}</option>
          {item.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...common}
          type="text"
          maxLength={1000}
          readOnly={locked}
          placeholder={item.placeholder || undefined}
        />
      )}
      {message}
    </div>
  );
}
