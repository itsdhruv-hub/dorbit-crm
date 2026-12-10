export const TECHNO_DORBIT_POLICIES = {
  termsUrl: 'https://technodorbit.com/terms-and-conditions',
  refundUrl: 'https://technodorbit.com/refund-policy',
  privacyUrl: 'https://technodorbit.com/privacy-policy',
};

export const AGREEMENT_CLAUSES = [
  {
    code: 'A',
    title: 'Scope of Services',
    paragraphs: [
      'Techno Dorbit will deliver services according to the approved project quotation, agreed scope, and written communication. Additional features or changes outside the approved scope may involve additional charges.',
    ],
  },
  {
    code: 'B',
    title: 'Advance Payment',
    paragraphs: [
      'A minimum advance payment of 20% to 30% of the total agreed project amount is required before starting any service or development work. The exact percentage must follow the approved quotation or payment agreement.',
    ],
  },
  {
    code: 'C',
    title: 'Client-Provided Content & Third-Party Responsibility',
    paragraphs: [
      'All content, images, logos, trademarks, brand names, certificates, documents, product information, business details, and other materials supplied or instructed by the client or any third party for use in the project are the sole responsibility of the client.',
      'The client confirms that they have the necessary rights, permissions, licenses, and authorizations to use such materials.',
      'Techno Dorbit shall not be responsible for copyright infringement, trademark disputes, ownership claims, incorrect information, fake or unauthorized certificates, or legal claims arising from these materials.',
      'The client shall be responsible for any resulting claims, subject to applicable law.',
    ],
  },
  {
    code: 'D',
    title: 'Client Inputs & Approval',
    paragraphs: [
      'The client must provide accurate information, content, credentials, approvals, and other required materials on time. Delays in providing these may affect project timelines.',
    ],
  },
  {
    code: 'E',
    title: 'Additional Work & Charges',
    paragraphs: [
      'Any additional functionality, pages, integrations, design changes, or services outside the approved scope will be treated as additional work and charged separately after client approval.',
    ],
  },
  {
    code: 'F',
    title: 'Ownership & Intellectual Property',
    paragraphs: [
      'Upon full payment and settlement of all agreed invoices, ownership of eligible final project deliverables will be transferred to the client, subject to applicable third-party licenses, open-source licenses, and pre-existing intellectual property rights.',
    ],
  },
  {
    code: 'G',
    title: 'Third-Party Services',
    paragraphs: [
      "Hosting, domains, payment gateways, APIs, plugins, software licenses, advertising platforms, and other third-party services are subject to their respective providers' terms, fees, availability, and policies.",
    ],
  },
  {
    code: 'H',
    title: 'Refund & Cancellation',
    paragraphs: [
      'Refunds and cancellations will be governed by the agreed quotation, applicable refund policy, work completed, expenses incurred, and applicable law. No automatic blanket non-refundable clause should be added.',
    ],
  },
  {
    code: 'I',
    title: 'Privacy & Confidentiality',
    paragraphs: [
      'Techno Dorbit will handle customer contact details, project information, credentials, and confidential business data responsibly and use them only for legitimate project-related purposes, subject to applicable privacy laws.',
    ],
  },
  {
    code: 'J',
    title: 'Limitation of Liability',
    paragraphs: [
      'Techno Dorbit will not be responsible for disruptions, losses, or issues caused by third-party hosting providers, external platforms, payment gateways, unauthorized modifications, or circumstances outside its reasonable control. Liability will remain subject to applicable law.',
    ],
  },
  {
    code: 'K',
    title: 'Acceptance',
    paragraphs: [
      'By signing this agreement electronically, the client confirms that they have reviewed and accepted the agreement and the specified project scope and terms.',
    ],
  },
];

export function buildTermsSnapshot({ customerName, companyName, projectName, selectedServices, quotationAmount, agreementDate }) {
  return {
    customerName,
    companyName: companyName || '',
    projectName,
    selectedServices,
    quotationAmount: Number(quotationAmount) || 0,
    agreementDate,
    policies: TECHNO_DORBIT_POLICIES,
    clauses: AGREEMENT_CLAUSES,
  };
}

export async function computeAgreementHash(payload) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function sanitizeWhatsAppNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppMessage({ customerName, projectName, agreementUrl }) {
  return (
    `Hello ${customerName},\n\n` +
    `Techno Dorbit has prepared your Client Service Agreement for the project ${projectName}.\n\n` +
    `Please open the secure link below, review the project details, Terms & Conditions, and Privacy Policy, and complete your digital signature to confirm your acceptance.\n\n` +
    `${agreementUrl}\n\n` +
    `Thank you,\nTeam Techno Dorbit`
  );
}

export function buildWhatsAppShareUrl({ phone, customerName, projectName, agreementUrl }) {
  const cleanPhone = sanitizeWhatsAppNumber(phone);
  const message = buildWhatsAppMessage({ customerName, projectName, agreementUrl });
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}
