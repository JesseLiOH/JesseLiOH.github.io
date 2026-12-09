'use strict';

(() => {
  const info = { version: '1.9.4', supportedDlc: 18 };
  // Keep the same unsigned report columns as the web and desktop CSV readers.
  const reportColumns = ['music_id', 'chart_id', 'mode', 'difficulty', 'level', 'accuracy', 'status', 'score',
    'play_count', 'clear_count', 'max_combo', 'note_count', 'official', 'frame_perfect', 'title_ja', 'title_zh_cn', 'title_en'];
  const strings = {
    en: {
      intro: 'Explore your chart accuracy by difficulty. Open a second report to track your progress or compare scores with another player.',
      browse: 'Open save or report…', formats: 'CSV reports open locally. Stamp checks use a digest. Game saves are sent only after you confirm.',
      loadSample: 'View sample report', sampleName: 'Sample report', sampleRead: 'The sample could not be loaded. Try again or open your own report.',
      feedback: 'Submit feedback', language: 'Language', loading: 'Reading file…', dashboard: 'Accuracy scatter plot',
      pathTitle: 'Typical Windows save location', copy: 'Copy path', copied: 'Path copied.',
      copyManually: 'The path is selected. Press Ctrl+C or use your device’s Copy command.',
      pathStep1: 'Copy the path, then choose Open save or report…',
      pathStep2: 'In the file picker, press Ctrl+L, paste with Ctrl+V, then press Enter.',
      pathStep3: 'Open the numbered folder for your Steam account. Select save01_0.sv or save01_1.sv. For the B181 beta, select b181_save01_0.sv or b181_save01_1.sv. If both files for your version exist, choose the most recently modified one.',
      privacyTitle: "Privacy Policy",
      privacyClose: "Close",
      privacySection1Heading: "Information we process",
      privacySection1Body: "Your browser reads CSV reports on your device. To validate a stamped report, it sends the encrypted stamp, a SHA-256 digest, the record count, and the report format to the validation service over HTTPS. The CSV file, its filename, and individual scores stay on your device. When you select a game save (.sv), the confirmation dialog identifies the file and the receiving service. The browser sends the save and its filename only after you confirm, separately for each save.",
      privacySection2Heading: "How we use save data",
      privacySection2Body: "The save reader validates and analyzes the file in memory to return the scores and details needed for the requested analysis. Scatter Analyzer leaves the original file untouched. We use player data to provide the analysis you request.",
      privacySection3Heading: "Data retention",
      privacySection3Body: "Scatter Analyzer does not save uploaded files or analysis results in a database or keep copies after processing. The web app holds loaded data in the current page. Close or reload the page to clear it. Any files you download remain where your browser saves them.",
      privacySection4Heading: "Sharing and hosting",
      privacySection4Body: "We do not sell or publish data from files you open, or share it with other users or advertisers. On the public DankaguPL Lab site, GitHub Pages hosts the app and OpenAI Sites hosts the save reader. Save contents go only to the save reader and its hosting infrastructure for processing. The reader does not send them to GitHub. GitHub Pages logs visitor IP addresses for security. The save reader’s host may also keep standard connection and security logs.",
      privacySection5Heading: "Your choices",
      privacySection5Body: "Cancel the upload prompt to keep the selected save on your device. To keep a report for later, download its CSV and save it on your computer. You can reopen it here for local analysis or comparison. The browser remembers your language choice separately from your files and scores.",
      consentTitle: 'Send this game save for analysis?', consentBody: 'The private save reader will receive the selected file, return its chart results, and discard the file after analysis.',
      cancel: 'Cancel', allow: 'Send this save', destination: 'Destination',
      schema: 'Select a .sv game save or a CSV report exported by Scatter Analyzer.', format: 'This report contains unreadable columns or chart records.',
      size: 'Choose a nonempty CSV report of up to 64 MiB.', read: 'The file could not be read. Try selecting it again.',
      engine: 'The browser could not start the report reader. Reload this page in an up-to-date browser.',
      exportFailed: 'The CSV download could not be started. Try again.',
      unavailable: 'The save reader is unavailable. Try again later or open a CSV report.',
      svSize: 'Choose a nonempty .sv save of up to 4 MiB.', save: 'This save could not be decoded. Try another copy of the game save.',
      wrongSave: 'This is a player-data save. Select {file} in the same folder to open your chart scores.', scoreSave: 'the corresponding save01 file'
    },
    'zh-CN': {
      intro: '按谱面等级查看准确度。打开第二份报告，可以追踪自己的进步，也可以和其他玩家逐谱对比。',
      browse: '打开存档或报告…', formats: 'CSV 报告在浏览器内读取，印章校验使用摘要。游戏存档须经你确认后才会发送。',
      loadSample: '试用示例报告', sampleName: '示例报告', sampleRead: '无法载入示例。请重试，或打开您自己的报告。',
      feedback: '提交反馈', language: '语言', loading: '正在读取文件…', dashboard: '准确度散点图',
      pathTitle: 'Windows 存档的常用位置', copy: '复制路径', copied: '路径已复制。',
      copyManually: '路径已选中。请按 Ctrl+C，或使用设备上的「复制」命令。',
      pathStep1: '复制路径，然后点击「打开存档或报告…」。',
      pathStep2: '在文件选择窗口按 Ctrl+L 定位到地址栏，按 Ctrl+V 粘贴路径，再按 Enter。',
      pathStep3: '打开以你的 Steam 账号数字 ID 命名的文件夹。正式版请选择 save01_0.sv 或 save01_1.sv，B181 测试版请选择 b181_save01_0.sv 或 b181_save01_1.sv。同一版本的两份存档都存在时，可按修改时间选择最近的一份。',
      privacyTitle: "隐私政策",
      privacyClose: "关闭",
      privacySection1Heading: "一、我们处理哪些数据",
      privacySection1Body: "CSV 报告由浏览器在您的设备上读取。校验带有印章的报告时，浏览器仅通过 HTTPS 向校验服务发送加密印章、SHA-256 摘要、记录数量和报告格式。CSV 文件、文件名和每条成绩均留在您的设备上。打开游戏存档（.sv）时，页面会显示文件名及接收服务。仅在您逐份确认后，浏览器才会发送主存档或对比存档及其文件名。",
      privacySection2Heading: "二、存档数据的使用范围",
      privacySection2Body: "解析服务仅为完成您请求的分析，在内存中校验、读取存档，并将页面所需的成绩数据和校验信息返回给您的浏览器。Scatter Analyzer 不会修改您设备中的原始文件。",
      privacySection3Heading: "三、数据保存与清除",
      privacySection3Body: "本工具不会将上传的存档或分析结果写入数据库，也不会在解析完成后保留副本。页面加载的数据仅供本次查看，关闭或刷新页面即可清除。您主动下载的 CSV 或图片由浏览器保存到您的设备，仍可在下载位置找到。",
      privacySection4Heading: "四、数据共享与服务托管",
      privacySection4Body: "本工具不会出售或公开您打开的文件中的数据，也不会向其他玩家或广告服务提供这些数据。DankaguPL Lab 的公开网页由 GitHub Pages 托管，存档解析服务由 OpenAI Sites 托管。存档内容仅由解析服务及其托管基础设施处理，解析服务不会将其发送至 GitHub。GitHub Pages 会出于安全目的记录访问者的 IP 地址，解析服务的托管方也可能记录常规连接与安全日志。",
      privacySection5Heading: "五、您可以如何选择",
      privacySection5Body: "您可以在确认框中取消发送存档，也可以直接打开 CSV，在设备上完成分析。如需长期留存报告，请下载 CSV 并保存到自己的电脑，日后可在本工具中重新打开或用作对比。浏览器单独保存您选择的界面语言。",
      consentTitle: '发送这份游戏存档进行解析？', consentBody: '专用的存档解析服务会接收此次选择的文件，返回谱面成绩，并在解析结束后丢弃存档。',
      cancel: '取消', allow: '发送这份存档', destination: '接收服务',
      schema: '请选择 .sv 游戏存档或 Analyzer 导出的 CSV 报告。', format: '此报告的列结构或谱面成绩无法读取。',
      size: '请选择非空且不超过 64 MiB 的 CSV 报告。', read: '无法读取此文件，请重新选择。',
      engine: '浏览器无法启动报告读取器。请使用最新版浏览器重新加载此页面。',
      exportFailed: '无法开始下载 CSV，请重试。',
      unavailable: '存档解析服务暂时不可用。请稍后重试，或打开 CSV 报告。',
      svSize: '请选择非空且不超过 4 MiB 的 .sv 存档。', save: '无法解析此存档，请尝试游戏存档的另一份副本。',
      wrongSave: '这是玩家资料存档。请选择同一文件夹内的 {file} 读取谱面成绩。', scoreSave: '对应的 save01 文件'
    },
    ja: {
      intro: '譜面レベルごとの精度を確認できます。2つ目のレポートを開くと、過去の記録やほかのプレイヤーの成績と譜面ごとに比較できます。',
      browse: 'セーブまたはレポートを開く…', formats: 'CSV はブラウザー内で読み込み、ハッシュ値でスタンプを検証します。ゲームのセーブは確認後に送信します。',
      loadSample: 'サンプルを試す', sampleName: 'サンプルレポート', sampleRead: 'サンプルを読み込めませんでした。もう一度試すか、ご自分のレポートを開いてください。',
      feedback: 'フィードバックを送る', language: '言語', loading: 'ファイルを読み込み中…', dashboard: '精度の散布図',
      pathTitle: 'Windows での一般的なセーブデータの保存場所', copy: 'パスをコピー', copied: 'パスをコピーしました。',
      copyManually: 'パスを選択しました。Ctrl+C を押すか、端末の「コピー」を選んでください。',
      pathStep1: 'パスをコピーして「セーブまたはレポートを開く…」を選びます。',
      pathStep2: 'ファイル選択画面で Ctrl+L を押し、アドレスバーに Ctrl+V で貼り付けて Enter を押します。',
      pathStep3: 'Steam アカウントの数字 ID と同名のフォルダーを開きます。通常版は save01_0.sv か save01_1.sv、B181 ベータ版は b181_save01_0.sv か b181_save01_1.sv を選んでください。同じバージョンで両方ある場合は、更新日時が新しい方を選びます。',
      privacyTitle: "プライバシーポリシー",
      privacyClose: "閉じる",
      privacySection1Heading: "1. 取り扱うデータ",
      privacySection1Body: "CSV レポートはお使いの端末のブラウザ内で読み込みます。検証スタンプ付きのレポートについては、暗号化されたスタンプ、SHA-256 ハッシュ値、記録件数、レポート形式のみを HTTPS で検証サービスに送信します。CSV のファイル本体、ファイル名、個々の成績は端末内にとどまります。ゲームのセーブデータ（.sv）については、確認画面にファイル名と送信先を表示し、比較用のデータも含め、個別に同意をいただいた場合に限り送信します。",
      privacySection2Heading: "2. 利用目的と処理方法",
      privacySection2Body: "送信されたセーブデータは、ご指定の分析に必要な範囲で取り扱います。解析サービスはメモリ上でファイルを検証・解析し、成績と検証結果をブラウザに返します。お使いの端末にある元のファイルを書き換えることはありません。",
      privacySection3Heading: "3. 保存期間",
      privacySection3Body: "アップロードされたファイルや解析結果をデータベース等に保存することはなく、処理後にサービス側で写しを保持することもありません。読み込んだデータは表示中のページでのみ使用され、ページを閉じるか再読み込みすると破棄されます。ご自身でダウンロードしたファイルは端末に残ります。",
      privacySection4Heading: "4. 第三者への提供とホスティング",
      privacySection4Body: "お客様が開いたファイルのデータを販売または公開することはありません。ほかの利用者や広告配信事業者にも提供しません。公開サイト DankaguPL Lab のページは GitHub Pages で、セーブデータの解析サービスは OpenAI Sites で運用しています。セーブデータの内容は解析サービスとそのホスティング基盤でのみ処理し、解析サービスから GitHub に送信することはありません。GitHub Pages はセキュリティの確保のためにアクセス元の IP アドレスを記録します。解析サービスのホスティング事業者も、通常の接続・セキュリティログを記録する場合があります。",
      privacySection5Heading: "5. ご利用時の選択肢",
      privacySection5Body: "送信を希望されない場合は、確認画面でキャンセルを選択してください。レポートを後から利用するには、CSV をダウンロードし、お使いのパソコンに保存してください。保存した CSV は、このツールで再度開いたり、比較に使用したりできます。表示言語の設定は、ファイルや成績とは別に、お使いのブラウザに保存されます。",
      consentTitle: 'このセーブを解析サービスに送信しますか？', consentBody: '専用の解析サービスが選択したファイルを受信し、譜面の成績を返した後、セーブデータを破棄します。',
      cancel: 'キャンセル', allow: 'このセーブを送信', destination: '送信先',
      schema: 'ゲームの .sv セーブまたは Analyzer が出力した CSV を選んでください。', format: 'レポートの列または譜面の記録を読み取れません。',
      size: '空ではない 64 MiB 以下の CSV レポートを選んでください。', read: '読み込めませんでした。ファイルを選び直してください。',
      engine: 'レポートの読み込み機能を起動できません。最新のブラウザーでこのページを再読み込みしてください。',
      exportFailed: 'CSV のダウンロードを開始できませんでした。もう一度お試しください。',
      unavailable: 'セーブの解析サービスを利用できません。しばらくしてからもう一度試すか、CSV レポートを開いてください。',
      svSize: '空ではない 4 MiB 以下の .sv セーブを選んでください。', save: 'セーブを解析できませんでした。別のセーブのコピーをお試しください。',
      wrongSave: 'プレイヤーデータが選択されています。同じフォルダーの {file} を選択して譜面の成績を開いてください。', scoreSave: '対応する save01 ファイル'
    }
  };
  const $ = id => document.getElementById(id);
  const fileInput = $('file');
  const sampleButton = $('load-sample');
  const sampleUrl = sampleButton?.dataset.sampleUrl;
  const languageKey = 'dankagupl.scatter.language';
  function initialLanguage() {
    let saved;
    try { saved = localStorage.getItem(languageKey); } catch {}
    const selected = new URL(location.href).searchParams.get('lang') || saved || navigator.language || 'en';
    return /^zh/i.test(selected) ? 'zh-CN' : /^ja/i.test(selected) ? 'ja' : 'en';
  }
  let language = initialLanguage();
  let current = null, comparison = null, currentFile = null, graph = null, reader = null;
  let busy = false, picking = 'current', errorScope = null, pending = null, nextId = 0;
  let copyStatus = '';
  let attempts = { current: null, comparison: null };
  const callbacks = new Map();

  function describe(code, name = '') {
    let key = 'read';
    if (code === 'SAVE_WRONG_KIND') {
      const match = /^((?:b\d+_)?save)02(_[01]\.sv)$/i.exec(name);
      return strings[language].wrongSave.replace('{file}', match ? match[1] + '01' + match[2] : strings[language].scoreSave);
    }
    if (code === 'SAMPLE_READ') key = 'sampleRead';
    else if (code === 'WEB_SAVE_SERVICE') key = 'unavailable';
    else if (code === 'WEB_SAVE_SIZE') key = 'svSize';
    else if (/^SAVE_/.test(code)) key = 'save';
    else if (['REPORT_SCHEMA', 'REPORT_EXTENSION', 'UNSUPPORTED_SOURCE', 'REPORT_STAMP_VERSION'].includes(code)) key = 'schema';
    else if (code === 'REPORT_SIZE') key = 'size';
    else if (code === 'WEB_ENGINE') key = 'engine';
    else if (/^REPORT_(?:CSV|ENCODING|ROWS|CHART|STATUS|DUPLICATE|VALUE)$/.test(code)) key = 'format';
    return strings[language][key];
  }
  function state() {
    const last = attempts[errorScope];
    return { ...info, language, busy, validationAttempts: attempts,
      error: last ? describe(last.code, last.name) : '', errorCode: last?.code || null, errorScope };
  }
  function emit(event, value) {
    callbacks.get(event)?.(value);
  }
  function render() {
    const words = strings[language], status = state();
    document.documentElement.lang = language;
    $('language').value = language;
    $('language').setAttribute('aria-label', words.language);
    for (const node of document.querySelectorAll('[data-text]')) {
      const text = words[node.dataset.text];
      if (text !== undefined) node.textContent = text;
    }
    if ($('copy-status')) $('copy-status').textContent = words[copyStatus] || '';
    $('browse').disabled = busy;
    if (sampleButton) {
      sampleButton.hidden = !sampleUrl;
      sampleButton.disabled = busy;
    }
    $('message').hidden = !busy;
    $('message').textContent = busy ? words.loading : '';
    $('error').hidden = !status.error;
    $('error').textContent = status.error ? attempts[errorScope].name + ' · ' + status.error : '';
    if (graph) graph.title = words.dashboard;
    emit('status', status);
  }
  async function setLanguage(value) {
    if (strings[value] && value !== language) {
      language = value;
      try { localStorage.setItem(languageKey, language); } catch {}
      render();
      emit('language', language);
    }
    return { ok: true, language };
  }
  function resetReader(event) {
    if (reader) reader.terminate();
    reader = null;
    if (pending) {
      const { reject } = pending;
      pending = null;
      reject(Object.assign(new Error(event?.message || 'Report reader could not start.'), { code: 'WEB_ENGINE' }));
    }
  }
  function readFile(file, prepareStampCheck) {
    return new Promise((resolve, reject) => {
      if (!reader) {
        try {
          reader = new Worker(new URL('../engine/worker.mjs?ui=report-verification', document.baseURI), { type: 'module' });
        } catch (error) { reject(Object.assign(new Error(error.message), { code: 'WEB_ENGINE' })); return; }
        reader.onerror = resetReader;
        reader.onmessageerror = resetReader;
        reader.onmessage = ({data}) => {
          if (data?.id !== pending?.id || !pending) return;
          const operation = pending;
          pending = null;
          if (data.ok) operation.resolve(data.payload);
          else operation.reject(Object.assign(new Error(data.error), { code: data.code || 'REPORT_READ' }));
        };
      }
      const id = ++nextId;
      pending = { id, resolve, reject };
      try { reader.postMessage({id, op:'load', file, prepareStampCheck}); } catch (error) { resetReader(error); }
    });
  }
  function saveEndpoint() {
    try {
      const endpoint = new URL(window.scatterConfig?.saveEndpoint);
      return endpoint.protocol === 'https:' && !endpoint.username && !endpoint.password ? endpoint : null;
    } catch { return null; }
  }
  async function readCSV(file) {
    const endpoint = saveEndpoint();
    const {stampCheck, ...payload} = await readFile(file, Boolean(endpoint));
    if (!endpoint || !stampCheck) return payload;
    try {
      const response = await fetch(new URL('/verify-report', endpoint).href, {
        method:'POST', credentials:'omit', cache:'no-store', redirect:'error', referrerPolicy:'no-referrer',
        mode:'cors', signal:AbortSignal.timeout(20_000), headers:{'Content-Type':'application/json'},
        body:JSON.stringify(stampCheck),
      });
      if (!response.ok) return payload;
      const result = await response.json();
      if (result?.ok !== true) return payload;
      const report = payload.metadata.report;
      if (result.valid === false) report.integrity = 'failed';
      if (result.valid === true && typeof result.report?.version === 'string' && typeof result.report?.generatedAt === 'string') {
        const {version, origin, generatedAt, browserDownload, sourceTimestampMismatch, sourceIntegrityFailed} = result.report;
        Object.assign(report, {verified:true, integrity:'verified', version, origin, generatedAt,
          browserDownload, sourceTimestampMismatch, sourceIntegrityFailed});
        payload.metadata.generated_at = generatedAt;
      }
    } catch { /* Failed or offline connections leave readable reports unverified. */ }
    return payload;
  }
  async function copySavePath() {
    const field = $('save-path');
    try {
      await navigator.clipboard.writeText(field.value);
      copyStatus = 'copied';
    } catch {
      field.focus();
      field.select();
      copyStatus = 'copyManually';
    }
    $('copy-status').textContent = strings[language][copyStatus];
  }
  function showPrivacy(event) {
    const dialog = $('privacy');
    const opener = event.currentTarget;
    if (dialog.open) return;
    dialog.addEventListener('close', () => opener.focus(), {once: true});
    dialog.showModal();
    const content = dialog.querySelector('.privacy-body');
    if (content) content.scrollTop = 0;
    $('privacy-title').focus();
  }
  function consent(file, endpoint) {
    const dialog = $('consent');
    $('chosen-name').textContent = file.name;
    $('consent-destination').textContent = strings[language].destination + ' · ' + endpoint.host;
    return new Promise(resolve => {
      dialog.returnValue = '';
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'allow'), {once:true});
      $('cancel-upload').onclick = () => dialog.close('cancel');
      $('allow-upload').onclick = () => dialog.close('allow');
      dialog.showModal();
      $('cancel-upload').focus();
    });
  }
  async function readSave(file) {
    const endpoint = saveEndpoint();
    if (file.size === 0 || file.size > 4 * 1024 * 1024) throw Object.assign(new Error(), {code:'WEB_SAVE_SIZE'});
    if (!endpoint) throw Object.assign(new Error(), {code:'WEB_SAVE_SERVICE'});
    if (!await consent(file, endpoint)) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const response = await fetch(endpoint.href, {method:'POST', credentials:'omit', cache:'no-store', redirect:'error',
        referrerPolicy:'no-referrer', mode:'cors', signal:controller.signal, body:file,
        headers:{'Content-Type':'application/octet-stream', 'X-Save-Name':encodeURIComponent(file.name)}});
      if (response.status >= 500 || response.status === 429) throw new Error();
      const result = await response.json();
      if (!result.ok || !response.ok) {
        const code = typeof result.code === 'string' && /^SAVE_[A-Z_]+$/.test(result.code) ? result.code : 'WEB_SAVE_SERVICE';
        throw Object.assign(new Error(), {code});
      }
      const data = result.payload;
      if (!data?.metadata || !Array.isArray(data.data) || !Array.isArray(data.warnings)) throw new Error();
      const artifact = data.csvReport;
      const csvReport = typeof artifact?.filename === 'string' &&
        /^[^/\\\u0000-\u001f\u007f]{1,200}\.csv$/i.test(artifact.filename) &&
        typeof artifact.text === 'string' &&
        /^\ufeff?[^\r\n]*,validation_stamp\r?\n/.test(artifact.text) ? artifact : null;
      return {...data, csvReport, metadata:{...data.metadata, source_name:file.name, source_type:'save'}};
    } catch (error) {
      if (typeof error.code === 'string') throw error;
      throw Object.assign(new Error(), {code:'WEB_SAVE_SERVICE'});
    } finally { clearTimeout(timer); }
  }
  function pick(scope) {
    if (busy || (scope === 'comparison' && !current)) return Promise.resolve({ok:false});
    picking = scope;
    fileInput.value = '';
    fileInput.click();
    return Promise.resolve({ok:false});
  }
  function comparisonView() {
    return comparison ? { ...comparison.metadata.report, name: comparison.metadata.source_name,
      source_type: comparison.metadata.source_type || 'csv', metadata: comparison.metadata, rows: comparison.data, warnings: comparison.warnings } : null;
  }
  function openGraph() {
    callbacks.clear();
    const next = document.createElement('iframe');
    next.id = 'graph-frame';
    next.title = strings[language].dashboard;
    next.src = './dashboard.html?ui=dlc18-v194&lang=' + encodeURIComponent(language);
    if (graph) graph.replaceWith(next);
    else document.body.append(next);
    graph = next;
    $('start').hidden = true;
    document.documentElement.scrollTop = 0;
  }
  async function load(scope, name, readSource) {
    if (busy) return;
    busy = true;
    render();
    try {
      const {file, payload} = await readSource();
      if (!payload) return;
      if (scope === 'current') {
        current = payload;
        currentFile = payload.metadata.source_type === 'csv' ? file : null;
        comparison = null;
        attempts = {current:null, comparison:null};
        errorScope = null;
        openGraph();
      } else {
        comparison = payload;
        attempts.comparison = null;
        if (errorScope === 'comparison') errorScope = null;
        emit('comparison', comparisonView());
      }
    } catch (error) {
      errorScope = scope;
      attempts[scope] = {code:error.code || 'REPORT_READ', name};
    } finally { busy = false; render(); }
  }
  async function readSelectedFile(file) {
    if (!/\.(sv|csv)$/i.test(file.name)) throw Object.assign(new Error(), {code:'UNSUPPORTED_SOURCE'});
    const payload = /\.sv$/i.test(file.name) ? await readSave(file) : await readCSV(file);
    return {file, payload};
  }
  async function readSample() {
    let blob;
    try {
      const response = await fetch(sampleUrl, {mode:'same-origin', credentials:'omit', cache:'no-store', redirect:'error',
        signal:AbortSignal.timeout(15_000)});
      if (!response.ok) throw new Error();
      blob = await response.blob();
    } catch {
      throw Object.assign(new Error(), {code:'SAMPLE_READ'});
    }
    const file = new File([blob], 'sample-report.csv', {type:'text/csv'});
    return readSelectedFile(file);
  }
  function closeComparison() {
    comparison = null;
    attempts.comparison = null;
    if (errorScope === 'comparison') errorScope = null;
    emit('comparison', null);
    render();
    return Promise.resolve({ok:true, comparison:null});
  }
  function canExportSave() {
    return current?.metadata.source_type === 'save' && (Boolean(current.csvReport) || Array.isArray(current.reportRows));
  }
  function csvCell(value) {
    let cell = String(value ?? '');
    // A visible prefix keeps formula-like text inert when opened in a spreadsheet.
    if (typeof value === 'string' && (/^[\s\u200b\u2060]*[=+\-@＝＋－＠]/u.test(cell) || /^[\t\r\n]/.test(cell))) {
      cell = '[text] ' + cell;
    }
    return '"' + cell.replaceAll('"', '""') + '"';
  }
  function createReportBlob(rows) {
    const header = reportColumns.join(',');
    const lines = rows.map(row => reportColumns.map(column => csvCell(row[column])).join(','));
    return new Blob(['\ufeff', [header, ...lines].join('\r\n'), '\r\n'], { type: 'text/csv;charset=utf-8' });
  }
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    try { link.click(); }
    finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  }
  async function exportReport() {
    if (busy || (!currentFile && !canExportSave())) return {ok:false};
    try {
      if (currentFile) {
        downloadBlob(currentFile, currentFile.name);
      } else if (current.csvReport) {
        const { text, filename } = current.csvReport;
        downloadBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), filename);
      } else {
        const timestamp = new Date().toISOString().replaceAll(':', '-');
        downloadBlob(createReportBlob(current.reportRows), `DankaguPL_Web_report_${timestamp}.csv`);
      }
      return {ok:true};
    } catch {
      return {ok:false, error:strings[language].exportFailed};
    }
  }
  window.createScatterBridge = frame => {
    if (!graph || frame !== graph.contentWindow) return null;
    return {
      getPayload: () => ({metadata:current.metadata, data:current.data, warnings:current.warnings, app:info}),
      getState: async () => state(), getComparison: async () => comparisonView(), setLanguage,
      openSource: () => pick('current'), selectComparison: () => pick('comparison'), closeComparison,
      onStatus: fn => callbacks.set('status', fn), onComparisonChanged: fn => callbacks.set('comparison', fn),
      onLanguageChanged: fn => callbacks.set('language', fn), canExportSave: canExportSave(),
      saveExportStamped: Boolean(current.csvReport), exportReport
    };
  };
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (file) void load(picking, file.name, () => readSelectedFile(file));
  });
  $('browse').addEventListener('click', () => { void pick('current'); });
  sampleButton?.addEventListener('click', () => {
    if (sampleUrl) void load('current', strings[language].sampleName, readSample);
  });
  $('language').addEventListener('change', () => { void setLanguage($('language').value); });
  $('copy-path')?.addEventListener('click', copySavePath);
  $('privacy-open')?.addEventListener('click', showPrivacy);
  $('consent-privacy')?.addEventListener('click', showPrivacy);
  $('privacy-close')?.addEventListener('click', () => $('privacy').close());
  render();
})();
