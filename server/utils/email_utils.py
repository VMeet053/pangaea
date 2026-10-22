import os
import requests
from html import escape


def send_reminder_email(to_email: str, subject: str, html_content: str, text_content: str, attachments=None) -> tuple[bool, str]:
    """Send through the configured provider without retrying ambiguous deliveries."""
    api_key = os.environ.get("RESEND_API_KEY")
    from_email = os.environ.get("REMINDER_FROM_EMAIL", "onboarding@resend.dev")
    if not api_key:
        brevo_key = os.environ.get("BREVO_API_KEY")
        if not brevo_key:
            return False, "Email delivery is not configured. Set RESEND_API_KEY or BREVO_API_KEY and a verified sender."
        sender = os.environ.get("REMINDER_FROM_EMAIL") or os.environ.get("SMTP_FROM_EMAIL")
        if not sender:
            return False, "Set SMTP_FROM_EMAIL or REMINDER_FROM_EMAIL to a verified Brevo sender."
        try:
            response = requests.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={"api-key": brevo_key, "accept": "application/json", "Content-Type": "application/json"},
                json={
                    "sender": {"name": "Pangaea Pathways", "email": sender},
                    "to": [{"email": to_email}], "subject": subject,
                    "htmlContent": html_content, "textContent": text_content,
                    **({"attachment": [{"name": item["filename"], "content": item["content"]}
                                         for item in attachments]} if attachments else {}),
                },
                timeout=20,
            )
            if response.status_code in (200, 201, 202):
                return True, "Email accepted for delivery."
            try:
                return False, response.json().get("message", "Email provider rejected the message.")
            except ValueError:
                return False, "Email provider rejected the message."
        except requests.RequestException:
            return False, "Email provider did not confirm delivery. Check its delivery log before retrying."

    try:
        response = requests.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "from": f"Pangaea Pathways <{from_email}>",
                "to": [to_email],
                "subject": subject,
                "html": html_content,
                "text": text_content,
                **({"attachments": attachments} if attachments else {}),
            },
            timeout=20,
        )
        if response.status_code in (200, 201):
            return True, "Email sent successfully."
        try:
            return False, response.json().get("message", "Email provider rejected the message.")
        except ValueError:
            return False, "Email provider rejected the message."
    except requests.RequestException as exc:
        return False, f"Could not send email: {exc}"

def send_otp_email(to_email: str, otp: str) -> bool:
    """
    Sends an OTP email via Brevo's HTTP API (more reliable than SMTP).
    Requires BREVO_API_KEY environment variable.
    """
    api_key = os.environ.get("BREVO_API_KEY")
    from_email = os.environ.get("SMTP_FROM_EMAIL", "prewelltech@gmail.com")
    from_name = "Pangaea Pathways CRM"

    print(f"[BREVO API] Sending OTP to {to_email} from {from_email}")
    print(f"[BREVO API] API Key: {'SET' if api_key else 'NOT SET - add BREVO_API_KEY to Render!'}")

    if not api_key:
        print("[ERROR] BREVO_API_KEY not set. Cannot send email.")
        return False

    url = "https://api.brevo.com/v3/smtp/email"
    headers = {
        "accept": "application/json",
        "content-type": "application/json",
        "api-key": api_key
    }

    body_text = f"""Hello,

You requested a password reset for your Pangaea Pathways CRM account.

Your OTP code is: {otp}

This code is valid for 15 minutes. If you did not request this, please ignore this email.

Best regards,
Pangaea Pathways Team"""

    payload = {
        "sender": {"name": from_name, "email": from_email},
        "to": [{"email": to_email}],
        "subject": "Pangaea Pathways CRM - Password Reset OTP",
        "textContent": body_text
    }

    try:
        response = requests.post(url, json=payload, headers=headers, timeout=15)
        print(f"[BREVO API] Response: {response.status_code} - {response.text}")

        if response.status_code == 201:
            print(f"[SUCCESS] OTP email sent to {to_email} via Brevo API.")
            return True
        else:
            print(f"[ERROR] Brevo API returned {response.status_code}: {response.text}")
            return False

    except Exception as e:
        print(f"[ERROR] Brevo API request failed: {type(e).__name__}: {e}")
        return False
