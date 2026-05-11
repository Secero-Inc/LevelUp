export function createAgentsTemplate() {
  return `# LevelUp Agent Guide

LevelUp stores visual documentation in \`.levelup/docs/*.levelup.json\`.

Use these commands when editing documentation:

- \`levelup docs list\`
- \`levelup docs read <id>\`
- \`levelup docs write <id> --json '<json-payload>'\`

HTTP endpoints exposed by \`levelup dev\`:

- \`GET /api/docs\`
- \`GET /api/docs/:id\`
- \`PUT /api/docs/:id\`
- \`POST /api/docs/:id/nodes\`
- \`PATCH /api/docs/:id/nodes/:nodeId\`
- \`POST /api/docs/:id/edges\`

Editing guidance:

1. Preserve \`schemaVersion\`, \`createdAt\`, and stable IDs.
2. Prefer updating existing nodes instead of deleting and recreating them.
3. Keep labels short and use \`details\` or \`code\` for dense content.
4. Save documentation changes alongside product code changes so Git history stays aligned.
`;
}
