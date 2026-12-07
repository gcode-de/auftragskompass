import { useId, useRef, useState, type FormEvent } from 'react';
import { ModalDialog } from './ModalDialog.js';

// IMAP-01: Bookitup's "Posteingang einrichten" - one dialog for the business
// mailbox: address, SMTP, IMAP, the shared login and "Andere". The password is
// sealed on the server and never read back.
export type MailboxAccount = {
  id: string;
  name: string;
  fromName: string;
  fromAddress: string;
  smtpHost: string;
  smtpPort: number | null;
  smtpSecurity: 'starttls' | 'implicit' | 'none';
  imapHost: string;
  username: string;
  bccAddress: string;
  replyToAddress: string;
  description: string;
  enabled: boolean;
  hasSecret: boolean;
};

export type MailboxStatus = {
  accountId: string;
  syncedAt: string | null;
  errorCode: string | null;
  failedAt?: string | null;
};
const mailboxFailures: Record<string, string> = {
  provider_auth_failed:
    'Abruf fehlgeschlagen: Anmeldung abgelehnt. Benutzername und Passwort prüfen.',
  provider_timeout: 'Abruf fehlgeschlagen: Der Server antwortet nicht.',
  provider_unavailable:
    'Abruf fehlgeschlagen: Server nicht erreichbar. IMAP-Host prüfen.',
  provider_tls_failed:
    'Abruf fehlgeschlagen: Die verschlüsselte Verbindung wurde abgelehnt.',
  encryption_unavailable:
    'Abruf fehlgeschlagen: Das Passwort lässt sich nicht entschlüsseln. Bitte neu speichern.',
};
// IMAP-02: one quiet line per inbox; a failure names the operator's next step.
// MAIL-SET-01: shown in the settings, and only failures in the mailbox.
export function mailboxStatusText(status: MailboxStatus | undefined) {
  if (status?.errorCode)
    return (
      mailboxFailures[status.errorCode] ??
      'Abruf fehlgeschlagen. Der nächste Versuch folgt automatisch.'
    );
  if (!status?.syncedAt) return 'Posteingang verbunden, erster Abruf folgt.';
  return (
    'Zuletzt abgerufen: ' +
    new Date(status.syncedAt).toLocaleString('de-DE', {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  );
}

const errors: Record<string, string> = {
  secret_required: 'Für ein aktives Postfach wird ein Passwort benötigt.',
  encryption_unavailable:
    'Ohne hinterlegten Schlüssel kann kein Passwort gespeichert werden. Bitte die Schlüsselbereitstellung prüfen.',
  already_exists: 'Für diese E-Mail-Adresse gibt es bereits ein Postfach.',
  invalid_sender: 'Absendername oder E-Mail-Adresse sind nicht gültig.',
  invalid_security:
    'Ohne Verschlüsselung ist keine Anmeldung möglich. Bitte StartTLS oder SSL wählen.',
  invalid_account:
    'Bitte die Angaben prüfen: BCC und Antwortadresse sind je eine gültige Adresse.',
  invalid_port: 'Der SMTP-Port ist nicht gültig.',
};

// Bookitup pre-fills "the probable server": smtp.x becomes imap.x, otherwise
// the domain of the address. The operator checks and corrects it.
export function probableImapHost(smtpHost: string, address: string): string {
  const host = smtpHost.trim().toLowerCase();
  if (host.startsWith('smtp.')) return 'imap.' + host.slice(5);
  const domain = address.trim().toLowerCase().split('@')[1];
  return domain ? 'imap.' + domain : '';
}

export function MailboxSetupDialog({
  account,
  csrfToken,
  onClose,
  onSaved,
}: {
  account: MailboxAccount | null;
  csrfToken: string;
  onClose: () => void;
  onSaved: (account: MailboxAccount) => void;
}) {
  const titleId = useId();
  const [form, setForm] = useState({
    fromAddress: account?.fromAddress ?? '',
    fromName: account?.fromName ?? '',
    smtpHost: account?.smtpHost ?? '',
    smtpPort: String(account?.smtpPort ?? 587),
    smtpSecurity: account?.smtpSecurity ?? 'starttls',
    imapHost: account?.imapHost ?? '',
    username: account?.username ?? '',
    secret: '',
    bccAddress: account?.bccAddress ?? '',
    replyToAddress: account?.replyToAddress ?? '',
    description: account?.description ?? '',
    enabled: account?.enabled ?? true,
  });
  // The guess follows SMTP and address until the operator types a host.
  const imapTouched = useRef(Boolean(account?.imapHost));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof form>) =>
    setForm((current) => {
      const next = { ...current, ...patch };
      if (!imapTouched.current)
        next.imapHost = probableImapHost(next.smtpHost, next.fromAddress);
      return next;
    });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const imapHost = form.imapHost.trim();
    const body: Record<string, unknown> = {
      // Bookitup names a mailbox by its address; an existing name is kept.
      name: account?.name ?? form.fromAddress.trim(),
      fromName: form.fromName.trim(),
      fromAddress: form.fromAddress.trim(),
      smtpHost: form.smtpHost.trim(),
      smtpPort: Number(form.smtpPort),
      smtpSecurity: form.smtpSecurity,
      imapHost,
      // IMAP over implicit TLS, as Bookitup asks for the host only.
      ...(imapHost ? { imapPort: 993 } : {}),
      username: form.username.trim(),
      bccAddress: form.bccAddress.trim(),
      replyToAddress: form.replyToAddress.trim(),
      description: form.description.trim(),
      enabled: form.enabled,
    };
    if (form.secret) body.secret = form.secret;
    try {
      const response = await fetch(
        account
          ? `/api/v1/mail/accounts/${account.id}`
          : '/api/v1/mail/accounts',
        {
          method: account ? 'PUT' : 'POST',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': csrfToken,
          },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) {
        const answer = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(
          errors[answer.error ?? ''] ??
            'Speichern nicht bestätigt. Postfach neu laden und prüfen, bevor du erneut speicherst.',
        );
        return;
      }
      onSaved((await response.json()) as MailboxAccount);
    } catch {
      setError(
        'Speichern nicht bestätigt. Postfach neu laden und prüfen, bevor du erneut speicherst.',
      );
    } finally {
      setBusy(false);
    }
  }

  const text = (
    label: string,
    key:
      | 'fromAddress'
      | 'fromName'
      | 'smtpHost'
      | 'username'
      | 'bccAddress'
      | 'replyToAddress'
      | 'description',
    options: { type?: string; required?: boolean; max?: number } = {},
  ) => (
    <label>
      {label}
      <input
        type={options.type ?? 'text'}
        autoComplete="off"
        required={options.required}
        maxLength={options.max ?? 254}
        value={form[key]}
        onChange={(event) => set({ [key]: event.target.value })}
      />
    </label>
  );
  const security = (value: 'starttls' | 'implicit', label: string) => (
    <label className="mailbox-check">
      <input
        type="checkbox"
        checked={form.smtpSecurity === value}
        // Bookitup's two switches exclude each other; neither is "ohne".
        onChange={(event) =>
          set({ smtpSecurity: event.target.checked ? value : 'none' })
        }
      />
      {label}
    </label>
  );

  return (
    <ModalDialog
      className="form-dialog mailbox-setup-dialog"
      aria-labelledby={titleId}
      aria-busy={busy}
      busy={busy}
      onDismiss={onClose}
    >
      <header className="form-dialog-header">
        <h2 id={titleId}>Posteingang einrichten</h2>
        <button
          type="button"
          className="tertiary-action form-dialog-close"
          aria-label="Dialog schließen"
          title="Dialog schließen"
          disabled={busy}
          onClick={onClose}
        >
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <form onSubmit={(event) => void save(event)}>
        <fieldset disabled={busy}>
          <legend className="sr-only">Posteingang einrichten</legend>
          {text('E-Mail-Adresse', 'fromAddress', {
            type: 'email',
            required: true,
          })}
          {text('Absendername', 'fromName', { max: 200 })}
          <fieldset className="mailbox-section">
            <legend>SMTP</legend>
            {text('SMTP-Host', 'smtpHost', { required: true, max: 255 })}
            <label>
              SMTP-Port
              <input
                inputMode="numeric"
                pattern="[0-9]{1,5}"
                required
                list={titleId + '-ports'}
                value={form.smtpPort}
                onChange={(event) => set({ smtpPort: event.target.value })}
              />
              <datalist id={titleId + '-ports'}>
                <option value="587" />
                <option value="465" />
                <option value="25" />
              </datalist>
            </label>
            <div className="mailbox-checks">
              {security('starttls', 'StartTLS')}
              {security('implicit', 'SSL-verschlüsselt')}
            </div>
          </fieldset>
          <fieldset className="mailbox-section">
            <legend>IMAP</legend>
            <p className="field-hint">
              Posteingang verbinden: Wir haben den wahrscheinlichen Server
              vorausgefüllt. Prüfe ihn kurz und passe ihn bei Bedarf an. Leer
              lassen, wenn nur versendet werden soll.
            </p>
            <label>
              IMAP-Host
              <input
                autoComplete="off"
                maxLength={255}
                value={form.imapHost}
                onChange={(event) => {
                  imapTouched.current = true;
                  set({ imapHost: event.target.value });
                }}
              />
            </label>
          </fieldset>
          <fieldset className="mailbox-section">
            <legend>Authentifizierung</legend>
            {text('Benutzername', 'username', { max: 255 })}
            <label>
              Passwort
              <input
                type="password"
                autoComplete="new-password"
                maxLength={512}
                required={!account?.hasSecret && form.enabled}
                value={form.secret}
                onChange={(event) => set({ secret: event.target.value })}
              />
            </label>
            <p className="field-hint">
              {account?.hasSecret
                ? 'Es ist ein Passwort gespeichert. Leer lassen, um es beizubehalten.'
                : 'Das Passwort wird verschlüsselt gespeichert und nie wieder angezeigt.'}
            </p>
          </fieldset>
          <fieldset className="mailbox-section">
            <legend>Andere</legend>
            {text('Blind-Kopie-E-Mail (BCC)', 'bccAddress', { type: 'email' })}
            {text('Antwort-E-Mail-Adresse', 'replyToAddress', {
              type: 'email',
            })}
            {text('Beschreibung (nur für Dich)', 'description', { max: 200 })}
            <label className="mailbox-check">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(event) => set({ enabled: event.target.checked })}
              />
              Postfach aktiv
            </label>
          </fieldset>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <div className="form-dialog-footer">
          <button
            type="button"
            className="secondary-action"
            disabled={busy}
            onClick={onClose}
          >
            Abbrechen
          </button>
          <button className="primary-action" disabled={busy}>
            {busy ? 'Wird gespeichert …' : 'Speichern'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
