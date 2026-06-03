import crypto from 'node:crypto';
import fs from 'node:fs';

const DEFAULT_MODEL = 'doubao-embedding-vision-251215';
const DEFAULT_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  return fs.readFileSync(filePath, 'utf8').split(/\r?\n/).reduce((env, line) => {
    const match = line.match(/^([^#=][^=]*)=(.*)$/);

    if (!match) {
      return env;
    }

    let value = match[2].trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    return {
      ...env,
      [match[1].trim()]: value,
    };
  }, {});
}

function getKeyCandidates(env) {
  return [
    ['AI_EMBEDDING_API_KEY', env.AI_EMBEDDING_API_KEY],
    ['ARK_API_KEY', env.ARK_API_KEY],
    ['VOLCENGINE_API_KEY', env.VOLCENGINE_API_KEY],
  ].filter(([, value]) => value?.trim());
}

function getFingerprint(value) {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
}

function getEmbeddingUrl(env) {
  const baseUrl = (env.AI_EMBEDDING_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const endpoint = env.AI_EMBEDDING_ENDPOINT || (
    (env.AI_EMBEDDING_MODEL || DEFAULT_MODEL).includes('vision') ? 'multimodal' : 'text'
  );

  if (endpoint === 'text') {
    if (baseUrl.endsWith('/embeddings/multimodal')) {
      return baseUrl.replace(/\/embeddings\/multimodal$/, '/embeddings');
    }

    return baseUrl.endsWith('/embeddings') ? baseUrl : `${baseUrl}/embeddings`;
  }

  if (baseUrl.endsWith('/embeddings/multimodal')) {
    return baseUrl;
  }

  return baseUrl.endsWith('/embeddings')
    ? `${baseUrl}/multimodal`
    : `${baseUrl}/embeddings/multimodal`;
}

function getPositiveInteger(value) {
  const parsedValue = Number(value);

  return Number.isFinite(parsedValue) && parsedValue > 0 ? Math.floor(parsedValue) : undefined;
}

function buildRequestBody(env, model, endpoint) {
  if (endpoint === 'text') {
    return {
      model,
      input: ['测试文本'],
      encoding_format: 'float',
    };
  }

  const body = {
    model,
    input: [
      {
        type: 'text',
        text: '测试文本',
      },
    ],
    encoding_format: 'float',
  };
  const dimensions = getPositiveInteger(env.AI_EMBEDDING_DIMENSIONS) || 1024;

  body.dimensions = dimensions;

  if (env.AI_EMBEDDING_INSTRUCTIONS) {
    body.instructions = env.AI_EMBEDDING_INSTRUCTIONS;
  }

  if (env.AI_EMBEDDING_SPARSE_ENABLED === 'true') {
    body.sparse_embedding = { type: 'enabled' };
  }

  return body;
}

async function main() {
  const env = {
    ...parseEnvFile('.env.local'),
    ...process.env,
  };
  const keyCandidates = getKeyCandidates(env);
  const [keySource, apiKey] = keyCandidates[0] || [];
  const model = env.AI_EMBEDDING_MODEL || DEFAULT_MODEL;
  const endpoint = env.AI_EMBEDDING_ENDPOINT || (model.includes('vision') ? 'multimodal' : 'text');
  const url = getEmbeddingUrl(env);

  if (!apiKey) {
    throw new Error('缺少 AI_EMBEDDING_API_KEY、ARK_API_KEY 或 VOLCENGINE_API_KEY。');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildRequestBody(env, model, endpoint)),
  });
  const data = await response.json().catch(() => null);
  const embeddingLength = Array.isArray(data?.data)
    ? data.data[0]?.embedding?.length ?? null
    : data?.data?.embedding?.length ?? null;
  const sparseLength = Array.isArray(data?.data)
    ? data.data[0]?.sparse_embedding?.length ?? null
    : data?.data?.sparse_embedding?.length ?? null;

  console.log(JSON.stringify({
    keySource,
    keyFingerprint: getFingerprint(apiKey),
    endpoint,
    model,
    url,
    status: response.status,
    ok: response.ok,
    error: data?.error || null,
    embeddingLength,
    sparseLength,
  }, null, 2));

  if (!response.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
