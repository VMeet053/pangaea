# VEVO API setup

The Vevo page calls Home Affairs' Visa Entitlements API through the CRM server. The attached API specification defines the required holder fields, entitlement categories, scopes, and API headers. The server obtains OAuth tokens with the registered machine certificate and sends the client ID as `x-api-key`.

## Home Affairs access required

The organisation must be approved for VEVO access and enrolled for each entitlement category it intends to use. Home Affairs also requires the visa holder's permission before an organisation checks their details. See [VEVO for organisations](https://immi.homeaffairs.gov.au/visa-conditions-subsite/Pages/vevo-for-organisations.aspx).

## Server secrets

Configure these values in the backend environment or deployment secret manager. Do not add the certificate, its password, or client ID to frontend variables or commit them to source control.

- `VEVO_CLIENT_ID`: client ID issued for the Home Affairs machine certificate registration. The API uses this value for both OAuth `client_id` and the `x-api-key` header.
- `VEVO_PFX_BASE64`: base64-encoded PFX/P12 certificate. Use this in Vercel or another environment where the certificate is not a normal filesystem file.
- `VEVO_PFX_PASSWORD`: password for the PFX/P12 file, if it has one.
- `VEVO_PFX_PATH`: optional local-server alternative to `VEVO_PFX_BASE64`; absolute path to the PFX/P12 file.
- `VEVO_ENTITLEMENT_CATEGORIES`: optional comma-separated allowlist, using the API enum values. For example `STUDY_ENTITLEMENTS,WORK_ENTITLEMENTS`. If omitted, all categories are shown, but Home Affairs still enforces the categories granted to the client.

The server materializes the certificate into temporary files only while obtaining a token, then removes them. Visa holder inputs and returned entitlements are forwarded for the live check and are not written to CRM records.

After adding or changing secrets, redeploy/restart the backend so the API can read them. The Vevo page shows whether the integration is configured.
