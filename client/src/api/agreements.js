import { supabase } from '../lib/supabase';
import { parseProjectNotesAndStatus } from '../utils/projectStatus';
import { buildTermsSnapshot, computeAgreementHash } from '../utils/agreementContent';
import { todayDateKey } from '../utils/format';

const BUCKET = 'crm-documents';

function throwIfError(error) {
  if (error) throw new Error(error.message || 'Database error');
}

function generateSecureToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function parseServicesList(services, fallbackName) {
  if (Array.isArray(services) && services.length > 0) {
    return services
      .map((s) => (typeof s === 'string' ? s : s?.name))
      .filter(Boolean);
  }
  return fallbackName ? [fallbackName] : [];
}

export async function uploadCustomerIdProof(customerId, file) {
  if (!file) throw new Error('Please choose an image file.');
  const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const allowedExts = ['png', 'jpg', 'jpeg', 'jfif', 'webp'];
  if (!allowed.includes(file.type) && !allowedExts.includes(ext)) {
    throw new Error('Only PNG, JPG, JPEG, JFIF, or WebP images are allowed for ID Proof.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('ID Proof image must be 5 MB or smaller.');
  }

  const safeExt = ext || 'jpg';
  const filePath = `id-proofs/customer-${customerId}-${Date.now()}.${safeExt}`;

  const { error: upErr } = await supabase.storage.from(BUCKET).upload(filePath, file, {
    contentType: file.type || 'image/jpeg',
    upsert: true,
  });
  throwIfError(upErr);

  const { data: pubData } = supabase.storage.from(BUCKET).getPublicUrl(filePath);
  const publicUrl = pubData.publicUrl;

  const { data: updated, error: updErr } = await supabase
    .from('customers')
    .update({ id_proof_url: publicUrl })
    .eq('id', customerId)
    .select()
    .single();
  throwIfError(updErr);

  return updated;
}

export async function removeCustomerIdProof(customerId) {
  const { data, error } = await supabase
    .from('customers')
    .update({ id_proof_url: '' })
    .eq('id', customerId)
    .select()
    .single();
  throwIfError(error);
  return data;
}

export async function getCustomerFullDetails(customerId) {
  const [
    { data: customer, error: cErr },
    { data: projects, error: pErr },
    { data: agreements, error: aErr },
  ] = await Promise.all([
    supabase
      .from('customers')
      .select('*, customer_categories(name, color)')
      .eq('id', customerId)
      .single(),
    supabase
      .from('projects')
      .select('*')
      .eq('customer_id', customerId)
      .order('updated_at', { ascending: false }),
    supabase
      .from('client_agreements')
      .select('*')
      .eq('customer_id', customerId)
      .order('id', { ascending: false }),
  ]);

  throwIfError(cErr || pErr);

  // If agreement tables aren't migrated yet, return graceful flag instead of crashing Customer details
  if (aErr && String(aErr.message || '').includes('schema cache')) {
    return {
      customer: {
        ...customer,
        category_name: customer.customer_categories?.name || null,
        services: parseServicesList(customer.services, customer.customer_categories?.name),
      },
      projects: (projects || []).map((p) => {
        const { project_status, notes } = parseProjectNotesAndStatus(p.notes, p.project_status, p.stage);
        return {
          ...p,
          notes,
          project_status,
          services: parseServicesList(p.services),
        };
      }),
      agreements: [],
      latestAgreement: null,
      versions: [],
      signatures: [],
      auditLogs: [],
      documents: [],
      migrationRequired: true,
    };
  }
  throwIfError(aErr);

  const agrList = agreements || [];
  const latest = agrList[0] || null;
  let versions = [];
  let signatures = [];
  let auditLogs = [];
  let documents = [];

  if (agrList.length > 0) {
    const agrIds = agrList.map((a) => a.id);
    const [
      { data: verRows },
      { data: sigRows },
      { data: logRows },
      { data: docRows },
    ] = await Promise.all([
      supabase.from('agreement_versions').select('*').in('agreement_id', agrIds).order('id', { ascending: false }),
      supabase.from('agreement_signatures').select('*').in('agreement_id', agrIds).order('id', { ascending: false }),
      supabase.from('agreement_audit_logs').select('*').in('agreement_id', agrIds).order('created_at', { ascending: false }),
      supabase.from('agreement_documents').select('*').in('agreement_id', agrIds).order('created_at', { ascending: false }),
    ]);
    versions = verRows || [];
    signatures = sigRows || [];
    auditLogs = logRows || [];
    documents = docRows || [];
  }

  return {
    customer: {
      ...customer,
      category_name: customer.customer_categories?.name || null,
      services: parseServicesList(customer.services, customer.customer_categories?.name),
    },
    projects: (projects || []).map((p) => {
      const { project_status, notes } = parseProjectNotesAndStatus(p.notes, p.project_status, p.stage);
      return {
        ...p,
        notes,
        project_status,
        services: parseServicesList(p.services),
      };
    }),
    agreements: agrList,
    latestAgreement: latest,
    versions,
    signatures,
    auditLogs,
    documents,
    migrationRequired: false,
  };
}

export function validateAgreementInputs({ customer, project }) {
  const missing = [];
  if (!customer?.name?.trim()) missing.push('Customer Name');
  if (!customer?.phone?.trim()) missing.push('Customer WhatsApp / Phone Number');

  const resolvedProjectName = project?.title?.trim() || customer?.project_name?.trim() || '';
  if (!resolvedProjectName) missing.push('Project Name (e.g. abc.com or linked project)');

  const projServices = parseServicesList(project?.services);
  const custServices = parseServicesList(customer?.services, customer?.category_name);
  const resolvedServices = projServices.length > 0 ? projServices : custServices;
  if (resolvedServices.length === 0) missing.push('Selected Services');

  return {
    valid: missing.length === 0,
    missing,
    projectName: resolvedProjectName,
    selectedServices: resolvedServices,
    quotationAmount: Number(project?.total_amount) || 0,
  };
}

async function nextAgreementCode() {
  const year = new Date().getFullYear();
  const { data } = await supabase
    .from('client_agreements')
    .select('id')
    .order('id', { ascending: false })
    .limit(1);
  const nextId = (data?.[0]?.id || 0) + 1;
  return `TD-AGR-${year}-${String(nextId).padStart(3, '0')}`;
}

export async function createOrPrepareAgreement({ customer, project, markSent = false }) {
  const check = validateAgreementInputs({ customer, project });
  if (!check.valid) {
    throw new Error(`Missing required details before generating agreement: ${check.missing.join(', ')}.`);
  }

  const agreementCode = await nextAgreementCode();
  const accessToken = generateSecureToken();
  const agreementDate = todayDateKey();
  const expiresAt = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

  const termsSnapshot = buildTermsSnapshot({
    customerName: customer.name,
    companyName: customer.company_name || '',
    projectName: check.projectName,
    selectedServices: check.selectedServices,
    quotationAmount: check.quotationAmount,
    agreementDate,
  });
  const docHash = await computeAgreementHash(termsSnapshot);

  const { data: created, error } = await supabase
    .from('client_agreements')
    .insert({
      agreement_code: agreementCode,
      customer_id: customer.id,
      project_id: project?.id || null,
      access_token: accessToken,
      current_version: 1,
      status: markSent ? 'Sent' : 'Draft',
      project_name: check.projectName,
      selected_services: check.selectedServices,
      quotation_amount: check.quotationAmount,
      agreement_date: agreementDate,
      expires_at: expiresAt,
      sent_at: markSent ? new Date().toISOString() : null,
      whatsapp_status: markSent ? 'Opened in WhatsApp' : 'Not Sent',
      document_hash: docHash,
    })
    .select()
    .single();
  throwIfError(error);

  await supabase.from('agreement_versions').insert({
    agreement_id: created.id,
    version_number: 1,
    project_name: check.projectName,
    selected_services: check.selectedServices,
    quotation_amount: check.quotationAmount,
    terms_snapshot: termsSnapshot,
  });

  await supabase.from('agreement_audit_logs').insert({
    agreement_id: created.id,
    event_type: 'created',
    actor: 'admin',
    details: { agreement_code: agreementCode, project_name: check.projectName },
  });

  if (markSent) {
    await supabase.from('agreement_audit_logs').insert({
      agreement_id: created.id,
      event_type: 'shared',
      actor: 'admin',
      details: { channel: 'whatsapp', phone: customer.phone },
    });
  }

  return created;
}

export async function markAgreementShared(agreementId, phone, channelStatus = 'Opened in WhatsApp') {
  const now = new Date().toISOString();
  const { data: current } = await supabase
    .from('client_agreements')
    .select('status')
    .eq('id', agreementId)
    .single();

  const nextStatus = current?.status === 'Signed' ? 'Signed' : 'Sent';
  const { data, error } = await supabase
    .from('client_agreements')
    .update({
      status: nextStatus,
      sent_at: now,
      whatsapp_status: channelStatus,
    })
    .eq('id', agreementId)
    .select()
    .single();
  throwIfError(error);

  await supabase.from('agreement_audit_logs').insert({
    agreement_id: agreementId,
    event_type: 'shared',
    actor: 'admin',
    details: { channel: 'whatsapp', phone, status: channelStatus },
  });

  return data;
}

export async function createNewAgreementVersion({ existingAgreement, customer, project }) {
  const check = validateAgreementInputs({ customer, project });
  if (!check.valid) {
    throw new Error(`Missing required details: ${check.missing.join(', ')}.`);
  }

  // Create a new agreement record linking same customer/project so the signed original stays 100% immutable!
  const nextVersion = (existingAgreement.current_version || 1) + 1;
  const agreementCode = await nextAgreementCode();
  const accessToken = generateSecureToken();
  const agreementDate = todayDateKey();
  const expiresAt = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString();

  const termsSnapshot = buildTermsSnapshot({
    customerName: customer.name,
    companyName: customer.company_name || '',
    projectName: check.projectName,
    selectedServices: check.selectedServices,
    quotationAmount: check.quotationAmount,
    agreementDate,
  });
  const docHash = await computeAgreementHash(termsSnapshot);

  const { data: created, error } = await supabase
    .from('client_agreements')
    .insert({
      agreement_code: agreementCode,
      customer_id: customer.id,
      project_id: project?.id || null,
      access_token: accessToken,
      current_version: nextVersion,
      status: 'Draft',
      project_name: check.projectName,
      selected_services: check.selectedServices,
      quotation_amount: check.quotationAmount,
      agreement_date: agreementDate,
      expires_at: expiresAt,
      whatsapp_status: 'Not Sent',
      document_hash: docHash,
    })
    .select()
    .single();
  throwIfError(error);

  await supabase.from('agreement_versions').insert({
    agreement_id: created.id,
    version_number: nextVersion,
    project_name: check.projectName,
    selected_services: check.selectedServices,
    quotation_amount: check.quotationAmount,
    terms_snapshot: termsSnapshot,
  });

  await supabase.from('agreement_audit_logs').insert({
    agreement_id: created.id,
    event_type: 'new_version',
    actor: 'admin',
    details: { previous_agreement_code: existingAgreement.agreement_code, version: nextVersion },
  });

  return created;
}

// Public Client Signing RPCs
export async function fetchAgreementByToken(token) {
  const { data, error } = await supabase.rpc('get_agreement_by_token', { p_token: token });
  throwIfError(error);
  return data;
}

export async function uploadSignatureImageForClient(token, file) {
  const allowed = ['image/png', 'image/jpeg', 'image/jpg'];
  if (!allowed.includes(file.type)) {
    throw new Error('Only PNG, JPG, and JPEG signature images are allowed.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Signature image must be 2 MB or smaller.');
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const path = `signatures/sig-${token.slice(0, 12)}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  throwIfError(error);
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return { path, publicUrl: data.publicUrl };
}

export async function submitClientSignature({
  token,
  signatoryName,
  designation,
  signatureType,
  signatureData,
  termsAccepted,
  documentHash,
}) {
  const { data, error } = await supabase.rpc('sign_agreement_by_token', {
    p_token: token,
    p_signatory_name: signatoryName,
    p_designation: designation || '',
    p_signature_type: signatureType,
    p_signature_data: signatureData,
    p_terms_accepted: Boolean(termsAccepted),
    p_document_hash: documentHash,
    p_user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 250) : '',
  });
  throwIfError(error);
  return data;
}

export async function storeSignedPdfInCrm({ token, agreementCode, pdfBlob, documentHash }) {
  const path = `agreements/${agreementCode}-${token.slice(0, 10)}.pdf`;
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, pdfBlob, {
    contentType: 'application/pdf',
    upsert: false,
  });
  throwIfError(upErr);

  const { data: pubData } = supabase.storage.from(BUCKET).getPublicUrl(path);
  const { data, error: rpcErr } = await supabase.rpc('attach_signed_agreement_pdf', {
    p_token: token,
    p_pdf_path: path,
    p_pdf_url: pubData.publicUrl,
    p_document_hash: documentHash || '',
  });
  throwIfError(rpcErr);
  return data?.signed_pdf_url || pubData.publicUrl;
}

export async function logClientPdfDownload(token) {
  await supabase.rpc('log_agreement_download', { p_token: token });
}
