// Which blog articles each service or product page links to ("Related reading"). Keep this to a few pages that really fit,
// so every link is useful to a reader and passes relevance to the article.
const READY_OR_CUSTOM = '/blog/ready-made-or-custom-software-how-to-decide'
const SCHOOL = '/blog/school-management-software-buyers-checklist'
const AI_AGENTS = '/blog/autonomous-ai-agents-conversational-copilots-enterprise'
const PLUMBING_CRM = '/blog/custom-plumbing-crm-field-service-management'

export const relatedReading = {
  '/school-management-system': [SCHOOL, READY_OR_CUSTOM],
  '/school-college-erp-software': [SCHOOL, READY_OR_CUSTOM],
  '/e-learning-software': [SCHOOL],
  '/crm-software': [READY_OR_CUSTOM, PLUMBING_CRM],
  '/erp-software': [READY_OR_CUSTOM],
  '/hr-payroll-software': [READY_OR_CUSTOM],
  '/billing-gst-software': [READY_OR_CUSTOM],
  '/inventory-management-software': [READY_OR_CUSTOM],
  '/field-service-management-software': [PLUMBING_CRM, READY_OR_CUSTOM],
  '/custom-software-development-company-in-india': [READY_OR_CUSTOM],
  '/enterprise-software-development': [READY_OR_CUSTOM],
  '/saas-application-development': [READY_OR_CUSTOM],
  '/custom-portal-development': [READY_OR_CUSTOM],
  '/custom-crm-development-in-india': [PLUMBING_CRM, READY_OR_CUSTOM],
  '/enterprise-erp-systems-in-india': [READY_OR_CUSTOM],
  '/ai-agent-development-services': [AI_AGENTS],
  '/ai-chatbot-development-company': [AI_AGENTS],
  '/generative-ai-integration-services': [AI_AGENTS],
  '/custom-ai-software-development': [AI_AGENTS],
}
