/**
 * Popup script for the Right Speech extension.
 * Checks Ollama status and displays connection info.
 */

document.addEventListener('DOMContentLoaded', async () => {
  const dot = document.getElementById('statusDot');
  const text = document.getElementById('statusText');
  const modelInfo = document.getElementById('modelInfo');
  const modelName = document.getElementById('modelName');
  const helpConnected = document.getElementById('helpConnected');
  const helpDisconnected = document.getElementById('helpDisconnected');
  const helpNoModel = document.getElementById('helpNoModel');

  try {
    const status = await chrome.runtime.sendMessage({ type: 'status' });

    if (status.available) {
      const hasLlama3 = status.models && status.models.some((m) => m.startsWith('llama3'));

      if (hasLlama3) {
        // All good
        dot.className = 'status-dot connected';
        text.textContent = 'Ollama is running';
        modelInfo.style.display = 'block';
        modelName.textContent = status.models.find((m) => m.startsWith('llama3'));
        helpConnected.style.display = 'block';
      } else {
        // Ollama running but model not installed
        dot.className = 'status-dot warning';
        text.textContent = 'Ollama is running (model missing)';
        modelInfo.style.display = 'block';
        modelName.textContent = 'llama3 not found';
        helpNoModel.style.display = 'block';
      }
    } else {
      // Ollama not reachable
      dot.className = 'status-dot disconnected';
      text.textContent = 'Ollama is not running';
      helpDisconnected.style.display = 'block';
    }
  } catch (err) {
    dot.className = 'status-dot disconnected';
    text.textContent = 'Could not check status';
    helpDisconnected.style.display = 'block';
  }
});
