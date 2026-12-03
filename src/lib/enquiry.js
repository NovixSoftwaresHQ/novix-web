import { unsureOption } from '../data/companyData.js'

// What the enquiry form sends, and the rules both sides apply: the form in the browser (LeadForm, submitLead)
// and the server that emails each enquiry with Resend (server/enquiry.mjs). Change a rule here and both follow.
export const ENQUIRY_PATH = '/api/enquiry'
// `bot-field` is the hidden spam trap: people never see it, so only a bot fills it in.
export const ENQUIRY_FIELDS = ['email', 'message', 'name', 'phone', 'service', 'topic', 'context', 'page', 'bot-field']
export const REQUIRED = ['email', 'message']
// The longest value the server accepts, per field. The form stops typing at the same length.
export const MAX_LENGTH = { message: 10000, page: 500, default: 200 }
export const maxLengthOf = (field) => MAX_LENGTH[field] ?? MAX_LENGTH.default

// Each check runs on a filled value. An empty optional field is always fine.
export const checks = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()),
  message: (v) => v.trim().length >= 10,
  name: (v) => v.trim().length >= 2,
  phone: (v) => /^\+?\d{10,15}$/.test(v.replace(/[\s()-]/g, '')),
}

/** The fields that stop an enquiry being sent: missing, malformed or too long. Empty means it can be sent. */
export const invalidFields = (lead) =>
  ENQUIRY_FIELDS.filter((field) => {
    const value = lead[field] ?? ''
    if (value.length > maxLengthOf(field)) return true
    if (!value.trim()) return REQUIRED.includes(field)
    return checks[field] ? !checks[field](value) : false
  })

/** Only the details the visitor filled in, as plain text. */
export const asText = (lead) => {
  const details = [
    lead.topic && `Regarding: ${lead.topic}`,
    lead.name && `Name: ${lead.name}`,
    lead.phone && `Phone / WhatsApp: ${lead.phone}`,
    lead.email && `Email: ${lead.email}`,
    lead.service && `Service: ${lead.service}`,
  ].filter(Boolean)
  return [details.join('\n'), lead.message].filter(Boolean).join('\n\n')
}

export const subjectFor = (lead) => lead.topic || (lead.service && lead.service !== unsureOption ? lead.service : 'Project enquiry')
