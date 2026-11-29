const get = id => document.getElementById(id);

export function setupOverviewImage(showError, today) {
  const button = get('overview-image-save');
  const dialog = get('overview-image-dialog');
  const preview = get('overview-image-preview');
  const download = get('overview-image-download');
  let imageUrl = null;

  get('overview-image-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    URL.revokeObjectURL(imageUrl);
    imageUrl = null;
    preview.removeAttribute('src');
    download.removeAttribute('href');
    button.disabled = false;
    button.focus();
  });

  button.addEventListener('click', async () => {
    button.disabled = true;
    const ids = [
      'result-current', 'result-target', 'required-experience', 'result-message',
      'remaining-runs', 'remaining-runs-method', 'note-target-experience',
      'progress-level', 'progress-percent', 'progress-description', 'days-left', 'overview-target-date', 'overview-today', 'daily-experience',
    ];
    const values = Object.fromEntries(ids.map(id => [id, get(id).textContent]));
    try {
      await document.fonts.ready;
      const canvas = drawOverviewImage(values);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG unavailable');
      imageUrl = URL.createObjectURL(blob);
      preview.src = imageUrl;
      download.href = imageUrl;
      download.download = `monst-rank-plan-${today()}.png`;
      dialog.showModal();
    } catch {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      imageUrl = null;
      preview.removeAttribute('src');
      download.removeAttribute('href');
      button.disabled = false;
      showError('画像を作成できませんでした。もう一度お試しください。', true);
    }
  });
}

function drawOverviewImage(values) {
  const width = 640;
  const height = 608;
  const margin = 32;
  const right = width - margin;
  const pale = '#e0ebff';
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);

  const gradient = ctx.createLinearGradient(0, 0, width, height / 2);
  gradient.addColorStop(0, '#0e4ce7');
  gradient.addColorStop(1, '#1966f6');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.roundRect(0, 0, width, height, 14);
  ctx.fill();

  function text(value, x, y, size, {color = '#fff', weight = 400, align = 'left', maxWidth = right - margin} = {}) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.fillText(value, x, y, maxWidth);
  }
  function rule(y) {
    ctx.fillStyle = '#ffffff40';
    ctx.fillRect(margin, y, right - margin, 1);
  }
  function metric(label, value, y) {
    text(label, margin, y + 5, 16, {color: pale});
    text(value, right, y, 25, {weight: 650, align: 'right', maxWidth: 345});
  }

  text('目標までの必要経験値', margin, 26, 20, {weight: 650});
  text('現在のランク', margin, 68, 15, {color: pale});
  text(values['result-current'], margin, 90, 37, {weight: 650});
  text('→', 240, 92, 30, {color: pale});
  text('目標ランク', 330, 68, 15, {color: pale});
  text(values['result-target'], 330, 90, 37, {weight: 650});

  text(`${values['required-experience']} EXP`, margin, 145, 44, {weight: 700});
  text(values['result-message'], margin, 206, 14, {color: pale});

  rule(238);
  metric('目標までの残り周回数', values['remaining-runs'], 253);
  text(values['remaining-runs-method'], right, 286, 15, {color: pale, align: 'right'});
  rule(317);
  metric('目標累計経験値', values['note-target-experience'], 333);

  rule(379);
  metric('目標への到達度', `${values['progress-level']} / 10   ${values['progress-percent']}`, 394);
  const barWidth = (right - margin - 9 * 5) / 10;
  for (let step = 1; step <= 10; step++) {
    ctx.fillStyle = step <= Number(values['progress-level']) ? '#fff' : '#ffffff38';
    ctx.beginPath();
    ctx.roundRect(margin + (step - 1) * (barWidth + 5), 433, barWidth, 9, 4);
    ctx.fill();
  }
  text(values['progress-description'], margin, 453, 13, {color: pale});

  rule(488);
  text('残り日数', margin, 506, 16, {color: pale});
  text(values['days-left'], margin, 531, 25, {weight: 650, maxWidth: 188});
  const dateX = margin + Math.min(ctx.measureText(values['days-left']).width, 188) + 2;
  const dateWidth = 274 - dateX;
  text(values['overview-target-date'], dateWidth >= 128 ? dateX : margin, dateWidth >= 128 ? 540 : 562, 13, {color: pale});
  text(values['overview-today'], right, 582, 13, {color: pale, align: 'right'});
  text('1日の目標経験値', 284, 506, 16, {color: pale});
  text(`${values['daily-experience']} EXP`, 284, 531, 25, {weight: 650, maxWidth: right - 284});
  return canvas;
}
