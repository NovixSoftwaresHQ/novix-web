import { company } from '../data/companyData.js'
import { ENQUIRY_FIELDS, ENQUIRY_PATH, asText, subjectFor } from './enquiry.js'

// Enquiries go to this site's own server (server/enquiry.mjs), which emails them with Resend.
// The Resend API key stays on the server; the browser never sees it.

/** Pre-filled links the visitor can use if sending fails. */
export const fallbackLinks = (lead) => ({
  email: `mailto:${company.email}?subject=${encodeURIComponent(`Enquiry: ${subjectFor(lead)}`)}&body=${encodeURIComponent(asText(lead))}`,
  whatsapp: `${company.whatsapp}?text=${encodeURIComponent(asText(lead))}`,
})

/** Returns 'sent' only when the server confirms the email went out, otherwise 'failed'. It never simulates success. */
export async function submitLead(lead) {
  const body = Object.fromEntries(ENQUIRY_FIELDS.map((field) => [field, lead[field] ?? '']))
  try {
    const response = await fetch(ENQUIRY_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) return 'failed'
    // Anything but the server's own confirmation (a page, an error, a proxy's reply) counts as not sent.
    const result = await response.json().catch(() => null)
    return result?.ok === true ? 'sent' : 'failed'
  } catch {
    return 'failed'
  }
}
