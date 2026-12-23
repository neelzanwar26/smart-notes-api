// Load env first so missing configuration fails fast before opening a port
const env = require('./config/env');
const app = require('./app');

app.listen(env.port, () => {
  console.log(`Smart Notes API running on port ${env.port} (${env.nodeEnv})`);
});
