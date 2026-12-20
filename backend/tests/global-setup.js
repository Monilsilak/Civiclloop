// Uses TEST_MONGODB_URI if provided; otherwise downloads and starts a throwaway MongoDB.
export default async function setup({ provide }) {
  if (process.env.TEST_MONGODB_URI) {
    provide('mongoUri', process.env.TEST_MONGODB_URI);
    return;
  }
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const server = await MongoMemoryServer.create();
  provide('mongoUri', server.getUri('civicloop_test'));
  return () => server.stop();
}
