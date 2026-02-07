console.log('Initializing defi-agent...');

import { app } from './lib/agent';

const port = Number(process.env.PORT ?? 3000);

console.log(`defi-agent running on port ${port}`);

export default {
  port,
  hostname: '0.0.0.0',
  fetch: app.fetch,
};
