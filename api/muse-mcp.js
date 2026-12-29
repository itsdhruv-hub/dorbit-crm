// Vercel Serverless Function: Remote Streamable HTTP MCP Server for Meta Muse (iPhone / Web)
// Transport: Streamable HTTP (JSON-RPC 2.0 over POST) with Bearer API Key or ?token= authentication

const {
  EXPECTED_TOKEN,
  extractRequestToken,
  parseJsonRequestBody,
  saveMuseLeadBatch,
  listMuseStagedLeads,
  listCrmServiceCategories,
} = require('./_muse-core');

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Accept, Mcp-Session-Id, Mcp-Protocol-Version, x-muse-token'
  );
}

const MCP_TOOLS = [
  {
    name: 'save_muse_leads',
    description:
      'Save verified Priority A (active buyer posts) and high-impact Priority B (urgent proven gap, e.g. broken/parked/Coming soon website or high-volume DM-only brand) leads in Vadodara or Ahmedabad into Techno Dorbit CRM Muse AI Leads tab.',
    inputSchema: {
      type: 'object',
      properties: {
        leads: {
          type: 'array',
          description: 'List of verified client leads to save in Techno Dorbit CRM',
          items: {
            type: 'object',
            properties: {
              name: {
                type: 'string',
                description: 'Contact person or business name',
              },
              company_name: {
                type: 'string',
                description: 'Business or company name',
              },
              phone: {
                type: 'string',
                description:
                  'Verified 10-digit phone or WhatsApp number (strongly preferred; if not public, provide verified email)',
              },
              email: {
                type: 'string',
                description: 'Verified business or contact email address',
              },
              city_area: {
                type: 'string',
                description: 'City or business location',
              },
              service_wanted: {
                type: 'string',
                description:
                  'Service the client needs (e.g. Website, Logo Design, E-Commerce Website, CRM / ERP System, Graphic Design, Software)',
              },
              priority_tier: {
                type: 'string',
                enum: ['Priority A', 'Priority B'],
                description:
                  'Priority A = actively posted wanting to hire/build; Priority B = high-impact urgent gap (dead/parked/404 site, high-volume DM orders, active ads without store/CRM)',
              },
              notes: {
                type: 'string',
                description:
                  'Start with [Priority A] or [Priority B], then exact post/gap proof and 2-source background verification',
              },
              source_url: {
                type: 'string',
                description: 'Exact public HTTPS URL where the requirement and contact were verified',
              },
            },
            required: ['name', 'city_area', 'service_wanted', 'notes', 'source_url'],
          },
        },
      },
      required: ['leads'],
    },
  },
  {
    name: 'list_muse_leads',
    description:
      'List verified leads already saved in Techno Dorbit CRM Muse AI Leads tab to avoid duplicates or review pipeline.',
    inputSchema: {
      type: 'object',
      properties: {
        service_wanted: {
          type: 'string',
          description: 'Optional service filter (e.g. Website, E-Commerce Website)',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of leads to return (default 25)',
        },
      },
    },
  },
  {
    name: 'get_crm_services',
    description:
      'Return the list of agency services Techno Dorbit offers so lead searches match CRM categories.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

async function executeToolCall(name, args = {}) {
  if (name === 'save_muse_leads') {
    const leadsInput = Array.isArray(args?.leads)
      ? args.leads
      : args && typeof args === 'object' && (args.name || args.phone || args.email)
        ? [args]
        : [];
    if (!leadsInput.length) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Provide at least one lead in `leads`.' }],
      };
    }
    const summary = await saveMuseLeadBatch(leadsInput, {
      strictContactVerification: true,
    });
    return {
      isError: summary.created === 0 && summary.updated === 0 && summary.skipped_count > 0,
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              message: `Saved ${summary.created} new and updated ${summary.updated} verified lead(s)${
                summary.skipped_count
                  ? `; rejected ${summary.skipped_count} invalid/unverified lead(s)`
                  : ''
              }.`,
              ...summary,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === 'list_muse_leads') {
    const leads = await listMuseStagedLeads({
      serviceWanted: args?.service_wanted || '',
      limit: args?.limit || 25,
    });
    return {
      isError: false,
      content: [
        {
          type: 'text',
          text: JSON.stringify({ count: leads.length, leads }, null, 2),
        },
      ],
    };
  }

  if (name === 'get_crm_services') {
    const services = await listCrmServiceCategories();
    return {
      isError: false,
      content: [
        {
          type: 'text',
          text: JSON.stringify({ services }, null, 2),
        },
      ],
    };
  }

  return {
    isError: true,
    content: [{ type: 'text', text: `Unknown tool: ${name}` }],
  };
}

async function handleJsonRpcMessage(msg) {
  if (!msg || typeof msg !== 'object') {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid JSON-RPC request' },
    };
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
  const method = msg.method;

  // Notifications have no id and expect HTTP 202 with no JSON-RPC response body
  if (!hasId) {
    return null;
  }

  if (method === 'initialize') {
    const requestedVersion = msg.params?.protocolVersion || '2025-03-26';
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: requestedVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: 'techno-dorbit-crm',
          version: '1.0.0',
        },
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id: msg.id, result: {} };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: { tools: MCP_TOOLS },
    };
  }

  if (method === 'tools/call') {
    const toolName = msg.params?.name;
    const toolArgs = msg.params?.arguments || {};
    try {
      const result = await executeToolCall(toolName, toolArgs);
      return { jsonrpc: '2.0', id: msg.id, result };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err.message || 'Tool execution error' }],
        },
      };
    }
  }

  if (method === 'resources/list') {
    return { jsonrpc: '2.0', id: msg.id, result: { resources: [] } };
  }

  if (method === 'prompts/list') {
    return { jsonrpc: '2.0', id: msg.id, result: { prompts: [] } };
  }

  return {
    jsonrpc: '2.0',
    id: msg.id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

module.exports = async function handler(req, res) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const body = req.method === 'POST' ? await parseJsonRequestBody(req) : {};
  const token = extractRequestToken(req, body);

  if (token !== EXPECTED_TOKEN) {
    res.setHeader('WWW-Authenticate', 'Bearer realm="Techno Dorbit CRM MCP"');
    return res.status(401).json({
      ok: false,
      error: 'Unauthorized. Provide Bearer API key or ?token= parameter.',
    });
  }

  if (req.method === 'GET') {
    const accept = String(req.headers?.accept || '').toLowerCase();
    if (accept.includes('text/event-stream')) {
      return res.status(405).json({
        ok: false,
        error: 'SSE stream on GET is not used; send JSON-RPC requests via POST.',
      });
    }
    return res.status(200).json({
      ok: true,
      service: 'techno-dorbit-crm-mcp',
      transport: 'streamable-http',
      tools: MCP_TOOLS.map((t) => t.name),
    });
  }

  if (req.method === 'DELETE') {
    return res.status(200).json({ ok: true });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    if (Array.isArray(body)) {
      const responses = (await Promise.all(body.map(handleJsonRpcMessage))).filter(Boolean);
      if (!responses.length) return res.status(202).end();
      return res.status(200).json(responses);
    }

    const reply = await handleJsonRpcMessage(body);
    if (!reply) {
      return res.status(202).end();
    }
    return res.status(200).json(reply);
  } catch (err) {
    return res.status(500).json({
      jsonrpc: '2.0',
      id: body?.id ?? null,
      error: { code: -32603, message: err.message || 'Internal MCP server error' },
    });
  }
};
