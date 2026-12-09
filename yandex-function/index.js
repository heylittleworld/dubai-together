exports.handler = async function handler(event) {
  const { handle } = await import('./handler.mjs');
  return handle(event);
};
