/**
 * Argon Browser — Unified Google Material Symbols Component (Apache-2.0)
 * Self-hosted variable fonts: Rounded (default), Outlined, Sharp.
 * Uses `material-symbols` npm package synced into assets/fonts/ via scripts/sync-material-symbols.js.
 * ZERO CDN requests; falls back smoothly to inline Material Symbols SVG paths if .woff2 is not yet installed.
 */

const MATERIAL_NAME_MAP = {
  back: "arrow_back",
  forward: "arrow_forward",
  reload: "refresh",
  panelLeft: "left_panel_close",
  panelLeftOpen: "left_panel_open",
  sidebar: "left_panel_close",
  unfold: "left_panel_open",
  minimize: "remove",
  maximize: "crop_square",
  restore: "filter_none",
  close: "close",
  vpn: "vpn_lock",
  shield: "shield",
  dock: "dock_to_bottom",
  split: "splitscreen_left",
  password: "password",
  tune: "tune",
  sliders: "tune",
  settings: "settings",
  add: "add",
  search: "search",
  download: "download",
  pin: "push_pin",
  volume: "volume_up",
  muted: "volume_off",
  folder: "folder",
  play: "play_arrow",
  pause: "pause",
  globe: "language",
  dark: "dark_mode",
  sun: "light_mode",
  bookmark: "bookmark",
  history: "history",
  reader: "menu_book",
  camera: "photo_camera",
  translate: "translate",
  lock: "lock",
  rss: "rss_feed",
  pip: "picture_in_picture_alt",
  hide: "visibility_off",
  chevron: "expand_more",
  code: "code",
  sync: "sync",
  bolt: "bolt",
  prev: "chevron_left",
  next: "chevron_right",
  openTab: "open_in_new",
  store: "storefront",
  pdf: "picture_as_pdf",
  rotate: "rotate_right",
  rotateLeft: "rotate_left",
  print: "print",
  tools: "build",
  fullscreen: "fullscreen",
  person: "person",
  awake: "bedtime",
  key: "key",
  fingerprint: "fingerprint",
  devices: "devices",
  terminal: "terminal",
  send: "send",
  edit: "edit",
  palette: "palette",
  layers: "layers",
  check: "check",
  more: "more_horiz",
  extension: "extension",
  home: "home",
  work: "work",
  science: "science",
  star: "star",
  favorite: "favorite",
  music: "music_note",
  movie: "movie",
  code_blocks: "code_blocks",
  school: "school",
  shopping: "shopping_bag",
  public: "public",
  folder_open: "folder_open",
  visibility: "visibility",
  rocket: "rocket_launch",
  brush: "brush",
  sports: "sports_esports",
  finance: "account_balance",
  cloud: "cloud",
  mail: "mail",
  chat: "chat",
  calendar: "calendar_today",
  checklist: "checklist",
  map: "map",
  security: "security",
  verified: "verified_user",
  apps: "apps"
};

const ICON_CATALOG = [
  ["home", "General", "house personal dashboard start"],
  ["work", "Workspace", "briefcase office job business"],
  ["science", "Workspace", "lab research experiment beaker"],
  ["code", "Dev", "programming script brackets"],
  ["terminal", "Dev", "cli shell console"],
  ["school", "Workspace", "study learn education college"],
  ["menu_book", "Media", "read books articles docs reader"],
  ["push_pin", "Navigation", "pin favorite save"],
  ["star", "General", "favorite bookmark top"],
  ["favorite", "General", "heart like love"],
  ["bookmark", "Navigation", "save reading list"],
  ["music_note", "Media", "audio song spotify player"],
  ["movie", "Media", "video film cinema youtube"],
  ["sports_esports", "Media", "gaming games play controller"],
  ["brush", "Creative", "design art paint figma"],
  ["palette", "Creative", "color theme style"],
  ["photo_camera", "Media", "image screenshot picture"],
  ["shopping_bag", "General", "store buy amazon shop"],
  ["account_balance", "Workspace", "bank finance money"],
  ["rocket_launch", "Workspace", "startup project ship launch"],
  ["language", "Web", "globe internet browser world"],
  ["public", "Web", "earth network online"],
  ["shield", "Security", "protect adblock privacy guard"],
  ["vpn_lock", "Security", "vpn proxy tunnel encrypted"],
  ["lock", "Security", "private secret password secure"],
  ["password", "Security", "keys login credentials vault"],
  ["key", "Security", "auth token passkey"],
  ["fingerprint", "Security", "biometric hello touch id"],
  ["verified_user", "Security", "trust safe verified"],
  ["security", "Security", "shield defense"],
  ["mail", "Comms", "email inbox gmail"],
  ["chat", "Comms", "message talk slack discord"],
  ["calendar_today", "Productivity", "schedule events dates"],
  ["checklist", "Productivity", "tasks todo notes"],
  ["folder", "Files", "directory group organize"],
  ["cloud", "Web", "drive sync backup"],
  ["map", "General", "location travel maps"],
  ["bolt", "System", "fast performance ram energy"],
  ["tune", "System", "settings sliders customize"],
  ["settings", "System", "gear preferences config"],
  ["extension", "System", "addon plugin chrome"],
  ["dock_to_bottom", "Layout", "dock toolbar panel"],
  ["splitscreen_left", "Layout", "split pane dual"],
  ["left_panel_close", "Layout", "sidebar collapse fold"],
  ["left_panel_open", "Layout", "sidebar expand unfold"],
  ["picture_as_pdf", "Files", "pdf document viewer"],
  ["translate", "Web", "language localize"],
  ["rss_feed", "Web", "news feed blog"],
  ["devices", "System", "phone desktop sync handoff"],
  ["person", "Profile", "user avatar account"],
  ["bedtime", "System", "sleep dark night moon"],
  ["light_mode", "System", "sun light bright"],
  ["dark_mode", "System", "moon dark night"],
  ["layers", "Creative", "stack glass material"],
  ["apps", "Layout", "grid launcher webapps"],
  ["more_horiz", "Navigation", "overflow menu dots"],
  ["arrow_back", "Navigation", "previous back"],
  ["arrow_forward", "Navigation", "next forward"],
  ["refresh", "Navigation", "reload sync"],
  ["add", "Navigation", "plus new create"],
  ["close", "Navigation", "exit remove dismiss"],
  ["search", "Navigation", "find magnifying glass"],
  ["download", "Files", "save get file"],
  ["print", "Files", "paper printer"],
  ["build", "System", "tools wrench fix"],
  ["fullscreen", "Layout", "expand screen"],
  ["open_in_new", "Navigation", "external launch"],
  ["storefront", "Web", "shop store extensions"],
  ["edit", "Productivity", "pencil rename write"],
  ["check", "Navigation", "done confirm tick"],
  ["send", "Comms", "share handoff transfer"]
].map(([name, category, tags]) => ({ name, category, tags }));

function searchMaterialIcons(query = "") {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return ICON_CATALOG;
  return ICON_CATALOG.filter(it =>
    it.name.includes(q) ||
    it.category.toLowerCase().includes(q) ||
    it.tags.includes(q)
  );
}

const ICONS = {
  "arrow_back": "m274-450 248 248-42 42-320-320 320-320 42 42-248 248h526v60H274Z",
  "arrow_forward": "M686-450H160v-60h526L438-758l42-42 320 320-320 320-42-42 248-248Z",
  "refresh": "M480-160q-133 0-226.5-93.5T160-480q0-133 93.5-226.5T480-800q85 0 149 34.5T740-671v-129h60v254H546v-60h168q-38-60-97-97t-137-37q-109 0-184.5 75.5T220-480q0 109 75.5 184.5T480-220q83 0 152-47.5T728-393h62q-29 105-115 169t-195 64Z",
  "extension": "M180-180h560v-192l41-19q19-8 30.5-27t11.5-40q0-21.43-11.5-39.72Q800-516 781-525l-41-19v-196H539l-9-51q-5-27-24.67-45.5-19.68-18.5-45.91-18.5Q432-855 412-836.5T387-791l-9 51H181v110q55 20 89 66.78t34 105.5q0 59.72-34 107.22T180-287v107Zm11 60q-29 0-50-21t-21-51v-139q52-3 88-39t36-88q0-52-36-88.5t-87-38.4V-729q0-30 20.5-50.5T192-800h136q6.63-48.88 43.58-81.94Q408.53-915 458.74-915q49.26 0 86.45 33.06Q582.37-848.88 590-800h139q30 0 50.5 20.5T800-729v147q38 18 60.5 49.5T883-458q0 43-22.5 75T800-334v142q0 30-20.5 51T729-120H191Z",
  "download": "M480-313 287-506l43-43 120 120v-371h60v371l120-120 43 43-193 193ZM220-160q-24 0-42-18t-18-42v-143h60v143h520v-143h60v143q0 24-18 42t-42 18H220Z",
  "add": "M450-450H200v-60h250v-250h60v250h250v60H510v250h-60v-250Z",
  "remove": "M200-450v-60h560v60H200Z",
  "crop_square": "M180-180v-600h600v600H180Zm60-60h480v-480H240v480Z",
  "filter_none": "M280-280v-560h560v560H280Zm60-60h440v-440H340v440ZM160-160v-500h60v440h440v60H160Z",
  "splitscreen_left": "M113-367v-60h329v60H113Zm0 167v-60h329v60H113Zm0-333v-60h329v60H113Zm0-167v-60h329v60H113Zm496 500q-24.75 0-42.37-17.63Q549-235.25 549-260v-440q0-24.75 17.63-42.38Q584.25-760 609-760h179q24.75 0 42.38 17.62Q848-724.75 848-700v440q0 24.75-17.62 42.37Q812.75-200 788-200H609Zm0-60h179v-440H609v440Z",
  "settings": "m388-80-20-126q-19-7-40-19t-37-25l-118 54-93-164 108-79q-2-9-2.5-20.5T185-480q0-9 .5-20.5T188-521L80-600l93-164 118 54q16-13 37-25t40-18l20-127h184l20 126q19 7 40.5 18.5T669-710l118-54 93 164-108 77q2 10 2.5 21.5t.5 21.5q0 10-.5 21t-2.5 21l108 78-93 164-118-54q-16 13-36.5 25.5T592-206L572-80H388Zm48-60h88l14-112q33-8 62.5-25t53.5-41l106 46 40-72-94-69q4-17 6.5-33.5T715-480q0-17-2-33.5t-7-33.5l94-69-40-72-106 46q-23-26-52-43.5T538-708l-14-112h-88l-14 112q-34 7-63.5 24T306-642l-106-46-40 72 94 69q-4 17-6.5 33.5T245-480q0 17 2.5 33.5T254-413l-94 69 40 72 106-46q24 24 53.5 41t62.5 25l14 112Zm44-210q54 0 92-38t38-92q0-54-38-92t-92-38q-54 0-92 38t-38 92q0 54 38 92t92 38Z",
  "search": "M796-121 533-384q-30 26-70 40.5T378-329q-108 0-183-75t-75-181q0-106 75-181t182-75q106 0 180.5 75T632-585q0 43-14 83t-42 75l264 262-44 44ZM377-389q81 0 138-57.5T572-585q0-81-57-138.5T377-781q-82 0-139.5 57.5T180-585q0 81 57.5 138.5T377-389Z",
  "push_pin": "m634-448 86 77v60H510v241l-30 30-30-30v-241H240v-60l80-77v-332h-50v-60h414v60h-50v332Zm-313 77h312l-59-55v-354H380v354l-59 55Z",
  "volume_up": "M560-131v-62q97-28 158.5-107.5T780-481q0-101-61-181T560-769v-62q124 28 202 125.5T840-481q0 127-78 224.5T560-131ZM120-360v-240h160l200-200v640L280-360H120Zm420 48v-337q55 17 87.5 64T660-480q0 57-33 104t-87 64ZM420-648 307-540H180v120h127l113 109v-337Z",
  "volume_off": "M813-56 681-188q-28 20-60.5 34.5T553-131v-62q23-7 44.5-15.5T638-231L473-397v237L273-360H113v-240h156L49-820l43-43 764 763-43 44Zm-36-232-43-43q20-34 29.5-71.92Q773-440.85 773-481q0-103.32-60-184.66T553-769v-62q124 28 202 125.5T833-481q0 51-14 100t-42 93ZM643-422l-90-90v-130q47 22 73.5 66t26.5 96q0 15-2.5 29.5T643-422ZM473-592 369-696l104-104v208Zm-60 286v-150l-84-84H173v120h126l114 114Z",
  "close": "m249-207-42-42 231-231-231-231 42-42 231 231 231-231 42 42-231 231 231 231-42 42-231-231-231 231Z",
  "folder": "M140-160q-24 0-42-18.5T80-220v-520q0-23 18-41.5t42-18.5h281l60 60h339q23 0 41.5 18.5T880-680v460q0 23-18.5 41.5T820-160H140Zm0-60h680v-460H456l-60-60H140v520Z",
  "shield": "M480-81q-140-35-230-162.5T160-523v-238l320-120 320 120v238q0 152-90 279.5T480-81Zm0-62q115-38 187.5-143.5T740-523v-196l-260-98-260 98v196q0 131 72.5 236.5T480-143Z",
  "play_arrow": "M320-203v-560l440 280-440 280Zm60-109 269-171-269-171v342Z",
  "pause": "M525-200v-560h235v560H525Zm-325 0v-560h235v560H200Zm385-60h115v-440H585v440Zm-325 0h115v-440H260v440Z",
  "language": "M323-111.5Q250-143 196-197t-85-127.5Q80-398 80-482t31-156.5Q142-711 196-765t127-84.5Q396-880 480-880t157 30.5Q710-819 764-765t85 126.5Q880-566 880-482t-31 157.5Q818-251 764-197t-127 85.5Q564-80 480-80t-157-31.5ZM480-138q35-36 58.5-82.5T577-331H384q14 60 37.5 108t58.5 85Zm-85-12q-25-38-43-82t-30-99H172q38 71 88 111.5T395-150Zm171-1q72-23 129.5-69T788-331H639q-13 54-30.5 98T566-151ZM152-391h159q-3-27-3.5-48.5T307-482q0-25 1-44.5t4-43.5H152q-7 24-9.5 43t-2.5 45q0 26 2.5 46.5T152-391Zm221 0h215q4-31 5-50.5t1-40.5q0-20-1-38.5t-5-49.5H373q-4 31-5 49.5t-1 38.5q0 21 1 40.5t5 50.5Zm275 0h160q7-24 9.5-44.5T820-482q0-26-2.5-45t-9.5-43H649q3 35 4 53.5t1 34.5q0 22-1.5 41.5T648-391Zm-10-239h150q-33-69-90.5-115T565-810q25 37 42.5 80T638-630Zm-254 0h194q-11-53-37-102.5T480-820q-32 27-54 71t-42 119Zm-212 0h151q11-54 28-96.5t43-82.5q-75 19-131 64t-91 115Z",
  "dark_mode": "M480-120q-150 0-255-105T120-480q0-150 105-255t255-105q8 0 17 .5t23 1.5q-36 32-56 79t-20 99q0 90 63 153t153 63q52 0 99-18.5t79-51.5q1 12 1.5 19.5t.5 14.5q0 150-105 255T480-120Zm0-60q109 0 190-67.5T771-406q-25 11-53.67 16.5Q688.67-384 660-384q-114.69 0-195.34-80.66Q384-545.31 384-660q0-24 5-51.5t18-62.5q-98 27-162.5 109.5T180-480q0 125 87.5 212.5T480-180Z",
  "bookmark": "M200-120v-640q0-33 23.5-56.5T280-840h400q33 0 56.5 23.5T760-760v640L480-240 200-120Zm80-122 200-86 200 86v-518H280v518Z",
  "history": "M480-120q-138 0-240.5-91.5T122-440h82q14 104 92.5 172T480-200q117 0 198.5-81.5T760-480q0-117-81.5-198.5T480-760q-69 0-129 32t-101 88h110v80H120v-240h80v94q51-64 124.5-99T480-840q150 0 255 105t105 255q0 150-105 255T480-120Zm112-192L440-464v-216h80v184l128 128-56 56Z",
  "menu_book": "M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm80-120h280v-80H280v80Zm0-160h400v-80H280v80Zm0-160h400v-80H280v80Z",
  "photo_camera": "M480-260q75 0 127.5-52.5T660-440q0-75-52.5-127.5T480-620q-75 0-127.5 52.5T300-440q0 75 52.5 127.5T480-260Zm0-80q-42 0-71-29t-29-71q0-42 29-71t71-29q42 0 71 29t29 71q0 42-29 71t-71 29ZM160-120q-33 0-56.5-23.5T80-200v-480q0-33 23.5-56.5T160-760h126l74-80h240l74 80h126q33 0 56.5 23.5T880-680v480q0 33-23.5 56.5T800-120H160Z",
  "translate": "m476-80 182-480h84L924-80h-84l-43-122H603L560-80h-84ZM160-200l-56-56 202-202q-35-35-63.5-80T190-640h84q20 39 40 68t48 58q33-33 68.5-92.5T484-720H40v-80h280v-80h80v80h280v80H564q-21 72-63 148t-83 116l96 98-30 82-122-125-202 201Zm468-72h144l-72-204-72 204Z",
  "lock": "M240-80q-33 0-56.5-23.5T160-160v-400q0-33 23.5-56.5T240-640h40v-80q0-83 58.5-141.5T480-920q83 0 141.5 58.5T680-720v80h40q33 0 56.5 23.5T800-560v400q0 33-23.5 56.5T720-80H240Zm0-80h480v-400H240v400Zm240-120q33 0 56.5-23.5T560-360q0-33-23.5-56.5T480-440q-33 0-56.5 23.5T400-360q0 33 23.5 56.5T480-280ZM360-640h240v-80q0-50-35-85t-85-35q-50 0-85 35t-35 85v80Z",
  "rss_feed": "M200-120q-33 0-56.5-23.5T120-200q0-33 23.5-56.5T200-280q33 0 56.5 23.5T280-200q0 33-23.5 56.5T200-120Zm480 0q0-117-44-218.5T516-516q-76-76-177.5-120T120-680v-120q142 0 265 53t216 146q93 93 146 216t53 265H680Zm-240 0q0-67-25-124.5T346-346q-44-44-101.5-69T120-440v-120q92 0 171.5 34.5T431-431q60 60 94.5 139.5T560-120H440Z",
  "left_panel_close": "M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm120-80v-560H200v560h120Zm80 0h360v-560H400v560Zm180-160L460-480l120-120 42 42-78 78 78 78-42 42Z",
  "left_panel_open": "M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm120-80v-560H200v560h120Zm80 0h360v-560H400v560Zm144-160-56-56 64-64-64-64 56-56 120 120-120 120Z",
  "picture_in_picture_alt": "M160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720v480q0 33-23.5 56.5T800-160H160Zm0-80h640v-480H160v480Zm320-80h240v-160H480v160Z",
  "visibility_off": "m644-428-58-58q9-47-27-88t-93-32l-58-58q17-8 34.5-12t37.5-4q75 0 127.5 52.5T660-500q0 20-4 37.5T644-428Zm128 126-58-56q38-29 67.5-63.5T832-500q-50-101-143.5-160.5T480-720q-29 0-57 4t-55 12l-62-62q41-17 84-25.5t90-8.5q151 0 269 83.5T920-500q-23 59-60.5 109.5T772-302Zm20 246L624-222q-35 11-70.5 16.5T480-200q-151 0-269-83.5T40-500q21-53 53-98.5t73-81.5L56-792l56-56 736 736-56 56Z",
  "expand_more": "M480-344 240-584l56-56 184 184 184-184 56 56-240 240Z",
  "code": "M320-240 80-480l240-240 57 57-184 184 183 183-56 56Zm320 0-57-57 184-184-183-183 56-56 240 240-240 240Z",
  "sync": "M160-160v-80h110l-16-14q-52-46-73-105t-21-119q0-111 66.5-197.5T400-790v84q-72 26-116 88.5T240-478q0 45 17 87.5t53 78.5l10 10v-98h80v240H160Zm400-10v-84q72-26 116-88.5T720-482q0-45-17-87.5T650-648l-10-10v98h-80v-240h240v80H690l16 14q49 49 71.5 106.5T800-482q0 111-66.5 197.5T560-170Z",
  "bolt": "M360-80v-320H200l320-480h80l-80 320h240L440-80h-80Z",
  "chevron_left": "M560-240 320-480l240-240 56 56-184 184 184 184-56 56Z",
  "chevron_right": "M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z",
  "open_in_new": "M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h280v80H200v560h560v-280h80v280q0 33-23.5 56.5T760-120H200Zm188-212-56-56 372-372H560v-80h280v280h-80v-144L388-332Z",
  "storefront": "M160-720v-80h640v80H160Zm0 560v-240h-40v-80l40-200h640l40 200v80h-40v240h-80v-240H520v240H160Zm80-80h200v-160H240v160Zm-38-240h556l-24-120H226l-24 120Z",
  "picture_as_pdf": "M360-460h40v-80h40q17 0 28.5-11.5T480-580v-40q0-17-11.5-28.5T440-660h-80v200Zm40-120v-40h40v40h-40Zm120 120h80q17 0 28.5-11.5T640-500v-120q0-17-11.5-28.5T600-660h-80v200Zm40-40v-120h40v120h-40Zm120 40h40v-80h40v-40h-40v-40h40v-40h-80v200ZM320-240q-33 0-56.5-23.5T240-320v-480q0-33 23.5-56.5T320-880h480q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H320Zm0-80h480v-480H320v480ZM160-80q-33 0-56.5-23.5T80-160v-560h80v560h560v80H160Z",
  "rotate_right": "M480-160q-134 0-227-93t-93-227q0-134 93-227t227-93q69 0 132 28.5T720-690v-110h80v280H520v-80h168q-32-56-87.5-88T480-720q-100 0-170 70t-70 170q0 100 70 170t170 70q77 0 139-44t87-116h84q-28 106-114 173t-196 67Z",
  "rotate_left": "M440-122q-121-15-200.5-105.5T160-440q0-66 26-126.5T260-672l57 57q-38 34-57.5 79T240-440q0 88 56 155.5T440-202v80Zm80 0v-80q87-16 143.5-83T720-440q0-100-70-170t-170-70h-3l44 44-56 56-140-140 140-140 56 56-44 44h3q134 0 227 93t93 227q0 121-79.5 211.5T520-122Z",
  "print": "M640-640v-120H320v120h-80v-200h480v200h-80Zm-480 80h640-640Zm560 100q17 0 28.5-11.5T760-500q0-17-11.5-28.5T720-540q-17 0-28.5 11.5T680-500q0 17 11.5 28.5T720-460Zm-80 260v-160H320v160h320Zm80 80H240v-160H80v-240q0-51 35-85.5t85-34.5h560q51 0 85.5 34.5T880-520v240H720v160Zm80-240v-160q0-17-11.5-28.5T760-560H200q-17 0-28.5 11.5T160-520v160h80v-80h480v80h80Z",
  "build": "M756-120 537-339l84-84 219 219-84 84Zm-552 0-84-84 276-276-68-68-28 28-51-51v82l-28 28-121-121 28-28h82l-50-50 142-142q20-20 43-29t47-9q24 0 47 9t43 29l-92 92 50 50-28 28 68 68 90-90q-4-11-6.5-23t-2.5-24q0-59 40.5-99.5T701-841q15 0 28.5 3t27.5 9l-99 99 72 72 99-99q7 14 9.5 27.5T841-701q0 59-40.5 99.5T701-561q-12 0-24-2t-23-7L204-120Z",
  "fullscreen": "M120-120v-200h80v120h120v80H120Zm520 0v-80h120v-120h80v200H640ZM120-640v-200h200v80H200v120h-80Zm640 0v-120H640v-80h200v200h-80Z",
  "person": "M480-480q-66 0-113-47t-47-113q0-66 47-113t113-47q66 0 113 47t47 113q0 66-47 113t-113 47ZM160-160v-112q0-34 17.5-62.5T224-378q62-31 126-46.5T480-440q66 0 130 15.5T736-378q29 15 46.5 43.5T800-272v112H160Zm80-80h480v-32q0-11-5.5-20T700-306q-54-27-109-40.5T480-360q-56 0-111 13.5T260-306q-9 5-14.5 14t-5.5 20v32Zm240-320q33 0 56.5-23.5T560-640q0-33-23.5-56.5T480-720q-33 0-56.5 23.5T400-640q0 33 23.5 56.5T480-560Z",
  "bedtime": "M480-120q-150 0-255-105T120-480q0-150 105-255t255-105q14 0 27.5 1t26.5 3q-41 29-65.5 75.5T444-660q0 90 63 153t153 63q55 0 101-24.5t75-65.5q2 13 3 26.5t1 27.5q0 150-105 255T480-120Z",
  "key": "M280-400q-33 0-56.5-23.5T200-480q0-33 23.5-56.5T280-560q33 0 56.5 23.5T360-480q0 33-23.5 56.5T280-400Zm0 160q-100 0-170-70T40-480q0-100 70-170t170-70q67 0 121.5 33t86.5 87h352l120 120-180 180-80-60-80 60-85-60h-47q-32 54-86.5 87T280-240Zm0-80q56 0 98.5-34t56.5-86h125l58 41 82-61 71 55 75-75-40-40H435q-14-52-56.5-86T280-600q-66 0-113 47t-47 113q0 66 47 113t113 47Z",
  "fingerprint": "M481-781q106 0 200 45.5T838-604q7 9 4.5 16t-8.5 12q-6 5-14 4.5t-14-8.5q-55-78-141.5-119.5T481-741q-97 0-182 41.5T158-580q-6 9-14 10t-14-4q-7-5-8.5-12.5T126-602q62-85 155.5-132T481-781Zm0 94q135 0 232 90t97 223q0 50-35.5 83.5T688-257q-51 0-87.5-33.5T564-374q0-33-24.5-55.5T481-452q-34 0-58.5 22.5T398-374q0 97 57.5 162T604-121q9 3 12 10t1 15q-2 7-8 12t-15 3q-104-26-170-103.5T358-374q0-50 36-84t87-34q51 0 87 34t36 84q0 33 25 55.5t59 22.5q34 0 58-22.5t24-55.5q0-116-85-195t-203-79q-118 0-203 79t-85 194q0 24 4.5 60t21.5 84q3 9-.5 16T191-191q-8 3-15.5-.5T164-202q-19-54-24-96t-5-76q0-132 97-222.5T481-687Z",
  "devices": "M160-200q-33 0-56.5-23.5T80-280v-440q0-33 23.5-56.5T160-800h680v60H160q-8 0-14 6t-6 14v440h280v80H160Zm400 40q-25 0-42.5-17.5T500-220v-320q0-25 17.5-42.5T560-600h260q25 0 42.5 17.5T880-540v320q0 25-17.5 42.5T820-160H560Zm0-60h260v-320H560v320Z",
  "terminal": "M160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720v480q0 33-23.5 56.5T800-160H160Zm0-80h640v-400H160v400Zm140-40-56-56 103-104-104-104 57-56 160 160-160 160Zm180 0v-60h240v60H480Z",
  "send": "M120-160v-640l760 320-760 320Zm60-93 544-227-544-230v168l242 62-242 60v167Z",
  "edit": "M200-200h57l391-391-57-57-391 391v57Zm-80 80v-170l528-527q12-11 26.5-17t30.5-6q16 0 31 6t26 18l55 56q12 11 17.5 26t5.5 30q0 16-5.5 30.5T817-647L290-120H120Zm640-584-56-56 56 56Z",
  "tune": "M440-120v-240h80v80h320v80H520v80h-80Zm-320-80v-80h240v80H120Zm160-160v-80H120v-80h160v-80h80v240h-80Zm160-80v-80h400v80H440Zm160-160v-240h80v80h160v80H680v80h-80Zm-480-80v-80h400v80H120Z",
  "password": "M280-400q-33 0-56.5-23.5T200-480q0-33 23.5-56.5T280-560q33 0 56.5 23.5T360-480q0 33-23.5 56.5T280-400Zm0 160q-100 0-170-70T40-480q0-100 70-170t170-70q67 0 121.5 33t86.5 87h352l120 120-180 180-80-60-80 60-85-60h-47q-32 54-86.5 87T280-240Z",
  "vpn_lock": "M480-80q-139-35-229.5-159.5T160-516v-244l320-120 320 120v244q0 152-90.5 276.5T480-80Zm0-84q104-33 172-132t68-220v-189l-240-90-240 90v189q0 121 68 220t172 132Zm-80-236h160v-80q0-33-23.5-56.5T480-560q-33 0-56.5 23.5T400-480v80Zm-40 160h240v-160H360v160Z",
  "dock_to_bottom": "M120-160v-640h720v640H120Zm80-80h560v-120H200v120Zm0-200h560v-280H200v280Z",
  "palette": "M480-80q-82 0-155-31.5t-127.5-86Q143-252 111.5-325T80-480q0-83 32.5-156t88-127Q256-817 330-848.5T488-880q80 0 151 27.5t124.5 76q53.5 48.5 85 115T880-518q0 115-70 176.5T640-280h-74q-9 0-12.5 5t-3.5 11q0 12 15 34.5t15 51.5q0 50-27.5 74T480-80Z",
  "light_mode": "M440-800v-120h80v120h-80Zm0 760v-120h80v120h-80Zm360-400v-80h120v80H800Zm-760 0v-80h120v80H40Zm708-252-56-56 70-72 58 58-72 70ZM198-140l-58-58 72-70 56 56-70 72Zm564 0-70-72 56-56 72 70-58 58ZM212-692l-72-70 58-58 70 72-56 56Zm268 452q-100 0-170-70t-70-170q0-100 70-170t170-70q100 0 170 70t70 170q0 100-70 170t-170 70Z",
  "layers": "M480-118 120-398l66-50 294 228 294-228 66 50-360 280Zm0-202L120-600l360-280 360 280-360 280Z",
  "check": "M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z",
  "more_horiz": "M240-400q-33 0-56.5-23.5T160-480q0-33 23.5-56.5T240-560q33 0 56.5 23.5T320-480q0 33-23.5 56.5T240-400Zm240 0q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm240 0q-33 0-56.5-23.5T640-480q0-33 23.5-56.5T720-560q33 0 56.5 23.5T800-480q0 33-23.5 56.5T720-400Z",
  "home": "M240-200h120v-240h240v240h120v-360L480-740 240-560v360Zm-80 80v-480l320-240 320 240v480H520v-240h-80v240H160Z",
  "work": "M160-120q-33 0-56.5-23.5T80-200v-440q0-33 23.5-56.5T160-720h160v-80q0-33 23.5-56.5T400-880h160q33 0 56.5 23.5T640-800v80h160q33 0 56.5 23.5T880-640v440q0 33-23.5 56.5T800-120H160Zm240-600h160v-80H400v80Z",
  "science": "M200-120q-51 0-72.5-45.5T138-250l222-270v-240h-40q-17 0-28.5-11.5T280-800q0-17 11.5-28.5T320-840h320q17 0 28.5 11.5T680-800q0 17-11.5 28.5T640-760h-40v240l222 270q32 39 10.5 84.5T760-120H200Z",
  "star": "m354-287 126-76 126 77-33-144 111-96-146-13-58-136-58 135-146 13 111 97-33 143ZM233-120l65-281L80-590l288-25 112-265 112 265 288 25-218 189 65 281-247-149-247 149Z",
  "apps": "M240-160q-33 0-56.5-23.5T160-240q0-33 23.5-56.5T240-320q33 0 56.5 23.5T320-240q0 33-23.5 56.5T240-160Zm240 0q-33 0-56.5-23.5T400-240q0-33 23.5-56.5T480-320q33 0 56.5 23.5T560-240q0 33-23.5 56.5T480-160Zm240 0q-33 0-56.5-23.5T640-240q0-33 23.5-56.5T720-320q33 0 56.5 23.5T800-240q0 33-23.5 56.5T720-160ZM240-400q-33 0-56.5-23.5T160-480q0-33 23.5-56.5T240-560q33 0 56.5 23.5T320-480q0 33-23.5 56.5T240-400Zm240 0q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm240 0q-33 0-56.5-23.5T640-480q0-33 23.5-56.5T720-560q33 0 56.5 23.5T800-480q0 33-23.5 56.5T720-400ZM240-640q-33 0-56.5-23.5T160-720q0-33 23.5-56.5T240-800q33 0 56.5 23.5T320-720q0 33-23.5 56.5T240-640Zm240 0q-33 0-56.5-23.5T400-720q0-33 23.5-56.5T480-800q33 0 56.5 23.5T560-720q0 33-23.5 56.5T480-640Zm240 0q-33 0-56.5-23.5T640-720q0-33 23.5-56.5T720-800q33 0 56.5 23.5T800-720q0 33-23.5 56.5T720-640Z"
};

let __materialFontReady = false;

function detectMaterialSymbolsFont() {
  if (typeof document === "undefined" || !document.fonts) return false;
  for (const f of document.fonts) {
    if (/^Material Symbols/i.test(f.family) && f.status === "loaded") {
      __materialFontReady = true;
      return true;
    }
  }
  return __materialFontReady;
}

if (typeof document !== "undefined" && document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    const before = __materialFontReady;
    detectMaterialSymbolsFont();
    if (!before && __materialFontReady && typeof window !== "undefined") {
      window.dispatchEvent(new Event("argon:materialFontReady"));
    }
  }).catch(() => {});
}

function resolveMaterialName(name) {
  const key = String(name || "").trim();
  return MATERIAL_NAME_MAP[key] || key || "language";
}

function icon(name, opts = {}) {
  const glyph = resolveMaterialName(name);
  const size = opts.size === 24 ? 24 : (opts.size === 20 ? 20 : 16);
  const useFont = detectMaterialSymbolsFont() || !ICONS[glyph];

  if (useFont && typeof document !== "undefined" && __materialFontReady) {
    const span = document.createElement("span");
    span.className = "ms-icon" + (size === 24 ? " ms-24" : (size === 20 ? " ms-20" : " ms-16"));
    span.textContent = glyph;
    if (opts.ariaLabel) {
      span.setAttribute("role", "img");
      span.setAttribute("aria-label", opts.ariaLabel);
    } else {
      span.setAttribute("aria-hidden", "true");
    }
    const fvs = [];
    if (typeof opts.fill === "boolean" || typeof opts.fill === "number") fvs.push(`'FILL' ${opts.fill ? 1 : 0}`);
    if (typeof opts.weight === "number") fvs.push(`'wght' ${opts.weight}`);
    if (typeof opts.grade === "number") fvs.push(`'GRAD' ${opts.grade}`);
    fvs.push(`'opsz' ${Math.max(20, Math.min(48, size))}`);
    if (fvs.length) span.style.setProperty("--ms-override", fvs.join(", "));
    return span;
  }

  const NS = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(NS, "svg");
  const p = document.createElementNS(NS, "path");
  s.setAttribute("class", "mi" + (size === 24 ? " mi-lg" : (size === 20 ? " mi-md" : "")));
  s.setAttribute("viewBox", "0 -960 960 960");
  if (opts.ariaLabel) {
    s.setAttribute("role", "img");
    s.setAttribute("aria-label", opts.ariaLabel);
  } else {
    s.setAttribute("aria-hidden", "true");
  }
  p.setAttribute("d", ICONS[glyph] || ICONS.language);
  s.append(p);
  return s;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { MATERIAL_NAME_MAP, ICON_CATALOG, searchMaterialIcons, resolveMaterialName, ICONS };
}
