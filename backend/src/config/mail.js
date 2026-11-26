export async function sendEmail(to, subject, html) {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: "CertifyHub", email: process.env.EMAIL_FROM },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      signal: AbortSignal.timeout(15000),
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Brevo ${response.status}: ${details}`);
  }

  return response.json();
}
