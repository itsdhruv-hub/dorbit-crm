// Vercel Serverless Function: Muse AI Lead Webhook & OpenAPI Spec Receiver
// Accepts GET (health check / OpenAPI spec / query lead) and POST (JSON / batch)

const {
  EXPECTED_TOKEN,
  cleanStr,
  extractRequestToken,
  parseJsonRequestBody,
  saveMuseLeadBatch,
} = require('./_muse-core');

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, x-muse-token'
  );
}

function buildOpenApiSpec(req) {
  const host =
    req.headers['x-forwarded-host'] || req.headers.host || 'dorbit-crm.vercel.app';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const baseUrl = `${proto}://${host}`;
  return {
    openapi: '3.0.3',
    info: {
      title: 'Techno Dorbit CRM — Muse AI Lead Connector',
      version: '1.0.0',
      description:
        'Send verified client leads (Website, Logo Design, E-Commerce Website, CRM/ERP System) found by Muse AI into Techno Dorbit CRM.',
    },
    servers: [{ url: baseUrl }],
    paths: {
      '/api/muse-webhook': {
        post: {
          operationId: 'saveMuseLeads',
          summary:
            'Save one or more verified leads into Techno Dorbit CRM Muse AI Leads tab',
          parameters: [
            {
              name: 'token',
              in: 'query',
              required: true,
              schema: { type: 'string', default: EXPECTED_TOKEN },
            },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    leads: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          name: {
                            type: 'string',
                            description: 'Client or contact person name',
                          },
                          company_name: {
                            type: 'string',
                            description: 'Business or company name',
                          },
                          phone: {
                            type: 'string',
                            description: 'Verified phone or WhatsApp number',
                          },
                          email: {
                            type: 'string',
                            description: 'Verified email address',
                          },
                          city_area: {
                            type: 'string',
                            description: 'City or location',
                          },
                          service_wanted: {
                            type: 'string',
                            enum: [
                              'Website',
                              'Logo Design',
                              'E-Commerce Website',
                              'CRM / ERP System',
                              'Graphic Design',
                              'Software',
                              'Brochure & Print',
                              'Other',
                            ],
                          },
                          notes: {
                            type: 'string',
                            description: 'Why the client needs this service',
                          },
                          source_url: {
                            type: 'string',
                            description: 'Verified website or listing URL',
                          },
                        },
                        required: ['name', 'service_wanted'],
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            200: {
              description: 'Leads saved into Techno Dorbit CRM Muse AI Leads tab',
            },
          },
        },
      },
    },
  };
}

module.exports = async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const body = req.method === 'GET' ? {} : await parseJsonRequestBody(req);
    const token = extractRequestToken(req, body);

    if (token !== EXPECTED_TOKEN) {
      return res.status(401).json({
        ok: false,
        error: 'Invalid Muse AI webhook token.',
      });
    }

    if (
      req.method === 'GET' &&
      cleanStr(req.query?.spec).toLowerCase() === 'openapi'
    ) {
      return res.status(200).json(buildOpenApiSpec(req));
    }

    if (
      req.method === 'GET' &&
      !req.query?.name &&
      !req.query?.phone &&
      !req.query?.email &&
      !req.query?.company_name
    ) {
      return res.status(200).json({
        ok: true,
        service: 'techno-dorbit-muse-webhook',
        status: 'ready',
      });
    }

    const items = Array.isArray(body?.leads)
      ? body.leads
      : req.method === 'GET'
        ? [req.query]
        : [Object.keys(body).length ? body : req.query];

    const summary = await saveMuseLeadBatch(items);
    return res.status(200).json({
      ok: true,
      ...summary,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err.message || 'Muse webhook processing error',
    });
  }
};
