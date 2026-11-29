-- Sending records delivery metadata alongside the immutable document content.
ALTER TABLE documents ADD COLUMN mail_sent_at timestamptz;

WITH first_dispatch AS (
  SELECT a.tenant_id, a.document_id, a.pdf_hash, min(o.sent_at) AS sent_at
    FROM mail_attachments a
    JOIN mail_outbox o ON o.tenant_id = a.tenant_id AND o.message_id = a.message_id
   WHERE o.state = 'sent'
   GROUP BY a.tenant_id, a.document_id, a.pdf_hash
)
UPDATE documents d
   SET mail_sent_at = dispatch.sent_at,
       offer_status = CASE WHEN d.kind = 'offer' AND d.state = 'final' AND d.offer_status IS NULL
                           THEN 'sent' ELSE d.offer_status END,
       status_changed_at = CASE WHEN d.kind = 'offer' AND d.state = 'final' AND d.offer_status IS NULL
                                THEN dispatch.sent_at ELSE d.status_changed_at END,
       version = CASE WHEN d.kind = 'offer' AND d.state = 'final' AND d.offer_status IS NULL
                      THEN d.version + 1 ELSE d.version END
  FROM first_dispatch dispatch
 WHERE d.tenant_id = dispatch.tenant_id AND d.id = dispatch.document_id
   AND d.pdf_hash = dispatch.pdf_hash AND d.state <> 'draft';
