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
    """Send a password-reset OTP through the configured Resend or Brevo API."""
    resend_key = os.environ.get("RESEND_API_KEY")
    brevo_key = os.environ.get("BREVO_API_KEY")
    if not resend_key and not brevo_key:
        print("[OTP EMAIL] Delivery is not configured: set RESEND_API_KEY or BREVO_API_KEY.")
        return False

    if resend_key:
        from_email = os.environ.get("REMINDER_FROM_EMAIL", "onboarding@resend.dev")
        sender = f"Pangaea Pathways <{from_email}>"
        url = "https://api.resend.com/emails"
        headers = {"Authorization": f"Bearer {resend_key}", "Content-Type": "application/json"}
        payload = {
            "from": sender,
            "to": [to_email],
            "subject": "Pangaea Pathways CRM - Password Reset OTP",
            "text": f"""Hello,

You requested a password reset for your Pangaea Pathways CRM account.

Your OTP code is: {otp}

This code is valid for 15 minutes. If you did not request this, please ignore this email.

Best regards,
Pangaea Pathways Team""",
        }
        provider = "Resend"
    else:
        from_email = os.environ.get("SMTP_FROM_EMAIL", "prewelltech@gmail.com")
        sender = {"name": "Pangaea Pathways CRM", "email": from_email}
        url = "https://api.brevo.com/v3/smtp/email"
        headers = {"accept": "application/json", "content-type": "application/json", "api-key": brevo_key}
        payload = {
            "sender": sender,
            "to": [{"email": to_email}],
            "subject": "Pangaea Pathways CRM - Password Reset OTP",
            "textContent": f"""Hello,

You requested a password reset for your Pangaea Pathways CRM account.

Your OTP code is: {otp}

This code is valid for 15 minutes. If you did not request this, please ignore this email.

Best regards,
Pangaea Pathways Team""",
        }
        provider = "Brevo"

    print(f"[OTP EMAIL] Sending password-reset message through {provider} from {from_email}.")
    try:
        response = requests.post(url, json=payload, headers=headers, timeout=15)
        if response.status_code in ((200, 201) if resend_key else (200, 201, 202)):
            print(f"[OTP EMAIL] Provider accepted the message through {provider}.")
            return True
        print(f"[OTP EMAIL] {provider} rejected the message (HTTP {response.status_code}).")
        return False
    except Exception as e:
        print(f"[OTP EMAIL] {provider} request failed: {type(e).__name__}.")
        return False
