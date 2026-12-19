import { useEffect, useRef, useState } from 'react';
import {
  MailboxSetupDialog,
  mailboxStatusText,
  type MailboxAccount,
  type MailboxStatus,
} from './MailboxSetupDialog.js';
import { Snackbar } from './Snackbar.js';
import { StatusLine } from './StatusLine.js';

// MAIL-SET-01: the operator's choice over Bookitup (07.12.2026) - the
// mailboxes are set up here, on the one mail settings page, with Bookitup's
// "Posteingang einrichten" dialog; next to them the accounting address.
export function MailAccountSettingsPanel({ csrfToken }: { csrfToken: string }) {
  const [accounts, setAccounts] = useState<MailboxAccount[] | null>(null);
  const [accountsFailed, setAccountsFailed] = useState(false);
  const [statuses, setStatuses] = useState<Record<string, MailboxStatus>>({});
  const [setup, setSetup] = useState<MailboxAccount | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const setupTrigger = useRef<HTMLButtonElement | null>(null);
  async function loadAccounts() {
    setAccountsFailed(false);
    try {
      const response = await fetch('/api/v1/mail/accounts');
      const list: unknown = response.ok ? await response.json() : null;
      // A broken answer shows no mailbox rather than an invented one.
      if (!Array.isArray(list)) throw Error('accounts');
      setAccounts(list as MailboxAccount[]);
    } catch {
      setAccountsFailed(true);
    }
    try {
      const response = await fetch('/api/v1/mail/mailbox-status');
      const list: unknown = response.ok ? await response.json() : null;
      if (Array.isArray(list))
        setStatuses(
          Object.fromEntries(
            (list as MailboxStatus[]).map((entry) => [entry.accountId, entry]),
          ),
        );
    } catch {
      // The status is a hint; the mailbox itself stays usable without it.
    }
  }
  function openSetup(
    trigger: HTMLButtonElement,
    account: MailboxAccount | 'new',
  ) {
    setupTrigger.current = trigger;
    setSetup(account);
  }
  function closeSetup() {
    setSetup(null);
    setupTrigger.current?.focus();
  }

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  // MAIL-FWD-01: the address a mail can additionally be forwarded to. The
  // switch lives per mail; this only stores the address.
  const [accountingRecipient, setAccountingRecipient] = useState('');

  useEffect(() => {
    void loadAccounts();
    let active = true;
    // MAIL-FWD-01: the stored accounting address; a failure leaves the field
    // empty and the save offers the honest retry.
    void fetch('/api/v1/settings/mail-accounting')
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (!active || !value) return;
        setAccountingRecipient(
          (value as { accountingRecipient?: string }).accountingRecipient ?? '',
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // MAIL-FWD-01: store the accounting address; empty only disables the
  // switch in the dialogs. The same address validation as every recipient.
  async function saveAccounting() {
    setBusy(true);
    setMessage('');
    setError(false);
    try {
      const response = await fetch('/api/v1/settings/mail-accounting', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrfToken,
        },
        body: JSON.stringify({
          accountingRecipient: accountingRecipient.trim(),
        }),
      });
      if (response.status === 400) {
        setError(true);
        setMessage('Bitte eine gültige Adresse eingeben.');
        return;
      }
      if (!response.ok) throw Error('save');
      setError(false);
      setMessage('Buchhaltungs-Mail gespeichert.');
    } catch {
      setError(true);
      setMessage(
        'Der Speicherstand ist unklar. Bitte erneut speichern; es wurde keine Mail versendet.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section id="mail-accounts" aria-label="Postfächer" tabIndex={-1}>
        <h2>Postfächer</h2>
        <p>
          Über ein Postfach versendest du Mails; mit IMAP-Host landen auch die
          Antworten deiner Kunden in AuftragsKompass.
        </p>
        {accountsFailed && (
          <p role="alert">
            Postfächer konnten nicht geladen werden.{' '}
            <button
              type="button"
              className="tertiary-action"
              onClick={() => void loadAccounts()}
            >
              Erneut laden
            </button>
          </p>
        )}
        {accounts && accounts.length > 0 && (
          <ul className="master-data-list">
            {accounts.map((account) => {
              const address = account.fromAddress || account.name;
              const action = account.imapHost
                ? 'Postfach bearbeiten'
                : 'Posteingang einrichten';
              return (
                <li key={account.id}>
                  <span>
                    {address}
                    {!account.enabled && ' (pausiert)'}
                    <br />
                    <span className="field-hint">
                      {account.description && account.description + ' · '}
                      {account.imapHost
                        ? mailboxStatusText(statuses[account.id])
                        : 'Nur Versand, kein Posteingang verbunden'}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="secondary-action"
                    aria-label={action + ': ' + address}
                    onClick={(event) => openSetup(event.currentTarget, account)}
                  >
                    {action}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {accounts && (
          <button
            type="button"
            className={
              accounts.length === 0 ? 'primary-action' : 'secondary-action'
            }
            onClick={(event) => openSetup(event.currentTarget, 'new')}
          >
            {accounts.length === 0
              ? 'Posteingang einrichten'
              : 'Postfach hinzufügen'}
          </button>
        )}
        {setup && (
          <MailboxSetupDialog
            account={setup === 'new' ? null : setup}
            csrfToken={csrfToken}
            onClose={closeSetup}
            onSaved={() => {
              closeSetup();
              setNotice('Postfach gespeichert.');
              void loadAccounts();
            }}
          />
        )}
        <Snackbar message={notice} />
      </section>
      <section aria-label="Buchhaltungs-Mail" aria-busy={busy}>
        {/* MAIL-FWD-01: where a mail can additionally be forwarded to. */}
        <h2>Buchhaltungs-Mail</h2>
        <p>
          Diese Adresse kann im Mail-Dialog als Kopie gewählt werden. Ohne
          hinterlegte Adresse ist der Schalter dort nicht eingerichtet.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void saveAccounting();
          }}
        >
          <label>
            Adresse der Buchhaltung
            <input
              type="email"
              value={accountingRecipient}
              onChange={(event) =>
                setAccountingRecipient(event.currentTarget.value)
              }
            />
          </label>
          <button className="secondary-action" disabled={busy}>
            Buchhaltungs-Mail festlegen
          </button>
        </form>
        <StatusLine message={message} error={error} />
      </section>
    </>
  );
}
