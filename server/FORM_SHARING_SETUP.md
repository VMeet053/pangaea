# Secure client form links

Form responses are encrypted with Fernet before they are stored in MongoDB. Configure a stable encryption key on the API server before enabling form sharing:

```powershell
node -e 'const c=require("crypto"); console.log(c.randomBytes(32).toString("base64").replace(/\+/g,"-").replace(/\//g,"_"))'
```

Set the generated value as `FORM_DATA_ENCRYPTION_KEY` in the local API environment and the production deployment's server-side environment variables. Keep it in the hosting provider's secret store; do not commit it, send it to clients, or change it after encrypted responses have been saved. Losing or rotating the key makes those saved responses unreadable.

For compatibility, if `FORM_DATA_ENCRYPTION_KEY` is absent, the API derives a separate encryption key from `SESSION_SECRET`. Keep `SESSION_SECRET` stable while encrypted forms exist, or configure the dedicated key above to separate form-data encryption from session signing.

Generated client links expire after 30 days. They can be revoked by authorized CRM staff. Completed submissions remain encrypted in the `leadFormShares` collection; the public link cannot read them again and there is no client-side delete operation.
