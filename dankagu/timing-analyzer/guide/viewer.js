import { lang, t } from '../language.js';

// Native screenshot pixels [left, top, right, bottom]. The desktop text and
// scroll position vary by language. Keep the source images free of annotations.
const shots = {
  main: {
    size: [1592,1245],
    title: t('Main window','主窗口','メイン画面'),
    alt: t('The game check has passed. Start Recording is available on the main window.',
      '游戏检查已通过，主窗口的「开始录制」按钮已可用。',
      'ゲームの確認が完了し、メイン画面の「記録開始」を押せる状態。'),
    box: t([71,600,470,726],[71,578,488,703],[71,600,454,726])
  },
  timeline: {
    size: [1634,1343],
    title: t('Play timeline','演奏时间轴','演奏タイムライン'),
    alt: t('Six lanes on chart 0083, Hard 19. Near 30.2 seconds, lane 4 has a chart note and lane 5 has the input.',
      '0083 的 6K Hard 19 时间轴。约 30.2 秒时，第 4 轨的谱面音符和第 5 轨的输入错开了。',
      '0083 の 6K Hard 19。30.2 秒付近で 4 レーン目にノーツがあり、入力は 5 レーン目に記録されています。'),
    box: t([1152,558,1397,633],[1152,619,1397,701],[1152,562,1397,638])
  },
  overview: {
    size: t([1728,1343],[1728,1343],[1728,1341]),
    title: t('Overview','总览','概要'),
    alt: t('Verified game judgements with 663 Perfect, 48 Brilliant, 10 Great, 5 Miss and a maximum combo of 290 above the scatter plot and histogram.',
      '总览显示已核对的游戏判定、散点图和直方图。663 Perfect、48 Brilliant、10 Great、5 Miss，最大连击 290。',
      '照合済みのゲーム判定と散布図、ヒストグラム。Perfect 663、Brilliant 48、Great 10、Miss 5、最大コンボ 290。'),
    box: t([22,53,609,95],[22,52,595,94],[22,52,570,92])
  }
};
const suffix = {en:'en', ja:'ja', zh:'zh cn'}[lang];
const enlarge = t('Enlarge','查看大图','拡大表示');
const fit = t('Fit to window','适应窗口','全体表示');
const actual = t('Actual size','原始大小','原寸表示');
const dialog = document.createElement('dialog');
dialog.className = 'shot-viewer';
dialog.setAttribute('aria-labelledby','shot-title');
dialog.innerHTML = `
  <div class="shot-bar">
    <strong id="shot-title"></strong>
    <button type="button" class="shot-toggle"></button>
    <a target="_blank" rel="noopener">${t('Open image','打开原图','画像を開く')} ↗</a>
    <button type="button" class="shot-close" aria-label="${t('Close','关闭','閉じる')}" autofocus>×</button>
  </div>
  <div class="shot-scroll" tabindex="0"><img alt=""></div>`;
const toggle = dialog.querySelector('.shot-toggle');
const canvas = dialog.querySelector('.shot-scroll');
const large = canvas.querySelector('img');
let focusPoint;
function zoom(full, [x,y] = focusPoint) {
  canvas.classList.toggle('is-full',full);
  toggle.textContent = full ? fit : actual;
  canvas.scrollLeft = full ? large.clientWidth * x - canvas.clientWidth / 2 : 0;
  canvas.scrollTop = full ? large.clientHeight * y - canvas.clientHeight / 2 : 0;
}
toggle.onclick = () => zoom(!canvas.classList.contains('is-full'));
large.onclick = event => {
  const r = large.getBoundingClientRect();
  zoom(!canvas.classList.contains('is-full'),[(event.clientX-r.left)/r.width,(event.clientY-r.top)/r.height]);
};
dialog.querySelector('.shot-close').onclick = () => dialog.close();
dialog.onclick = event => {
  if (event.target === dialog || event.target === canvas) dialog.close();
};
document.body.append(dialog);

for (const fig of document.querySelectorAll('figure[data-shot]')) {
  const key = fig.dataset.shot;
  const {title, alt, size:[w,h], box:[l,u,r,b]} = shots[key];
  const link = document.createElement('a');
  link.href = new URL('./' + key + ' ' + suffix + '.png',import.meta.url).href;
  link.className = 'shot-link';
  link.target = '_blank';
  link.rel = 'noopener';
  const img = document.createElement('img');
  img.width = w;
  img.height = h;
  img.alt = alt;
  img.loading = key === 'main' ? 'eager' : 'lazy';
  img.decoding = 'async';
  img.onerror = () => {
    fig.closest('section').style.gridTemplateColumns = 'minmax(0, 1fr)';
    fig.hidden = true;
  };
  img.src = link.href;
  const mark = document.createElement('span');
  mark.className = 'shot-mark';
  mark.setAttribute('aria-hidden','true');
  Object.assign(mark.style,{
    left: l/w*100+'%', top: u/h*100+'%',
    width: (r-l)/w*100+'%', height: (b-u)/h*100+'%'
  });
  link.append(img,mark);
  fig.prepend(link);
  if (typeof dialog.showModal === 'function') {
    const open = () => {
      large.src = link.href;
      large.alt = alt;
      focusPoint = [(l+r)/(2*w),(u+b)/(2*h)];
      dialog.querySelector('strong').textContent = title;
      dialog.querySelector('a').href = link.href;
      dialog.showModal();
      zoom(false);
    };
    link.setAttribute('aria-haspopup','dialog');
    link.onclick = e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      e.preventDefault();
      open();
    };
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shot-open';
    btn.setAttribute('aria-label',enlarge+' · '+title);
    btn.setAttribute('aria-haspopup','dialog');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M10 6v8M6 10h8"/></svg>'+enlarge;
    btn.onclick = open;
    fig.querySelector('figcaption').append(btn);
  }
  fig.hidden = false;
}
