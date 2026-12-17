// ==UserScript==
// @name         Mark 视频下载器
// @namespace    https://github.com/mark/video-downloader
// @version      1.0.0
// @description  一键下载 YouTube / TikTok / Instagram Reels / X 等站点视频，H.264 编码 MP4 优先，兼容常见播放器。
// @author       Mark
// @match        *://*.youtube.com/*
// @match        *://*.youtu.be/*
// @match        *://*.youtube-nocookie.com/*
// @match        *://*.tiktok.com/*
// @match        *://*.instagram.com/*
// @match        *://*.facebook.com/*
// @match        *://*.reddit.com/*
// @match        *://*.redd.it/*
// @match        *://*.x.com/*
// @match        *://*.twitter.com/*
// @match        *://*.soundcloud.com/*
// @match        *://*.twitch.tv/*
// @match        *://*.dailymotion.com/*
// @match        *://*.pinterest.com/*
// @match        *://bsky.app/*
// @match        *://*.streamable.com/*
// @match        *://*.imgur.com/*
// @match        *://*.9gag.com/*
// @match        *://*.odysee.com/*
// @match        *://*.rutube.ru/*
// @match        *://*.ok.ru/*
// @match        *://*.bandcamp.com/*
// @match        *://*.mixcloud.com/*
// @match        *://*.bilibili.com/*
// @match        *://*.douyin.com/*
// @match        *://v.douyin.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      nobsdl.com
// @connect      instagram.com
// @connect      *.cdninstagram.com
// @connect      *.douyinvod.com
// @connect      *.douyinpic.com
// @run-at       document-idle
// @noframes
// ==/UserScript==

// How it works (and what it sends):
// - With a mouse, a "Download" button appears on the video or thumbnail under
//   the pointer; it only reads the page (the thumbnail's link, the post around
//   the video). "Turn the buttons on videos on/off" in the userscript
//   manager's menu hides them.
// - Nothing is requested until you open the panel. Then the public media URL
//   is sent to https://nobsdl.com only, to list its real formats: the page's
//   own URL, or on a feed (TikTok For You, X, Reddit, Bluesky, 9GAG,
//   Instagram, Facebook, SoundCloud) the link of the clip on screen, read
//   from the page when you click. Scrolling sends nothing.
//   Choosing a format starts the download job on Mark; the panel polls its
//   status and finally hands the finished file to your browser's downloads.
// - Requests go to nobsdl.com only. When your userscript manager sends your
//   nobsdl.com cookies with them, a Supporter session activated on nobsdl.com
//   unlocks Supporter formats here too. After you open the Supporter page
//   from the panel, coming back to this tab lists the same link's formats
//   again (for up to 2 hours), so a pass bought there shows at once; "Already
//   paid? Refresh" does the same by hand. The script stores no key, cookie or
//   history; only whether you collapsed the widget, where you dragged it,
//   whether buttons on videos are on, how many files it has saved and
//   how you answered the rating note
//   (GM_setValue, never sent anywhere).
// - No analytics, ads or tracking code in this script. If your userscript
//   manager does not offer GM_xmlhttpRequest, the widget falls back to
//   opening the matching Mark page in a new tab.
(function () {
  "use strict";

  const NOBSDL_ORIGIN = "https://nobsdl.com";
  const WIDGET_ID = "mark-download-widget";
  const INLINE_ID = "mark-video-button";
  const VIDEO_AUDIO = Object.freeze(["mp4", "mp3"]);
  const AUDIO_ONLY = Object.freeze(["mp3"]);
  const PLAYLIST_ONLY = Object.freeze(["playlist"]);
  const POLL_INTERVAL_MS = 1000;
  const POLL_DEADLINE_MS = 20 * 60 * 1000;
  // After a 🔒 click opens /supporter, coming back to the tab re-lists the
  // formats (a pass bought there unlocks them). Only for this long, and at
  // most once per SUPPORTER_RECHECK_GAP_MS.
  const SUPPORTER_RECHECK_MS = 2 * 60 * 60 * 1000;
  const SUPPORTER_RECHECK_GAP_MS = 10 * 1000;

  // ── Interface language (2.6.0) ─────────────────────────────────────────
  // The panel follows the browser's language when it is one of these;
  // otherwise it stays in English. Each list follows UI_KEYS, the English
  // text; {0} and {1} stand for numbers or names. Messages written by the
  // Mark server itself stay as the server sends them.
  const UI_KEYS = [
    "Waiting for a free download slot", "Connecting to {0}", "Downloading on Mark", "Merging video and audio",
    "Converting to MP3", "Processing the file", "Finishing up", "Ready", "Starting your download",
    "Ready — your browser is saving the file.", "{0} of {1}", "{0} downloaded", "~{0}s left", "~{0} min left",
    "Queue", "Download", "Process", "Download MP3", "✓ Saved", "Minimize", "Drag to move", "Close",
    "Finding the real formats…", "Checking this link on Mark", "Video · MP4", "Audio · MP3",
    "No downloadable format was found for this link.", "🔒 Locked qualities need a paid ", "Mark Supporter key",
    ". Everything else is free.", "✓ Supporter active on this browser.", "🔒 Supporter",
    "✅ File ready. Your browser is saving it — check your downloads.", "Download another format",
    "Didn’t start? Save again", "Try again", "Refresh formats", "Supporter options", "Something went wrong.",
    "No popups. No forced redirects.", "Open on Mark ↗", "Which clip?", "That isn’t a supported video link.",
    "{0} doesn’t show which clip is playing on this page. Tap Share → Copy link on the clip and paste it here:",
    "Scroll until the clip is on screen and try again, or paste its link:", "Go", "Video link",
    "This is taking unusually long. Try again or open it on Mark.",
    "Working well? A quick rating helps other people find it. ", "Rate it ★", "Not now", "Download this video with Mark",
    "Can’t reach Mark. Check your connection.", "Mark took too long to answer. Try again.",
    "Mark couldn’t process this link.", "Mark isn’t available in your country.",
    "Mark returned an unexpected answer. Try again.", "Mark returned an unexpected file link.", "{0} feed",
    "Turn the buttons on videos on/off", "Download progress", "Already paid? Refresh",
    "Android & Windows app",
  ];
  const UI_TEXT = {
    "zh-CN": [
      "等待空闲的下载位置", "正在连接 {0}", "正在 Mark 上下载", "正在合并视频和音频",
      "正在转换为 MP3", "正在处理文件", "即将完成", "完成", "正在开始下载",
      "完成 — 浏览器正在保存文件。", "{0} / {1}", "已下载 {0}", "剩余约 {0} 秒", "剩余约 {0} 分钟",
      "排队", "下载", "处理", "下载 MP3", "✓ 已保存", "最小化", "拖动以移动", "关闭",
      "正在查找真实格式…", "正在 Mark 上检查此链接", "视频 · MP4", "音频 · MP3",
      "未找到此链接可下载的格式。", "🔒 锁定的画质需要付费的", "Mark Supporter 密钥",
      "。其他全部免费。", "✓ 此浏览器已启用 Supporter。", "🔒 Supporter",
      "✅ 文件已就绪。浏览器正在保存 — 请查看下载内容。", "下载其他格式",
      "没有开始？再次保存", "重试", "刷新格式", "Supporter 选项", "出了点问题。",
      "无弹窗。无强制跳转。", "在 Mark 打开 ↗", "哪个片段？", "这不是支持的视频链接。",
      "{0} 没有显示此页面正在播放哪个片段。请在该片段上点按 分享 → 复制链接，然后粘贴到这里：",
      "请滚动到片段出现在屏幕上后重试，或粘贴其链接：", "前往", "视频链接",
      "时间比平时长。请重试或在 Mark 上打开。",
      "好用吗？快速评分可以帮助其他人找到它。", "评分 ★", "以后再说", "用 Mark 下载此视频",
      "无法连接 Mark。请检查网络连接。", "Mark 响应超时。请重试。",
      "Mark 无法处理此链接。", "Mark 在你所在的国家/地区不可用。",
      "Mark 返回了意外的响应。请重试。", "Mark 返回了意外的文件链接。", "{0} 信息流",
      "开启/关闭视频上的按钮", "下载进度", "已付款？刷新", "Android 与 Windows 应用",
    ],
    "zh-TW": [
      "等待空閒的下載位置", "正在連線至 {0}", "正在 Mark 上下載", "正在合併影片和音訊",
      "正在轉換為 MP3", "正在處理檔案", "即將完成", "完成", "正在開始下載",
      "完成 — 瀏覽器正在儲存檔案。", "{0} / {1}", "已下載 {0}", "剩餘約 {0} 秒", "剩餘約 {0} 分鐘",
      "排隊", "下載", "處理", "下載 MP3", "✓ 已儲存", "最小化", "拖曳以移動", "關閉",
      "正在尋找真實格式…", "正在 Mark 上檢查此連結", "影片 · MP4", "音訊 · MP3",
      "找不到此連結可下載的格式。", "🔒 鎖定的畫質需要付費的", "Mark Supporter 金鑰",
      "。其他全部免費。", "✓ 此瀏覽器已啟用 Supporter。", "🔒 Supporter",
      "✅ 檔案已就緒。瀏覽器正在儲存 — 請查看下載內容。", "下載其他格式",
      "沒有開始？再次儲存", "重試", "重新整理格式", "Supporter 選項", "發生問題。",
      "無彈出視窗。無強制跳轉。", "在 Mark 開啟 ↗", "哪個片段？", "這不是支援的影片連結。",
      "{0} 沒有顯示此頁面正在播放哪個片段。請在該片段上點按 分享 → 複製連結，然後貼到這裡：",
      "請捲動到片段出現在螢幕上後重試，或貼上其連結：", "前往", "影片連結",
      "時間比平常長。請重試或在 Mark 上開啟。",
      "好用嗎？快速評分能幫助其他人找到它。", "評分 ★", "以後再說", "用 Mark 下載此影片",
      "無法連線至 Mark。請檢查網路連線。", "Mark 回應逾時。請重試。",
      "Mark 無法處理此連結。", "Mark 在你所在的國家/地區無法使用。",
      "Mark 傳回了非預期的回應。請重試。", "Mark 傳回了非預期的檔案連結。", "{0} 動態",
      "開啟/關閉影片上的按鈕", "下載進度", "已付款？重新整理", "Android 與 Windows 應用程式",
    ],
    ru: [
      "Ожидание свободного слота", "Подключение к {0}", "Загрузка на Mark", "Объединение видео и звука",
      "Конвертация в MP3", "Обработка файла", "Завершение", "Готово", "Запуск загрузки",
      "Готово — браузер сохраняет файл.", "{0} из {1}", "Загружено {0}", "осталось ~{0} с", "осталось ~{0} мин",
      "Очередь", "Скачать", "Обработка", "Скачать MP3", "✓ Сохранено", "Свернуть", "Перетащите, чтобы переместить", "Закрыть",
      "Ищем реальные форматы…", "Проверяем ссылку на Mark", "Видео · MP4", "Аудио · MP3",
      "Для этой ссылки не найдено форматов для скачивания.", "🔒 Для закрытых вариантов качества нужен платный ", "ключ Mark Supporter",
      ". Всё остальное бесплатно.", "✓ Supporter активен в этом браузере.", "🔒 Supporter",
      "✅ Файл готов. Браузер сохраняет его — проверьте загрузки.", "Скачать другой формат",
      "Не началось? Сохранить снова", "Повторить", "Обновить форматы", "Варианты Supporter", "Что-то пошло не так.",
      "Без всплывающих окон. Без принудительных переходов.", "Открыть на Mark ↗", "Какой клип?", "Это не поддерживаемая ссылка на видео.",
      "{0} не показывает, какой клип играет на этой странице. Нажмите «Поделиться» → «Копировать ссылку» на клипе и вставьте её сюда:",
      "Прокрутите, пока клип не окажется на экране, и попробуйте снова или вставьте его ссылку:", "OK", "Ссылка на видео",
      "Это занимает необычно долго. Повторите попытку или откройте на Mark.",
      "Всё работает? Быстрая оценка поможет другим найти скрипт. ", "Оценить ★", "Не сейчас", "Скачать это видео через Mark",
      "Нет связи с Mark. Проверьте подключение.", "Mark слишком долго не отвечает. Попробуйте снова.",
      "Mark не удалось обработать эту ссылку.", "Mark недоступен в вашей стране.",
      "Mark вернул неожиданный ответ. Попробуйте снова.", "Mark вернул неожиданную ссылку на файл.", "Лента {0}",
      "Включить/выключить кнопки на видео", "Ход загрузки", "Уже оплатили? Обновить", "Приложение для Android и Windows",
    ],
    uk: [
      "Очікування вільного слота", "Підключення до {0}", "Завантаження на Mark", "Об’єднання відео та звуку",
      "Конвертація в MP3", "Обробка файлу", "Завершення", "Готово", "Запуск завантаження",
      "Готово — браузер зберігає файл.", "{0} з {1}", "Завантажено {0}", "залишилось ~{0} с", "залишилось ~{0} хв",
      "Черга", "Завантажити", "Обробка", "Завантажити MP3", "✓ Збережено", "Згорнути", "Перетягніть, щоб перемістити", "Закрити",
      "Шукаємо справжні формати…", "Перевіряємо посилання на Mark", "Відео · MP4", "Аудіо · MP3",
      "Для цього посилання не знайдено форматів для завантаження.", "🔒 Для закритих варіантів якості потрібен платний ", "ключ Mark Supporter",
      ". Усе інше безкоштовно.", "✓ Supporter активний у цьому браузері.", "🔒 Supporter",
      "✅ Файл готовий. Браузер зберігає його — перевірте завантаження.", "Завантажити інший формат",
      "Не почалося? Зберегти ще раз", "Спробувати ще", "Оновити формати", "Варіанти Supporter", "Щось пішло не так.",
      "Без спливаючих вікон. Без примусових переходів.", "Відкрити на Mark ↗", "Який кліп?", "Це не підтримуване посилання на відео.",
      "{0} не показує, який кліп грає на цій сторінці. Натисніть «Поділитися» → «Копіювати посилання» на кліпі та вставте його сюди:",
      "Прокрутіть, доки кліп не з’явиться на екрані, і спробуйте ще раз або вставте його посилання:", "OK", "Посилання на відео",
      "Це триває незвично довго. Спробуйте ще раз або відкрийте на Mark.",
      "Усе працює? Швидка оцінка допоможе іншим знайти скрипт. ", "Оцінити ★", "Не зараз", "Завантажити це відео через Mark",
      "Немає зв’язку з Mark. Перевірте підключення.", "Mark занадто довго не відповідає. Спробуйте ще раз.",
      "Mark не вдалося обробити це посилання.", "Mark недоступний у вашій країні.",
      "Mark повернув неочікувану відповідь. Спробуйте ще раз.", "Mark повернув неочікуване посилання на файл.", "Стрічка {0}",
      "Увімкнути/вимкнути кнопки на відео", "Хід завантаження", "Уже оплатили? Оновити", "Застосунок для Android і Windows",
    ],
    es: [
      "Esperando un hueco libre de descarga", "Conectando con {0}", "Descargando en Mark", "Uniendo vídeo y audio",
      "Convirtiendo a MP3", "Procesando el archivo", "Terminando", "Listo", "Iniciando tu descarga",
      "Listo: tu navegador está guardando el archivo.", "{0} de {1}", "{0} descargados", "quedan ~{0} s", "quedan ~{0} min",
      "Cola", "Descargar", "Procesar", "Descargar MP3", "✓ Guardado", "Minimizar", "Arrastra para mover", "Cerrar",
      "Buscando los formatos reales…", "Comprobando este enlace en Mark", "Vídeo · MP4", "Audio · MP3",
      "No se encontró ningún formato descargable para este enlace.", "🔒 Las calidades bloqueadas requieren una ", "clave Mark Supporter",
      " de pago. Todo lo demás es gratis.", "✓ Supporter activo en este navegador.", "🔒 Supporter",
      "✅ Archivo listo. Tu navegador lo está guardando: revisa tus descargas.", "Descargar otro formato",
      "¿No empezó? Guardar de nuevo", "Reintentar", "Actualizar formatos", "Opciones de Supporter", "Algo salió mal.",
      "Sin pop-ups. Sin redirecciones forzadas.", "Abrir en Mark ↗", "¿Qué clip?", "Ese no es un enlace de vídeo compatible.",
      "{0} no muestra qué clip se reproduce en esta página. Toca Compartir → Copiar enlace en el clip y pégalo aquí:",
      "Desplázate hasta que el clip esté en pantalla e inténtalo de nuevo, o pega su enlace:", "Ir", "Enlace del vídeo",
      "Está tardando más de lo normal. Inténtalo de nuevo o ábrelo en Mark.",
      "¿Funciona bien? Una valoración rápida ayuda a otros a encontrarlo. ", "Valorar ★", "Ahora no", "Descargar este vídeo con Mark",
      "No se puede conectar con Mark. Revisa tu conexión.", "Mark tardó demasiado en responder. Inténtalo de nuevo.",
      "Mark no pudo procesar este enlace.", "Mark no está disponible en tu país.",
      "Mark devolvió una respuesta inesperada. Inténtalo de nuevo.", "Mark devolvió un enlace de archivo inesperado.", "Feed de {0}",
      "Activar/desactivar los botones en los vídeos", "Progreso de la descarga", "¿Ya pagaste? Actualizar", "App para Android y Windows",
    ],
    pt: [
      "Aguardando uma vaga de download", "Conectando a {0}", "Baixando no Mark", "Juntando vídeo e áudio",
      "Convertendo para MP3", "Processando o arquivo", "Finalizando", "Pronto", "Iniciando seu download",
      "Pronto — seu navegador está salvando o arquivo.", "{0} de {1}", "{0} baixados", "faltam ~{0} s", "faltam ~{0} min",
      "Fila", "Baixar", "Processar", "Baixar MP3", "✓ Salvo", "Minimizar", "Arraste para mover", "Fechar",
      "Buscando os formatos reais…", "Verificando este link no Mark", "Vídeo · MP4", "Áudio · MP3",
      "Nenhum formato para download foi encontrado para este link.", "🔒 Qualidades bloqueadas exigem uma ", "chave Mark Supporter",
      " paga. Todo o resto é grátis.", "✓ Supporter ativo neste navegador.", "🔒 Supporter",
      "✅ Arquivo pronto. Seu navegador está salvando — confira seus downloads.", "Baixar outro formato",
      "Não começou? Salvar de novo", "Tentar novamente", "Atualizar formatos", "Opções Supporter", "Algo deu errado.",
      "Sem pop-ups. Sem redirecionamentos forçados.", "Abrir no Mark ↗", "Qual clipe?", "Esse não é um link de vídeo compatível.",
      "{0} não mostra qual clipe está tocando nesta página. Toque em Compartilhar → Copiar link no clipe e cole aqui:",
      "Role até o clipe aparecer na tela e tente de novo, ou cole o link dele:", "Ir", "Link do vídeo",
      "Está demorando mais que o normal. Tente de novo ou abra no Mark.",
      "Funcionando bem? Uma avaliação rápida ajuda outras pessoas a encontrá-lo. ", "Avaliar ★", "Agora não", "Baixar este vídeo com o Mark",
      "Não foi possível conectar ao Mark. Verifique sua conexão.", "O Mark demorou demais para responder. Tente de novo.",
      "O Mark não conseguiu processar este link.", "O Mark não está disponível no seu país.",
      "O Mark retornou uma resposta inesperada. Tente de novo.", "O Mark retornou um link de arquivo inesperado.", "Feed do {0}",
      "Ativar/desativar os botões nos vídeos", "Progresso do download", "Já pagou? Atualizar", "App para Android e Windows",
    ],
    fr: [
      "En attente d’un créneau de téléchargement", "Connexion à {0}", "Téléchargement sur Mark", "Fusion de la vidéo et de l’audio",
      "Conversion en MP3", "Traitement du fichier", "Finalisation", "Prêt", "Démarrage du téléchargement",
      "Prêt — votre navigateur enregistre le fichier.", "{0} sur {1}", "{0} téléchargés", "~{0} s restantes", "~{0} min restantes",
      "File", "Télécharger", "Traitement", "Télécharger en MP3", "✓ Enregistré", "Réduire", "Faites glisser pour déplacer", "Fermer",
      "Recherche des vrais formats…", "Vérification de ce lien sur Mark", "Vidéo · MP4", "Audio · MP3",
      "Aucun format téléchargeable trouvé pour ce lien.", "🔒 Les qualités verrouillées nécessitent une ", "clé Mark Supporter",
      " payante. Tout le reste est gratuit.", "✓ Supporter actif dans ce navigateur.", "🔒 Supporter",
      "✅ Fichier prêt. Votre navigateur l’enregistre — vérifiez vos téléchargements.", "Télécharger un autre format",
      "Rien ne démarre ? Enregistrer à nouveau", "Réessayer", "Actualiser les formats", "Options Supporter", "Une erreur s’est produite.",
      "Sans pop-up. Sans redirection forcée.", "Ouvrir sur Mark ↗", "Quel clip ?", "Ce lien vidéo n’est pas pris en charge.",
      "{0} n’indique pas quel clip est lu sur cette page. Touchez Partager → Copier le lien sur le clip et collez-le ici :",
      "Faites défiler jusqu’à ce que le clip soit à l’écran et réessayez, ou collez son lien :", "OK", "Lien de la vidéo",
      "C’est plus long que d’habitude. Réessayez ou ouvrez-le sur Mark.",
      "Ça marche bien ? Une note rapide aide d’autres personnes à le trouver. ", "Noter ★", "Plus tard", "Télécharger cette vidéo avec Mark",
      "Impossible de joindre Mark. Vérifiez votre connexion.", "Mark a mis trop de temps à répondre. Réessayez.",
      "Mark n’a pas pu traiter ce lien.", "Mark n’est pas disponible dans votre pays.",
      "Mark a renvoyé une réponse inattendue. Réessayez.", "Mark a renvoyé un lien de fichier inattendu.", "Fil {0}",
      "Activer/désactiver les boutons sur les vidéos", "Progression du téléchargement", "Déjà payé ? Actualiser", "App Android et Windows",
    ],
    de: [
      "Warte auf einen freien Download-Platz", "Verbinde mit {0}", "Lädt auf Mark herunter", "Video und Audio werden zusammengefügt",
      "Umwandlung in MP3", "Datei wird verarbeitet", "Wird abgeschlossen", "Fertig", "Download wird gestartet",
      "Fertig – dein Browser speichert die Datei.", "{0} von {1}", "{0} heruntergeladen", "noch ~{0} s", "noch ~{0} Min.",
      "Warteschlange", "Herunterladen", "Verarbeiten", "MP3 herunterladen", "✓ Gespeichert", "Minimieren", "Zum Verschieben ziehen", "Schließen",
      "Echte Formate werden gesucht…", "Link wird auf Mark geprüft", "Video · MP4", "Audio · MP3",
      "Für diesen Link wurde kein herunterladbares Format gefunden.", "🔒 Gesperrte Qualitäten brauchen einen kostenpflichtigen ", "Mark-Supporter-Schlüssel",
      ". Alles andere ist kostenlos.", "✓ Supporter in diesem Browser aktiv.", "🔒 Supporter",
      "✅ Datei fertig. Dein Browser speichert sie – sieh in deinen Downloads nach.", "Anderes Format herunterladen",
      "Nicht gestartet? Erneut speichern", "Erneut versuchen", "Formate aktualisieren", "Supporter-Optionen", "Etwas ist schiefgelaufen.",
      "Keine Pop-ups. Keine erzwungenen Weiterleitungen.", "Auf Mark öffnen ↗", "Welcher Clip?", "Das ist kein unterstützter Videolink.",
      "{0} zeigt nicht, welcher Clip auf dieser Seite läuft. Tippe beim Clip auf Teilen → Link kopieren und füge ihn hier ein:",
      "Scrolle, bis der Clip auf dem Bildschirm ist, und versuche es erneut – oder füge seinen Link ein:", "Los", "Videolink",
      "Das dauert ungewöhnlich lange. Versuche es erneut oder öffne es auf Mark.",
      "Läuft alles? Eine kurze Bewertung hilft anderen, es zu finden. ", "Bewerten ★", "Später", "Dieses Video mit Mark herunterladen",
      "Mark ist nicht erreichbar. Prüfe deine Verbindung.", "Mark hat zu lange gebraucht. Versuche es erneut.",
      "Mark konnte diesen Link nicht verarbeiten.", "Mark ist in deinem Land nicht verfügbar.",
      "Mark hat eine unerwartete Antwort geliefert. Versuche es erneut.", "Mark hat einen unerwarteten Dateilink geliefert.", "{0}-Feed",
      "Buttons auf Videos ein/aus", "Download-Fortschritt", "Schon bezahlt? Aktualisieren", "Android- & Windows-App",
    ],
    it: [
      "In attesa di uno slot di download libero", "Connessione a {0}", "Download su Mark", "Unione di video e audio",
      "Conversione in MP3", "Elaborazione del file", "Quasi fatto", "Pronto", "Avvio del download",
      "Pronto: il browser sta salvando il file.", "{0} di {1}", "{0} scaricati", "~{0} s rimanenti", "~{0} min rimanenti",
      "Coda", "Scarica", "Elabora", "Scarica MP3", "✓ Salvato", "Riduci", "Trascina per spostare", "Chiudi",
      "Ricerca dei formati reali…", "Verifica del link su Mark", "Video · MP4", "Audio · MP3",
      "Nessun formato scaricabile trovato per questo link.", "🔒 Le qualità bloccate richiedono una ", "chiave Mark Supporter",
      " a pagamento. Tutto il resto è gratis.", "✓ Supporter attivo in questo browser.", "🔒 Supporter",
      "✅ File pronto. Il browser lo sta salvando: controlla i download.", "Scarica un altro formato",
      "Non è partito? Salva di nuovo", "Riprova", "Aggiorna i formati", "Opzioni Supporter", "Qualcosa è andato storto.",
      "Niente pop-up. Nessun reindirizzamento forzato.", "Apri su Mark ↗", "Quale clip?", "Questo non è un link video supportato.",
      "{0} non mostra quale clip è in riproduzione su questa pagina. Tocca Condividi → Copia link sulla clip e incollalo qui:",
      "Scorri finché la clip è sullo schermo e riprova, oppure incolla il suo link:", "Vai", "Link del video",
      "Ci sta mettendo più del solito. Riprova o aprilo su Mark.",
      "Funziona bene? Una valutazione veloce aiuta altri a trovarlo. ", "Valuta ★", "Non ora", "Scarica questo video con Mark",
      "Impossibile raggiungere Mark. Controlla la connessione.", "Mark ha impiegato troppo a rispondere. Riprova.",
      "Mark non è riuscito a elaborare questo link.", "Mark non è disponibile nel tuo paese.",
      "Mark ha restituito una risposta inattesa. Riprova.", "Mark ha restituito un link al file inatteso.", "Feed di {0}",
      "Attiva/disattiva i pulsanti sui video", "Avanzamento del download", "Hai già pagato? Aggiorna", "App Android e Windows",
    ],
    pl: [
      "Czekam na wolne miejsce pobierania", "Łączenie z {0}", "Pobieranie na Mark", "Łączenie obrazu i dźwięku",
      "Konwersja do MP3", "Przetwarzanie pliku", "Kończenie", "Gotowe", "Rozpoczynanie pobierania",
      "Gotowe — przeglądarka zapisuje plik.", "{0} z {1}", "Pobrano {0}", "zostało ~{0} s", "zostało ~{0} min",
      "Kolejka", "Pobierz", "Przetwarzanie", "Pobierz MP3", "✓ Zapisano", "Minimalizuj", "Przeciągnij, aby przesunąć", "Zamknij",
      "Szukam prawdziwych formatów…", "Sprawdzam ten link w Mark", "Wideo · MP4", "Audio · MP3",
      "Nie znaleziono formatu do pobrania dla tego linku.", "🔒 Zablokowane jakości wymagają płatnego ", "klucza Mark Supporter",
      ". Wszystko inne jest darmowe.", "✓ Supporter aktywny w tej przeglądarce.", "🔒 Supporter",
      "✅ Plik gotowy. Przeglądarka go zapisuje — sprawdź pobrane pliki.", "Pobierz inny format",
      "Nie ruszyło? Zapisz ponownie", "Spróbuj ponownie", "Odśwież formaty", "Opcje Supporter", "Coś poszło nie tak.",
      "Bez wyskakujących okien. Bez wymuszonych przekierowań.", "Otwórz w Mark ↗", "Który klip?", "To nie jest obsługiwany link do wideo.",
      "{0} nie pokazuje, który klip jest odtwarzany na tej stronie. Stuknij Udostępnij → Kopiuj link przy klipie i wklej go tutaj:",
      "Przewiń, aż klip będzie na ekranie, i spróbuj ponownie albo wklej jego link:", "Dalej", "Link do wideo",
      "Trwa to dłużej niż zwykle. Spróbuj ponownie lub otwórz w Mark.",
      "Działa dobrze? Szybka ocena pomoże innym go znaleźć. ", "Oceń ★", "Nie teraz", "Pobierz to wideo przez Mark",
      "Brak połączenia z Mark. Sprawdź połączenie.", "Mark odpowiadał zbyt długo. Spróbuj ponownie.",
      "Mark nie mógł przetworzyć tego linku.", "Mark nie jest dostępny w Twoim kraju.",
      "Mark zwrócił nieoczekiwaną odpowiedź. Spróbuj ponownie.", "Mark zwrócił nieoczekiwany link do pliku.", "Kanał {0}",
      "Włącz/wyłącz przyciski na filmach", "Postęp pobierania", "Już zapłacone? Odśwież", "Aplikacja Android i Windows",
    ],
    tr: [
      "Boş bir indirme yeri bekleniyor", "{0} sitesine bağlanılıyor", "Mark'de indiriliyor", "Video ve ses birleştiriliyor",
      "MP3'e dönüştürülüyor", "Dosya işleniyor", "Bitiriliyor", "Hazır", "İndirme başlatılıyor",
      "Hazır — tarayıcınız dosyayı kaydediyor.", "{0} / {1}", "{0} indirildi", "~{0} sn kaldı", "~{0} dk kaldı",
      "Sıra", "İndir", "İşle", "MP3 indir", "✓ Kaydedildi", "Küçült", "Taşımak için sürükleyin", "Kapat",
      "Gerçek formatlar aranıyor…", "Bu bağlantı Mark'de kontrol ediliyor", "Video · MP4", "Ses · MP3",
      "Bu bağlantı için indirilebilir format bulunamadı.", "🔒 Kilitli kaliteler için ücretli bir ", "Mark Supporter anahtarı",
      " gerekir. Geri kalan her şey ücretsiz.", "✓ Supporter bu tarayıcıda etkin.", "🔒 Supporter",
      "✅ Dosya hazır. Tarayıcınız kaydediyor — indirilenlere bakın.", "Başka bir format indir",
      "Başlamadı mı? Yeniden kaydet", "Tekrar dene", "Formatları yenile", "Supporter seçenekleri", "Bir şeyler ters gitti.",
      "Açılır pencere yok. Zorla yönlendirme yok.", "Mark'de aç ↗", "Hangi klip?", "Bu desteklenen bir video bağlantısı değil.",
      "{0} bu sayfada hangi klibin oynadığını göstermiyor. Klipte Paylaş → Bağlantıyı kopyala'ya dokunun ve buraya yapıştırın:",
      "Klip ekranda görünene kadar kaydırıp tekrar deneyin ya da bağlantısını yapıştırın:", "Git", "Video bağlantısı",
      "Bu normalden uzun sürüyor. Tekrar deneyin veya Mark'de açın.",
      "İyi çalışıyor mu? Kısa bir puan, başkalarının da bulmasına yardımcı olur. ", "Puan ver ★", "Şimdi değil", "Bu videoyu Mark ile indir",
      "Mark'ye ulaşılamıyor. Bağlantınızı kontrol edin.", "Mark çok geç yanıt verdi. Tekrar deneyin.",
      "Mark bu bağlantıyı işleyemedi.", "Mark ülkenizde kullanılamıyor.",
      "Mark beklenmeyen bir yanıt verdi. Tekrar deneyin.", "Mark beklenmeyen bir dosya bağlantısı verdi.", "{0} akışı",
      "Videolardaki düğmeleri aç/kapat", "İndirme ilerlemesi", "Ödeme yaptınız mı? Yenile", "Android ve Windows uygulaması",
    ],
    id: [
      "Menunggu slot unduhan kosong", "Menghubungkan ke {0}", "Mengunduh di Mark", "Menggabungkan video dan audio",
      "Mengonversi ke MP3", "Memproses file", "Menyelesaikan", "Siap", "Memulai unduhan",
      "Siap — browser sedang menyimpan file.", "{0} dari {1}", "{0} terunduh", "sisa ~{0} dtk", "sisa ~{0} mnt",
      "Antre", "Unduh", "Proses", "Unduh MP3", "✓ Tersimpan", "Kecilkan", "Seret untuk memindahkan", "Tutup",
      "Mencari format asli…", "Memeriksa tautan ini di Mark", "Video · MP4", "Audio · MP3",
      "Tidak ada format yang bisa diunduh untuk tautan ini.", "🔒 Kualitas yang terkunci memerlukan ", "kunci Mark Supporter",
      " berbayar. Selebihnya gratis.", "✓ Supporter aktif di browser ini.", "🔒 Supporter",
      "✅ File siap. Browser sedang menyimpannya — periksa unduhan Anda.", "Unduh format lain",
      "Tidak mulai? Simpan lagi", "Coba lagi", "Muat ulang format", "Opsi Supporter", "Terjadi kesalahan.",
      "Tanpa pop-up. Tanpa pengalihan paksa.", "Buka di Mark ↗", "Klip yang mana?", "Itu bukan tautan video yang didukung.",
      "{0} tidak menunjukkan klip mana yang diputar di halaman ini. Ketuk Bagikan → Salin tautan pada klip lalu tempel di sini:",
      "Gulir sampai klip terlihat di layar lalu coba lagi, atau tempel tautannya:", "Buka", "Tautan video",
      "Ini memakan waktu lebih lama dari biasanya. Coba lagi atau buka di Mark.",
      "Berjalan lancar? Penilaian singkat membantu orang lain menemukannya. ", "Beri nilai ★", "Nanti saja", "Unduh video ini dengan Mark",
      "Tidak dapat terhubung ke Mark. Periksa koneksi Anda.", "Mark terlalu lama merespons. Coba lagi.",
      "Mark tidak dapat memproses tautan ini.", "Mark tidak tersedia di negara Anda.",
      "Mark memberikan respons yang tidak terduga. Coba lagi.", "Mark memberikan tautan file yang tidak terduga.", "Feed {0}",
      "Aktifkan/nonaktifkan tombol pada video", "Progres unduhan", "Sudah bayar? Muat ulang", "Aplikasi Android & Windows",
    ],
    vi: [
      "Đang chờ lượt tải trống", "Đang kết nối tới {0}", "Đang tải trên Mark", "Đang ghép video và âm thanh",
      "Đang chuyển sang MP3", "Đang xử lý tệp", "Sắp xong", "Xong", "Đang bắt đầu tải",
      "Xong — trình duyệt đang lưu tệp.", "{0} / {1}", "Đã tải {0}", "còn ~{0} giây", "còn ~{0} phút",
      "Hàng chờ", "Tải xuống", "Xử lý", "Tải MP3", "✓ Đã lưu", "Thu nhỏ", "Kéo để di chuyển", "Đóng",
      "Đang tìm định dạng thật…", "Đang kiểm tra liên kết trên Mark", "Video · MP4", "Âm thanh · MP3",
      "Không tìm thấy định dạng tải được cho liên kết này.", "🔒 Chất lượng bị khóa cần ", "khóa Mark Supporter",
      " trả phí. Mọi thứ khác đều miễn phí.", "✓ Supporter đang hoạt động trên trình duyệt này.", "🔒 Supporter",
      "✅ Tệp đã sẵn sàng. Trình duyệt đang lưu — hãy xem mục tải xuống.", "Tải định dạng khác",
      "Chưa bắt đầu? Lưu lại", "Thử lại", "Làm mới định dạng", "Tùy chọn Supporter", "Đã xảy ra lỗi.",
      "Không pop-up. Không chuyển hướng ép buộc.", "Mở trên Mark ↗", "Clip nào?", "Đây không phải liên kết video được hỗ trợ.",
      "{0} không cho biết clip nào đang phát trên trang này. Nhấn Chia sẻ → Sao chép liên kết trên clip rồi dán vào đây:",
      "Cuộn đến khi clip hiện trên màn hình rồi thử lại, hoặc dán liên kết của nó:", "Đi", "Liên kết video",
      "Việc này lâu hơn bình thường. Hãy thử lại hoặc mở trên Mark.",
      "Dùng tốt chứ? Một đánh giá nhanh giúp người khác tìm thấy nó. ", "Đánh giá ★", "Để sau", "Tải video này bằng Mark",
      "Không kết nối được Mark. Hãy kiểm tra kết nối.", "Mark phản hồi quá lâu. Hãy thử lại.",
      "Mark không xử lý được liên kết này.", "Mark không khả dụng ở quốc gia của bạn.",
      "Mark trả về phản hồi không mong đợi. Hãy thử lại.", "Mark trả về liên kết tệp không mong đợi.", "Bảng tin {0}",
      "Bật/tắt nút trên video", "Tiến trình tải", "Đã thanh toán? Làm mới", "Ứng dụng Android & Windows",
    ],
    ja: [
      "空きスロットを待っています", "{0} に接続中", "Mark でダウンロード中", "映像と音声を結合中",
      "MP3 に変換中", "ファイルを処理中", "仕上げ中", "完了", "ダウンロードを開始しています",
      "完了 — ブラウザーがファイルを保存しています。", "{0} / {1}", "{0} ダウンロード済み", "残り約 {0} 秒", "残り約 {0} 分",
      "待機", "ダウンロード", "処理", "MP3 をダウンロード", "✓ 保存済み", "最小化", "ドラッグで移動", "閉じる",
      "実際の形式を探しています…", "Mark でこのリンクを確認中", "動画 · MP4", "音声 · MP3",
      "このリンクにはダウンロードできる形式が見つかりませんでした。", "🔒 ロックされた画質には有料の", "Mark Supporter キー",
      "が必要です。それ以外はすべて無料です。", "✓ このブラウザーで Supporter が有効です。", "🔒 Supporter",
      "✅ ファイルの準備ができました。ブラウザーが保存中です — ダウンロードを確認してください。", "別の形式をダウンロード",
      "始まらない場合はもう一度保存", "再試行", "形式を更新", "Supporter のオプション", "問題が発生しました。",
      "ポップアップなし。強制リダイレクトなし。", "Mark で開く ↗", "どのクリップ？", "対応していない動画リンクです。",
      "{0} はこのページで再生中のクリップを表示しません。クリップの「共有」→「リンクをコピー」をタップして、ここに貼り付けてください：",
      "クリップが画面に表示されるまでスクロールしてもう一度試すか、リンクを貼り付けてください：", "移動", "動画のリンク",
      "いつもより時間がかかっています。もう一度試すか Mark で開いてください。",
      "うまく動いていますか？評価をいただくと、ほかの人が見つけやすくなります。", "評価する ★", "今はしない", "この動画を Mark でダウンロード",
      "Mark に接続できません。接続を確認してください。", "Mark の応答に時間がかかりすぎました。もう一度お試しください。",
      "Mark はこのリンクを処理できませんでした。", "Mark はお住まいの国では利用できません。",
      "Mark から予期しない応答がありました。もう一度お試しください。", "Mark から予期しないファイルリンクが返されました。", "{0} のフィード",
      "動画上のボタンをオン/オフ", "ダウンロードの進行状況", "支払い済みですか？更新", "Android・Windows アプリ",
    ],
    ko: [
      "빈 다운로드 슬롯을 기다리는 중", "{0}에 연결 중", "Mark에서 다운로드 중", "영상과 오디오 합치는 중",
      "MP3로 변환 중", "파일 처리 중", "마무리 중", "완료", "다운로드 시작 중",
      "완료 — 브라우저가 파일을 저장하고 있습니다.", "{0} / {1}", "{0} 다운로드됨", "약 {0}초 남음", "약 {0}분 남음",
      "대기", "다운로드", "처리", "MP3 다운로드", "✓ 저장됨", "최소화", "드래그하여 이동", "닫기",
      "실제 형식을 찾는 중…", "Mark에서 이 링크를 확인하는 중", "동영상 · MP4", "오디오 · MP3",
      "이 링크에서 다운로드할 수 있는 형식을 찾지 못했습니다.", "🔒 잠긴 화질에는 유료 ", "Mark Supporter 키",
      "가 필요합니다. 나머지는 모두 무료입니다.", "✓ 이 브라우저에서 Supporter가 활성화되어 있습니다.", "🔒 Supporter",
      "✅ 파일이 준비되었습니다. 브라우저가 저장 중입니다 — 다운로드 폴더를 확인하세요.", "다른 형식 다운로드",
      "시작되지 않았나요? 다시 저장", "다시 시도", "형식 새로 고침", "Supporter 옵션", "문제가 발생했습니다.",
      "팝업 없음. 강제 리디렉션 없음.", "Mark에서 열기 ↗", "어떤 클립인가요?", "지원되는 동영상 링크가 아닙니다.",
      "{0}은(는) 이 페이지에서 재생 중인 클립을 표시하지 않습니다. 클립에서 공유 → 링크 복사를 누른 뒤 여기에 붙여 넣으세요:",
      "클립이 화면에 보일 때까지 스크롤한 뒤 다시 시도하거나 링크를 붙여 넣으세요:", "이동", "동영상 링크",
      "평소보다 오래 걸리고 있습니다. 다시 시도하거나 Mark에서 여세요.",
      "잘 작동하나요? 간단한 평가가 다른 사람들이 찾는 데 도움이 됩니다. ", "평가하기 ★", "나중에", "이 동영상을 Mark로 다운로드",
      "Mark에 연결할 수 없습니다. 연결을 확인하세요.", "Mark 응답이 너무 오래 걸렸습니다. 다시 시도하세요.",
      "Mark이 이 링크를 처리하지 못했습니다.", "Mark은 현재 국가에서 사용할 수 없습니다.",
      "Mark이 예상치 못한 응답을 보냈습니다. 다시 시도하세요.", "Mark이 예상치 못한 파일 링크를 보냈습니다.", "{0} 피드",
      "동영상 위 버튼 켜기/끄기", "다운로드 진행률", "이미 결제하셨나요? 새로고침", "Android 및 Windows 앱",
    ],
  };

  // The interface language: the first of the browser's languages that has
  // a translation (Chinese by script), else English.
  function pickLocale(languages) {
    for (const raw of languages || []) {
      const lang = String(raw || "").toLowerCase();
      if (lang.startsWith("zh")) return /-(?:tw|hk|mo|hant)\b/.test(lang) ? "zh-TW" : "zh-CN";
      const base = lang.split("-")[0];
      if (base === "en") return "en";
      if (UI_TEXT[base]) return base;
    }
    return "en";
  }

  let uiLocale = "en";
  try {
    if (typeof navigator === "object" && navigator) uiLocale = pickLocale(navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]);
  } catch (_) { /* English */ }

  // The interface text for an English template, with {0}/{1} filled in.
  function t(text, ...args) {
    const list = UI_TEXT[uiLocale];
    const index = list ? UI_KEYS.indexOf(text) : -1;
    let out = index >= 0 && list[index] ? list[index] : text;
    args.forEach((value, i) => { out = out.split("{" + i + "}").join(String(value)); });
    return out;
  }

  function setLocale(locale) {
    uiLocale = locale === "en" || UI_TEXT[locale] ? locale : "en";
  }

  function hostIs(host, suffix) {
    return host === suffix || host.endsWith("." + suffix);
  }

  function pathParts(url) {
    return url.pathname.split("/").filter(Boolean);
  }

  function realYoutubePlaylist(value) {
    const id = String(value || "").trim();
    return Boolean(id) && !/^(?:RD|UL)/i.test(id) && /^[A-Za-z0-9_-]{10,160}$/.test(id);
  }

  function validId(value) {
    return /^[A-Za-z0-9_-]{1,160}$/.test(String(value || ""));
  }

  function page(platform, name, workflow, route, outputs, extra) {
    return Object.assign({platform, name, workflow, route, outputs}, extra || {});
  }

  function youtubePage(url, host) {
    const parts = pathParts(url);
    const listId = url.searchParams.get("list") || "";
    const isPlaylist = realYoutubePlaylist(listId);

    if (hostIs(host, "youtu.be")) {
      if (!validId(parts[0])) return null;
      if (isPlaylist) {
        return page("youtube", "YouTube", "playlist", "/youtube-playlist-downloader", PLAYLIST_ONLY, {listId});
      }
      return page("youtube", "YouTube", "single", "/youtube-downloader", VIDEO_AUDIO);
    }

    if (url.pathname.toLowerCase().startsWith("/shorts/") && validId(parts[1])) {
      return page("youtube", "YouTube Shorts", "short", "/youtube-shorts-downloader", VIDEO_AUDIO);
    }

    if ((url.pathname.toLowerCase() === "/playlist" || url.pathname.toLowerCase() === "/watch") && isPlaylist) {
      return page("youtube", "YouTube playlist", "playlist", "/youtube-playlist-downloader", PLAYLIST_ONLY, {listId});
    }

    if (url.pathname.toLowerCase() === "/watch" && validId(url.searchParams.get("v"))) {
      return page("youtube", "YouTube", "single", "/youtube-downloader", VIDEO_AUDIO);
    }

    if (/^\/(?:embed|v|live)\/[A-Za-z0-9_-]+/i.test(url.pathname)) {
      return page("youtube", "YouTube", "single", "/youtube-downloader", VIDEO_AUDIO);
    }
    return null;
  }

  function soundcloudPage(url, host) {
    const parts = pathParts(url);
    if (host === "on.soundcloud.com") {
      return parts[0] ? page("soundcloud", "SoundCloud", "single", "/soundcloud-to-mp3", AUDIO_ONLY) : null;
    }
    const reservedFirst = new Set(["discover", "search", "stream", "you", "upload", "charts"]);
    const reservedSecond = new Set(["sets", "tracks", "likes", "reposts", "popular-tracks"]);
    if (parts.length < 2 || reservedFirst.has(parts[0].toLowerCase()) || reservedSecond.has(parts[1].toLowerCase())) {
      return null;
    }
    return page("soundcloud", "SoundCloud", "single", "/soundcloud-to-mp3", AUDIO_ONLY);
  }

  function pageFor(input) {
    let url;
    try {
      url = input instanceof URL ? input : new URL(String(input || ""));
    } catch (_) {
      return null;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const path = url.pathname;
    const parts = pathParts(url);

    if (hostIs(host, "youtube.com") || hostIs(host, "youtu.be") || hostIs(host, "youtube-nocookie.com")) {
      return youtubePage(url, host);
    }

    if (hostIs(host, "tiktok.com")) {
      const shortHost = host === "vm.tiktok.com" || host === "vt.tiktok.com";
      if ((shortHost && parts[0]) || /^\/@[^/]+\/video\/\d+/i.test(path) || /^\/(?:t|v)\/[A-Za-z0-9_-]+/i.test(path)) {
        return page("tiktok", "TikTok", "single", "/tiktok-downloader", VIDEO_AUDIO);
      }
      return null;
    }

    if (hostIs(host, "instagram.com")) {
      return /^\/(?:reel|reels|p|tv)\/[A-Za-z0-9_-]+/i.test(path)
        ? page("instagram", "Instagram", "single", "/instagram-downloader", VIDEO_AUDIO)
        : null;
    }

    if (hostIs(host, "douyin.com") || host === "v.douyin.com") {
      const m = path.match(/^\/(?:video|note|share\/video)\/(\d{15,25})/i);
      if (m) return page("douyin", "抖音", "single", "/universal-downloader", VIDEO_AUDIO, {awemeId: m[1]});
      const qid = url.searchParams.get("modal_id") || url.searchParams.get("aweme_id") || url.searchParams.get("video_id");
      if (qid && /^\d{15,25}$/.test(qid)) return page("douyin", "抖音", "single", "/universal-downloader", VIDEO_AUDIO, {awemeId: qid});
      if (host === "v.douyin.com" && parts[0]) return page("douyin", "抖音", "single", "/universal-downloader", VIDEO_AUDIO);
      return null;
    }

    if (hostIs(host, "facebook.com")) {
      const isWatch = /^\/watch\/?$/i.test(path) && Boolean(url.searchParams.get("v"));
      const isVideo = /^\/(?:reel|share\/(?:v|r))\/[A-Za-z0-9._-]+/i.test(path)
        || /\/videos\/\d+/i.test(path)
        || /^\/video\.php$/i.test(path) && Boolean(url.searchParams.get("v"));
      return isWatch || isVideo
        ? page("facebook", "Facebook", "single", "/facebook-downloader", VIDEO_AUDIO)
        : null;
    }

    if (hostIs(host, "reddit.com") || hostIs(host, "redd.it")) {
      // redd.it short links and v.redd.it videos; i.redd.it and preview.redd.it are images.
      const direct = (host === "redd.it" || host === "v.redd.it") && Boolean(parts[0]);
      const post = /\/(?:r\/[^/]+\/)?comments\/[A-Za-z0-9]+/i.test(path);
      return direct || post
        ? page("reddit", "Reddit", "single", "/reddit-downloader", VIDEO_AUDIO)
        : null;
    }

    if (hostIs(host, "x.com") || hostIs(host, "twitter.com")) {
      return /^\/(?:i\/)?[^/]+\/status\/\d+/i.test(path) || /^\/i\/status\/\d+/i.test(path)
        ? page("twitter", "X / Twitter", "single", "/x-downloader", VIDEO_AUDIO)
        : null;
    }

    if (hostIs(host, "soundcloud.com")) return soundcloudPage(url, host);
    return universalPage(url, host, parts);
  }

  // NOBSDL_USERSCRIPT_UNIVERSAL_V1 (2.1.0): further sites Mark's universal
  // downloader handles. Each one was verified 2026-10-04 with a real
  // end-to-end download through the production API (metadata, job, file).
  // Only individual media pages match - never feeds, profiles or searches.
  function universalPage(url, host, parts) {
    const path = url.pathname;
    const universal = (platform, name, outputs) => page(platform, name, "single", "/universal-downloader", outputs || VIDEO_AUDIO);
    if (hostIs(host, "pinterest.com")) {
      return /^\/pin\/[A-Za-z0-9_-]+\/?$/.test(path) ? universal("pinterest", "Pinterest") : null;
    }
    if (hostIs(host, "streamable.com")) {
      return /^\/(?:[eo]\/)?[a-z0-9]{3,12}\/?$/i.test(path) && !/^\/(?:login|signup|pricing|about|terms|privacy|careers|upload|blog|community|support|jobs)\/?$/i.test(path)
        ? universal("streamable", "Streamable") : null;
    }
    if (hostIs(host, "twitch.tv")) {
      const clip = host === "clips.twitch.tv" ? Boolean(parts[0]) && parts[0] !== "embed" : /^\/[^/]+\/clip\/[A-Za-z0-9_-]+/.test(path);
      const vod = /^\/videos\/\d+\/?$/.test(path);
      return clip || vod ? universal("twitch", "Twitch") : null;
    }
    if (host === "bsky.app") {
      return /^\/profile\/[^/]+\/post\/[A-Za-z0-9]+\/?$/.test(path) ? universal("bluesky", "Bluesky") : null;
    }
    if (hostIs(host, "9gag.com")) {
      return /^\/gag\/[A-Za-z0-9]+\/?$/.test(path) ? universal("9gag", "9GAG") : null;
    }
    if (hostIs(host, "imgur.com")) {
      // Media ids always mix in digits or capitals; site pages (/upload,
      // /search, /signin...) are lowercase words.
      const id = (path.match(/^\/(?:gallery\/|t\/[^/]+\/)?([A-Za-z0-9]{5,8})(?:\.(?:mp4|gifv))?\/?$/) || [])[1] || "";
      return /[A-Z0-9]/.test(id) ? universal("imgur", "Imgur") : null;
    }
    if (hostIs(host, "odysee.com")) {
      return /^\/@[^/]+\/[^/]+\/?$/.test(path) ? universal("odysee", "Odysee") : null;
    }
    if (hostIs(host, "ok.ru")) {
      return /^\/video\/\d+/.test(path) ? universal("okru", "OK.ru") : null;
    }
    if (hostIs(host, "rutube.ru")) {
      return /^\/video\/[a-f0-9]{32}\/?$/.test(path) ? universal("rutube", "Rutube") : null;
    }
    if (hostIs(host, "dailymotion.com")) {
      return /^\/video\/[A-Za-z0-9]+\/?$/.test(path) ? universal("dailymotion", "Dailymotion") : null;
    }
    if (hostIs(host, "bilibili.com")) {
      // Verified 2026-10-11 end to end (video + audio, multi-part ?p=N too).
      return /^\/video\/(?:BV[0-9A-Za-z]{10}|av\d+)\/?$/.test(path) ? universal("bilibili", "Bilibili") : null;
    }
    if (hostIs(host, "dai.ly")) {
      return parts[0] ? universal("dailymotion", "Dailymotion") : null;
    }
    if (hostIs(host, "bandcamp.com")) {
      return /^\/track\/[^/]+\/?$/.test(path) && host !== "bandcamp.com" ? universal("bandcamp", "Bandcamp", AUDIO_ONLY) : null;
    }
    if (hostIs(host, "mixcloud.com")) {
      const reserved = new Set(["discover", "upload", "select", "pro", "search", "live", "categories", "about", "help", "jobs", "settings", "notifications", "dashboard"]);
      const reservedSecond = new Set(["favorites", "listens", "stream", "uploads", "playlists", "followers", "following", "reposts", "likes", "history", "tracks"]);
      return parts.length === 2 && !reserved.has(parts[0].toLowerCase()) && !reservedSecond.has(parts[1].toLowerCase())
        ? universal("mixcloud", "Mixcloud", AUDIO_ONLY) : null;
    }
    return null;
  }

  // ── Feeds (2.2.0) ──────────────────────────────────────────────────────
  // On feeds the page URL stays the same while clips scroll by (TikTok For
  // You, X/Reddit/Bluesky/9GAG timelines, Instagram/Facebook feeds), so the
  // URL alone can't say what to download. There the button appears while a
  // real video is on screen, and on click the clip is read from the page
  // itself: the most visible (playing first) video, then the permalink of
  // the post around it. Only the DOM is read; nothing is sent until click.
  // YouTube and the grid-style sites are not listed: opening a video there
  // changes the URL, which pageFor already covers.
  const FEED_HOSTS = Object.freeze([
    ["tiktok.com", "tiktok", "TikTok", "/tiktok-downloader", VIDEO_AUDIO],
    ["douyin.com", "douyin", "抖音", "/universal-downloader", VIDEO_AUDIO],
    ["x.com", "twitter", "X / Twitter", "/x-downloader", VIDEO_AUDIO],
    ["twitter.com", "twitter", "X / Twitter", "/x-downloader", VIDEO_AUDIO],
    ["reddit.com", "reddit", "Reddit", "/reddit-downloader", VIDEO_AUDIO],
    ["instagram.com", "instagram", "Instagram", "/instagram-downloader", VIDEO_AUDIO],
    ["facebook.com", "facebook", "Facebook", "/facebook-downloader", VIDEO_AUDIO],
    ["bsky.app", "bluesky", "Bluesky", "/universal-downloader", VIDEO_AUDIO],
    ["9gag.com", "9gag", "9GAG", "/universal-downloader", VIDEO_AUDIO],
    ["soundcloud.com", "soundcloud", "SoundCloud", "/soundcloud-to-mp3", AUDIO_ONLY],
  ]);
  const FEED_MIN_WIDTH = 200;
  const FEED_MIN_HEIGHT = 150;

  function feedPageFor(input) {
    let url;
    try { url = input instanceof URL ? input : new URL(String(input || "")); } catch (_) { return null; }
    if ((url.protocol !== "http:" && url.protocol !== "https:") || pageFor(url)) return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const entry = FEED_HOSTS.find(([suffix]) => hostIs(host, suffix));
    return entry ? page(entry[1], entry[2], "feed", entry[3], entry[4], {feed: true}) : null;
  }

  // One key per media post, so two links to the same post (timestamp,
  // "/photo/1", "/analytics"...) count once and two different posts in one
  // container count as ambiguous.
  function mediaLink(href, base, platform) {
    let url;
    try { url = new URL(href, base); } catch (_) { return null; }
    const matched = pageFor(url);
    if (!matched || matched.platform !== platform || matched.workflow === "playlist") return null;
    const path = url.pathname.replace(/\/+$/, "");
    let m;
    if (platform === "twitter" && (m = path.match(/^(\/[^/]+\/status\/\d+)/))) return {key: "x:" + path.split("/")[3], href: "https://x.com" + m[1]};
    if (platform === "reddit" && (m = path.match(/\/comments\/([A-Za-z0-9]+)/))) return {key: "r:" + m[1], href: url.origin + path};
    if (platform === "instagram" && (m = path.match(/^\/(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/))) return {key: "ig:" + m[1], href: url.origin + path};
    if (platform === "facebook" && /^\/watch$/i.test(path)) return {key: "fb:" + url.searchParams.get("v"), href: url.origin + "/watch/?v=" + encodeURIComponent(url.searchParams.get("v"))};
    return {key: url.hostname.replace(/^(?:www|m|mobile)\./, "") + path, href: url.origin + path};
  }

  function parentAcrossShadow(node) {
    if (node.parentElement) return node.parentElement;
    const root = node.getRootNode && node.getRootNode();
    return root && root.host ? root.host : null;
  }

  // Walks up from the video to the first container that links to exactly one
  // media post. A container that links to two different posts means we
  // climbed past the post: no guess is made.
  function permalinkAround(el, platform, base) {
    let node = el;
    for (let depth = 0; depth < 16 && node && node.nodeType === 1; depth++, node = parentAcrossShadow(node)) {
      const found = new Map();
      if (node.tagName === "SHREDDIT-POST" && node.getAttribute("permalink")) {
        const link = mediaLink(node.getAttribute("permalink"), base, platform);
        if (link) return link.href;
      }
      const anchors = node.querySelectorAll("a[href]");
      if (anchors.length > 400) return null;   // far past a single post
      for (const a of anchors) {
        const link = mediaLink(a.getAttribute("href"), base, platform);
        if (link) found.set(link.key, link.href);
        if (found.size > 1) return null;
      }
      if (found.size === 1) return found.values().next().value;
      if (node.tagName === "BODY") return null;
    }
    return null;
  }

  // TikTok's desktop feed carries no per-clip link, but every player sits in
  // div#xgwrapper-<n>-<videoId> next to the author's avatar link
  // (checked on the live For You page, 2026-10-06).
  function tiktokFeedUrl(video) {
    let node = video;
    let id = "";
    for (let i = 0; i < 6 && node && !id; i++, node = node.parentElement) {
      const m = /^xgwrapper-\d+-(\d{15,20})$/.exec(node.id || "");
      if (m) id = m[1];
    }
    if (!id) return null;
    for (let i = 0; i < 12 && node; i++, node = node.parentElement) {
      const a = node.querySelector('a[data-e2e="video-author-avatar"][href^="/@"]');
      if (a) {
        const author = a.getAttribute("href").slice(2).split(/[/?#]/)[0];
        return /^[\w.-]{1,64}$/.test(author) ? "https://www.tiktok.com/@" + author + "/video/" + id : null;
      }
    }
    return null;
  }

  // TikTok's mobile web feed keeps the clip id only in the app's React
  // props. Userscript managers that run scripts beside the page (not in an
  // isolated world) can read them; otherwise the panel asks for the link.
  function tiktokMobileUrl(video) {
    const slide = video.closest('[data-e2e="video-slide-active"]');
    if (!slide) return null;
    try {
      const raw = slide.wrappedJSObject || slide;
      const key = Object.keys(raw).find((k) => k.startsWith("__reactFiber$"));
      let fiber = key ? raw[key] : null;
      let id = "";
      for (let i = 0; i < 12 && fiber && !id; i++, fiber = fiber.return) {
        const props = fiber.memoizedProps;
        if (props && /^\d{17,20}$/.test(String(props.id || ""))) id = String(props.id);
      }
      const a = slide.querySelector('a[href^="/@"]');
      const author = a ? a.getAttribute("href").slice(2).split(/[/?#]/)[0] : "";
      return id && /^[\w.-]{1,64}$/.test(author) ? "https://www.tiktok.com/@" + author + "/video/" + id : null;
    } catch (_) {
      return null;
    }
  }

  function feedMedia(doc, platform) {
    const view = doc.defaultView;
    const vw = view.innerWidth;
    const vh = view.innerHeight;
    const nodes = Array.from(doc.querySelectorAll("video"));
    // Reddit renders its player in a web component; its box is the player.
    if (platform === "reddit") nodes.push(...doc.querySelectorAll("shreddit-player, shreddit-player-2"));
    return nodes.map((el) => {
      const r = el.getBoundingClientRect();
      const area = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      return {el, r, area, playing: el.tagName === "VIDEO" && !el.paused};
    }).filter((m) => m.r.width >= FEED_MIN_WIDTH && m.r.height >= FEED_MIN_HEIGHT && m.area >= 0.4 * m.r.width * m.r.height)
      .sort((a, b) => (b.playing - a.playing) || (b.area - a.area));
  }

  // → {url, el} for the clip to download, {url: null, el, askLink: true} when
  // a clip is on screen but its link isn't readable, or null.
  function findFeedTarget(platform, doc) {
    const base = doc.location.href;
    if (platform === "douyin") return douyinFeedTarget(doc);
    if (platform === "soundcloud") {
      const a = doc.querySelector("a.playbackSoundBadge__titleLink[href]");
      const link = a && mediaLink(a.getAttribute("href"), base, platform);
      return link ? {url: link.href, el: a} : null;
    }
    for (const m of feedMedia(doc, platform).slice(0, 4)) {
      if (platform === "tiktok") {
        const url = tiktokFeedUrl(m.el) || tiktokMobileUrl(m.el);
        if (url) return {url, el: m.el};
        if (m.el.closest('[data-e2e="video-slide-active"]')) return {url: null, el: m.el, askLink: true};
        continue;
      }
      const url = permalinkAround(m.el, platform, base);
      if (url) return {url, el: m.el};
    }
    return null;
  }

  // 抖音精选/推荐弹窗：当前视频 id 在 modal_id（或 aweme_id/video_id）参数里，
  // 卡片本身没有指向单帖的锚点，直接从地址栏取 id 拼成单帖链接。
  function douyinFeedTarget(doc) {
    const base = doc.location.href;
    let id = "";
    try { const q = new URL(base).searchParams; id = q.get("modal_id") || q.get("aweme_id") || q.get("video_id") || ""; } catch (_) { /* noop */ }
    if (!id) {
      const a = doc.querySelector('a[href*="/video/"]');
      if (a) { const mm = a.getAttribute("href").match(/\/video\/(\d{15,25})/); if (mm) id = mm[1]; }
    }
    if (!id) { const last = dyLastAweme(); if (last) id = String(last.aweme_id); }
    const v = feedMedia(doc, "douyin")[0];
    if (id && /^\d{15,25}$/.test(id)) return {url: "https://www.douyin.com/video/" + id, el: v ? v.el : null};
    if (v) return {url: null, el: v.el, askLink: true};
    return null;
  }

  // ── Buttons on videos (2.4.0) ──────────────────────────────────────────
  // With a mouse, a round button appears on the video or thumbnail under the
  // pointer and opens the panel for that exact clip: a thumbnail's own link,
  // the post around a video in a feed (X, Reddit, Instagram, Facebook,
  // Bluesky, 9GAG, TikTok), or the page itself for its main player. Only the
  // page is read; nothing is sent until the button is clicked.
  const INLINE_MIN_WIDTH = 120;
  const INLINE_MIN_HEIGHT = 66;
  const THUMB_PLATFORMS = new Set(["youtube", "tiktok", "twitch", "dailymotion", "rutube", "okru", "odysee", "streamable", "bilibili"]);
  const POST_PLATFORMS = new Set(["twitter", "reddit", "instagram", "facebook", "bluesky", "9gag", "douyin"]);

  // YouTube's main player counts before its <video> has loaded (a cued
  // video keeps the element off to the side).
  const YOUTUBE_MAIN_PLAYERS = new Set(["movie_player", "shorts-player"]);

  function isVideoNode(node) {
    return node.tagName === "VIDEO" || node.tagName === "SHREDDIT-PLAYER" || node.tagName === "SHREDDIT-PLAYER-2"
      || YOUTUBE_MAIN_PLAYERS.has(node.id);
  }

  function bigEnough(rect) {
    return rect.width >= INLINE_MIN_WIDTH && rect.height >= INLINE_MIN_HEIGHT;
  }

  // The single video a page is about: a YouTube watch link keeps only its
  // video id (no playlist, tracking or start-time parameters).
  function singleVideoUrl(href) {
    let url;
    try { url = new URL(href); } catch (_) { return null; }
    const matched = pageFor(url);
    if (!matched) return null;
    const v = url.searchParams.get("v");
    if (matched.platform === "youtube" && url.pathname.toLowerCase() === "/watch" && validId(v)) return "https://www.youtube.com/watch?v=" + v;
    if (matched.platform === "bilibili") {
      // Only the part number matters; feed links add tracking ids.
      const part = url.searchParams.get("p");
      return url.origin + url.pathname + (/^\d{1,4}$/.test(part || "") ? "?p=" + part : "");
    }
    return matched.workflow === "playlist" ? null : url.href;
  }

  // A link to one supported video that shows a picture (or preview) of it.
  function thumbnailLink(node, base) {
    const a = node.closest ? node.closest("a[href]") : null;
    if (!a || !a.querySelector("img, yt-image, picture, video")) return null;
    let url;
    try { url = new URL(a.getAttribute("href"), base); } catch (_) { return null; }
    url.hash = "";
    const matched = pageFor(url);
    const reel = matched && matched.platform === "instagram" && /^\/reels?\//i.test(url.pathname);
    if (!matched || !(THUMB_PLATFORMS.has(matched.platform) || reel)) return null;
    const href = singleVideoUrl(url.href);
    return href ? {url: href, el: a} : null;
  }

  function videoTargetUrl(node, doc) {
    const base = doc.location.href;
    const here = pageFor(base);
    const platform = (here || feedPageFor(base) || {}).platform;
    let url = null;
    if (YOUTUBE_MAIN_PLAYERS.has(node.id) || (platform === "youtube" && node.closest && node.closest("#movie_player, #shorts-player"))) {
      return here && here.platform === "youtube" ? singleVideoUrl(base) : null;
    }
    if (platform === "tiktok") url = tiktokFeedUrl(node) || tiktokMobileUrl(node);
    else if (POST_PLATFORMS.has(platform)) url = permalinkAround(node, platform, base);
    // Otherwise only the page's main (largest visible) player is the page.
    if (!url && here) {
      const main = feedMedia(doc, platform)[0];
      if (main && main.el === node) url = singleVideoUrl(base);
    }
    return url;
  }

  // What the button under the pointer is for: {url, rect} or null. `stack`
  // is document.elementsFromPoint() at the pointer, topmost first: the
  // topmost thumbnail or video that resolves to a clip wins, so a page
  // element hidden under the player never does. A preview playing over a
  // thumbnail resolves to nothing itself and lets the thumbnail below win.
  function inlineTarget(stack, doc, cache) {
    const base = doc.location.href;
    for (const node of stack.slice(0, 40)) {
      if (isVideoNode(node)) {
        const rect = node.getBoundingClientRect();
        if (!bigEnough(rect)) continue;
        const hit = cache && cache.get(node);
        let url;
        // The player node is reused when a single-page app switches clips:
        // the cached answer is only for the page it was read on.
        if (hit && hit.base === base && Date.now() - hit.at < 2000) url = hit.url;
        else {
          url = videoTargetUrl(node, doc);
          if (cache) cache.set(node, {url, at: Date.now(), base});
        }
        if (url) return {url, rect};
        continue;
      }
      const thumb = thumbnailLink(node, base);
      if (!thumb) continue;
      let rect = thumb.el.getBoundingClientRect();
      if (!bigEnough(rect)) {
        const picture = thumb.el.querySelector("img, yt-image, picture, video");
        rect = picture ? picture.getBoundingClientRect() : rect;
      }
      if (bigEnough(rect)) return {url: thumb.url, rect};
    }
    return null;
  }

  function sourceUrlFor(currentUrl, matchedPage) {
    if (matchedPage.workflow === "playlist" && matchedPage.listId) {
      const normalized = new URL("https://www.youtube.com/playlist");
      normalized.searchParams.set("list", matchedPage.listId);
      return normalized.href;
    }
    return new URL(currentUrl).href;
  }

  function targetUrl(matchedPage, currentUrl, output) {
    if (!matchedPage || !matchedPage.outputs.includes(output)) return null;
    let route = matchedPage.route;
    if (matchedPage.platform === "youtube" && matchedPage.workflow === "single") {
      route = output === "mp3" ? "/youtube-to-mp3" : "/youtube-downloader";
    }
    const target = new URL(route, NOBSDL_ORIGIN);
    target.searchParams.set("url", sourceUrlFor(currentUrl, matchedPage));
    if (matchedPage.outputs === VIDEO_AUDIO && !(matchedPage.platform === "youtube" && matchedPage.workflow === "single")) {
      target.searchParams.set("prefer", output);
    } else if (matchedPage.route === "/universal-downloader" && output === "mp3") {
      target.searchParams.set("prefer", "mp3");
    }
    return target.href;
  }


  // ── Formats ────────────────────────────────────────────────────────────
  // One uniform list from /api/video-info (same contract as the Mark
  // browser extension): YouTube exposes curated choice ids, other platforms
  // free/Supporter format dictionaries. `locked` = Supporter tier without an
  // active Supporter session. Sizes are Mark's own estimates.
  function positiveNumber(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function heightFromLabel(label) {
    const m = String(label || "").match(/(\d{3,4})p/);
    return m ? Number(m[1]) : 0;
  }

  // 服务端返回的 codec 字段（各平台命名不一致）：H.264/AVC 判为可直接
  // 播放；HEVC/H.265/VP9/AV1 判为非 H.264，排到后面并标注。
  function codecOf(entry) {
    return String((entry && (entry.codec || entry.vcodec || entry.codec_name || entry.video_codec || entry.encoding)) || "").toLowerCase();
  }
  function isH264(entry) {
    const c = codecOf(entry);
    if (!c) return null;
    return /avc|h264|h\.264|mpeg-4/.test(c) && !/hev|h265|h\.265|vp9|av1/.test(c);
  }

  function normalizeChoices(data) {
    const premium = !!(data && data.is_supporter);
    const out = [];
    const yt = data && data.youtube_video_choices;
    if (yt && (Array.isArray(yt.free) || Array.isArray(yt.supporter))) {
      const addVideo = (c, supporterList) => {
        if (!c || !c.choice_id) return;
        const h264 = isH264(c);
        out.push({
          key: "v:" + c.choice_id, family: "video", format: "mp4", ytChoice: String(c.choice_id),
          title: c.height + "p", fps: Number(c.fps) > 30 ? Math.round(Number(c.fps)) : 0,
          height: Number(c.height) || 0, sizeMb: positiveNumber(c.size_mb),
          locked: !premium && (supporterList || c.tier === "supporter"),
          h264: h264 === false ? false : true, codec: codecOf(c) || "",
        });
      };
      (yt.free || []).forEach((c) => addVideo(c, false));
      (yt.supporter || []).forEach((c) => addVideo(c, true));
      (data.youtube_mp3_choices || []).forEach((c) => {
        if (!c || !c.choice_id) return;
        out.push({
          key: "a:" + c.choice_id, family: "audio", format: "mp3", ytChoice: String(c.choice_id),
          title: c.bitrate_kbps + " kbps", bitrate: Number(c.bitrate_kbps) || 0,
          sizeMb: positiveNumber(c.size_mb), locked: !premium && c.tier === "supporter",
          h264: true, codec: "",
        });
      });
    } else {
      const addVideos = (entries, supporterList) => Object.entries(entries || {}).forEach(([label, e]) => {
        if (!e || !e.format_id) return;
        const height = Number(e.quality_edge) || Number(e.height) || heightFromLabel(label);
        const h264 = isH264(e);
        out.push({
          key: "v:" + e.format_id, family: "video", format: "mp4", formatId: String(e.format_id),
          title: height ? height + "p" : "Original", fps: 0, height,
          sizeMb: positiveNumber(e.size_mb), locked: supporterList && !premium,
          h264: h264 === false ? false : true, codec: codecOf(e) || "",
        });
      });
      addVideos(data && data.video_formats, false);
      addVideos(data && data.supporter_video_formats, true);
      Object.values((data && data.audio_formats) || {}).forEach((e) => {
        const bitrate = Number(e && e.bitrate);
        if (![128, 256, 320].includes(bitrate)) return;
        out.push({
          key: "a:" + bitrate, family: "audio", format: "mp3", bitrate,
          title: bitrate + " kbps", sizeMb: positiveNumber(e.size_mb),
          locked: !premium && e.tier === "supporter", h264: true, codec: "",
        });
      });
    }
    const rank = (c) => (c.family === "video" ? c.height : c.bitrate) || 0;
    // H.264 优先；同编码内按清晰度；非 H.264 沉底。
    out.sort((a, b) => {
      if (a.family !== b.family) return a.family === "video" ? -1 : 1;
      const ah = a.h264 === false ? 1 : 0, bh = b.h264 === false ? 1 : 0;
      if (ah !== bh) return ah - bh;
      return rank(a) - rank(b);
    });
    const seen = new Set();
    return out.filter((c) => (seen.has(c.key) ? false : seen.add(c.key)));
  }

  function qualityBadge(choice) {
    if (choice.family !== "video") return "";
    if (choice.height >= 2160) return "4K";
    if (choice.height >= 1440) return "2K";
    if (choice.height >= 1080) return "Full HD";
    if (choice.height >= 720) return "HD";
    return "";
  }

  function downloadParams(choice, sourceUrl) {
    const params = new URLSearchParams({url: sourceUrl, format: choice.format, async: "1"});
    if (choice.ytChoice) params.set("yt_choice", choice.ytChoice);
    if (choice.formatId) params.set("format_id", choice.formatId);
    if (choice.bitrate && !choice.ytChoice) params.set("audio_bitrate", String(choice.bitrate));
    if (choice.family === "video") params.set("vcodec", "h264");
    return "/download?" + params.toString();
  }

  // ── Presentation helpers (measured numbers only) ───────────────────────
  function formatBytes(bytes) {
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) return (mb / 1024).toFixed(2) + " GB";
    return (mb >= 100 ? Math.round(mb) : mb.toFixed(1)) + " MB";
  }

  function formatSize(mb) {
    if (!positiveNumber(mb)) return "";
    return "~" + (mb >= 1024 ? (mb / 1024).toFixed(1) + " GB" : (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + " MB");
  }

  function formatSpeed(bps) {
    return bps >= 1024 * 1024 ? (bps / (1024 * 1024)).toFixed(1) + " MB/s" : Math.max(1, Math.round(bps / 1024)) + " KB/s";
  }

  function formatEta(seconds) {
    return seconds < 60 ? t("~{0}s left", Math.max(1, seconds)) : t("~{0} min left", Math.round(seconds / 60));
  }

  function formatDuration(seconds) {
    const s = Math.floor(Number(seconds) || 0);
    if (s <= 0) return "";
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? h + ":" + String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0") : m + ":" + String(r).padStart(2, "0");
  }

  const PHASE_ORDER = ["requesting", "queued", "connecting", "downloading", "merging", "converting", "finalizing", "ready"];
  const PHASE_STEP = {requesting: 0, queued: 0, connecting: 1, downloading: 1, merging: 2, converting: 2, finalizing: 2, ready: 3};

  function phaseLabel(phase, platformName, format) {
    switch (phase) {
      case "queued": return t("Waiting for a free download slot");
      case "connecting": return t("Connecting to {0}", platformName);
      case "downloading": return t("Downloading on Mark");
      case "merging": return t("Merging video and audio");
      case "converting": return format === "mp3" ? t("Converting to MP3") : t("Processing the file");
      case "finalizing": return t("Finishing up");
      case "ready": return t("Ready");
      default: return t("Starting your download");
    }
  }

  // The bar shows the CURRENT step's measured share: bytes while
  // downloading, our own MP3 encode while converting. Otherwise no number.
  function progressView(phase, progress, elapsedSeconds, platformName, format) {
    const p = progress || {};
    let fraction = typeof p.fraction === "number" ? Math.max(0, Math.min(1, p.fraction)) : null;
    if (phase === "converting") fraction = typeof p.encode_fraction === "number" ? Math.max(0, Math.min(1, p.encode_fraction)) : null;
    let mode = "waiting";
    if (phase === "ready") mode = "done";
    else if ((phase === "downloading" || phase === "converting") && fraction !== null) mode = "measured";
    else if (phase === "merging" || phase === "converting" || phase === "finalizing") mode = "working";

    let text;
    if (phase === "ready") {
      text = t("Ready — your browser is saving the file.");
    } else if (phase === "downloading" && p.downloaded_bytes) {
      const parts = [];
      if (fraction !== null) parts.push(Math.floor(fraction * 100) + "%");
      parts.push(fraction !== null && p.total_bytes
        ? t("{0} of {1}", formatBytes(p.downloaded_bytes), formatBytes(p.total_bytes))
        : t("{0} downloaded", formatBytes(p.downloaded_bytes)));
      if (p.speed_bps) parts.push(formatSpeed(p.speed_bps));
      if (typeof p.eta_seconds === "number" && p.eta_seconds > 0) parts.push(formatEta(p.eta_seconds));
      text = parts.join(" · ");
    } else if (phase === "converting" && fraction !== null) {
      text = phaseLabel(phase, platformName, format) + "… " + Math.floor(fraction * 100) + "%";
    } else {
      text = phaseLabel(phase, platformName, format) + "…" + (elapsedSeconds >= 2 ? " " + elapsedSeconds + "s" : "");
    }
    return {mode, fraction, text, step: PHASE_STEP[phase] || 0};
  }

  // The next {phase, progress} while a job runs. Phases never go back; the
  // measured fraction never goes back; a status that reports no progress
  // clears what was shown before when the phase changed or the job is
  // queued (nothing stale stays on screen).
  function mergeProgress(phase, progress, next, nextProgress) {
    if (PHASE_ORDER.indexOf(next) < PHASE_ORDER.indexOf(phase)) next = phase;
    if (nextProgress && typeof nextProgress === "object") {
      const prev = progress && typeof progress.fraction === "number" ? progress.fraction : null;
      const merged = Object.assign({}, nextProgress);
      if (prev !== null && typeof merged.fraction === "number" && merged.fraction < prev) merged.fraction = prev;
      return {phase: next, progress: merged};
    }
    return {phase: next, progress: next !== phase || next === "queued" ? null : progress};
  }

  // ── Transport ──────────────────────────────────────────────────────────
  function gmRequestFunction() {
    try {
      if (typeof GM_xmlhttpRequest === "function") return GM_xmlhttpRequest;
    } catch (_) { /* not granted */ }
    try {
      if (typeof GM === "object" && GM && typeof GM.xmlHttpRequest === "function") return GM.xmlHttpRequest.bind(GM);
    } catch (_) { /* not granted */ }
    return null;
  }

  function humanMessage(data) {
    const texts = [data.message, data.detail, data.error].filter((v) => typeof v === "string" && v.trim());
    return texts.find((v) => /\s/.test(v.trim())) || t("Mark couldn’t process this link.");
  }

  function apiGet(path, timeout) {
    const send = gmRequestFunction();
    return new Promise((resolve, reject) => {
      if (!send) {
        reject(Object.assign(new Error("In-page downloads need a userscript manager with GM_xmlhttpRequest."), {status: 0}));
        return;
      }
      const fail = (message) => reject(Object.assign(new Error(message), {status: 0, retryable: true}));
      send({
        method: "GET",
        url: NOBSDL_ORIGIN + path,
        headers: {Accept: "application/json"},
        timeout: timeout || 45000,
        onload: (response) => {
          const status = Number(response.status) || 0;
          let data = null;
          try { data = JSON.parse(response.responseText || ""); } catch (_) { data = null; }
          const isObject = Boolean(data) && typeof data === "object" && !Array.isArray(data);
          // A 2xx answer that is not a JSON object (a proxy page, a captive
          // portal, an empty body) is not an answer from Mark: retryable,
          // never "no formats" and never progress.
          if (status >= 200 && status < 300 && !isObject) {
            fail(t("Mark returned an unexpected answer. Try again."));
            return;
          }
          if (!isObject) data = {};
          if (status >= 200 && status < 300 && data.status !== "error" && data.ok !== false) {
            resolve(data);
            return;
          }
          if (status === 451 && !Object.keys(data).length) {
            reject(Object.assign(new Error(t("Mark isn’t available in your country.")), {status}));
            return;
          }
          reject(Object.assign(new Error(humanMessage(data).slice(0, 300)), {
            status,
            supporterCta: data.supporter_cta === true || data.locked_format === true,
            refreshFormats: /choose_another_quality|retry_format/.test(String(data.suggested_action || "")),
            retryable: status === 429 || status >= 500,
          }));
        },
        onerror: () => fail(t("Can’t reach Mark. Check your connection.")),
        ontimeout: () => fail(t("Mark took too long to answer. Try again.")),
      });
    });
  }

  function safeFileUrl(directUrl) {
    const path = String(directUrl || "");
    return /^\/api\/free-download\/file\/[A-Za-z0-9_-]{8,100}$/.test(path) ? NOBSDL_ORIGIN + path : null;
  }

  function safeStatusPath(statusUrl) {
    const path = String(statusUrl || "");
    return /^\/api\/free-download\/status\/[A-Za-z0-9_-]{8,100}$/.test(path) ? path : null;
  }

  // ── 抖音：抓取页面自身请求里已返回的播放地址，不经后端、不跳新标签 ──
  const dyCache = { awemes: {}, tracks: [], lastStreamUrl: "" };
  let dyHookInstalled = false;

  function dyCollect(node, out, depth) {
    if (!node || depth > 7) return;
    if (Array.isArray(node)) { for (const n of node) dyCollect(n, out, depth + 1); return; }
    if (typeof node !== "object") return;
    if (node.aweme_id && node.video) out[String(node.aweme_id)] = node;
    for (const k of Object.keys(node)) { const v = node[k]; if (v && typeof v === "object") dyCollect(v, out, depth + 1); }
  }

  function dyHarvest(json) {
    if (!json || typeof json !== "object") return;
    const out = {};
    dyCollect(json, out, 0);
    Object.assign(dyCache.awemes, out);
  }

  // 搜索/关注流是带 chunk 长度前缀或逐行 JSON 的响应；先按整包 JSON 解析，失败再逐行解析。
  function dyParseText(text) {
    if (!text) return;
    const raw = String(text);
    let whole = null;
    try { whole = JSON.parse(raw); } catch (_) { whole = null; }
    if (whole) { dyHarvest(whole); return; }
    for (const line of raw.split(/\r?\n/)) {
      const s = line.trim();
      if (!s || /^[0-9a-f]{1,8}$/.test(s)) continue;
      try { dyHarvest(JSON.parse(s)); } catch (_) { /* 不完整分片，跳过 */ }
    }
  }

  function dyIsAwemeEndpoint(url) { return /douyin\.com\/aweme\//.test(String(url)); }

  function dyTrackFromUrl(url) {
    if (!/douyinvod\.com/.test(url)) return null;
    if (/media-video/i.test(url)) return { kind: "video", url };
    if (/media-audio/i.test(url)) return { kind: "audio", url };
    return null;
  }

  function dyInstallHook() {
    if (dyHookInstalled) return;
    dyHookInstalled = true;
    try {
      performance.getEntriesByType("resource").forEach((e) => { const t = dyTrackFromUrl(e.name); if (t) dyCache.tracks.push(t); });
    } catch (_) { /* noop */ }
    const of = window.fetch;
    if (of) {
      window.fetch = async function (...args) {
        const res = await of.apply(this, args);
        try {
          const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
          if (dyIsAwemeEndpoint(url)) {
            if (/stream|follow\/feed|aweme\/feed|aweme\/related|aweme\/detail/.test(url)) dyCache.lastStreamUrl = url;
            const c = res.clone(); dyParseText(await c.text());
          }
        } catch (_) { /* noop */ }
        return res;
      };
    }
    const oo = XMLHttpRequest.prototype.open, os = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__dyu = u; return oo.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function () {
      this.addEventListener("load", () => {
        try {
          if (dyIsAwemeEndpoint(this.__dyu || "")) {
            if (/stream|follow\/feed|aweme\/feed|aweme\/related|aweme\/detail/.test(this.__dyu || "")) dyCache.lastStreamUrl = this.__dyu;
            dyParseText(this.responseText);
          }
          const t = dyTrackFromUrl(this.__dyu || ""); if (t) dyCache.tracks.push(t);
        } catch (_) { /* noop */ }
      });
      return os.apply(this, arguments);
    };
  }

  function dyAwemeId(url) {
    try {
      const u = new URL(url);
      const m = u.pathname.match(/\/(?:video|note|share\/video)\/(\d{15,25})/);
      if (m) return m[1];
      const qid = u.searchParams.get("modal_id") || u.searchParams.get("aweme_id") || u.searchParams.get("video_id");
      return qid && /^\d{15,25}$/.test(qid) ? qid : "";
    } catch (_) { return ""; }
  }

  function dyPickPlayUrl(aw) {
    if (!aw || !aw.video) return null;
    const pa = aw.video.play_addr;
    if (pa && Array.isArray(pa.url_list) && pa.url_list.length) {
      return { url: pa.url_list[0], width: pa.width || 0, height: pa.height || 0 };
    }
    const br = Array.isArray(aw.video.bit_rate) ? aw.video.bit_rate : [];
    for (const b of br) {
      if (b.play_addr && Array.isArray(b.play_addr.url_list) && b.play_addr.url_list.length) {
        return { url: b.play_addr.url_list[0], width: b.play_addr.width || 0, height: b.play_addr.height || 0 };
      }
    }
    return null;
  }

  function dyVisibleVideoUrl() {
    const v = Array.from(document.querySelectorAll("video"))
      .filter((x) => { const r = x.getBoundingClientRect(); return r.width >= 120 && r.height >= 120; })
      .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    if (!v) return null;
    for (const src of [v.currentSrc, v.src]) { if (/^https?:\/\//.test(src || "") && !/^blob:/.test(src)) return src; }
    return null;
  }

  async function dyRefetchDetail(id) {
    try {
      const u = performance.getEntriesByType("resource").map((e) => e.name)
        .find((n) => /aweme\/detail\//.test(n) && n.includes("aweme_id=" + id));
      if (!u) return null;
      const res = await fetch(u, { credentials: "include", headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      dyParseText(await res.text());
      return dyCache.awemes[id] || null;
    } catch (_) { return null; }
  }

  // 首屏流在钩子装上之前就返回时，用钩子记录的已带签名流请求原地回捞一次。
  async function dyRefetchFeed() {
    try {
      let u = dyCache.lastStreamUrl;
      if (!u) {
        const entries = performance.getEntriesByType("resource").map((e) => e.name);
        u = entries.find((n) => /general\/search\/stream|follow\/feed|aweme\/feed|aweme\/related/.test(n));
      }
      if (!u) return null;
      const res = await fetch(u, { credentials: "include", signal: AbortSignal.timeout(8000) });
      dyParseText(await res.text());
      return dyLastAweme();
    } catch (_) { return null; }
  }

  function dyLastAweme() {
    const keys = Object.keys(dyCache.awemes);
    return keys.length ? dyCache.awemes[keys[keys.length - 1]] : null;
  }

  async function dyResolveDirect(url) {
    dyInstallHook();
    let id = dyAwemeId(url);
    let aw = id ? dyCache.awemes[id] : null;
    if (!aw && id) aw = await dyRefetchDetail(id);
    if (!aw) { aw = await dyRefetchFeed(); if (aw && !id) id = String(aw.aweme_id); }
    if (!aw) { aw = dyLastAweme(); if (aw && !id) id = String(aw.aweme_id); }
    const p = dyPickPlayUrl(aw);
    if (p) return { url: p.url, shortcode: id, title: (aw && aw.desc) || "" };
    const vis = dyVisibleVideoUrl();
    if (vis) return { url: vis, shortcode: id, title: "" };
    return null;
  }

  // ── Instagram 直连：按 IG Helper 的方式用本站会话解析 CDN 直链，不经第三方后端、不跳新标签 ──
  const HASTE_ALPHA = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_";

  function igCookie(name) {
    const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
    return m ? decodeURIComponent(m[1]) : null;
  }

  function igScriptNodes() {
    return Array.from(document.querySelectorAll('script[type="application/json"]'));
  }

  function igScriptText() {
    return igScriptNodes().map((s) => s.textContent || "").join("\n");
  }

  function igFindConfig(data, name) {
    const stack = [data];
    while (stack.length) {
      const node = stack.pop();
      if (Array.isArray(node)) {
        if (node[0] === name && node.length >= 3 && node[2] && typeof node[2] === "object" && !Array.isArray(node[2])) return node[2];
        stack.push(...node);
      } else if (node && typeof node === "object") {
        stack.push(...Object.values(node));
      }
    }
    return null;
  }

  function igSiteData() {
    for (const s of igScriptNodes()) {
      let parsed;
      try { parsed = JSON.parse(s.textContent || ""); } catch (_) { continue; }
      const cfg = igFindConfig(parsed, "SiteData");
      if (cfg) return cfg;
    }
    return null;
  }

  function igTokens() {
    const text = igScriptText();
    const pick = (re) => { const m = text.match(re); return m ? m[1] : null; };
    const env = document.querySelector('script[id="envjson"]');
    const envText = env ? (env.textContent || "") : "";
    return {
      lsd: pick(/\["LSD",\[\],\{"token":"([0-9a-z_-]+)"/i),
      dtsg: pick(/"DTSGInitialData",\[\],\{"token":"([0-9a-z_:-]+)"/i),
      bloks: pick(/"WebBloksVersioningID",\[\],\{"versioningID":"([0-9a-z_-]+)"/i),
      appId: pick(/"APP_ID":"([0-9]+)"/i),
      nonce: (envText.match(/"sjsNonce":"([0-9a-z_-]+)"/i) || [])[1] || null,
    };
  }

  function igShortcode(url) {
    try { const u = new URL(url); const m = u.pathname.match(/^\/(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/); return m ? m[1] : null; } catch (_) { return null; }
  }

  function igEncodeHaste(indexes) {
    const bits = [];
    for (const i of indexes) if (Number.isInteger(i) && i >= 0) bits[i] = 1;
    if (!bits.length) return "";
    const gamma = (n) => { const b = n.toString(2); return "0".repeat(b.length - 1) + b; };
    let last = bits[0] || 0, run = 1, out = String(last);
    for (let i = 1; i < bits.length; i++) {
      const v = bits[i] || 0;
      if (v === last) run++; else { out += gamma(run); last = v; run = 1; }
    }
    out += gamma(run);
    const chunks = (out + "00000").match(/[01]{6}/g) || [];
    return chunks.map((c) => HASTE_ALPHA[parseInt(c, 2)]).join("");
  }

  function igHasteParams() {
    const dyn = new Set();
    const groups = { __csr: new Set(), __hsdp: new Set(), __hblp: new Set(), __sjsp: new Set() };
    const resources = [];
    let csrOn = true;
    const parseIdx = (value) => {
      if (typeof value !== "string" || value[0] !== ":") return [];
      return value.slice(1).split(",").map((x) => parseInt(x, 10)).filter(Number.isInteger);
    };
    const walk = (data) => {
      const stack = [data];
      while (stack.length) {
        const node = stack.pop();
        if (Array.isArray(node)) {
          if (node[0] === "AsyncData" && node[1] === "resolve") continue;
          if (node[0] === "BootloaderConfig" && node[2] && typeof node[2] === "object" && "csrOn" in node[2]) csrOn = !!node[2].csrOn;
          stack.push(...node); continue;
        }
        if (!node || typeof node !== "object") continue;
        if (Array.isArray(node.define) && node.define.every((e) => Array.isArray(e) && typeof e[0] === "string")) {
          node.define.forEach((e) => { if (Number.isInteger(e[3]) && e[3] >= 0) dyn.add(e[3]); });
        }
        if (typeof node.phd2_indexes === "string") parseIdx(node.phd2_indexes).forEach((i) => groups.__sjsp.add(i));
        if (node.indexUpgrades && typeof node.indexUpgrades === "object") {
          Object.entries(node.indexUpgrades).forEach(([name, val]) => {
            if (!groups[name]) return;
            parseIdx(val).forEach((i) => groups[name].add(i));
          });
        }
        if (node.rsrcMap && typeof node.rsrcMap === "object") resources.push(...Object.values(node.rsrcMap));
        stack.push(...Object.values(node));
      }
    };
    igScriptNodes().forEach((s) => { try { walk(JSON.parse(s.textContent)); } catch (_) { /* skip */ } });
    document.querySelectorAll("script[data-bootloader-hash], link[data-bootloader-hash]").forEach((el) => {
      resources.push({ type: el.tagName === "LINK" ? "css" : "js", p: el.getAttribute("data-p"), c: el.getAttribute("data-c") === "1" ? 1 : 0 });
    });
    if (csrOn) resources.forEach((r) => { if (!r || r.type === "async" || r.type === "csr" || r.p == null || !r.c) return; parseIdx(r.p).forEach((i) => { if (i !== 0) groups.__csr.add(i); }); });
    const out = {};
    const d = igEncodeHaste(dyn); if (d) out.__dyn = d;
    Object.entries(groups).forEach(([k, set]) => { const v = igEncodeHaste(set); if (v) out[k] = v; });
    return out;
  }

  function igBestVideo(media) {
    if (!media) return null;
    if (!Array.isArray(media.video_versions) || !media.video_versions.length) {
      if (Array.isArray(media.carousel_media)) {
        for (const c of media.carousel_media) { const v = igBestVideo(c); if (v) return v; }
      }
    }
    const vv = Array.isArray(media.video_versions) ? media.video_versions : [];
    if (vv.length) {
      const best = vv.reduce((a, b) => ((b.height || 0) > (a.height || 0) ? b : a), vv[0]);
      if (best && best.url) return {url: best.url, height: best.height || 0, width: best.width || 0};
    }
    const vr = Array.isArray(media.video_resources) ? media.video_resources : [];
    if (vr.length) { const last = vr[vr.length - 1]; if (last && last.src) return {url: last.src, height: 0, width: 0}; }
    return null;
  }

  // 当前正在播放的 <video> 自带的 CDN mp4（非 blob）。
  function igVisibleVideoUrl() {
    const v = Array.from(document.querySelectorAll("video"))
      .filter((x) => { const r = x.getBoundingClientRect(); return r.width >= 120 && r.height >= 120; })
      .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
    if (!v) return null;
    for (const src of [v.currentSrc, v.src]) { if (/^https?:\/\//.test(src || "") && !/^blob:/.test(src)) return src; }
    const s = v.querySelector("source");
    if (s && /^https?:\/\//.test(s.src || "")) return s.src;
    return null;
  }

  // 兜底：从已嵌入页面的 JSON 文本里抓一条 cdninstagram mp4。
  function igScanEmbedded() {
    const text = igScriptText();
    const hits = [...text.matchAll(/https?:\\?\/\\?\/[^"\\ ]+?\.mp4[^"\\ ]*/g)];
    for (const h of hits) {
      const u = h[0].replace(/\\\//g, "/");
      if (/^https?:\/\//.test(u)) return u;
    }
    return null;
  }

  function igFetchMedia(shortcode) {
    return new Promise((resolve, reject) => {
      const send = gmRequestFunction();
      if (!send) { reject(new Error("no gm request")); return; }
      const tk = igTokens();
      const site = igSiteData() || {};
      const haste = igHasteParams();
      const dtsg = tk.dtsg || "";
      const jazoest = dtsg ? "2" + [...dtsg].reduce((s, c) => s + c.charCodeAt(0), 0) : "";
      const rand6 = () => Math.floor(Math.random() * 2 ** 31).toString(36).padStart(6, "0");
      const body = new FormData();
      const fields = {
        av: igCookie("ds_user_id") || "0",
        fb_api_caller_class: "RelayModern",
        fb_api_req_friendly_name: "PolarisPostActionLoadPostQueryShortcodeQuery",
        server_timestamps: "true",
        doc_id: "30469030499366397",
        lsd: tk.lsd || "",
        fb_dtsg: dtsg,
        __hs: site.haste_session || "",
        __hsi: site.hsi || "",
        __rev: site.client_revision || "",
        __spin_r: site.__spin_r || "",
        __spin_b: site.__spin_b || "",
        __spin_t: site.__spin_t || "",
        __comet_req: site.comet_env || "",
        ...haste,
        __ccg: "EXCELLENT",
        dpr: "3",
        jazoest,
        __user: "0", __a: "1", __d: "www", __req: "1",
        __s: `${rand6()}:${rand6()}:${rand6()}`,
        __crn: "comet.igweb.PolarisProfilePostsTabRoute",
        variables: JSON.stringify({shortcode, "__relay_internal__pv__PolarisLinksInMediaEnabledrelayprovider": true}),
      };
      Object.entries(fields).forEach(([k, v]) => body.append(k, v == null ? "" : String(v)));
      send({
        method: "POST",
        url: location.origin + "/api/graphql",
        headers: {
          "Dpr": "3",
          "Sec-Ch-Dpr": "3",
          "Viewport-Width": "3840",
          "Sec-Ch-Viewport-Width": "3840",
          "X-IG-App-ID": tk.appId || "936619743392459",
          "X-CSRFToken": igCookie("csrftoken") || "",
          "X-Fb-Friendly-Name": "PolarisPostActionLoadPostQueryShortcodeQuery",
          "X-Fb-Lsd": tk.lsd || "",
          "X-Bloks-Version-ID": tk.bloks || "",
          "X-Asbd-ID": "359341",
          "X-Fb-Entry-Nonce": tk.nonce || "",
        },
        data: body,
        onload: (resp) => {
          try {
            const obj = JSON.parse(resp.responseText || resp.response || "");
            const media = obj?.data?.xdt_api__v1__media__shortcode__web_info?.items?.[0]
              || obj?.data?.shortcode_media || obj?.data?.media || null;
            if (media) resolve(media); else reject(new Error("media not found"));
          } catch (e) { reject(e); }
        },
        onerror: () => reject(new Error("graphql network error")),
      });
    });
  }

  // 返回 {url, shortcode, title} 或 null。
  async function igResolveDirect(url) {
    const shortcode = igShortcode(url);
    if (shortcode) {
      try {
        const media = await igFetchMedia(shortcode);
        const v = igBestVideo(media);
        if (v) return {url: v.url, shortcode, title: (media.caption && media.caption.text) || ""};
      } catch (_) { /* 继续往下兜底 */ }
    }
    const visible = igVisibleVideoUrl();
    if (visible) return {url: visible, shortcode: shortcode || "", title: ""};
    const embedded = igScanEmbedded();
    return embedded ? {url: embedded, shortcode: shortcode || "", title: ""} : null;
  }

  function igFetchBlob(url) {
    return fetch(url)
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.blob(); })
      .catch(() => new Promise((resolve, reject) => {
        const send = gmRequestFunction();
        if (!send) { reject(new Error("blob network error")); return; }
        send({ method: "GET", url, responseType: "arraybuffer",
          onload: (r) => (r.response ? resolve(new Blob([r.response])) : reject(new Error("empty response"))),
          onerror: () => reject(new Error("blob network error")) });
      }));
  }

  // ── Persistence (collapsed state, button position, rating note) ────────
  function readCollapsed() {
    try { return typeof GM_getValue === "function" ? GM_getValue("collapsed", false) === true : false; } catch (_) { return false; }
  }

  function writeCollapsed(value) {
    try { if (typeof GM_setValue === "function") GM_setValue("collapsed", !!value); } catch (_) { /* optional */ }
  }

  // How many files the script saved, and where the rating note stands
  // (asked after 3 saves, once more after 15 if the answer was "Not now").
  function readValue(key, fallback) {
    try { return typeof GM_getValue === "function" ? GM_getValue(key, fallback) : fallback; } catch (_) { return fallback; }
  }

  function writeValue(key, value) {
    try { if (typeof GM_setValue === "function") GM_setValue(key, value); } catch (_) { /* optional */ }
  }

  // Where the user dragged the button: a side and a distance from the
  // bottom, kept separately for phone-sized and desktop layouts. Defaults
  // clear the bottom navigation bars of the mobile sites.
  const DEFAULT_DOCK = Object.freeze({compact: {side: "right", bottom: 96}, wide: {side: "right", bottom: 16}});

  function readDock(mode) {
    let saved = null;
    try { saved = typeof GM_getValue === "function" ? GM_getValue("dock", null) : null; } catch (_) { saved = null; }
    const entry = saved && typeof saved === "object" ? saved[mode] : null;
    const fallback = DEFAULT_DOCK[mode];
    if (!entry || (entry.side !== "left" && entry.side !== "right") || !Number.isFinite(entry.bottom)) return Object.assign({}, fallback);
    return {side: entry.side, bottom: Math.max(0, Math.min(2000, Math.round(entry.bottom)))};
  }

  function writeDock(mode, value) {
    try {
      if (typeof GM_setValue !== "function") return;
      const saved = (typeof GM_getValue === "function" && GM_getValue("dock", null)) || {};
      GM_setValue("dock", Object.assign({}, typeof saved === "object" ? saved : {}, {[mode]: {side: value.side, bottom: value.bottom}}));
    } catch (_) { /* optional */ }
  }

  // ── UI ─────────────────────────────────────────────────────────────────
  const STYLE = `
    :host { all: initial; color-scheme: dark; }
    * { box-sizing: border-box; }
    .root { position: relative; font: 600 14px/1.35 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; color: #f1f5f9; }
    .dock { display: flex; align-items: stretch; gap: 6px; max-width: calc(100vw - 32px); padding: 6px; border: 1px solid rgba(148,163,184,.28); border-radius: 16px; background: rgba(9,11,17,.96); box-shadow: 0 16px 38px rgba(0,0,0,.42), 0 0 24px rgba(99,102,241,.2); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
    .brand { display: flex; flex-direction: column; justify-content: center; min-width: 84px; padding: 4px 8px 4px 10px; white-space: nowrap; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
    .brand strong { font-size: 14px; letter-spacing: -.02em; background: linear-gradient(110deg,#f7f9ff,#7771ff 55%,#3dd6f5); -webkit-background-clip: text; background-clip: text; color: transparent; }
    .brand small { max-width: 116px; overflow: hidden; color: #94a3b8; font-size: 10px; font-weight: 600; text-overflow: ellipsis; }
    .actions { display: flex; align-items: stretch; gap: 5px; }
    .btn, .action { display: inline-flex; min-height: 44px; align-items: center; justify-content: center; gap: 6px; padding: 0 14px; border: 1px solid transparent; border-radius: 11px; color: #fff; font: inherit; font-weight: 800; letter-spacing: .01em; text-decoration: none; cursor: pointer; transition: filter .15s ease, transform .15s ease; -webkit-tap-highlight-color: transparent; }
    .btn-primary, .action-mp4, .action-playlist { background: linear-gradient(135deg,#6862f6,#497fee); }
    .action-mp3 { background: linear-gradient(135deg,#0891b2,#06b6d4); color: #03151a; }
    .btn-ghost { background: transparent; border-color: rgba(148,163,184,.3); color: #cbd5e1; }
    .btn-icon { min-width: 34px; padding: 0 8px; background: transparent; color: #94a3b8; }
    @media (hover: hover) { .btn:hover, .action:hover { filter: brightness(1.1); transform: translateY(-1px); } .card:hover { border-color: #7771ff; background: rgba(99,102,241,.16); transform: translateY(-1px); } }
    .btn:focus-visible, .action:focus-visible, .card:focus-visible, a:focus-visible { outline: 3px solid #f8b84e; outline-offset: 2px; }
    .collapsed-pill { width: 48px; height: 48px; border-radius: 50%; padding: 0; font-size: 20px; box-shadow: 0 10px 28px rgba(0,0,0,.45); }
    .panel { position: absolute; right: 0; bottom: calc(100% + 10px); width: min(360px, calc(100vw - 32px)); max-height: min(72vh, 620px); display: flex; flex-direction: column; border: 1px solid rgba(148,163,184,.28); border-radius: 18px; background: rgba(9,11,17,.98); box-shadow: 0 22px 48px rgba(0,0,0,.5); overflow: hidden; }
    .panel[hidden], .scrim[hidden] { display: none; }
    .root.left .panel { right: auto; left: 0; }
    .root.below .panel { bottom: auto; top: calc(100% + 10px); }
    .scrim { position: fixed; inset: 0; background: rgba(2,6,23,.5); }
    .hl { position: fixed; z-index: 1; border: 3px solid #8b87ff; border-radius: 14px; box-shadow: 0 0 0 4px rgba(139,135,255,.25); pointer-events: none; opacity: 0; transition: opacity .25s ease; }
    .hl.on { opacity: 1; }
    .paste { display: flex; gap: 8px; margin-top: 12px; }
    .paste input { flex: 1; min-width: 0; min-height: 44px; padding: 0 12px; border: 1px solid rgba(148,163,184,.35); border-radius: 11px; background: rgba(15,23,42,.9); color: #f8fafc; font: 600 16px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif; }
    .paste input:focus { outline: 3px solid #f8b84e; outline-offset: 1px; }
    .hint { margin: 0; font-size: 12.5px; color: #cbd5e1; }
    .fab { position: relative; width: 56px; height: 56px; padding: 0; border-radius: 50%; font-size: 15px; font-weight: 850; touch-action: none; user-select: none; -webkit-user-select: none; box-shadow: 0 10px 28px rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.12) inset; }
    .fab .ico { font-size: 24px; line-height: 1; }
    .fab.ring::before { content: ""; position: absolute; inset: -4px; border-radius: 50%; background: conic-gradient(#3dd6f5 calc(var(--p, 0) * 1turn), rgba(148,163,184,.25) 0); -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px)); mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px)); }
    .root.compact.open .dock { display: none; }
    .root.compact .dock { padding: 0; border: 0; background: transparent; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; }
    .root.compact .panel { position: fixed; left: 0; right: 0; top: auto; bottom: 0; width: auto; max-height: min(82vh, 640px); max-height: min(82dvh, 640px); border-radius: 20px 20px 0 0; border-bottom: 0; padding-bottom: env(safe-area-inset-bottom, 0px); }
    .root.compact .panel::before { content: ""; display: block; flex: none; width: 40px; height: 4px; margin: 8px auto 0; border-radius: 4px; background: rgba(148,163,184,.45); }
    .root.compact .head { padding-top: 10px; }
    .root.compact .head .btn-icon { min-width: 44px; font-size: 18px; }
    .root.compact .grid { grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 8px; }
    .root.compact .card { min-height: 64px; }
    .root.compact .foot { padding-bottom: 12px; }
    .head { display: flex; align-items: flex-start; gap: 10px; padding: 14px 14px 10px; border-bottom: 1px solid rgba(148,163,184,.14); }
    .head .meta { flex: 1; min-width: 0; }
    .title { margin: 0; font-size: 14px; font-weight: 800; color: #f8fafc; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
    .sub { margin-top: 3px; font-size: 11px; font-weight: 600; color: #94a3b8; }
    .body { padding: 12px 14px; overflow-y: auto; }
    .section + .section { margin-top: 14px; }
    .section h4 { margin: 0 0 8px; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #94a3b8; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 7px; }
    .card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-height: 58px; padding: 9px 10px; border: 1px solid rgba(148,163,184,.22); border-radius: 12px; background: rgba(30,41,59,.55); color: #f8fafc; font: inherit; text-align: left; cursor: pointer; transition: border-color .15s ease, background .15s ease, transform .15s ease; }
    .card .q { font-size: 15px; font-weight: 850; }
    .card .s { font-size: 11px; font-weight: 600; color: #94a3b8; }
    .card .top { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; }
    .card .badge { padding: 1px 5px; border-radius: 6px; background: rgba(61,214,245,.16); color: #67e8f9; font-size: 9px; font-weight: 800; white-space: nowrap; }
    .card.locked { border-style: dashed; background: rgba(245,158,11,.06); }
    .card.locked .q { color: #e2e8f0; }
    .card.locked .s { color: #fbbf24; }
    .note { margin: 12px 0 0; font-size: 11px; color: #94a3b8; }
    .note a, .foot a { color: #a5b4fc; }
    .foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px 10px; padding: 10px 14px; border-top: 1px solid rgba(148,163,184,.14); font-size: 11px; color: #94a3b8; }
    .foot-links { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
    .status-line { font-size: 12px; color: #cbd5e1; text-align: center; font-variant-numeric: tabular-nums; min-height: 1.4em; }
    .steps { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); list-style: none; margin: 4px 0 12px; padding: 0; font-size: 10.5px; font-weight: 750; }
    .steps li { position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px; color: #64748b; }
    .steps li + li::after { content: ""; position: absolute; top: calc(5px - 1px); right: calc(50% + 9px); width: calc(100% - 18px); height: 2px; border-radius: 2px; background: currentColor; opacity: .5; }
    .steps i { display: block; width: 10px; height: 10px; border-radius: 50%; border: 2px solid currentColor; }
    .steps [data-state=done] { color: #cbd5e1; }
    .steps [data-state=done] i { background: currentColor; }
    .steps [data-state=current] { color: #8b87ff; }
    .steps [data-state=current] i { background: currentColor; animation: pulse 1.3s ease-in-out infinite; }
    .track { position: relative; height: 8px; margin: 0 0 9px; border-radius: 99px; background: rgba(148,163,184,.18); overflow: hidden; }
    .bar { position: relative; height: 100%; width: 0; border-radius: 99px; background: linear-gradient(90deg,#6862f6,#3dd6f5); transition: width .95s linear; overflow: hidden; }
    .bar.waiting { width: 36%; transition: none; animation: slide 1.35s cubic-bezier(.45,0,.55,1) infinite; }
    .bar.working::after, .bar.measured::after { content: ""; position: absolute; inset: 0; }
    .bar.working::after { background-image: repeating-linear-gradient(-45deg, rgba(255,255,255,.3) 0 8px, rgba(255,255,255,0) 8px 16px); background-size: 22.6px 22.6px; animation: stripes .7s linear infinite; }
    .bar.measured::after { background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.38), rgba(255,255,255,0)); transform: translateX(-100%); animation: sheen 1.6s ease-in-out infinite; }
    .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .row .btn { flex: 1 1 auto; min-height: 40px; }
    .error { padding: 10px 12px; border: 1px solid rgba(248,113,113,.35); border-radius: 12px; background: rgba(127,29,29,.25); color: #fecaca; font-size: 12.5px; }
    .rate { margin-top: 10px; padding: 9px 11px; border-radius: 12px; background: rgba(99,102,241,.14); font-size: 12px; color: #c7d2fe; }
    .rate a { color: #67e8f9; font-weight: 800; }
    .note .linkbtn { padding: 0; border: 0; background: none; color: #a5b4fc; font: inherit; text-decoration: underline; cursor: pointer; }
    /* A 44 px tap area without growing the line: padding cancelled by the margin. */
    .compact .note .linkbtn { display: inline-block; min-height: 44px; line-height: 44px; padding: 0 8px 0 0; margin: 0; }
    .rate .linkbtn { padding: 0; border: 0; background: none; color: #94a3b8; font: inherit; text-decoration: underline; cursor: pointer; }
    .result-ok { padding: 10px 12px; border: 1px solid rgba(74,222,128,.32); border-radius: 12px; background: rgba(20,83,45,.25); color: #bbf7d0; font-size: 12.5px; }
    .spinner { width: 26px; height: 26px; margin: 10px auto; border: 3px solid rgba(148,163,184,.25); border-top-color: #7771ff; border-radius: 50%; animation: spin .8s linear infinite; }
    .center { text-align: center; color: #94a3b8; font-size: 12px; }
    @keyframes slide { 0% { transform: translateX(-105%); } 100% { transform: translateX(285%); } }
    @keyframes stripes { to { background-position: 22.6px 0; } }
    @keyframes sheen { to { transform: translateX(100%); } }
    @keyframes pulse { 0% { box-shadow: 0 0 0 0 rgba(139,135,255,.55); } 100% { box-shadow: 0 0 0 7px rgba(139,135,255,0); } }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (max-width: 380px) { .brand { min-width: 72px; } .brand small { max-width: 84px; } .btn, .action { padding: 0 11px; } }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } .bar.waiting { width: 100%; opacity: .45; } }
  `;

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : String(value));
    }
    for (const child of [].concat(children || [])) if (child) node.append(child);
    return node;
  }

  function externalLink(href, text, className) {
    const a = el("a", {class: className, href, target: "_blank", rel: "noopener noreferrer", text});
    a.referrerPolicy = "no-referrer";
    return a;
  }

  function createAction(targetPage, sourceUrl, output) {
    const anchor = externalLink(targetUrl(targetPage, sourceUrl, output),
      output === "playlist" ? "Open playlist" : output.toUpperCase(), "action action-" + output);
    anchor.setAttribute("aria-label", output === "playlist"
      ? "Open this YouTube playlist in Mark"
      : "Open this " + targetPage.name + " page in Mark with " + output.toUpperCase() + " first");
    return anchor;
  }

  function isIosDevice(nav) {
    const n = nav || (typeof navigator === "object" && navigator) || {};
    const ua = String(n.userAgent || "");
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    const platform = String(n.platform || "");
    return /Mac/i.test(platform || ua) && Number(n.maxTouchPoints || 0) > 1;
  }

  // Phone-sized screens get a round button and a bottom sheet.
  function compactLayout() {
    try { return window.matchMedia("(max-width: 640px), (pointer: coarse) and (max-width: 1024px)").matches; } catch (_) { return false; }
  }

  function makeWidget(matchedPage, currentUrl) {
    const host = el("div", {id: WIDGET_ID, "data-platform": matchedPage.platform, "data-workflow": matchedPage.workflow});
    for (const [prop, value] of [["position", "fixed"], ["display", "block"], ["z-index", "2147483647"]]) {
      host.style.setProperty(prop, value, "important");
    }
    const shadow = host.attachShadow({mode: "open"});
    const root = el("div", {class: "root"});
    shadow.append(el("style", {text: STYLE}), root);

    const inPage = matchedPage.workflow !== "playlist" && !!gmRequestFunction();
    const state = {
      busy: false, keepView: false, open: false, collapsed: readCollapsed(), token: 0, info: null, choices: null,
      dockLabel: "", progress: null, primaryButton: null, dragged: false, tapAt: 0, flashTimer: 0,
      // What the panel works on: the page itself, or on a feed the clip
      // picked when the panel opens (or a pasted link).
      target: matchedPage.feed ? null : {url: sourceUrlFor(currentUrl, matchedPage), page: matchedPage},
      mode: compactLayout() ? "compact" : "wide",
    };
    state.dock = readDock(state.mode);

    const scrim = el("div", {class: "scrim", hidden: true, "aria-hidden": "true", onclick: () => closePanel()});
    const highlight = el("div", {class: "hl", "aria-hidden": "true"});
    const panel = el("section", {class: "panel", hidden: true, role: "dialog", "aria-label": "Mark download for " + matchedPage.name});
    const dock = el("div", {class: "dock", role: "group", "aria-label": "Mark shortcuts for " + matchedPage.name});
    root.append(scrim, highlight, panel, dock);

    const targetPage = () => (state.target ? state.target.page : matchedPage);
    const primaryOutput = () => targetPage().outputs[0];
    const defaultLabel = () => (targetPage().outputs === AUDIO_ONLY ? t("Download MP3") : t("Download"));
    const compactUi = () => state.mode === "compact" && inPage;

    function place() {
      const side = state.dock.side === "left" ? "left" : "right";
      const bottom = Math.max(0, Math.min(state.dock.bottom, window.innerHeight - 72));
      host.style.removeProperty(side === "left" ? "right" : "left");
      host.style.setProperty(side, compactUi() ? "12px" : "16px", "important");
      host.style.setProperty("bottom", "calc(" + bottom + "px + env(safe-area-inset-bottom, 0px))", "important");
      root.classList.toggle("compact", compactUi());
      root.classList.toggle("left", side === "left");
    }

    // Drag the button up or down and to either side; a tap still opens it.
    // The tap is handled on pointerup: some mobile browsers drop the click
    // that should follow a touch right after a drag. `click` stays for the
    // keyboard (Enter/Space) and is ignored right after a handled tap.
    function makeDraggable(handle, onTap) {
      let start = null;
      handle.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        start = {x: event.clientX, y: event.clientY, bottom: state.dock.bottom, moved: false, id: event.pointerId};
        // Captured from the start: a quick flick leaves the round button
        // before the first move event arrives.
        try { handle.setPointerCapture(event.pointerId); } catch (_) { /* optional */ }
      });
      handle.addEventListener("pointermove", (event) => {
        if (!start || event.pointerId !== start.id) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (!start.moved && Math.hypot(dx, dy) < 8) return;
        start.moved = true;
        event.preventDefault();
        const max = Math.max(0, window.innerHeight - host.offsetHeight - 8);
        state.dock = {side: event.clientX < window.innerWidth / 2 ? "left" : "right", bottom: Math.max(0, Math.min(max, Math.round(start.bottom - dy)))};
        place();
      });
      const end = (event) => {
        if (!start || event.pointerId !== start.id) return;
        if (start.moved) {
          state.dragged = true;
          writeDock(state.mode, state.dock);
          setTimeout(() => { state.dragged = false; }, 0);
        } else if (onTap && event.type === "pointerup") {
          state.tapAt = Date.now();
          onTap();
        }
        start = null;
      };
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    }

    function toggle() {
      if (state.open) closePanel();
      else openPanel();
    }

    function clickUnlessTapped(action) {
      return () => {
        if (state.dragged || Date.now() - state.tapAt < 600) return;
        action();
      };
    }

    function paintFab() {
      const button = state.primaryButton;
      if (!button || !button.classList.contains("fab")) return;
      const label = state.dockLabel === t("✓ Saved") ? "✓" : state.dockLabel;
      button.replaceChildren(label ? document.createTextNode(label) : el("span", {class: "ico", "aria-hidden": "true", text: "↓"}));
      const measured = typeof state.progress === "number";
      button.classList.toggle("ring", measured);
      if (measured) button.style.setProperty("--p", String(state.progress));
      else button.style.removeProperty("--p");
    }

    function renderDock() {
      dock.replaceChildren();
      state.primaryButton = null;
      place();
      if (compactUi()) {
        state.primaryButton = el("button", {
          class: "btn btn-primary fab", type: "button", "aria-haspopup": "dialog", "aria-expanded": String(state.open),
          "aria-label": matchedPage.feed ? "Mark: download the " + matchedPage.name + " clip on screen" : "Mark: download this " + matchedPage.name + " media",
          onclick: clickUnlessTapped(toggle),
        });
        makeDraggable(state.primaryButton, toggle);
        dock.append(state.primaryButton);
        paintFab();
        return;
      }
      if (state.collapsed) {
        dock.style.padding = "0";
        dock.style.border = "0";
        dock.style.background = "transparent";
        dock.style.boxShadow = "none";
        const expand = () => { state.collapsed = false; writeCollapsed(false); renderDock(); };
        const pill = el("button", {
          class: "btn btn-primary collapsed-pill", type: "button", "aria-label": "Show Mark download button", text: "↓",
          onclick: clickUnlessTapped(expand),
        });
        makeDraggable(pill, expand);
        dock.append(pill);
        return;
      }
      dock.removeAttribute("style");
      const brand = el("div", {class: "brand", title: t("Drag to move")}, [el("strong", {text: "↓ Mark"}), el("small", {text: matchedPage.feed ? t("{0} feed", matchedPage.name) : matchedPage.name})]);
      makeDraggable(brand);
      const actions = el("div", {class: "actions"});
      if (inPage) {
        state.primaryButton = el("button", {
          class: "btn btn-primary", type: "button", "aria-expanded": String(state.open), "aria-haspopup": "dialog",
          text: state.dockLabel || defaultLabel(), onclick: toggle,
        });
        actions.append(state.primaryButton);
      } else {
        for (const output of matchedPage.outputs) actions.append(createAction(matchedPage, sourceUrlFor(currentUrl, matchedPage), output));
      }
      actions.append(el("button", {
        class: "btn btn-icon", type: "button", title: t("Minimize"), "aria-label": "Minimize the Mark button", text: "–",
        onclick: () => { closePanel(); state.collapsed = true; writeCollapsed(true); renderDock(); },
      }));
      dock.append(brand, actions);
    }

    function header(titleText, subText) {
      return el("div", {class: "head"}, [
        el("div", {class: "meta"}, [el("p", {class: "title", text: titleText}), subText ? el("div", {class: "sub", text: subText}) : null]),
        el("button", {class: "btn btn-icon", type: "button", "aria-label": t("Close"), text: "✕", onclick: closePanel}),
      ]);
    }

    function footer() {
      return el("div", {class: "foot"}, [
        el("span", {text: t("Mark · 一键下载 · H.264 优先")}),
      ]);
    }

    function positionPanel() {
      if (compactUi()) {
        root.classList.remove("below");
        panel.style.removeProperty("max-height");
        return;
      }
      const r = host.getBoundingClientRect();
      const below = r.top < 300 && window.innerHeight - r.bottom > r.top;
      root.classList.toggle("below", below);
      const room = below ? window.innerHeight - r.bottom - 26 : r.top - 26;
      panel.style.maxHeight = Math.max(160, Math.min(620, Math.round(window.innerHeight * 0.72), room)) + "px";
    }

    function show(children) {
      panel.replaceChildren(...children);
      panel.hidden = !state.open;
      scrim.hidden = !(state.open && compactUi());
      root.classList.toggle("open", state.open);
      if (state.open) positionPanel();
    }

    // Briefly outlines the clip the panel is about to work on.
    function flash(target) {
      const r = target.getBoundingClientRect();
      Object.assign(highlight.style, {left: (r.left - 4) + "px", top: (r.top - 4) + "px", width: (r.width + 8) + "px", height: (r.height + 8) + "px"});
      highlight.classList.add("on");
      clearTimeout(state.flashTimer);
      state.flashTimer = setTimeout(() => highlight.classList.remove("on"), 1400);
    }

    function openPanel() {
      state.open = true;
      if (matchedPage.feed && !state.busy) {
        const found = findFeedTarget(matchedPage.platform, document);
        if (found && found.el) flash(found.el);
        if (!found || !found.url) {
          renderDock();
          showLinkPrompt(found ? "unreadable" : "gone");
          return;
        }
        if (!state.target || state.target.url !== found.url) {
          state.target = {url: found.url, page: pageFor(found.url)};
          state.choices = null;
          state.info = null;
          state.keepView = false;
          state.dockLabel = "";
          state.progress = null;
        }
      }
      renderDock();
      if (state.keepView) show(Array.from(panel.children));   // progress, result or error stays put
      else if (state.choices) showChoices();
      else loadFormats();
    }

    // Closing only hides the panel: a running job keeps going, the dock
    // button shows its progress, and the file is still saved when ready.
    function closePanel() {
      state.open = false;
      panel.hidden = true;
      scrim.hidden = true;
      root.classList.remove("open");
      renderDock();
    }

    function setDockLabel(label, fraction) {
      state.dockLabel = label;
      state.progress = typeof fraction === "number" ? fraction : null;
      if (!state.primaryButton) return;
      if (state.primaryButton.classList.contains("fab")) paintFab();
      else state.primaryButton.textContent = label || defaultLabel();
    }

    // A clip is on screen but the site doesn't expose its link (TikTok's
    // mobile web feed), or the clip scrolled away: ask for the link instead.
    function showLinkPrompt(reason) {
      state.keepView = false;
      const input = el("input", {type: "url", inputmode: "url", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "https://…", "aria-label": t("Video link")});
      const message = el("p", {class: "hint", role: "status"});
      const use = () => {
        const value = input.value.trim();
        const pasted = pageFor(value);
        if (!pasted || pasted.workflow === "playlist") {
          message.textContent = t("That isn’t a supported video link.");
          return;
        }
        state.target = {url: sourceUrlFor(value, pasted), page: pasted};
        state.choices = null;
        state.info = null;
        loadFormats();
      };
      input.addEventListener("keydown", (event) => { if (event.key === "Enter") use(); });
      const text = reason === "unreadable"
        ? t("{0} doesn’t show which clip is playing on this page. Tap Share → Copy link on the clip and paste it here:", matchedPage.name)
        : t("Scroll until the clip is on screen and try again, or paste its link:");
      show([header(matchedPage.name, t("Which clip?")),
        el("div", {class: "body"}, [el("p", {class: "hint", text}), el("div", {class: "paste"}, [input, el("button", {class: "btn btn-primary", type: "button", text: t("Go"), onclick: use})]), message]),
        footer()]);
    }

    function showError(error, retry) {
      state.keepView = true;
      const actions = el("div", {class: "row"});
      if (retry) actions.append(el("button", {class: "btn btn-primary", type: "button", text: error && error.refreshFormats ? t("Refresh formats") : t("Try again"), onclick: retry}));
      show([header(state.info ? state.info.title || targetPage().name : targetPage().name),
        el("div", {class: "body"}, [el("div", {class: "error", role: "alert", text: (error && error.message) || t("Something went wrong.")}), actions]),
        footer()]);
    }

    function openSupporter() {
      // 付费入口已移除（Mark 版）
    }

    function supporterLink(text, className) {
      return el("span", {class: className || "", text: text});
    }

    function onReturn() {
      // 付费会话回查逻辑已移除（Mark 版）
      if (!state.open || !state.target || state.busy) return;
      state.choices = null;
      state.info = null;
      loadFormats();
    }

    async function loadFormats() {
      const token = ++state.token;
      state.keepView = false;
      show([header(targetPage().name, t("Finding the real formats…")),
        el("div", {class: "body"}, [el("div", {class: "spinner", "aria-hidden": "true"}), el("p", {class: "center", text: t("Checking this link on Mark")})]),
        footer()]);
      // Instagram / 抖音：优先走本站直连 CDN，取不到再回退后端。
      const directPlatform = targetPage().platform;
      if (directPlatform === "instagram" || directPlatform === "douyin") {
        try {
          const direct = directPlatform === "douyin" ? await dyResolveDirect(state.target.url) : await igResolveDirect(state.target.url);
          if (token !== state.token) return;
          if (direct) {
            state.info = {title: direct.title || targetPage().name};
            state.choices = [{
              key: directPlatform + "-direct", family: "video", format: "mp4",
              directUrl: direct.url, shortcode: direct.shortcode,
              title: "原画质 MP4", h264: true, codec: "",
            }];
            showChoices();
            return;
          }
        } catch (_) { /* 回退到后端 */ }
      }
      try {
        const data = await apiGet("/api/video-info?url=" + encodeURIComponent(state.target.url) + "&intent=" + primaryOutput(), 60000);
        if (token !== state.token) return;
        state.info = data;
        state.choices = normalizeChoices(data);
        showChoices();
      } catch (error) {
        if (token !== state.token) return;
        showError(error, loadFormats);
      }
    }

    function choiceCard(choice) {
      const badge = qualityBadge(choice);
      const codecTag = choice.family === "video" ? (choice.h264 === false ? "HEVC/其他" : "H.264") : "";
      const sub = [formatSize(choice.sizeMb), choice.fps ? choice.fps + " fps" : "", codecTag].filter(Boolean).join(" · ") || (choice.family === "audio" ? "MP3" : "MP4");
      const label = choice.title + " " + choice.format.toUpperCase() + (choice.sizeMb ? ", " + formatSize(choice.sizeMb) : "");
      return el("button", {
        class: "card", type: "button", "aria-label": label,
        onclick: () => startJob(choice),
      }, [el("span", {class: "top"}, [el("span", {class: "q", text: choice.title}), badge ? el("span", {class: "badge", text: badge}) : null]), el("span", {class: "s", text: sub})]);
    }

    function showChoices() {
      state.keepView = false;
      const info = state.info || {};
      const choices = state.choices || [];
      const families = [["video", t("Video · MP4")], ["audio", t("Audio · MP3")]];
      if (primaryOutput() === "mp3") families.reverse();
      const sections = families
        .map(([family, heading]) => [heading, choices.filter((c) => c.family === family)])
        .filter(([, list]) => list.length)
        .map(([heading, list]) => el("div", {class: "section"}, [el("h4", {text: heading}), el("div", {class: "grid"}, list.map(choiceCard))]));
      const body = el("div", {class: "body"}, sections.length ? sections : [el("p", {class: "center", text: t("No downloadable format was found for this link.")})]);
      const sub = [targetPage().name, formatDuration(info.duration)].filter(Boolean).join(" · ");
      show([header(info.title || targetPage().name, sub), body, footer()]);
      const first = panel.querySelector(".card");
      if (first) first.focus({preventScroll: true});
    }

    async function startJob(choice) {
      const token = ++state.token;
      state.busy = true;
      state.keepView = true;
      const jobPage = targetPage();
      const sourceUrl = state.target.url;
      const title = (state.info && state.info.title) || jobPage.name;
      const steps = el("ol", {class: "steps", "aria-label": t("Download progress")},
        ["Queue", "Download", "Process", "Ready"].map((label) => el("li", {}, [el("i", {"aria-hidden": "true"}), t(label)])));
      const bar = el("div", {class: "bar waiting"});
      const track = el("div", {class: "track", role: "progressbar", "aria-label": t("Download progress"), "aria-valuemin": "0", "aria-valuemax": "100"}, [bar]);
      const line = el("p", {class: "status-line", "aria-live": "polite"});
      const extra = el("div");
      show([header(title, choice.title + " · " + choice.format.toUpperCase()), el("div", {class: "body"}, [steps, track, line, extra]), footer()]);

      let phase = "requesting";
      let since = Date.now();
      let progress = null;
      let renderedPhase = null;
      const render = () => {
        const view = progressView(phase, progress, Math.floor((Date.now() - since) / 1000), jobPage.name.replace(/ (Shorts|playlist)$/, ""), choice.format);
        Array.from(steps.children).forEach((item, index) => {
          item.dataset.state = index < view.step || phase === "ready" ? "done" : index === view.step ? "current" : "pending";
        });
        if (renderedPhase !== phase) { bar.style.transition = "none"; void bar.offsetWidth; setTimeout(() => { bar.style.transition = ""; }, 50); }
        renderedPhase = phase;
        bar.className = "bar " + view.mode;
        bar.style.width = view.mode === "measured" ? (view.fraction * 100).toFixed(1) + "%" : view.mode === "waiting" ? "" : "100%";
        if (view.mode === "measured" || view.mode === "done") track.setAttribute("aria-valuenow", String(view.mode === "done" ? 100 : Math.floor(view.fraction * 100)));
        else track.removeAttribute("aria-valuenow");
        line.textContent = view.text;
        if (phase === "ready") setDockLabel(t("✓ Saved"), 1);
        else if (view.mode === "measured") setDockLabel(Math.floor(view.fraction * 100) + "%", view.fraction);
        else setDockLabel("…", null);
      };
      const setPhase = (next, nextProgress) => {
        const merged = mergeProgress(phase, progress, next, nextProgress);
        if (merged.phase !== phase) since = Date.now();
        phase = merged.phase;
        progress = merged.progress;
        render();
      };
      render();
      const ticker = setInterval(() => { if (token === state.token) render(); else clearInterval(ticker); }, 1000);

      // 直连 CDN 流：本地抓 blob 后用 download 属性保存，不打开新标签/新网页。
      if (choice.directUrl) {
        try {
          setPhase("downloading", null);
          const blob = await igFetchBlob(choice.directUrl);
          if (token !== state.token) return;
          const objUrl = URL.createObjectURL(blob);
          const name = "Mark_" + (choice.shortcode || Date.now()) + ".mp4";
          const anchor = el("a", {href: objUrl, download: name});
          anchor.style.display = "none";
          document.documentElement.append(anchor);
          anchor.click();
          setTimeout(() => { anchor.remove(); URL.revokeObjectURL(objUrl); }, 4000);
          clearInterval(ticker);
          setPhase("ready", null);
          state.busy = false;
          saveBlobResult(objUrl, name, extra);
        } catch (error) {
          clearInterval(ticker);
          if (token !== state.token) return;
          state.busy = false;
          setDockLabel("", null);
          showError(error, () => startJob(choice));
        }
        return;
      }

      try {
        const job = await apiGet(downloadParams(choice, sourceUrl), 30000);
        if (token !== state.token) return;
        const statusPath = safeStatusPath(job.status_url);
        if (!statusPath) throw Object.assign(new Error(t("Mark returned an unexpected answer. Try again.")), {status: 0});
        const deadline = Date.now() + POLL_DEADLINE_MS;
        let misses = 0;
        while (token === state.token && Date.now() < deadline) {
          let status;
          try {
            status = await apiGet(statusPath, 20000);
            misses = 0;
          } catch (error) {
            // A dropped poll is not a failed job; the server keeps working.
            if (!error.retryable || ++misses >= 5) throw error;
            await new Promise((r) => setTimeout(r, 1000 * misses));
            continue;
          }
          if (token !== state.token) return;
          if (status.status === "ready") {
            const fileUrl = safeFileUrl(status.direct_url);
            if (!fileUrl) throw Object.assign(new Error(t("Mark returned an unexpected file link.")), {status: 0});
            setPhase("ready", null);
            state.busy = false;
            saveFile(fileUrl, extra);
            return;
          }
          setPhase(status.phase || "queued", status.progress || null);
          await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
        }
        if (token === state.token) throw Object.assign(new Error(t("This is taking unusually long. Try again or open it on Mark.")), {status: 0});
      } catch (error) {
        clearInterval(ticker);
        if (token !== state.token) return;
        state.busy = false;
        setDockLabel("", null);
        if (!state.open) { state.open = true; renderDock(); }   // surface the failure
        showError(error, error && error.refreshFormats ? () => { state.choices = null; loadFormats(); } : () => startJob(choice));
      } finally {
        if (phase === "ready") clearInterval(ticker);
      }
    }

    // The file response is Content-Disposition: attachment, so navigating to
    // it saves the file and leaves this page in place.
    function saveFile(fileUrl, container) {
      // Attached to the document (not the shadow root), so it still works if
      // the user already navigated this single-page app elsewhere.
      const anchor = el("a", {href: fileUrl, rel: "noopener noreferrer"});
      anchor.referrerPolicy = "no-referrer";
      anchor.style.display = "none";
      document.documentElement.append(anchor);
      anchor.click();
      anchor.remove();
      container.replaceChildren(
        el("div", {class: "result-ok", role: "status", text: t("✅ File ready. Your browser is saving it — check your downloads.")}),
        el("div", {class: "row"}, [
          el("button", {class: "btn btn-ghost", type: "button", text: t("Download another format"), onclick: () => { setDockLabel("", null); showChoices(); }}),
          externalLink(fileUrl, t("Didn’t start? Save again"), "btn btn-ghost"),
        ]),
      );
    }

    // 直连 blob 已通过 <a download> 落盘；只给结果提示和“再下一个”按钮，不再产生外链跳转。
    function saveBlobResult(objUrl, name, container) {
      container.replaceChildren(
        el("div", {class: "result-ok", role: "status", text: t("✅ File ready. Your browser is saving it — check your downloads.")}),
        el("div", {class: "row"}, [
          el("button", {class: "btn btn-ghost", type: "button", text: t("Download another format"), onclick: () => { setDockLabel("", null); showChoices(); }}),
        ]),
      );
    }

    // Called by boot on resize: switch between phone and desktop layouts
    // and keep the button on screen.
    function relayout() {
      const mode = compactLayout() ? "compact" : "wide";
      if (mode !== state.mode) {
        state.mode = mode;
        state.dock = readDock(mode);
        renderDock();
        if (state.open) show(Array.from(panel.children));
      } else {
        place();
        if (state.open) positionPanel();
      }
    }

    shadow.addEventListener("keydown", (event) => { if (event.key === "Escape" && state.open) closePanel(); });
    renderDock();
    host.__mark = {isBusy: () => state.busy, isOpen: () => state.open, open: openPanel, relayout, onReturn};
    return host;
  }

  const INLINE_STYLE = `
    :host { all: initial; }
    .hv { display: flex; align-items: center; justify-content: center; gap: 6px; height: 36px; min-width: 36px; padding: 0 13px 0 11px; border: 1px solid rgba(255,255,255,.55); border-radius: 18px; background: rgba(244,63,94,.52); color: #fff; font: 800 13px/1 system-ui,-apple-system,"Segoe UI",sans-serif; cursor: pointer; backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); box-shadow: 0 4px 14px rgba(15,23,42,.28); opacity: .9; transition: opacity .12s ease, filter .12s ease, transform .12s ease; }
    .hv .ico { font-size: 16px; }
    .hv:hover { opacity: 1; filter: brightness(1.06); transform: translateY(-1px); }
    .hv:focus-visible { outline: 3px solid rgba(253,164,175,.8); outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) { .hv { transition: none; } }
  `;

  // The floating "⬇ Download" button shown on the video or thumbnail under
  // the mouse (see inlineTarget). One button for the whole page, placed at
  // the top-left corner of what it is for.
  function makeInlineButton(onPick) {
    const host = el("div", {id: INLINE_ID});
    for (const [prop, value] of [["position", "fixed"], ["display", "none"], ["z-index", "2147483647"], ["left", "0"], ["top", "0"]]) {
      host.style.setProperty(prop, value, "important");
    }
    const shadow = host.attachShadow({mode: "open"});
    const button = el("button", {class: "hv", type: "button", title: t("Download this video with Mark"), "aria-label": t("Download this video with Mark")},
      [el("span", {class: "ico", "aria-hidden": "true", text: "⬇"}), el("span", {text: t("Download")})]);
    shadow.append(el("style", {text: INLINE_STYLE}), button);
    const cache = new WeakMap();
    let current = null;
    let hideTimer = 0;
    let frame = 0;
    let pointer = null;

    function hide() {
      clearTimeout(hideTimer);
      hideTimer = 0;
      current = null;
      host.style.setProperty("display", "none", "important");
    }

    function check() {
      frame = 0;
      if (!pointer) return;
      const stack = document.elementsFromPoint(pointer.x, pointer.y);
      const top = stack[0];
      if (top === host) { clearTimeout(hideTimer); hideTimer = 0; return; }
      // Never on top of Mark's own panel or button.
      const found = top && top.id === WIDGET_ID ? null : inlineTarget(stack, document, cache);
      if (!found) {
        if (current && !hideTimer) hideTimer = setTimeout(hide, 350);
        return;
      }
      clearTimeout(hideTimer);
      hideTimer = 0;
      current = found;
      const centerX = found.rect.left + found.rect.width / 2;
      const left = Math.max(70, Math.min(centerX, window.innerWidth - 70));
      const topPx = Math.max(6, Math.min(found.rect.top + 10, window.innerHeight - 46));
      host.style.setProperty("left", Math.round(left) + "px", "important");
      host.style.setProperty("top", Math.round(topPx) + "px", "important");
      host.style.setProperty("transform", "translateX(-50%)", "important");
      host.style.setProperty("display", "block", "important");
      if (!host.isConnected && document.body) document.body.appendChild(host);
    }

    const onMove = (event) => {
      pointer = {x: event.clientX, y: event.clientY};
      if (!frame) frame = requestAnimationFrame(check);
    };
    const onScroll = () => hide();
    const onLeave = () => { pointer = null; hide(); };
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const picked = current;
      hide();
      if (picked) onPick(picked.url);
    });
    document.addEventListener("mousemove", onMove, {capture: true, passive: true});
    window.addEventListener("scroll", onScroll, {capture: true, passive: true});
    document.documentElement.addEventListener("mouseleave", onLeave);
    return {
      host,
      destroy() {
        hide();
        document.removeEventListener("mousemove", onMove, {capture: true});
        window.removeEventListener("scroll", onScroll, {capture: true});
        document.documentElement.removeEventListener("mouseleave", onLeave);
        host.remove();
      },
    };
  }

  // Buttons on videos need a real mouse; phones keep the corner button.
  function hoverDevice() {
    try { return window.matchMedia("(hover: hover) and (pointer: fine)").matches; } catch (_) { return false; }
  }

  function boot() {
    let widget = null;
    let signature = "";
    let seenAt = 0;
    let probe = {el: null, at: 0, ok: false};

    // 尽早挂上抖音响应捕获钩子，避免首屏流在点击下载后才安装而错过。
    try { dyInstallHook(); } catch (_) { /* noop */ }

    // A running download or an open panel stays on screen until it is done
    // or closed, even when the page navigates or the clip scrolls away.
    const pinned = () => Boolean(widget && widget.isConnected && widget.__mark && (widget.__mark.isBusy() || widget.__mark.isOpen()));

    // Cheap check for the 750 ms loop: the full lookup runs again only when
    // the top clip changes or every 3 s.
    function feedHasClip(platform) {
      if (platform === "soundcloud") return Boolean(findFeedTarget(platform, document));
      const top = feedMedia(document, platform)[0];
      if (!top) return false;
      if (probe.el !== top.el || Date.now() - probe.at > 3000) probe = {el: top.el, at: Date.now(), ok: Boolean(findFeedTarget(platform, document))};
      return probe.ok;
    }

    function sync() {
      const currentUrl = location.href;
      let matchedPage = pageFor(currentUrl);
      if (!matchedPage && gmRequestFunction()) {
        const feed = feedPageFor(currentUrl);
        if (feed) {
          if (feedHasClip(feed.platform)) seenAt = Date.now();
          if (Date.now() - seenAt < 2500) matchedPage = feed;
        }
      }
      if (!matchedPage) {
        if (widget && !pinned()) {
          widget.remove();
          widget = null;
          signature = "";
        }
        return;
      }
      const nextSignature = currentUrl + "|" + matchedPage.platform + "|" + matchedPage.workflow;
      if (!widget || signature !== nextSignature) {
        if (pinned()) return;
        if (widget) widget.remove();
        widget = makeWidget(matchedPage, currentUrl);
        signature = nextSignature;
      }
      if (!widget.isConnected && document.body) document.body.appendChild(widget);
    }

    // Opens the panel for a clip picked with a button on a video. One job
    // runs at a time: while one is running, its progress is shown instead.
    function openTarget(url) {
      const matched = pageFor(url);
      if (!matched || matched.workflow === "playlist") return;
      if (!gmRequestFunction()) {
        window.open(targetUrl(matched, url, matched.outputs[0]), "_blank", "noopener,noreferrer");
        return;
      }
      if (widget && widget.isConnected && widget.__mark && widget.__mark.isBusy()) {
        widget.__mark.open();
        return;
      }
      if (widget) widget.remove();
      widget = makeWidget(matched, url);
      signature = "picked|" + url;
      if (document.body) document.body.appendChild(widget);
      widget.__mark.open();
    }

    let inline = null;
    const inlineWanted = () => readValue("videoButtons", true) !== false;
    if (hoverDevice() && inlineWanted()) inline = makeInlineButton(openTarget);
    if (typeof GM_registerMenuCommand === "function") {
      try {
        GM_registerMenuCommand(t("Turn the buttons on videos on/off"), () => {
          const on = !inlineWanted();
          writeValue("videoButtons", on);
          if (inline) { inline.destroy(); inline = null; }
          if (on && hoverDevice()) inline = makeInlineButton(openTarget);
        });
      } catch (_) { /* optional */ }
    }

    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener("resize", () => { if (widget && widget.__mark) widget.__mark.relayout(); });
    const onReturn = () => { if (widget && widget.__mark) widget.__mark.onReturn(); };
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") onReturn(); });
    window.addEventListener("focus", onReturn);
    setInterval(sync, 750);
  }

  const api = {
    NOBSDL_ORIGIN, VIDEO_AUDIO, pageFor, realYoutubePlaylist, sourceUrlFor, targetUrl,
    normalizeChoices, downloadParams, progressView, safeFileUrl, safeStatusPath, formatSize,
    feedPageFor, findFeedTarget, readDock, singleVideoUrl, isIosDevice, t, setLocale, pickLocale, UI_KEYS, UI_TEXT,
    apiGet, mergeProgress, inlineTarget,
  };
  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }
  boot();
})();

