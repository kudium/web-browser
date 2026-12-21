// Actions that wait for approval finish through get_operation, as an outside AI would poll.
module.exports =
  (client, tabId) =>
  async (name, args = {}) => {
    const result = await client.callTool({
      name,
      arguments: ['hand_off', 'act'].includes(name) ? args : { tabId, ...args },
    });
    if (result.isError) return result;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const value = JSON.parse(result.content[0].text);
      if (!value || !value.pending || !value.operationId) return result;
      await new Promise((resolve) => setTimeout(resolve, 100));
      const polled = await client.callTool({
        name: 'get_operation',
        arguments: { operationId: value.operationId },
      });
      if (polled.isError) return polled;
      const state = JSON.parse(polled.content[0].text);
      if (state.pending) continue;
      if (state.error)
        return {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify(state.error) }],
        };
      return {
        content: [{ type: 'text', text: JSON.stringify(state.result) }],
      };
    }
    throw new Error('Operation did not settle for ' + name);
  };
