// Follow only browser operation receipts. Website dialogs are returned to the
// caller so it can answer them with handle_dialog.
function withCompletedOperations(callTool) {
  return async (request, ...options) => {
    const reply = await callTool(request, ...options);
    const first = reply.content[0];
    if (
      reply.isError ||
      first?.type !== 'text' ||
      !first.text.includes('"operationId"') ||
      !first.text.startsWith('{')
    )
      return reply;
    const receipt = JSON.parse(first.text);
    if (
      !receipt.pending ||
      !receipt.operationId ||
      receipt.tool !== request.name
    )
      return reply;

    const deadline = Date.now() + 30000;
    for (
      let delay = 25;
      Date.now() < deadline;
      delay = Math.min(delay * 2, 200)
    ) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      const polled = await callTool({
        name: 'get_operation',
        arguments: { operationId: receipt.operationId },
      });
      if (polled.isError) return polled;
      const state = JSON.parse(polled.content[0].text);
      if (state.operationId !== receipt.operationId)
        throw new Error('Unexpected operation receipt for ' + request.name);
      if (state.pending) continue;
      if (state.status !== 'completed')
        return {
          isError: true,
          content: [
            { type: 'text', text: JSON.stringify(state.error || state.status) },
          ],
        };
      return {
        content: [{ type: 'text', text: JSON.stringify(state.result) }],
      };
    }
    throw new Error('Operation did not settle for ' + request.name);
  };
}

module.exports = (client, tabId) => {
  const call = withCompletedOperations(client.callTool.bind(client));
  return (name, args = {}) =>
    call({
      name,
      arguments: ['hand_off', 'act'].includes(name) ? args : { tabId, ...args },
    });
};
module.exports.withCompletedOperations = withCompletedOperations;
