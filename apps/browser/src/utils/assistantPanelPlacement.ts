/** Restore floating pages even when the docked Assistant was closed. */
export function hasFloatingAssistantPanels() {
  try {
    const keys = ['assistant', 'notes', 'activity', 'tasks', 'developer', 'email']
      .map(panel => `kudium-assistant-window-${panel}`);
    keys.push('kudium-panel-window-panels');
    return keys.some(
      (key) =>
        JSON.parse(
          localStorage.getItem(key) || 'null'
        )?.floating === true
    );
  } catch {
    return false;
  }
}
