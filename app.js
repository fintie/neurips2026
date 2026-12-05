const area = document.getElementById('area');
const chartRows = Array.from(document.querySelectorAll('#chart li'));
area.addEventListener('change', () => {
  let visible = 0;
  for (const row of chartRows) {
    row.hidden = Boolean(area.value && row.dataset.family !== area.value);
    if (!row.hidden) visible++;
  }
  document.getElementById('chart-status').textContent = `${visible} topics shown`;
});
document.getElementById('copy').addEventListener('click', async () => {
  const brief = document.getElementById('brief');
  const status = document.getElementById('copy-status');
  try {
    await navigator.clipboard.writeText(brief.value);
    status.textContent = 'Intro copied.';
  } catch {
    brief.focus();
    brief.select();
    status.textContent = 'Text selected. Use your device’s copy command.';
  }
});
