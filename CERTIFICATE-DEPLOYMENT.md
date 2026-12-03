# Certificate verification release checklist

This branch uses the existing quiz and verification pages with the Node site server. See [production blocker steps](deploy/certificate/RELEASE-GATES.md) for the separate registries, dedicated HTTPS API route and Pages publisher. The backend reads the configured private Google Sheet and issues a certificate only when it independently grades a passing set of selected answers and Google confirms an append. The public verification endpoint returns the holder's name, certificate ID, quiz, score, date and status. The phone number stays in the private registry.

## Staging and approval

1. Use the dedicated HTTPS API host and allow the exact website origin, or host the site and certificate API together behind one HTTPS origin. GitHub Pages alone cannot run this backend. Ensure proxy logs omit certificate query strings and submission bodies. If forwarding client IPs, lock down the upstream listener, configure the exact trusted proxy IP and have the proxy overwrite `X-Real-IP`.
2. Make separate access-restricted staging spreadsheets for frozen legacy rows and new issuance, using synthetic records and the production header layout. Match the existing tab, range and header format using the settings in `.env.example`. The first row of the configured range is the header. The defaults recognize common names for ID, holder, mobile, quiz, score, date and optional total. Configure explicit mappings for ambiguous layouts. Dates must be real Sheets dates or ISO dates/timestamps. Supported legacy IDs use `AKS-YYYYMMDD-XXXXXX`. Score cells may contain an integer or a fraction such as `17/20`. If the existing layout has no total column, new rows store a fraction in the score column.
3. Enable the Sheets API. Grant the writer account Editor on the issuance spreadsheet and the reader account Viewer on the frozen legacy snapshot. Google Sheets permissions are file-level. Do not grant broad Drive or domain access. Inject credentials, the origin and a stable random certificate ID secret via the host's secret manager. Use one backend replica for this implementation's in-process rate limits, cache and write serialization. If multiple replicas are needed, move those controls into shared infrastructure before rollout.
4. Run `npm test`. On staging, check a legacy ID, an unknown ID, 14/20, 15/20, the new Sheet row, a repeat submission, the public verification result and both downloads. Inspect the response and logs for private data. Verify the expected production header and legacy date/score formats using approved read-only access before any production write.
5. Obtain explicit approval before enabling production access or deploying. Keep the old Apps Script and its live Sheet out of the new backend’s trust boundary. Approve a read-only legacy snapshot and an independent issuance spreadsheet before enabling production access. Preserve all existing rows. Back up the Sheet privately before switching writes, then authorize the service account on only the intended production file. Review the certificate-only diff against the deployment baseline so quiz pilot or News changes are included only if separately approved.

## Scope and rollback

The existing quizzes are public learning material and contain their answer keys. The API rejects client-supplied scores and independently calculates marks, but this is not a proctored assessment or proof of identity. The existing six-character certificates are accepted by lookup against the private registry. Legacy scores are reported as recorded, and a missing historical total is omitted. New certificates use a longer server-generated ID.

The backend uses a bounded per-client and service-wide rate limit. The Google client may cache private lookup projections for 30 seconds. New rows are appended as RAW values. Duplicate legacy IDs fail verification. An identical issuance request can be retried without creating another row in the same service instance. After a timed-out write, reconcile any ambiguous entry in the registry before manually retrying or changing records.

If rollout fails, stop routing certificate writes to the new backend, restore the previous frontend/backend deployment, and remove the new service account's production permissions if rollback requires it. Preserve the new and old Sheet rows and keep the issued IDs with the registry for later verification. Do not overwrite the Sheet with the backup during a routine code rollback.

Official references

- [Google service account OAuth](https://developers.google.com/identity/protocols/oauth2/service-account)
- [Google Sheets append API](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/append)
- [GitHub Pages hosting limitations](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)
