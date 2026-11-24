# Secure client form links

Form responses are encrypted with Fernet before they are stored in MongoDB. Configure a stable encryption key on the API server before enabling form sharing:

```powershell
node -e 'const c=require("crypto"); console.log(c.randomBytes(32).toString("base64").replace(/\+/g,"-").replace(/\//g,"_"))'
```

Set the generated value as `FORM_DATA_ENCRYPTION_KEY` in the local API environment and the production deployment's server-side environment variables. Keep it in the hosting provider's secret store; do not commit it or send it to clients. Keep the key stable while encrypted responses exist. During a planned rotation, move the old key to `FORM_DATA_ENCRYPTION_KEY_PREVIOUS` (comma-separated if multiple prior keys are needed) before setting the new active key. The API will try the active and previous keys when reading existing replies. If all keys that encrypted a saved reply are lost, that reply cannot be recovered.

For compatibility, if `FORM_DATA_ENCRYPTION_KEY` is absent, the API derives a separate encryption key from `SESSION_SECRET`. Keep `SESSION_SECRET` stable while encrypted forms exist, or configure the dedicated key above to separate form-data encryption from session signing.

Generated client links expire after 30 days. They can be revoked by authorized CRM staff. Completed submissions remain encrypted in the `leadFormShares` collection; the public link cannot read them again and there is no client-side delete operation.

The eight supported form PDFs are bundled under `server/assets/immigration-forms`. Staff, active client links, completed client links, and saved CRM replies can download a filled copy of the matching official PDF. Answers with no corresponding fillable field in the source PDF are added to a continuation page after the original form pages.
