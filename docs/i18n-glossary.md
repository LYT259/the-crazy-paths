# i18n glossary & translation rules

Shared contract for every hand-written UI pack in `apps/console/src/strings-*.ts`.
Source of truth for wording and shape is `ui-strings.ts` (zh-CN, ~380 keys); `strings-en.ts`
is the reference hand-written pack. zh-TW is derived at runtime by OpenCC and is **not**
maintained here.

Adding a language = new `strings-xx.ts` typed as `Strings` (missing or extra keys fail
`npm run typecheck`), one entry in `PREFERENCE_STRINGS`, one row in the registry in
`langs.ts`, and a locale fixture in `scripts/i18n-check.mjs`. `i18n-check` also fails when a
value is byte-identical to the zh-CN value outside the keep-verbatim list below — that is the
anti-laziness gate, so leave nothing untranslated on purpose.

## Register and tone

- Address the operator directly, second person singular: **tú** (es-MX), **vous** (fr-CA),
  **senza soggetto** where natural (pt-BR uses "você"), informal-but-neutral **you** (en-US).
  Turkish uses siz-form. Japanese avoids honorific excess: です/ます body style, no 尊敬語.
- Buttons, menu items and rail labels: short noun phrases or bare imperatives
  ("导出日志" → "Exportar registro" / "Exporter le journal" / "ログを出力"). No trailing
  period in controls; full sentences (with period) only in hints, descriptions and confirmations.
- Hints explain consequences; keep them under ~90 characters where the layout allows, and never
  drop a safety qualifier (dry-test lock, e-stop, speed clamp strings carry real risk information).
- Placeholders: keep every `${…}` template hole, every `%`-free interpolation and the argument
  order exactly as in zh-CN. Numbers/units are data — reorder them into the sentence if the
  language needs it, never delete them.
- Punctuation follows the target language, but keep the zh-CN separators that are inside
  technical strings untouched (e.g. `12×8m`, `1.05m`, `0.3m`, `5%`).

## Keep verbatim (do not translate)

Product & brand: `GHPaths`, `PathBlender`, `FIRST`, `FRC`, `WPILib`, `AdvantageScope`, `Choreo`,
`PathPlanner`, `GhostAuto`, `roboRIO`, `AprilTag`, `OpenAI`, `Claude`, `DeepSeek`, `Kimi`,
`macOS`, `Windows`, `Linux`, `Homebrew`, `Markdown`, `JSON`, `CSV`, `PNG`, `USB`.

Protocol & data words that are identifiers in our stack: `NT`, `NetworkTables`, `DS`,
`Driver Station`, `multi-DS`, `WPILOG`, `.traj`, `.path`, `.ghostauto`.

**Deliberate English control labels** (decided 2026-09-20, DS terminology — keep as-is in every
language): `Enable`, `Disable`, `Enable All`, `Disable All`, `Enabled`, `Not Enabled`, `YOLO`,
`2D`, `3D`, `P1`/`P2`/`P3`, `Beta`, `Stable`, `N` (the key), `Space`, `Esc`, `⌘,`, `⇧⌘Z`, `⌘Z`.

Symbols and units: `⏱`, `●`, `⚠`, `✓`, `✕`, `↓`, `⟳`, `×`, `°`, `m`, `ft`, `in`, `s`, `V`,
`ppm`, `GB`. `appName` is `GHPaths` + the localized word for the show-control console; never
translate the `GHPaths` part.

## Terminology

| zh-CN (source) | en-US | es-MX | fr-CA | tr-TR | pt-BR | he-IL | ja-JP |
|---|---|---|---|---|---|---|---|
| 演控台 | Show Control | Control de espectáculo | Contrôle du spectacle | Gösteri Kontrolu | Controle do espetáculo | שליטת מופע | ショーコントロール |
| 演出 | show | espectáculo | spectacle | gösteri | espetáculo | מופע | ショー |
| 机队 / 机器人 | fleet / robot | flota / robot | flotte / robot | filo / robot | frota / robô | צי / רובוטים | 機隊→フリート / ロボット |
| 队号 | team number | número de equipo | numéro d'équipe | takım numarası | número da equipe | מספר קבוצה | チーム番号 |
| 路径编排 | path editing | edición de rutas | édition des trajectoires | yol düzenleme | edição de trajetórias | עיצוב מסלולים | ルート編集 |
| 路径 / 轨迹 | path | ruta | trajectoire | yol | trajetória | מסלול | ルート |
| 航点 | waypoint | punto de ruta | point de passage | yol noktası | ponto de rota | נקודת מעבר | ウェイポイント |
| 停姿朝向 | heading | orientación | orientation | yön | orientação | כיוון | 方角 |
| 队形 | formation | formación | formation | dizilim | formação | תצורה | フォーメーション |
| 时间轴 | timeline | línea de tiempo | chronologie | zaman çizelgesi | linha do tempo | ציר זמן | タイムライン |
| 预演 / 本地预演 | preview / local preview | previsualización / vista previa local | prévisualisation locale | önizleme | pré-visualização local | תצוגה מקדימה | プレビュー / ローカル プレビュー |
| 部署排练 | deploy rehearsal | ensayo de despliegue | répétition de déploiement | kurulum provası | ensaio de implantação | חזרת פריסה | デプロイ リハーサル |
| 分段彩排 | segment rehearsal | ensayo por segmentos | répétition par segment | bölüm provası | ensaio por segmento | חזרת קטע | セグメント リハーサル |
| 一键回位 | one-click return | regreso automático | retour automatique | otomatik dönüş | retorno automático | חזרה אוטומטית | ワンタッチ復帰 |
| 演出时钟 | show clock | reloj del espectáculo | horloge du spectacle | gösteri saati | relógio do espetáculo | שעון המופע | ショークロック |
| 干测试锁 | dry-test lock | bloqueo de prueba en seco | verrou d'essai à sec | kuru test kilidi | bloqueio de teste seco | נעילת בדיקה יבשה | ドライテスト ロック |
| 急停 | e-stop | parada de emergencia | arrêt d'urgence | acil durdurma | parada de emergência | עצירת חירום | 非常停止 |
| 解除急停 | clear e-stop | liberar parada de emergencia | déverrouiller l'arrêt d'urgence | acil durdurmayı temizle | liberar parada de emergência | ביטול עצירת חירום | 非常停止解除 |
| 安全阶梯 | safety ladder | escalonado de seguridad | palier de sécurité | güvenlik kademesi | escalonamento de segurança | מדרג בטיחות | 安全レベル |
| 地理围栏 | geofence | cerca geográfica | barrière virtuelle | sanal çit | cerca virtual | גדר וירטואלית | ジオフェンス |
| 碰撞告警 | collision warning | alerta de colisión | alerte de collision | çarpışma uyarısı | alerta de colisão | התרעת התנגשות | 衝突警告 |
| 障碍（舞台布景） | obstacle (stage set) | obstáculo (escenografía) | obstacle (décor) | engel (sahne düzeni) | obstáculo (cenário) | מכשול (תפאורה) | 障害物（ステージ装置） |
| 规划偏差 | plan deviation | desviación del plan | écart au plan | plan sapması | desvio do plano | סטייה מהתוכנית | 計画との乖離 |
| 开演检查 / 预检 | preflight / pre-show check | revisión previa | vérification avant spectacle | gösteri öncesi kontrol | verificação prévia | בדיקה טרום-מופע | 開演前チェック |
| 录制与回放 | recording & replay | grabación y reproducción | enregistrement et relecture | kayıt ve oynatma | gravação e reprodução | הקלטה ונגינה מחדש | 録画と再生 |
| 诊断包 | diagnostics bundle | paquete de diagnóstico | paquet de diagnostic | tanı paketi | pacote de diagnóstico | חבילת אבחון | 診断パッケージ |
| 脱敏 | sanitized | desactivado de datos sensibles | anonymisé | hassas veri temizlenmiş | dados sensíveis removidos | הסרת מידע רגיש | 機微情報を除去 |
| 智能体 | agent | agente | agent | ajan | agente | סוכן | エージェント |
| 权限（AI 档） | permission | permiso | permission | izin | permissão | הרשאה | 権限 |
| 偏好设置 | Settings | Preferencias | Réglages | Tercihler | Preferências | הגדרות | 環境設定 |
| 场地 / 演出场地 | field / stage | campo / escenario | terrain / scène | saha / sahne düzeni | campo / palco | מגרש / במה | フィールド / ステージ |
| 默认舞台 | default stage | escenario predeterminado | scène par défaut | varsayılan sahne | palco padrão | במה ברירת מחדל | デフォルト ステージ |
| 单位 | units | unidades | unités | birimler | unidades | יחידות | 単位 |
| 外观 / 主题 | appearance / theme | apariencia / tema | apparence / thème | görünüm / tema | aparência / tema | מראה / ערכת נושא | 外観 / テーマ |
| 更新通道 | release channel | canal de actualizaciones | canal de mise à jour | güncelleme kanalı | canal de atualização | ערוץ עדכון | アップデート チャネル |

Add a row whenever a new key introduces a term; the packs and this table must not disagree.

### Locked in during the 2026-09-24 nine-language pass

Terms the first translation round had to decide (glossary was silent) — keep them stable:

| zh-CN term | en-US | es-MX | fr-CA | tr-TR | pt-BR | he-IL | ja-JP |
|---|---|---|---|---|---|---|---|
| 编排工具（检查器分组） | Inspector | Herramientas de trazado | Outils d'édition | Düzenleme paneli | Painel de edição | כלי העיצוב | インスペクター |
| 待演 | Armed | Armado | Prêt à jouer | Gösteriye hazır | Armado | מוכן למופע | 待機中 |
| 保持中 | Holding | Manteniendo | En maintien | Bekletiliyor | Mantendo posição | בהשהיה | ホールド中 |
| 侧幕视角 | Side stage | Coulisas | Vue latérale | Yan görünüm | Vista lateral | מבט מהצד | サイドビュー |
| AI「思考」强度 | Thinking | Razonamiento | Réflexion | Düşünme | Raciocínio | חשיבה | 思考量 |
| 技能（AI 面板） | Skills | Habilidades | Compétences | Yetenekler | Habilidades | מיומנויות | スキル |
| 预检按钮 | Preflight | Revisión | Vérification | Ön kontrol | Verificação prévia | בדיקה טרום-מופע | 開演前チェック |
| 默认舞台（内置场名） | Default stage 12×8m | Escenario predeterminado 12×8m | Scène par défaut 12×8m | Varsayılan sahne 12×8m | Palco padrão 12×8m | במה ברירת מחדל 12×8m | デフォルト ステージ 12×8m |
| 电池 | Batt | Batería | Batterie | Akü | Bateria | סוללה | バッテリー |

Punctuation as shipped: `fr-CA` keeps the French space before `:` `;` `!` `?` (Quebec
typography, applied consistently across the pack); other packs use plain ASCII spacing.
Turkish uses the circumflex where it changes reading (`tezgâh`, not `tezgah`) and ’ after
suffixes (`Tercihler’den`).

Notes: `fr-CA` renders 场地 as **scène** (not *terrain*) so the default-stage and field-map
wording stay coherent; `tr-TR` uses ’ after suffixes (Tercihler’den, WPILOG’u); `he-IL`
adjectives agree with the feminine head noun (חשיבה מהירה/רגילה/מעמיקה); `ja-JP` avoids
Simplified homographs (フィールド not 场地, 旋回角度 for turret heading).


## Layout notes (why some strings must stay short)

Rail labels and sidebar tools sit in a ~200 px column; button labels sit in fixed-height toolbars.
German-style length blow-ups are not a problem here (no German pack), but Russian/Turkish
compounds and French long nouns can overflow — prefer the shortest correct term, and let the
CSS wrap rather than truncating. `es-MX`/`pt-BR` tend to run ~20 % longer than English,
`fr-CA` ~25 %, `ja-JP` is compact, `he-IL` is compact but flips the whole layout (RTL).

## RTL (he-IL)

The UI mirrors through `dir="rtl"` on `<html>` plus logical CSS properties. Translation-side
rules: keep Latin brand tokens and file names as-is (bidi marks are handled by the browser),
do not embed directional punctuation tricks into strings, and keep `（…）`-style parentheticals
as normal parentheses — zh-CN full-width brackets read badly in Hebrew. Number+unit pairs stay
in source order (`1.05m`, not `m1.05`).
