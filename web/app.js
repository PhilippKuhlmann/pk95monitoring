// PK95 Monitoring web UI: single page app (vanilla JS), design of PK95 Core.
// Helpers, dialogs, forms and the shell are copied from PK95 ProxBackup – keep them in sync.
"use strict";

const ICONS = {
  "sitemap": "M9 3.75h6v4.5H9v-4.5zM3 15.75h6v4.5H3v-4.5zM15 15.75h6v4.5h-6v-4.5zM12 8.25V12M6 15.75V12h12v3.75",
"home": "M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.250c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25",
"apps": "M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z",
"server": "M21.75 17.25v-.228a4.5 4.5 0 00-.12-1.03l-2.268-9.64a3.375 3.375 0 00-3.285-2.602H7.923a3.375 3.375 0 00-3.285 2.602l-2.268 9.64a4.5 4.5 0 00-.12 1.03v.228m19.5 0a3 3 0 01-3 3H5.25a3 3 0 01-3-3m19.5 0a3 3 0 00-3-3H5.25a3 3 0 00-3 3m16.5 0h.008v.008h-.008v-.008zm-3 0h.008v.008h-.008v-.008z",
"rocket": "M15.59 14.37a6 6 0 01-5.84 7.38v-4.8m5.84-2.58a14.98 14.98 0 006.16-12.12A14.98 14.98 0 009.631 8.41m5.96 5.96a14.926 14.926 0 01-5.841 2.58m-.119-8.54a6 6 0 00-7.381 5.84h4.8m2.581-5.84a14.927 14.927 0 00-2.58 5.84m2.699 2.7c-.103.021-.207.041-.311.06a15.09 15.09 0 01-2.448-2.448 14.9 14.9 0 01.06-.312m-2.24 2.39a4.493 4.493 0 00-1.757 4.306 4.493 4.493 0 004.306-1.758M16.5 9a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z",
"cog": "M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z M15 12a3 3 0 11-6 0 3 3 0 016 0z",
"plus": "M12 4.5v15m7.5-7.5h-15",
"minus": "M19.5 12h-15",
"enlarge": "M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15",
"reduce": "M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25",
"pencil": "M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10",
"trash": "M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0",
"play": "M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z",
"stop": "M5.25 7.5A2.25 2.25 0 017.5 5.25h9a2.25 2.25 0 012.25 2.25v9a2.25 2.25 0 01-2.25 2.25h-9a2.25 2.25 0 01-2.25-2.25v-9z",
"power": "M5.636 5.636a9 9 0 1012.728 0M12 3v9",
"refresh": "M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99",
"external": "M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25",
"check": "M4.5 12.75l6 6 9-13.5",
"x": "M6 18L18 6M6 6l12 12",
"clock": "M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z",
"warn": "M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z",
"key": "M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z",
"globe": "M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418",
"copy": "M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H9.75",
"eye": "M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z M15 12a3 3 0 11-6 0 3 3 0 016 0z",
"eye-off": "M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88",
"cpu": "M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25zm.75-12h9v9h-9v-9z",
"box": "M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9",
"back": "M15 19l-7-7 7-7",
"lock": "M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z",
"logout": "M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75",
"users": "M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z",
"user": "M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.5 20.25a7.5 7.5 0 0115 0",
"sparkles": "M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z",
"list": "M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM3.75 12h.007v.008H3.75V12zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm-.375 5.25h.007v.008H3.75v-.008zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z",
"link": "M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244",
"signal": "M9.348 14.651a3.75 3.75 0 010-5.303m5.304 0a3.75 3.75 0 010 5.303m-7.425 2.122a6.75 6.75 0 010-9.546m9.546 0a6.75 6.75 0 010 9.546M5.106 18.894c-3.808-3.808-3.808-9.98 0-13.789m13.788 0c3.808 3.808 3.808 9.981 0 13.79M12 12h.008v.007H12V12zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z",
"info": "M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z",
"shield": "M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z",
"chevron-down": "M19.5 8.25l-7.5 7.5-7.5-7.5",
"chevron-left": "M15.75 19.5L8.25 12l7.5-7.5",
"chevron-right": "M8.25 4.5l7.5 7.5-7.5 7.5",
"zoom-out": "M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607zM13.5 10.5h-6",
"arrow-down": "M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3",
"arrow-right": "M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3",
"arrow-up": "M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18",
"arrow-left": "M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18",
"terminal": "M6.75 7.5l3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0021 18V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v12a2.25 2.25 0 002.25 2.25z",
"database": "M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125",
"archive": "M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z",
"calendar": "M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5",
"folder": "M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z",
"sync": "M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5",
"bell": "M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0",
"download": "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3",
"eject": "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5",
"restore": "M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3",
"move": "M12 3v18M3 12h18M9.5 5.5L12 3l2.5 2.5M9.5 18.5L12 21l2.5-2.5M5.5 9.5L3 12l2.5 2.5M18.5 9.5L21 12l-2.5 2.5",
"menu": "M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5",
"search": "M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z",
"moon": "M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z",
"sun": "M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z",
"usb": "M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25zm.75-12h9v9h-9v-9z",
"disk": "M5.25 14.25h13.5m-13.5 0a3 3 0 01-3-3m3 3a3 3 0 100 6h13.5a3 3 0 100-6m-16.5-3a3 3 0 013-3h13.5a3 3 0 013 3m-19.5 0a4.5 4.5 0 01.9-2.7L5.737 5.1a3.375 3.375 0 012.7-1.35h7.126c1.062 0 2.062.5 2.7 1.35l2.587 3.45a4.5 4.5 0 01.9 2.7m0 0a3 3 0 01-3 3m0 3h.008v.008h-.008v-.008zm0-6h.008v.008h-.008v-.008zm-3 6h.008v.008h-.008v-.008zm0-6h.008v.008h-.008v-.008z",
"desktop": "M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25m18 0A2.25 2.25 0 0018.75 3H5.25A2.25 2.25 0 003 5.25m18 0V12a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 12V5.25",
"chart": "M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z",
"eventlog": "M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m5.231 13.481L15 17.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v16.5c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9zm3.75 11.625a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z",
"wrench": "M21.75 6.75a4.5 4.5 0 01-4.884 4.484c-1.076-.091-2.264.071-2.95.904l-7.152 8.684a2.548 2.548 0 11-3.586-3.586l8.684-7.152c.833-.686.995-1.874.904-2.95a4.5 4.5 0 016.336-4.486l-3.276 3.276a3.004 3.004 0 002.25 2.25l3.276-3.276c.256.565.398 1.192.398 1.852z",
"bolt": "M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z",
"printer": "M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0021 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 00-1.913-.247M6.34 18H5.25A2.25 2.25 0 013 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 011.913-.247m10.5 0a48.536 48.536 0 00-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5zm-3 0h.008v.008H15V10.5z",
"switch": "M3.75 7.5h16.5a1.5 1.5 0 011.5 1.5v6a1.5 1.5 0 01-1.5 1.5H3.75a1.5 1.5 0 01-1.5-1.5V9a1.5 1.5 0 011.5-1.5zM6 10.5v3M9 10.5v3M12 10.5v3M15 10.5v3M18.375 12h.008",
"wifi": "M8.288 15.038a5.25 5.25 0 017.424 0M5.106 11.856c3.807-3.808 9.98-3.808 13.788 0M1.924 8.674c5.565-5.565 14.587-5.565 20.152 0M12.53 18.22l-.53.53-.53-.53a.75.75 0 011.06 0z",
"laptop": "M5.25 5.25h13.5a.75.75 0 01.75.75v9.75h-15V6a.75.75 0 01.75-.75zM2.25 15.75h19.5v1.5a1.5 1.5 0 01-1.5 1.5H3.75a1.5 1.5 0 01-1.5-1.5v-1.5z",
"camera": "M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z",
"phone": "M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z",
"cloud": "M2.25 15a4.5 4.5 0 004.5 4.5H18a3.75 3.75 0 001.332-7.257 3 3 0 00-3.758-3.848 5.25 5.25 0 00-10.233 2.33A4.502 4.502 0 002.25 15z",
"tv": "M6 20.25h12m-7.5-3v3m3-3v3m-10.125-3h17.25c.621 0 1.125-.504 1.125-1.125V4.875c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125z",
"pulse": "M3 12h4l3-8 4 16 3-8h4",
};

// ---------- helpers ----------
const app = document.getElementById("app");
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const icon = (name, cls = "") => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name] || ICONS.box}"/></svg>`;
const qs = (sel, root = document) => root.querySelector(sel);
const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];
const enc = encodeURIComponent;
const NNBSP = " "; // narrow no-break space between a number and its unit
const nowSec = () => Math.floor(Date.now() / 1000);
const isNum = (v) => v !== null && v !== undefined && v !== "" && isFinite(v);
const int = (v) => (isFinite(v) ? Math.round(Number(v)) : 0); // API counts, safe to interpolate

function fmtBytes(n) {
  if (!n || !isFinite(n)) return "0 B";
  const u = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (n >= 100 || i === 0 ? n.toFixed(0) : n.toFixed(1)).replace(".", ",") + " " + u[i];
}
function fmtTime(ts, withYear) {
  if (!ts) return "—";
  const d = new Date(ts * 1000);
  const p = (x) => String(x).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${withYear ? d.getFullYear() : ""} ${p(d.getHours())}:${p(d.getMinutes())}`; // "11.11. 21:09", not "11.11.21:09"
}
function fmtAgo(ts) {
  if (!ts) return "nie";
  const s = Math.round(Date.now() / 1000 - ts);
  if (s < 60) return "gerade eben";
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  const d = Math.round(s / 86400);
  return d === 1 ? "gestern" : `vor ${d} Tagen`;
}
// fmtSince: "seit 5 Min." for state changes and open alerts.
function fmtSince(ts) {
  if (!ts) return "";
  const s = Math.max(0, Math.round(Date.now() / 1000 - ts));
  if (s < 60) return "seit weniger als 1 Min.";
  if (s < 3600) return `seit ${Math.floor(s / 60)} Min.`;
  if (s < 86400) return `seit ${Math.floor(s / 3600)} Std.`;
  const d = Math.floor(s / 86400);
  return `seit ${d} ${d === 1 ? "Tag" : "Tagen"}`;
}
function fmtDur(a, b) {
  if (!a || !b) return "";
  const s = b - a;
  if (s < 60) return s + " s";
  if (s < 3600) return Math.round(s / 60) + " Min.";
  return (s / 3600).toFixed(1).replace(".", ",") + " Std.";
}
// fmtUptime: seconds as "3 Tage 4 Std." / "5 Std. 12 Min." / "7 Min.".
function fmtUptime(s) {
  s = Math.max(0, Math.round(s || 0));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d.toLocaleString("de-DE")} ${d === 1 ? "Tag" : "Tage"}${h ? ` ${h} Std.` : ""}`;
  if (h) return `${h} Std.${m ? ` ${m} Min.` : ""}`;
  if (m) return `${m} Min.`;
  return `${s} s`;
}
function fmtNum(v, max = 1) {
  if (!isNum(v)) return "—";
  return Number(v).toLocaleString("de-DE", { maximumFractionDigits: max });
}
const fmtPct = (v) => (isNum(v) ? fmtNum(v, Math.abs(v) < 10 ? 1 : 0) + NNBSP + "%" : "—");
// fmtVal formats a metric value by its unit (see DESIGN.md "Metrics").
function fmtVal(v, unit) {
  if (!isNum(v)) return "—";
  v = Number(v);
  switch (unit) {
    case "%": return fmtPct(v);
    case "B": return fmtBytes(v);
    case "B/s": return fmtBytes(v) + "/s";
    case "ms": return fmtNum(v, v < 10 ? 1 : 0) + NNBSP + "ms";
    case "s": return fmtUptime(v);
    case "d": { const n = Math.floor(v); return `${n.toLocaleString("de-DE")} ${n === 1 ? "Tag" : "Tage"}`; }
    case "min": return fmtNum(v, 0) + NNBSP + "Min.";
    case "1/s": return fmtNum(v, 2) + "/s";
    case "rpm": return fmtNum(v, 0) + NNBSP + "U/min";
    case "":
    case undefined:
    case null: return fmtNum(v, 2);
    default: return fmtNum(v, 1) + NNBSP + unit;
  }
}
function fmtSpeed(bps) {
  if (!bps) return "";
  if (bps >= 1e9) return fmtNum(bps / 1e9, 1) + " Gbit/s";
  if (bps >= 1e6) return fmtNum(bps / 1e6, 0) + " Mbit/s";
  return fmtNum(bps / 1e3, 0) + " kbit/s";
}
function pct(used, total) { return total ? Math.round((used * 100) / total) : 0; }
function usageBar(used, total) {
  if (!total) return `<div class="usage"><span class="track"></span><span class="pct">—</span></div>`;
  const p = pct(used, total);
  const cls = p >= 90 ? "bad" : p >= 75 ? "warn" : "";
  return `<div class="usage" title="${fmtBytes(used)} von ${fmtBytes(total)}"><span class="track"><span class="fill ${cls}" style="width:${p}%"></span></span><span class="pct">${p} %</span></div>`;
}
// pctBar draws a usage bar from a percentage (high = bad); levelBar the other way round (battery, toner).
// With a check state the colour follows that state (the configured thresholds) instead of the fixed limits.
function pctBar(p, title = "", low = false, st = "") {
  if (!isNum(p)) return `<div class="usage"><span class="track"></span><span class="pct">—</span></div>`;
  const w = Math.max(0, Math.min(100, p));
  const cls = st ? ({ crit: "bad", warn: "warn" }[st] || "") : low ? (p <= 10 ? "bad" : p <= 25 ? "warn" : "") : (p >= 90 ? "bad" : p >= 75 ? "warn" : "");
  return `<div class="usage"${title ? ` title="${esc(title)}"` : ""}><span class="track"><span class="fill ${cls}" style="width:${w.toFixed(1)}%"></span></span><span class="pct">${Math.round(p)}${NNBSP}%</span></div>`;
}
const levelBar = (p, title, st) => pctBar(p, title, true, st);
const pill = (text, tone = "", dot = false, pulse = false) => `<span class="pill ${tone} ${pulse ? "pulse" : ""}">${dot ? '<span class="d"></span>' : ""}${esc(text)}</span>`;
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
// rid returns a random 6-character id for new network checks.
function rid() {
  const a = "abcdefghijklmnopqrstuvwxyz0123456789", b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return [...b].map((x) => a[x % a.length]).join("");
}
function groupBy(list, keyFn) {
  const m = new Map();
  for (const x of list) { const k = keyFn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return [...m.entries()];
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const byName = (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "de", { numeric: true });

// ---------- labels ----------
const TYPE_LABELS = { proxmox: "Proxmox VE", agent: "Agent", snmp: "SNMP", nut: "USV (NUT)", net: "Netzwerk", veeam: "Veeam", pbs: "Proxmox Backup Server", redfish: "Hardware (Redfish)", m365: "Microsoft 365", unifi: "UniFi-Konsole", opnsense: "OPNsense" };
// SYMBOLS are the symbols of devices (internal/core/icon.go): name, drawing.
const SYMBOLS = {
  server: ["Server", "server"], computer: ["Computer", "desktop"], laptop: ["Notebook", "laptop"], switch: ["Switch", "switch"], wifi: ["WLAN", "wifi"],
  firewall: ["Firewall / Router", "shield"], network: ["Netzwerkgerät", "signal"], printer: ["Drucker", "printer"], nas: ["NAS / Speicher", "disk"],
  backup: ["Backup", "archive"], database: ["Datenbank", "database"], ups: ["USV / Strom", "bolt"], hardware: ["Hardware", "cpu"], camera: ["Kamera", "camera"],
  phone: ["Telefon", "phone"], screen: ["Bildschirm", "tv"], cloud: ["Cloud", "cloud"], website: ["Webseite", "globe"], apps: ["Apps", "apps"], other: ["Sonstiges", "box"],
};
// devIcon is the drawing for a device: {icon, type}, icon as sent by the server.
const devIcon = (d) => (SYMBOLS[d.icon] || [])[1] || TYPE_ICONS[d.type] || "box";
// symbolField is the choice of a symbol for a form; auto = the drawing without a choice.
const symbolField = (value, auto) => ({ name: "icon", label: "Symbol", type: "select", value: value || "", hint: "Gilt überall, wo das Gerät steht.",
  options: [["", "Automatisch", false, auto], ...Object.entries(SYMBOLS).map(([k, [l, ic]]) => [k, l, false, ic])] });
const TYPE_ICONS = { proxmox: "server", agent: "desktop", snmp: "signal", nut: "bolt", net: "globe", veeam: "archive", pbs: "archive", redfish: "cpu", m365: "apps", unifi: "signal", opnsense: "shield" };
const STATES = { ok: ["OK", "green"], info: ["Info", "blue"], warn: ["Warnung", "amber"], crit: ["Kritisch", "rose"], unknown: ["Unbekannt", ""], maintenance: ["Wartung", "blue"], disabled: ["Deaktiviert", ""] };
const SDOT = { ok: "ok", info: "blue", warn: "warning", crit: "error", unknown: "", maintenance: "blue", disabled: "" };
const RANK = { ok: 0, disabled: 0, maintenance: 0, info: 1, unknown: 2, warn: 3, crit: 4 };
// srcText says where the data of a device with attached devices comes from ("API + Agent" for a
// Proxmox host with the agent on it); attTag is its badge in lists (DeviceRow.attached_types)
// and next to the name on the device page.
const SRC_LABELS = { agent: "Agent", snmp: "SNMP", net: "Netzwerk-Checks", nut: "NUT", redfish: "Redfish" };
const srcLabel = (typ) => SRC_LABELS[typ] || "API";
const srcName = (d) => SRC_LABELS[d.type] || TYPE_LABELS[d.type] || d.type;
const srcText = (typ, types) => [...new Set([typ, ...types].map(srcLabel))].join(" + ");
const attTag = (d, types = d.attached_types || []) => (int(d.attached) > 0 || types.length ? ` <span class="tag att-tag" title="Ein Gerät, die Daten kommen über ${esc(srcText(d.type, types).replace(/ \+ /g, " und "))}">${esc(srcText(d.type, types))}</span>` : "");
const statePill = (s, dot = true) => { const [l, t] = STATES[s] || STATES.unknown; return pill(l, t, dot); };
const sevPill = (s) => (s === "crit" ? pill("Kritisch", "rose") : s === "info" ? pill("Info", "blue") : pill("Warnung", "amber"));
const OS_LABELS = { linux: "Linux", windows: "Windows", darwin: "macOS" };
const ARCH_LABELS = { amd64: "x86-64 (amd64)", arm64: "ARM64", "386": "x86 (32 Bit)", arm: "ARM (32 Bit)" };

// devState is the state a device row shows: deactivated and maintenance win over the check state.
function devState(d) {
  if (d.enabled === false) return "disabled";
  const mu = d.maintenance_until ?? (d.maintenance ? d.maintenance.until : 0);
  if (mu && mu > nowSec()) return "maintenance";
  return ["ok", "warn", "crit", "unknown"].includes(d.state) ? d.state : "unknown";
}

// METRIC_LABELS: German label and unit of every metric name in DESIGN.md.
const METRIC_LABELS = {
  "cpu.usage": ["CPU-Auslastung", "%"],
  "cpu.load1": ["Systemlast (1 Min.)", ""],
  "mem.usage": ["Arbeitsspeicher", "%"],
  "mem.used": ["Arbeitsspeicher belegt", "B"],
  "mem.total": ["Arbeitsspeicher gesamt", "B"],
  "swap.usage": ["Auslagerung", "%"],
  "disk.usage": ["Festplattenbelegung", "%"],
  "disk.used": ["Festplatte belegt", "B"],
  "disk.total": ["Festplatte gesamt", "B"],
  "disk.temp": ["Plattentemperatur", "°C"],
  "disk.wearout": ["Verschleiß", "%"],
  "disk.spare": ["Reserve (NVMe)", "%"],
  "disk.reallocated": ["Neu zugewiesene Sektoren", ""],
  "disk.pending": ["Ausstehende Sektoren", ""],
  "disk.uncorrectable": ["Nicht korrigierbare Fehler", ""],
  "disk.media_errors": ["Medienfehler (NVMe)", ""],
  "disk.crc_errors": ["CRC-Fehler (Kabel)", ""],
  "zfs.usage": ["ZFS-Belegung", "%"],
  "zfs.frag": ["ZFS-Fragmentierung", "%"],
  "zfs.errors": ["ZFS-Fehler (Lesen, Schreiben, Prüfsumme)", ""],
  "zfs.scrub_age": ["Letzter Scrub (Tage)", "d"],
  "cpu.iowait": ["IO-Wartezeit", "%"],
  "repl.age": ["Letzte Replikation vor", "min"],
  "net.rx": ["Netzwerk empfangen", "B/s"],
  "net.tx": ["Netzwerk gesendet", "B/s"],
  "uptime": ["Laufzeit", "s"],
  "procs": ["Prozesse", ""],
  "services.failed": ["Ausgefallene Dienste", ""],
  "updates.pending": ["Ausstehende Updates", ""],
  "domain.days": ["Domain registriert (Tage)", "d"],
  "updates.age": ["Letzte Update-Installation", "d"],
  "updates.failed": ["Fehlgeschlagene Updates", ""],
  "backup.age": ["Alter der letzten Sicherung", "h"],
  "backup.size": ["Größe der letzten Sicherung", "B"],
  "job.age": ["Letzter Lauf vor", "h"],
  "group.age": ["Alter der neuesten Sicherung (PBS)", "h"],
  "checkpoint.age": ["Ältester Prüfpunkt", "d"],
  "snapshot.age": ["Ältester Snapshot", "d"],
  "docker.restarts": ["Container-Neustarts (letzte Stunde)", ""],
  "updates.security": ["Sicherheitsupdates", ""],
  "eventlog.errors": ["Fehler im Ereignisprotokoll (24 Std.)", ""],
  "events.count": ["Ereignisse", ""],
  "guest.cpu": ["Gast-CPU", "%"],
  "guest.mem": ["Gast-Arbeitsspeicher", "%"],
  "guest.mem_used": ["Gast-Arbeitsspeicher belegt", "B"],
  "guest.netin": ["Gast-Netzwerk empfangen", "B/s"],
  "guest.netout": ["Gast-Netzwerk gesendet", "B/s"],
  "guest.diskread": ["Gast-Datenträger lesen", "B/s"],
  "guest.diskwrite": ["Gast-Datenträger schreiben", "B/s"],
  "storage.usage": ["Speicherbelegung", "%"],
  "storage.used": ["Speicher belegt", "B"],
  "storage.total": ["Speicher gesamt", "B"],
  "ping.rtt": ["Ping-Laufzeit", "ms"],
  "ping.loss": ["Paketverlust", "%"],
  "http.time": ["Antwortzeit", "ms"],
  "http.status": ["HTTP-Status", ""],
  "cert.days": ["Zertifikat gültig (Tage)", "d"],
  "tcp.time": ["TCP-Verbindungszeit", "ms"],
  "dns.time": ["DNS-Antwortzeit", "ms"],
  "if.rx": ["Port empfangen", "B/s"],
  "if.tx": ["Port gesendet", "B/s"],
  "if.errors": ["Port-Fehler", "1/s"],
  "ups.battery": ["Akku", "%"],
  "ups.runtime": ["Restlaufzeit", "min"],
  "ups.load": ["USV-Last", "%"],
  "ups.input": ["Eingangsspannung", "V"],
  "ups.output": ["Ausgangsspannung", "V"],
  "ups.power": ["USV-Leistung", "W"],
  "ups.battery_voltage": ["Akkuspannung", "V"],
  "poe.power": ["PoE-Verbrauch", "W"],
  "poe.budget": ["PoE-Budget", "W"],
  "poe.usage": ["PoE-Auslastung", "%"],
  "poe.port": ["PoE-Leistung", "W"],
  "fan.rpm": ["Lüfter", "rpm"],
  "temp": ["Temperatur", "°C"],
  "power.watts": ["Leistungsaufnahme", "W"],
  "forecast.days": ["Voll in", "d"],
  "ad.repl_age": ["Letzte AD-Replikation vor", "h"],
  "ad.time_offset": ["Zeitabweichung zum PDC", "s"],
  "av.signature_age": ["Virensignaturen alt", "d"],
  "m365.sync_age": ["Letzte Entra-Connect-Synchronisierung vor", "h"],
  "m365.cred_days": ["Restlaufzeit App-Geheimnis", "d"],
  "m365.sub_days": ["Restlaufzeit Abonnement", "d"],
  "m365.lic_free": ["Freie Lizenzen", ""],
  "license.days": ["Restlaufzeit Lizenz", "d"],
  "gw.latency": ["Gateway-Latenz", "ms"],
  "conntrack.usage": ["Verbindungstabelle belegt", "%"],
  "conntrack.count": ["Verbindungen", ""],
  "gw.loss": ["Gateway-Paketverlust", "%"],
  "unifi.clients": ["WLAN-Clients", ""],
  "unifi.latency": ["Internet-Latenz", "ms"],
  "unifi.storage_usage": ["Aufnahmespeicher belegt", "%"],
  "mssql.data_size": ["Datenbankgröße", "B"],
  "mssql.log_size": ["Größe des Transaktionslogs", "B"],
  "mssql.log_usage": ["Transaktionslog belegt", "%"],
  "mssql.log_backup_age": ["Letzte Protokollsicherung vor", "h"],
  "mssql.express_usage": ["Express-Grenze (10 GB) belegt", "%"],
  "printer.toner": ["Toner", "%"],
  "printer.pages": ["Gedruckte Seiten", ""],
  "custom": ["Eigener Wert", ""],
};
const metricLabel = (n) => (METRIC_LABELS[n] || [n])[0];
const metricUnitOf = (n) => (METRIC_LABELS[n] || [])[1] || "";
// Metric JSON: {n: name, i: instance, v: value, u: unit}; an empty unit is omitted.
const mUnit = (m) => m.u || metricUnitOf(m.n);
function mval(c, name, inst) {
  const m = (c.metrics || []).find((x) => x.n === name && (inst === undefined || (x.i || "") === inst));
  return m ? m.v : null;
}
function checksSummary(c) {
  if (!c) return '<span class="muted">—</span>';
  const parts = [];
  const n = { ok: int(c.ok), warn: int(c.warn), crit: int(c.crit), unknown: int(c.unknown), info: int(c.info) }; // ok includes info
  if (n.crit) parts.push(`<span class="cs-crit">${n.crit} Kritisch</span>`);
  if (n.warn) parts.push(`<span class="cs-warn">${n.warn} ${n.warn === 1 ? "Warnung" : "Warnungen"}</span>`);
  if (n.unknown) parts.push(`<span class="cs-unk">${n.unknown} Unbekannt</span>`);
  if (n.info) parts.push(`<span class="cs-info" title="In Ordnung, mit Hinweis – z. B. offene Updates">${n.info} Info</span>`);
  parts.push(`<span class="cs-ok">${Math.max(0, n.ok - n.info)} OK</span>`);
  if (int(c.acked)) parts.push(`<span class="cs-ack" title="Quittierte Probleme zählen als OK, bis sie schlimmer werden">${int(c.acked)} quittiert</span>`);
  return parts.join(" · ");
}

// ---------- API ----------
async function api(method, path, body) {
  const opt = { method, headers: { "X-PK95": "1", ...(personActive() ? { "X-PK95-Active": "1" } : {}) }, credentials: "same-origin" };
  if (body !== undefined) { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(path, opt); } catch (e) { throw Object.assign(new Error("Server nicht erreichbar."), { network: true }); }
  let data = {};
  try { data = await res.json(); } catch (e) { /* empty */ }
  if (res.status === 401 && !path.startsWith("/api/login") && !path.startsWith("/api/setup") && !path.startsWith("/api/account")) {
    if (state.user) sessionEnded();
    throw new Error(data.error || "Bitte anmelden.");
  }
  if (res.status === 403 && state.demo) { toast(data.error || DEMO_LOCKED, "error"); throw Object.assign(new Error(data.error || DEMO_LOCKED), { demo: true, status: 403 }); }
  if (!res.ok) throw Object.assign(new Error(data.error || `Fehler ${res.status}`), { fields: data.fields || null, status: res.status });
  return data;
}
const GET = (p) => api("GET", p);
const POST = (p, b) => api("POST", p, b ?? {});
const PUT = (p, b) => api("PUT", p, b ?? {});
const DEL = (p) => api("DELETE", p);

// ---------- end of a sign-in (as in PK95 ProxBackup) ----------
// A sign-in ends after a time without use and at the latest after a maximum duration (settings,
// "Abmeldung"). The pages refresh themselves; only requests shortly after a click, key or scroll
// of the person carry X-PK95-Active and count as use.
let lastInput = Date.now();
for (const ev of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
function personActive() { return Date.now() - lastInput < 60000; }
const SESSION_WARN = 120; // s before the end
let sessionDlg = null, maxWarned = false;
function sessionEnded() {
  state.user = null; state.expired = true;
  qsa("dialog[open]").forEach((d) => d.close());
  render();
}
function signedIn(r, name) {
  state.user = r.user || name; state.role = r.role; state.expired = maxWarned = false;
  app.innerHTML = "";
  render();
}
async function signOut() {
  state.user = null; state.ov = null; // first: a check running meanwhile must not call it expired
  await POST("/api/logout").catch(() => {});
  render();
}
async function checkSession() {
  if (!state.user) return;
  let s;
  try { s = await GET("/api/session"); } catch (e) { return; } // server away: the next round asks again
  if (!state.user) return;
  if (!s.user) return sessionEnded();
  const ss = s.session;
  if (ss.left > SESSION_WARN) { if (sessionDlg) sessionDlg.close(); }
  else if (!ss.max || !maxWarned) sessionWarning(ss);
}
setInterval(checkSession, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkSession(); }); // e.g. the computer wakes up
function sessionWarning(ss) {
  const end = Date.now() + ss.left * 1000;
  if (sessionDlg) { sessionDlg.dataset.end = end; return; }
  if (ss.max) maxWarned = true;
  const idle = ss.idle_minutes;
  const why = ss.max ? "Eine Anmeldung gilt nur begrenzt lange." : `Nach ${sessionTime(idle).replace(/^1 Stunde$/, "einer Stunde")} ohne Benutzung endet die Anmeldung.`;
  const d = sessionDlg = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("clock")}</span>
      <div class="grow"><div class="dlg-title">${ss.max ? "Anmeldung endet bald" : "Abmeldung wegen Inaktivität"}</div><p class="dlg-text">${why} Abmeldung in <b class="mono" data-left></b>.</p></div></div>
    <div class="dlg-foot" style="margin-top:20px"><button class="btn gray" type="button" data-out>Jetzt abmelden</button><button class="btn" type="button" data-stay autofocus>${ss.max ? "Verstanden" : "Angemeldet bleiben"}</button></div>`);
  d.dataset.end = end;
  const out = qs("[data-left]", d);
  const tick = () => {
    const left = Math.max(0, Math.ceil((Number(d.dataset.end) - Date.now()) / 1000));
    out.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (left === 0) { clearInterval(timer); setTimeout(checkSession, 1000); }
  };
  const timer = setInterval(tick, 1000);
  tick();
  // closing it in any way is a click or key of the person: the check renews the sign-in
  d.addEventListener("close", () => { clearInterval(timer); sessionDlg = null; checkSession(); });
  qs("[data-stay]", d).onclick = () => d.close();
  qs("[data-out]", d).onclick = () => { signOut(); d.close(); };
}
const sessionTime = (min) => min < 60 ? `${min} Minuten` : min === 60 ? "1 Stunde" : min < 1440 || min % 1440 ? `${fmtNum(min / 60, 1)} Stunden` : min === 1440 ? "1 Tag" : `${min / 1440} Tage`;

// The public demo (PK95_DEMO=1): the server refuses every change; api() shows its answer.
const DEMO_LOCKED = "In der Demo nicht möglich.";
const demoBanner = () => state.demo ? `<div class="demo-banner" role="note" data-demo-banner>${icon("info")}<span><strong>Demo</strong>: Alle Daten sind Beispieldaten, nichts davon ist echt. Du kannst alles ansehen, Speichern und Ändern ist gesperrt.</span></div>` : "";
document.addEventListener("click", (e) => { // downloads are plain links, the browser would show the raw answer
  if (!state.demo || !e.target.closest('a[href^="/agent/"]')) return;
  e.preventDefault();
  toast(DEMO_LOCKED, "error");
}, true);

// ---------- toasts ----------
// placeToasts moves the toasts into the topmost open dialog: a modal dialog covers everything outside and makes it inert.
function placeToasts() {
  const box = document.getElementById("toasts"), home = qsa("dialog[open]").pop() || document.body;
  if (box.parentNode !== home) home.appendChild(box);
  return box;
}
function toast(text, kind = "ok") {
  const box = placeToasts();
  const el = document.createElement("div");
  el.className = "toast " + (kind === "error" ? "error" : "");
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  el.innerHTML = `<span class="tic">${icon(kind === "error" ? "warn" : "check")}</span><span class="tt">${esc(text)}</span><button type="button" aria-label="Schließen">${icon("x")}</button>`;
  el.querySelector("button").onclick = () => el.remove();
  box.appendChild(el);
  if (kind !== "error" || text === DEMO_LOCKED) setTimeout(() => el.remove(), 4000);
}
const toastErr = (e) => { if (!e.demo) toast(e.message || String(e), "error"); }; // api() already showed the demo's refusal

// ---------- dialogs ----------
// A click beside a dialog does not close it (input would be lost), so every dialog needs its own
// button for that; Esc works as well.
function openDialog(html, cls = "") {
  const d = document.createElement("dialog");
  d.className = cls;
  d.innerHTML = html;
  document.body.appendChild(d);
  const title = qs(".dlg-title", d);
  if (title) { title.id = "dlg-" + rid(); d.setAttribute("aria-labelledby", title.id); }
  d.addEventListener("close", () => { placeToasts(); setTimeout(() => d.remove(), 0); });
  enhanceFields(d); // before showModal picks the field to focus
  d.showModal();
  placeToasts();
  return d;
}

function confirmDialog({ title, text = "", button = "Löschen", tone = "red", ic }) {
  return new Promise((resolve) => {
    const d = openDialog(`
      <div class="dlg-head"><span class="dlg-ic ${tone === "red" ? "red" : ""}">${icon(ic || (tone === "red" ? "trash" : "refresh"))}</span>
        <div class="grow"><div class="dlg-title">${esc(title)}</div>${text ? `<p class="dlg-text">${text}</p>` : ""}</div></div>
      <div class="dlg-foot" style="margin-top:20px"><button class="btn gray" data-r="0" type="button" autofocus>Abbrechen</button><button class="btn ${tone === "red" ? "red" : ""}" data-r="1" type="button">${esc(button)}</button></div>`);
    let result = false;
    qsa("[data-r]", d).forEach((b) => b.onclick = () => { result = b.dataset.r === "1"; d.close(); });
    d.addEventListener("close", () => resolve(result));
    qs('[data-r="0"]', d).focus();
  });
}

// field(spec) renders one form field. spec: {name, label, type, value, hint, options, required, placeholder, wide, mono, list, step, min, max}
function field(f) {
  const id = "f-" + f.name;
  const req = f.required ? '<span class="req" aria-hidden="true">*</span>' : "";
  const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : "";
  const cls = f.mono ? ' class="mono"' : "";
  let input = "";
  switch (f.type) {
    case "select":
      input = `<select id="${id}" name="${f.name}">${(f.options || []).map((o) => {
        const [v, l, dis, ic] = Array.isArray(o) ? o : [o, o];
        return `<option value="${esc(v)}" ${ic ? `data-ic="${esc(ic)}" ` : ""}${String(v) === String(f.value ?? "") ? "selected" : ""} ${dis ? "disabled" : ""}>${esc(l)}</option>`;
      }).join("")}</select>`;
      break;
    case "checkbox":
      return `<div class="field ${f.wide ? "wide" : ""}" data-field="${f.name}"><label class="check"><input type="checkbox" id="${id}" name="${f.name}" ${f.value ? "checked" : ""}><span class="ct"><span>${esc(f.label)}</span>${f.hint ? `<small>${esc(f.hint)}</small>` : ""}</span></label><span class="err" hidden></span></div>`;
    case "radio":
      return `<div class="field wide" data-field="${f.name}">${f.label ? `<span class="fl">${esc(f.label)}${req}</span>` : ""}<div class="radio-cards">${(f.options || []).map(([v, l, h]) =>
        `<label class="radio-card"><input type="radio" name="${f.name}" value="${esc(v)}" ${String(v) === String(f.value) ? "checked" : ""}><span><b>${esc(l)}</b>${h ? `<small>${esc(h)}</small>` : ""}</span></label>`).join("")}</div><span class="err" hidden></span>${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ""}</div>`;
    case "textarea":
      input = `<textarea id="${id}" name="${f.name}"${ph}${cls} rows="${f.rows || 3}">${esc(f.value)}</textarea>`;
      break;
    case "html":
      return `<div class="field ${f.wide ? "wide" : ""}" data-field="${f.name || ""}">${f.html}</div>`;
    default:
      input = `<input type="${f.type || "text"}" id="${id}" name="${f.name}" value="${esc(f.value)}"${ph}${cls} ${f.autocomplete ? `autocomplete="${f.autocomplete}"` : 'autocomplete="off"'} ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.max !== undefined ? `max="${f.max}"` : ""} ${f.step !== undefined ? `step="${f.step}"` : ""} ${f.list ? `list="${f.list}"` : ""} spellcheck="false">`;
  }
  if (f.button) input = `<div class="inline">${input}<button type="button" class="btn gray" data-fbtn="${f.name}">${esc(f.button)}</button></div>`;
  return `<div class="field ${f.wide ? "wide" : ""}" data-field="${f.name}"><label class="fl" for="${id}">${esc(f.label)}${req}</label>${input}${f.hint ? `<span class="hint">${f.hintHTML ? f.hint : esc(f.hint)}</span>` : ""}<span class="err" hidden></span></div>`;
}

function formValues(root) {
  const v = {};
  qsa("input, select, textarea", root).forEach((el) => {
    if (!el.name) return;
    if (el.type === "checkbox") v[el.name] = el.checked;
    else if (el.type === "radio") { if (el.checked) v[el.name] = el.value; }
    else if (el.type === "number") v[el.name] = el.value === "" ? 0 : Number(el.value);
    else v[el.name] = el.value;
  });
  return v;
}

function showErrors(root, err) {
  qsa(".err", root).forEach((e) => { e.hidden = true; e.textContent = ""; });
  qsa("[aria-invalid]", root).forEach((e) => e.removeAttribute("aria-invalid"));
  const box = qs(".form-error", root);
  if (box) { box.hidden = true; box.textContent = ""; }
  if (!err || err.demo) return;
  let shown = false;
  if (err.fields) {
    for (const [k, msg] of Object.entries(err.fields)) {
      const f = qs(`[data-field="${CSS.escape(k)}"]`, root);
      if (!f) continue;
      const e = qs(".err", f);
      if (!e) continue;
      e.textContent = msg; e.hidden = false; shown = true;
      const inp = qs("input, select, textarea", f);
      if (inp) inp.setAttribute("aria-invalid", "true");
    }
  }
  if (!shown || !err.fields) { if (box) { box.textContent = err.message; box.hidden = false; } else toastErr(err); }
  else if (box && Object.keys(err.fields).some((k) => !qs(`[data-field="${CSS.escape(k)}"]`, root))) { box.textContent = Object.values(err.fields).join(" "); box.hidden = false; }
  const first = qs('[aria-invalid="true"]', root);
  if (first) { const sec = first.closest("details"); if (sec) sec.open = true; }
  else if (box && !box.hidden) box.scrollIntoView({ block: "nearest" }); // the form may be scrolled down
}
// stripErr removes the section prefix ("notify.", "general." …) so errors of PUT /api/settings
// land at the plain field names of the section forms.
function stripErr(err, prefix) {
  if (!err || !err.fields) return err;
  const f = {};
  for (const [k, v] of Object.entries(err.fields)) f[k.startsWith(prefix + ".") ? k.slice(prefix.length + 1) : k] = v;
  return Object.assign(new Error(err.message), { fields: f, status: err.status });
}

// formDialog opens a dialog with fields; submit(values, dialog) may throw (field errors are shown).
function formDialog({ title, text, ic = "pencil", tone = "", fields, submit, button = "Speichern", cls = "wide", extra = "", onMount, extraButtons = "" }) {
  const d = openDialog(`
    <form method="dialog" novalidate>
      <div class="dlg-head"><span class="dlg-ic ${tone}">${icon(ic)}</span><div class="grow"><div class="dlg-title">${esc(title)}</div>${text ? `<p class="dlg-text">${text}</p>` : ""}</div></div>
      <div class="dlg-body"><div class="form-error" hidden></div><div class="form-grid">${fields.map(field).join("")}</div>${extra}</div>
      <div class="dlg-foot">${extraButtons}<span class="spacer"></span><button class="btn gray" type="button" data-cancel>Abbrechen</button><button class="btn ${tone === "red" ? "red" : ""}" type="submit">${esc(button)}</button></div>
    </form>`, cls);
  const form = qs("form", d);
  qs("[data-cancel]", d).onclick = () => d.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', d);
    btn.disabled = true;
    const old = btn.innerHTML;
    btn.innerHTML = `<span class="spinner"></span> ${esc(button)}`;
    try {
      showErrors(d, null);
      const r = await submit(formValues(form), d);
      if (r !== false) d.close();
    } catch (err) { showErrors(d, err); }
    finally { btn.disabled = false; btn.innerHTML = old; }
  };
  const first = qs("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea", d);
  if (first) first.focus();
  if (onMount) onMount(d);
  return d;
}

async function run(btn, fn, okText) {
  if (btn) { btn.disabled = true; btn.dataset.html = btn.innerHTML; btn.innerHTML = `<span class="spinner"></span>` + (btn.classList.contains("ib") ? "" : " " + btn.textContent.trim()); }
  try { const r = await fn(); if (okText) toast(okText); return r; }
  catch (e) { toastErr(e); }
  finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = btn.dataset.html; } }
}

function codeBlock(text) {
  return `<div class="code"><pre>${esc(text)}</pre><button class="ib" type="button" title="Kopieren" aria-label="Kopieren" data-copy="${esc(text)}">${icon("copy")}</button></div>`;
}
function bindCopy(root) {
  qsa("[data-copy]", root).forEach((b) => b.onclick = async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast("Kopiert."); }
    catch (e) { toast("Kopieren nicht möglich – bitte markieren und kopieren.", "error"); }
  });
}
const loadingPanel = () => `<div class="panel flex"><span class="spinner"></span> Lade …</div>`;

// ---------- state, router ----------
const state = { user: null, role: "", setup: false, version: "", instance: "", ov: null, ovAt: 0, groups: [] };
let pageTimer = null;
let pageToken = 0;
let onResize = null; // set by pages that draw size-dependent content (charts)
let onPolled = null; // set by pages that show devices: (id, fresh device data) after "Jetzt prüfen"; may return the text of the toast

// ---------- roles ----------
// The server decides what an account may do (routeRole in internal/api/users.go). Here the UI only
// leaves out what would be refused: pages by "role" in NAV, buttons by their selectors in
// style.css ("roles"), which go by the role on <body>.
const ROLE_NAMES = { admin: "Administrator", operator: "Bediener", viewer: "Nur lesen" };
const ROLE_RANK = { viewer: 1, operator: 2, admin: 3 };
const ROLE_HELP = {
  admin: "Darf alles: Geräte, Schwellwerte, Agents, Einstellungen und Benutzer.",
  operator: "Für den Alltag: Alarme quittieren, Wartung setzen, jetzt prüfen und Dashboards bauen. Keine Geräte, keine Einstellungen.",
  viewer: "Sieht Geräte, Alarme, Dashboards und Berichte, ändert nichts.",
};
const can = (role) => (ROLE_RANK[state.role] || 0) >= ROLE_RANK[role];
const roleOptions = () => Object.keys(ROLE_HELP).map((k) => [k, ROLE_NAMES[k], ROLE_HELP[k]]);

const NAV = [
  { path: "/", label: "Übersicht", icon: "home" },
  { path: "/dashboards", label: "Dashboards", icon: "apps" },
  { head: "Überwachung" },
  { path: "/devices", label: "Geräte", icon: "server" },
  { path: "/map", label: "Netzwerkkarte", icon: "sitemap" },
  { path: "/alerts", label: "Alarme", icon: "bell" },
  { path: "/events", label: "Ereignisse", icon: "list" },
  { path: "/updates", label: "Updates", icon: "shield" },
  { path: "/backups", label: "Sicherungen", icon: "archive" },
  { path: "/eventlog", label: "Systemprotokolle", icon: "eventlog" },
  { path: "/expiry", label: "Ablaufdaten", icon: "calendar" },
  { path: "/reports", label: "Berichte", icon: "chart" },
  { head: "Einrichtung" },
  { path: "/discover", label: "Netzwerk-Scan", icon: "search", role: "admin" },
  { path: "/thresholds", label: "Schwellwerte", icon: "pulse", role: "admin" },
  { path: "/maintenance", label: "Wartungsfenster", icon: "wrench" },
  { path: "/statuspage", label: "Statusseiten", icon: "globe", role: "admin" },
  { path: "/agents", label: "Agents", icon: "download", role: "admin" },
  { path: "/settings", label: "Einstellungen", icon: "cog" },
];

function go(path) {
  if (location.pathname + location.search + location.hash !== path) history.pushState({}, "", path);
  document.body.classList.remove("menu-open");
  render();
  window.scrollTo(0, 0);
}
window.addEventListener("popstate", render);
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-go]");
  if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) { e.preventDefault(); go(a.getAttribute("href")); }
});
let resizeTimer = null;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (onResize) onResize(); }, 150); });

function setTheme() {
  const root = document.documentElement;
  const dark = root.getAttribute("data-theme") ? root.getAttribute("data-theme") === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  root.setAttribute("data-theme", next);
  lsSet("pk95mon-theme", next);
  qsa("[data-theme-icon]").forEach((el) => el.innerHTML = themeIcon());
}
function themeIcon() {
  const root = document.documentElement;
  const dark = root.getAttribute("data-theme") ? root.getAttribute("data-theme") === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  return icon(dark ? "sun" : "moon");
}

function shell() {
  const cur = navPath(location.pathname);
  const collapsed = lsGet("pk95mon-menu") === "collapsed";
  const nav = NAV.filter((n) => !n.role || can(n.role)).map((n) => (n.path === "/settings" && !can("admin") ? { ...n, label: "Mein Konto", icon: "user" } : n));
  document.body.dataset.role = state.role;
  document.body.classList.toggle("collapsed", collapsed);
  app.innerHTML = `
    <nav class="topbar">
      <div class="left">
        <button class="bar-btn mobile-only" type="button" data-menu aria-label="Seitenleiste öffnen">${icon("menu")}</button>
        <button class="bar-btn desk-only" type="button" data-collapse aria-label="Menü ein- oder ausklappen" title="Menü ein- oder ausklappen">${icon("menu")}</button>
        <a href="/" data-go class="brand"><img src="/logo.svg" alt=""><span>PK95 Monitoring</span></a>
        <span class="tag inst-tag" data-inst ${state.instance ? "" : "hidden"}>${esc(state.instance)}</span>
      </div>
      <div class="right">
        <a class="bar-btn alert-ind" href="/alerts" data-go data-alert-ind title="Aktive Alarme" aria-label="Aktive Alarme">${icon("bell")}<span class="alert-count" hidden></span></a>
        <button class="bar-btn" type="button" data-theme-icon title="Zwischen hellem und dunklem Erscheinungsbild wechseln" aria-label="Erscheinungsbild wechseln">${themeIcon()}</button>
        <span class="user-chip"><span class="avatar">${esc((state.user || "?").slice(0, 2))}</span><span class="uname"${can("admin") ? "" : ` title="Rolle: ${esc(ROLE_NAMES[state.role] || state.role)}"`}>${esc(state.user)}</span></span>
        <button class="bar-btn" type="button" data-logout title="Abmelden" aria-label="Abmelden">${icon("logout")}</button>
      </div>
    </nav>
    <div class="scrim" data-scrim></div>
    <aside class="sidebar" aria-label="Seitenleiste">
      <ul class="nav-list">
        ${nav.map((n) => n.head ? `<li class="nav-head">${esc(n.head)}</li>` :
          `<li><a class="nav-link" href="${n.path}" data-go ${cur === n.path || (n.path !== "/" && cur.startsWith(n.path)) ? 'aria-current="page"' : ""}>${icon(n.icon)}<span>${esc(n.label)}</span></a></li>`).join("")}
      </ul>
      ${can("admin") ? `<a href="/settings#update" data-go class="side-foot" style="text-decoration:none">` : `<span class="side-foot">`}PK95 Monitoring v${esc(state.version)}${can("admin") ? "</a>" : "</span>"}
    </aside>
    <main>${demoBanner()}<div class="wrap" id="page"></div></main>`;
  qs("[data-menu]").onclick = () => document.body.classList.toggle("menu-open");
  qs("[data-scrim]").onclick = () => document.body.classList.remove("menu-open");
  qs("[data-collapse]").onclick = () => {
    const c = !document.body.classList.contains("collapsed");
    document.body.classList.toggle("collapsed", c);
    lsSet("pk95mon-menu", c ? "collapsed" : "open");
  };
  qs("[data-theme-icon]").onclick = setTheme;
  qs("[data-logout]").onclick = signOut;
  drawAlertInd();
  pollOverview();
}

function setInstance(name) {
  state.instance = name || "";
  const t = qs("[data-inst]");
  if (t) { t.textContent = state.instance; t.hidden = !state.instance; }
  document.title = state.instance ? `${state.instance} – PK95 Monitoring` : "PK95 Monitoring";
}

// ---------- alert indicator (top bar) ----------
// The overview is polled every 15 s while logged in; the Übersicht page shares the result.
let ovTimer = null;
async function loadOverview() {
  const r = await GET("/api/overview");
  state.ov = r; state.ovAt = Date.now();
  if (r.groups) state.groups = r.groups;
  drawAlertInd();
  document.dispatchEvent(new Event("pk95-overview")); // pages that show counts of it redraw them
  return r;
}
async function pollOverview() {
  clearTimeout(ovTimer);
  if (!state.user || !qs("[data-alert-ind]")) return;
  if (Date.now() - state.ovAt > 10000) { try { await loadOverview(); } catch (e) { /* keep last state */ } }
  ovTimer = setTimeout(pollOverview, 15000);
}
function drawAlertInd() {
  const a = qs("[data-alert-ind]");
  if (!a) return;
  // the bell counts what still needs attention: open alerts nobody acknowledged
  const all = (state.ov && state.ov.alerts) || [], list = all.filter((x) => !x.acked_by), acked = all.length - list.length;
  const n = list.length, crit = list.filter((x) => x.severity === "crit").length;
  a.classList.toggle("crit", crit > 0);
  a.classList.toggle("warn", !crit && n > 0);
  const c = qs(".alert-count", a);
  c.hidden = !n; c.textContent = n > 99 ? "99+" : String(n);
  const t = (n ? `${n === 1 ? "1 offener Alarm" : n + " offene Alarme"}${crit ? `, davon ${crit} kritisch` : ""}` : "Keine offenen Alarme") + (acked ? ` (${acked} quittiert)` : "");
  a.title = t; a.setAttribute("aria-label", t);
}

function pageHead(title, sub = "", actions = "", back = null) {
  return `<div class="page-head"><div style="min-width:0">${back ? `<a class="back" href="${back[0]}" data-go>${icon("back")}${esc(back[1])}</a>` : ""}<h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div>${actions ? `<div class="actions">${actions}</div>` : ""}</div>`;
}
const empty = (title, text = "", action = "", ic = "archive") => `<div class="empty">${icon(ic)}${title ? `<b>${esc(title)}</b>` : ""}${text ? `<p>${text}</p>` : ""}${action}</div>`;
const callout = (tone, title, text, actions = "") => `<div class="callout ${tone}"><div class="ct"><div class="ch">${esc(title)}</div><div class="cb">${text}</div></div>${actions ? `<div class="flex">${actions}</div>` : ""}</div>`;

const PAGES = {};
function route(p) {
  if (PAGES[p]) return PAGES[p];
  if (/^\/devices\/[^/]+$/.test(p)) return PAGES["/devices/:id"];
  if (/^\/devices\/[^/]+\/checks\/[^/]+$/.test(p)) return PAGES["/devices/:id/checks/:key"];
  if (/^\/dashboards\/[^/]+$/.test(p)) return PAGES["/dashboards"];
  return PAGES["/"];
}

function noAccess(el, title, role) {
  el.innerHTML = pageHead(title) + empty("Dafür fehlen dir die Rechte", `Nötig ist die Rolle „${ROLE_NAMES[role]}“.`, `<a class="btn" href="/" data-go>Zur Übersicht</a>`, "shield");
}

async function render() {
  if (location.pathname === "/screen") return screenPage(); // a TV, without an account
  clearTimeout(pageTimer);
  pageToken++;
  onResize = onPolled = null;
  if (!state.user) {
    try {
      const s = await GET("/api/session");
      state.setup = s.setup; state.passkeys = !!s.passkeys; state.version = s.version || ""; state.user = s.user || null; state.role = s.role || ""; state.demo = s.demo || null;
      setInstance(s.instance);
    } catch (e) {
      app.innerHTML = `<div class="sheet-page"><div class="sheet"><div class="sheet-body">${esc(e.message)}</div></div></div>`;
      return;
    }
  }
  if (!state.user) { clearTimeout(ovTimer); state.ov = null; state.ovAt = 0; document.body.classList.remove("collapsed"); return state.setup ? setupPage() : loginPage(); }
  if (!qs(".topbar")) shell();
  else {
    qsa(".nav-link").forEach((a) => {
      const p = a.getAttribute("href");
      const cur = navPath(location.pathname);
      const on = cur === p || (p !== "/" && cur.startsWith(p));
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  const page = route(location.pathname);
  const el = qs("#page");
  const token = pageToken;
  const here = NAV.find((n) => n.role && navPath(location.pathname).startsWith(n.path));
  if (here && !can(here.role)) return noAccess(el, here.label, here.role);
  try { await page(el, token); }
  catch (e) { if (token === pageToken) el.innerHTML = pageHead("Fehler") + callout("red", "Die Seite konnte nicht geladen werden", esc(e.message)); }
}

// every re-runs fn every ms while the page is shown (stops on navigation via pageToken). A refresh
// waits while a mouse button or finger is down or a dialog is open: redrawing the page then would
// swallow the click (the button pressed is replaced before it is released).
let pointerHeld = false;
addEventListener("pointerdown", () => { pointerHeld = true; }, true);
for (const t of ["pointerup", "pointercancel", "blur"]) addEventListener(t, () => { pointerHeld = false; }, true);
const refreshPaused = () => pointerHeld || !!document.querySelector("dialog[open]");
function every(ms, token, fn) {
  if (token !== pageToken) return;
  const tick = async () => {
    if (token !== pageToken) return;
    if (refreshPaused()) { pageTimer = setTimeout(tick, 1000); return; }
    try { await fn(); } catch (e) { /* keep last view */ }
    if (token === pageToken) pageTimer = setTimeout(tick, ms);
  };
  pageTimer = setTimeout(tick, ms);
}

// keepView runs draw, which replaces the content of root, and keeps what the person had there: the
// keyboard focus and the opened <details data-keep>. The focused control is found again by its
// data-fk, else by its link or its data attribute (what it does).
function keepView(root, draw) {
  const open = new Map(qsa("details[data-keep]", root).map((x) => [x.dataset.keep, x.open]));
  const ae = document.activeElement, had = ae && ae !== root && root.contains(ae);
  const at = had && (["data-fk", "href"].find((n) => ae.hasAttribute(n)) || ae.getAttributeNames().find((n) => n.startsWith("data-")));
  const sel = at && `[${at}="${CSS.escape(ae.getAttribute(at))}"]`, nth = at ? qsa(sel, root).indexOf(ae) : 0;
  draw();
  qsa("details[data-keep]", root).forEach((x) => { if (open.has(x.dataset.keep)) x.open = open.get(x.dataset.keep); });
  const n = at && qsa(sel, root)[nth];
  if (n) n.focus({ preventScroll: true });
}

// ---------- "Jetzt prüfen" ----------
// The server polls most devices itself; an agent reports on its own, so checking one means waiting
// for its next report. The running checks are kept here by device id: the buttons (data-poll) show
// them and keep doing so when the page is redrawn meanwhile.
const polls = new Map(); // device id → {due: ms when the agent's report is expected, 0 = the server polls}
const POLL_WAIT_MAX = 180; // s: an agent reporting less often is not waited for
const pollText = (p) => {
  if (!p) return "Jetzt prüfen";
  const left = p.due ? Math.ceil((p.due - Date.now()) / 1000) : 0;
  return !p.due ? "Wird geprüft …" : left > 0 ? `Agent meldet sich in ${left} s` : "Agent meldet sich gleich …";
};
const pollInner = (id, small) => { const p = polls.get(id); return (p ? `<span class="spinner"></span>` : icon("refresh")) + (small ? "" : ` <span class="poll-t">${esc(pollText(p))}</span>`); };
// pollBtn: small = icon only (device list)
const pollBtn = (d, small) => `<button class="${small ? "ib sm-ib" : "btn gray"}" type="button" data-poll="${esc(d.id)}" data-fk="poll:${esc(d.id)}" ${small ? `title="${esc(pollText(polls.get(d.id)))}" aria-label="${esc(d.name)} jetzt prüfen"` : ""} ${d.enabled === false ? "disabled" : ""} ${polls.has(d.id) ? `aria-disabled="true" aria-busy="true"` : ""}>${pollInner(d.id, small)}</button>`;
const pollBtns = (id) => qsa(`[data-poll="${CSS.escape(id)}"]`);
function paintPoll(id) {
  const p = polls.get(id);
  pollBtns(id).forEach((b) => {
    const small = b.classList.contains("ib"), t = qs(".poll-t", b);
    if (small) b.title = pollText(p);
    if (p && b.hasAttribute("aria-busy")) { if (t) t.textContent = pollText(p); return; } // only the countdown: the spinner goes on turning
    // aria-disabled instead of disabled: the button keeps the focus
    if (p) { b.setAttribute("aria-busy", "true"); b.setAttribute("aria-disabled", "true"); } else { b.removeAttribute("aria-busy"); b.removeAttribute("aria-disabled"); }
    b.innerHTML = pollInner(id, small);
  });
}
const bindPoll = (root) => qsa("[data-poll]", root).forEach((b) => b.onclick = () => checkNow(b.dataset.poll));
async function checkNow(id) {
  if (polls.has(id)) return;
  const p = { due: 0 }, token = pageToken, url = `/api/devices/${enc(id)}`;
  const shown = () => token === pageToken || pollBtns(id).length > 0;
  polls.set(id, p); paintPoll(id);
  const tick = setInterval(() => paintPoll(id), 1000);
  try {
    const before = await GET(url), dv = before.device, seen = (r) => ((r.device || {}).agent || {}).last_seen || 0;
    const [r] = await Promise.all([POST(url + "/poll").then(() => GET(url)), new Promise((ok) => setTimeout(ok, 600))]); // long enough to be seen
    let now = r;
    if (dv.type === "agent" && seen(now) === seen(before)) {
      const iv = dv.interval || 60, reach = ((now.status || {}).checks || []).find((c) => c.key === REACH_KEY);
      if (!seen(now) || (reach && reach.state !== "ok")) throw new Error(`${dv.name}: Der Agent meldet sich nicht${seen(now) ? ` – letzter Bericht ${fmtAgo(seen(now))}` : ""}.`);
      if (iv > POLL_WAIT_MAX) { toast(`${dv.name}: Der Agent meldet sich alle ${Math.round(iv / 60)} Min. – die Seite zeigt den nächsten Bericht von selbst.`); return; }
      const start = Date.now();
      p.due = start + Math.min(iv, Math.max(1, seen(now) + iv - start / 1000)) * 1000;
      paintPoll(id);
      while (seen(now) === seen(before)) {
        if (Date.now() - start > (iv + 30) * 1000) throw new Error(`${dv.name}: Der erwartete Bericht des Agents ist ausgeblieben – letzter Bericht ${fmtAgo(seen(now))}.`);
        await new Promise((ok) => setTimeout(ok, 2000));
        if (!shown()) return;
        now = await GET(url);
      }
    }
    if (!shown()) return;
    state.ovAt = 0;
    polls.delete(id); // before the page redraws its button
    const text = onPolled ? onPolled(id, now) : "";
    toast(text || `${dv.name} geprüft: ${(STATES[(now.status || {}).state] || STATES.unknown)[0]}.`);
  } catch (e) { if (shown()) toastErr(e); }
  finally { clearInterval(tick); polls.delete(id); paintPoll(id); }
}

// ---------- passkeys (WebAuthn) ----------
// passkeyProblem explains why passkeys cannot work on this address or in this browser ("" = they can).
function passkeyProblem() {
  const h = location.hostname;
  if (/^[\d.]+$/.test(h) || h.startsWith("[")) return `Passkeys brauchen einen Hostnamen. Diese Seite ist über eine IP-Adresse geöffnet (${h}); rufe sie über ihren Namen auf, z. B. https://monitoring.example.de.`;
  if (!window.isSecureContext) return "Passkeys funktionieren nur über HTTPS. Diese Seite ist über HTTP geöffnet.";
  if (!window.PublicKeyCredential || !navigator.credentials) return "Dieser Browser unterstützt keine Passkeys.";
  return "";
}
// The API carries binary values as base64url. (PublicKeyCredential.toJSON and parse…FromJSON do the
// same, but are missing in older browsers and broken by some password managers.)
const b64uEnc = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uDec = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const credList = (list) => (list || []).map((c) => ({ ...c, id: b64uDec(c.id) }));
const credBase = (c, response) => ({ id: c.id, rawId: b64uEnc(c.rawId), type: c.type, clientExtensionResults: {}, response });
async function passkeyCreate(o) {
  const c = await navigator.credentials.create({ publicKey: { ...o, challenge: b64uDec(o.challenge), user: { ...o.user, id: b64uDec(o.user.id) }, excludeCredentials: credList(o.excludeCredentials) } }).catch(passkeyFail);
  const r = c.response;
  return credBase(c, { clientDataJSON: b64uEnc(r.clientDataJSON), attestationObject: b64uEnc(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] });
}
async function passkeyGet(o) {
  const c = await navigator.credentials.get({ publicKey: { ...o, challenge: b64uDec(o.challenge), allowCredentials: credList(o.allowCredentials) } }).catch(passkeyFail);
  const r = c.response;
  return credBase(c, { clientDataJSON: b64uEnc(r.clientDataJSON), authenticatorData: b64uEnc(r.authenticatorData), signature: b64uEnc(r.signature), userHandle: r.userHandle ? b64uEnc(r.userHandle) : "" });
}
// passkeyFail turns the browser's error into a German one.
function passkeyFail(e) {
  if (/certificate/i.test(e.message || "")) throw new Error("Der Browser vertraut dem Zertifikat dieser Seite nicht und lässt deshalb keine Passkeys zu.");
  throw new Error({
    NotAllowedError: "Abgebrochen, oder es wurde kein passender Passkey gefunden.",
    AbortError: "Abgebrochen.",
    InvalidStateError: "Auf diesem Gerät oder in diesem Passwortmanager gibt es schon einen Passkey für dieses Konto.",
    SecurityError: "Der Browser lässt Passkeys für diese Adresse nicht zu.",
    NotSupportedError: "Dieses Gerät unterstützt keine passenden Passkeys.",
  }[e.name] || `Der Browser meldet einen Fehler: ${e.message || e.name}`);
}
// deviceName suggests a name for a new passkey.
const deviceName = () => ([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows-PC"], [/Mac/, "Mac"], [/Linux/, "Linux-PC"]].find(([re]) => re.test(navigator.userAgent)) || [0, ""])[1];

// ---------- login & setup (x-anmeldeblatt) ----------
// The graphic beside the card comes from the UI kit of PK95 Core (ui-kit/dist/plans), one file per theme.
// style.css shows the one that fits; lazy loading keeps the hidden one from being fetched.
const SHEET_PLANS = ["", "-dark"].map((t) =>
  `<img class="sheet-plan${t}" src="/plans/monitoring${t}.svg" alt="" loading="lazy" width="760" height="596">`).join("");
function sheet(title, body, foot) {
  return `<div class="sheet-page"><div class="sheet-grid"></div>
    <button class="bar-btn sheet-theme" type="button" data-theme-icon aria-label="Erscheinungsbild wechseln">${themeIcon()}</button>
    <div class="sheet">${demoBanner()}<div class="sheet-strip"><span>${esc(title)}</span><span>v${esc(state.version)}</span></div>
    <div class="sheet-body"><h1 class="sheet-brand"><img src="/logo.svg" alt=""><span>PK95 Monitoring</span></h1>${state.instance ? `<p class="muted" style="margin:-20px 0 24px">${esc(state.instance)}</p>` : ""}${body}</div>
    ${foot ? `<div class="sheet-foot">${foot}</div>` : ""}</div>${SHEET_PLANS}</div>`;
}
function loginPage() {
  app.innerHTML = sheet("Anmeldung", `<form novalidate>
      ${state.expired ? callout("yellow", "Abgemeldet", "Die Anmeldung ist abgelaufen. Nach dem Anmelden geht es auf dieser Seite weiter.") : ""}
      <div class="form-error" hidden></div>
      ${state.demo ? `<p class="demo-login" data-demo-login>Demo-Modus: Benutzer <b>${esc(state.demo.username)}</b>, Passwort <b>${esc(state.demo.password)}</b></p>` : ""}
      ${field({ name: "username", label: "Benutzername", autocomplete: "username" })}
      ${field({ name: "password", label: "Passwort", type: "password", autocomplete: "current-password" })}
      <button class="btn block" type="submit">Anmelden</button>${passkeyLogin()}
      ${state.demo ? "" : `<details class="forgot"><summary>Passwort vergessen?</summary>
        <p>Ein Administrator setzt dir unter <b>Einstellungen → Benutzer</b> ein neues.</p>
        <p>Kommt kein Administrator mehr hinein, hilft dieser Befehl auf dem Docker-Host. Er zeigt ein neues Passwort an:</p>
        <code class="mono">docker exec &lt;Container&gt; pk95monitoring reset-password &lt;Benutzername&gt;</code></details>`}</form>`, "Überwachung für Proxmox VE, Linux- und Windows-Server, SNMP-Geräte und Netzwerkdienste.");
  qs("[data-theme-icon]").onclick = setTheme;
  const form = qs("form");
  qs("input", form).focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(form);
    try { const r = await POST("/api/login", v); if (r.totp) totpLogin(r.ticket, v.username); else signedIn(r, v.username); }
    catch (err) { showErrors(form, err); }
  };
  const pk = qs("[data-passkey]", form);
  if (pk) pk.onclick = async () => {
    pk.disabled = true;
    showErrors(form, null);
    try {
      const b = await POST("/api/login/passkey/begin");
      const r = await POST("/api/login/passkey", { id: b.id, credential: await passkeyGet(b.options) });
      signedIn(r.user);
    } catch (err) { showErrors(form, err); }
    finally { pk.disabled = false; }
  };
}
// totpLogin is the second step of a password sign-in with two-factor sign-in: the code from the
// app or a recovery code. A ticket that ran out goes back to the password.
function totpLogin(ticket, name) {
  app.innerHTML = sheet("Anmeldung", `<form novalidate>
      <p class="muted" style="font-size:14px;margin-top:0">Gib den Code aus deiner Authenticator-App ein.</p>
      <div class="form-error" hidden></div>
      ${field({ name: "code", label: "Code", mono: true, autocomplete: "one-time-code", placeholder: "123456", hint: "Telefon nicht zur Hand? Dann einen deiner Wiederherstellungscodes." })}
      <button class="btn block" type="submit">Anmelden</button>
      <button class="btn gray block" type="button" data-back>Zurück</button></form>`);
  qs("[data-theme-icon]").onclick = setTheme;
  const form = qs("form");
  qs("input", form).focus();
  qs("[data-back]", form).onclick = () => loginPage();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form);
    btn.disabled = true;
    try {
      const r = await POST("/api/login/totp", { ticket, code: formValues(form).code });
      signedIn(r, name);
      if (r.recovery_left !== undefined) toast(`Mit einem Wiederherstellungscode angemeldet, noch ${r.recovery_left} übrig. Neue gibt es unter „Konto“.`, r.recovery_left <= 3 ? "error" : "ok");
    } catch (err) {
      if (err.status === 401) { loginPage(); showErrors(qs("form"), err); } else showErrors(form, err);
    } finally { btn.disabled = false; }
  };
}
// passkeyLogin is the passkey part of the login page: nothing while no passkey exists, the reason
// instead of the button where the browser cannot use them.
function passkeyLogin() {
  if (!state.passkeys) return "";
  const problem = passkeyProblem();
  return problem ? `<p class="hint sheet-hint">${esc(problem)}</p>`
    : `<div class="sheet-or"><span>oder</span></div><button class="btn gray block" type="button" data-passkey>${icon("key")} Mit Passkey anmelden</button>`;
}

function setupPage() {
  app.innerHTML = sheet("Ersteinrichtung", `<form novalidate>
      <p class="muted" style="font-size:14px">Willkommen! Den <b>Einrichtungscode</b> findest du im Protokoll des Containers: <code>docker logs &lt;container&gt;</code> (bei Docker Compose: <code>docker compose logs</code>).</p>
      <div class="form-error" hidden></div>
      ${field({ name: "code", label: "Einrichtungscode", placeholder: "ABCD-EFGH", mono: true })}
      ${field({ name: "username", label: "Benutzername für dich", value: "admin", autocomplete: "username" })}
      ${field({ name: "password", label: "Passwort", type: "password", hint: "Mindestens 10 Zeichen.", autocomplete: "new-password" })}
      <button class="btn block" type="submit">Konto anlegen und starten</button>
      <div class="sheet-or"><span>oder</span></div><button class="btn gray block" type="button" data-restore>${icon("refresh")} Sicherung wiederherstellen</button></form>`, "Danach fügst du Proxmox VE, SNMP-Geräte und Netzwerk-Checks hinzu und installierst den Agent auf deinen Servern.");
  qs("[data-theme-icon]").onclick = setTheme;
  const form = qs("form");
  qs("input", form).focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const v = formValues(form);
    try { const r = await POST("/api/setup", v); state.setup = false; history.replaceState({}, "", "/"); signedIn(r, v.username); }
    catch (err) { showErrors(form, err); }
  };
  qs("[data-restore]", form).onclick = () => setupRestore(formValues(form).code);
}

// setupRestore puts a backup into a new installation, with its accounts and its certificate.
function setupRestore(code) {
  app.innerHTML = sheet("Sicherung wiederherstellen", `<form novalidate>
      <p class="muted" style="font-size:14px">Spielt eine Sicherung samt Benutzern und Zertifikat in diese neue Installation ein. Danach meldest du dich mit deinem bisherigen Konto an.</p>
      <div class="form-error" hidden></div>
      ${field({ name: "code", label: "Einrichtungscode", placeholder: "ABCD-EFGH", mono: true, value: code })}
      ${field({ name: "file", label: "Sicherungsdatei", type: "file" })}
      ${field({ name: "file_password", label: "Passwort der Datei", type: "password", hint: "Leer lassen, wenn die Datei direkt aus dem Ordner backups stammt." })}
      <button class="btn block" type="submit">Wiederherstellen</button>
      <button class="btn gray block" type="button" data-back>Zurück</button></form>`);
  qs("[data-theme-icon]").onclick = setTheme;
  const form = qs("form");
  qs("[data-back]", form).onclick = () => setupPage();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form), v = formValues(form);
    btn.disabled = true;
    try { await restoreCall(() => uploadForm("/api/setup/restore", { code: v.code, file_password: v.file_password }, qs('[name="file"]', form).files[0])); }
    catch (err) { btn.disabled = false; showErrors(form, err); }
  };
}

// ---------- shared building blocks ----------
const SEV = { info: ["Info", "blue"], warning: ["Warnung", "amber"], critical: ["Kritisch", "rose"] };
const STATUS = { ok: ["Erfolgreich", "green"], warning: ["Warnung", "amber"], error: ["Fehler", "rose"] };

// eventParts splits an event for a table. Alert titles read "Warnung: web01 – Dienst": state and
// device have their own columns, so only the rest stays as the title.
function eventParts(ev) {
  const d = ev.details || {}, dev = `${ev.source} – `;
  const m = /^(Kritisch|Warnung|Wieder OK|Alarm beendet): (.+)$/s.exec(ev.title);
  const tone = { Kritisch: "rose", Warnung: "amber", "Wieder OK": "green" };
  const st = m ? pill(m[1] === "Alarm beendet" ? "Beendet" : m[1], tone[m[1]] || "")
    : ev.severity !== "info" ? sevPill(ev.severity === "critical" ? "crit" : "warn") : STATUS[d.status] ? pill(...STATUS[d.status]) : pill("Info");
  return { st, title: (m ? m[2] : ev.title).replace(dev, ""), link: /^\/(?![\/\\])/.test(String(d.link || "")) ? d.link : "" }; // own pages only, not //host
}

// dashEvent is an event as a line of the dashboard table.
function dashEvent(ev) {
  const { st, title, link } = eventParts(ev), href = link || "/events";
  return `<tr class="row-link" data-href="${esc(href)}">${td("", st, "ds-st")}${td("", `<b>${esc(ev.source)}</b>`, "ds-dev")}${td("", `<a class="t-main row-main" href="${esc(href)}" data-go>${esc(title)}</a>`, "ds-name")}
    ${td("", `<div class="ds-clamp" title="${esc(ev.body || "")}">${esc(ev.body || "")}</div>`, "ds-msg")}${td("", `<span title="${esc(fmtTime(ev.ts, true))}">${esc(fmtAgo(ev.ts))}</span>`, "ds-when")}<td class="act"></td></tr>`;
}

// eventDetails is what opens below an event: facts, rows, log and the link; "" without any.
function eventDetails(ev) {
  const d = ev.details || {}, rows = d.rows || [], { link } = eventParts(ev);
  if (!(rows.length || (d.facts || []).length || (d.log || []).length || link)) return "";
  return `<div class="ev-body">
      ${(d.facts || []).length ? `<table class="kv">${d.facts.map((f) => `<tr><td>${esc(f.label)}</td><td>${esc(f.value)}</td></tr>`).join("")}</table>` : ""}
      ${rows.length ? `<div class="ev-sub">${esc(d.rows_title || "Einträge")}</div><div class="table-wrap"><table class="resp ev-table"><thead><tr><th>Status</th><th>Eintrag</th><th>Zeit</th><th>Hinweis</th></tr></thead><tbody>
        ${rows.map((r) => { const [rl, rt] = STATUS[r.status] || STATUS.ok; return `<tr><td data-l="Status">${pill(rl, rt)}</td><td data-l="Eintrag">${r.kind ? `<span class="tag mono">${esc(r.kind)}</span> ` : ""}<b>${esc(r.id)}</b> ${esc(r.name || "")}</td>
          <td data-l="Zeit" class="nowrap">${esc(r.duration || (r.time ? fmtTime(r.time) : ""))}</td><td data-l="Hinweis" class="${r.status === "ok" ? "muted" : "bad"} small">${esc(r.info || "")}</td></tr>`; }).join("")}
        </tbody></table></div>` : ""}
      ${(d.log || []).length ? `<div class="ev-sub">Auszug aus dem Protokoll</div><pre class="log">${d.log.map(esc).join("\n")}</pre>` : ""}
      ${link ? `<div><a class="btn gray sm" href="${esc(link)}" data-go>Ansehen</a></div>` : ""}
    </div>`;
}

// eventsTable shows events by day in the look of the alerts table. A line with details or a long
// text opens on click; open holds the ids of the open ones.
function eventsTable(list, open, foot) {
  const devs = new Map(groupBy((state.ov && state.ov.devices) || [], (d) => d.name));
  const source = (name) => {
    const d = devs.get(name) || [];
    if (d.length !== 1) return `<span class="dash-dev">${icon(d.length ? "box" : "cog", "sm")}<b>${esc(name)}</b></span>`; // the server itself, a removed device or an ambiguous name
    return `<a class="dash-dev" href="/devices/${enc(d[0].id)}" data-go>${icon(devIcon(d[0]), "sm")}<b>${esc(name)}</b></a>`;
  };
  const line = (ev) => {
    const { st, title, link } = eventParts(ev), body = ev.body || "", det = eventDetails(ev), can = !!det || body.length > 90 || body.includes("\n"), on = can && open.has(ev.id);
    return `<tr class="ev-line${can ? " can" : ""}${on ? " open" : ""}" data-ev="${esc(ev.id)}">${td("Status", st, "ds-st")}${td("Quelle", source(ev.source), "ds-dev")}
      ${td("Ereignis", link ? `<a class="t-main" href="${esc(link)}" data-go>${esc(title)}</a>` : `<span class="t-main">${esc(title)}</span>`, "ds-name")}
      ${td("Meldung", `<div class="ds-clamp">${esc(body)}</div>`, "ds-msg")}${td("Zeit", `<span title="${esc(fmtTime(ev.ts, true))}">${esc(fmtTime(ev.ts).slice(-5))}</span>`, "ds-when")}
      <td class="act">${can ? `<button class="ib" type="button" data-ev-open aria-expanded="${on}" title="Details" aria-label="${esc(`Details: ${ev.source}, ${title}`)}">${icon("chevron-down")}</button>` : ""}</td></tr>
      ${det ? `<tr class="ev-more"${on ? "" : " hidden"}><td colspan="6">${det}</td></tr>` : ""}`;
  };
  const cols = [["st", "Status"], ["dev", "Quelle"], ["name", "Ereignis"], ["msg", "Meldung"], ["time", "Zeit"]];
  return `<div class="panel flush al-panel"><div class="dash-scroll al-scroll" tabindex="0" role="region" aria-label="Ereignisse"><table class="dash-tab al-tab ev-tab">
    <thead><tr>${cols.map(([k, l]) => `<th class="al-${k}">${l}</th>`).join("")}<th class="al-act"><span class="sr-only">Details</span></th></tr></thead>
    ${groupBy(list, (ev) => dayLabel(ev.ts)).map(([l, g]) => `<tbody><tr class="ds-group"><th colspan="6" scope="rowgroup">${esc(l)}</th></tr>${g.map(line).join("")}</tbody>`).join("")}</table></div>${foot}</div>`;
}

// navPath is the path the navigation marks: the check page of a check with its own page
// (system logs, backups) belongs to that page, not to "Geräte".
function navPath(path) {
  const m = /^\/devices\/[^/]+\/checks\/(.+)$/.exec(path);
  if (m) {
    let key = m[1];
    try { key = decodeURIComponent(key); } catch (e) { /* keep it */ }
    if (separateCheck(key) && !updateCheck(key)) return sectionHref(key);
  }
  return path === "/screens" ? "/dashboards" : path;
}

// alertHref is where an alert leads: its check page; updates and system log rules have their
// own pages with all their details.
function alertHref(a) {
  const k = String(a.check_key || "");
  if (k === "updates" || k.startsWith("pve:updates:") || k === "eventlog" || k.startsWith("ev:")) return sectionHref(k);
  return k ? checkPath(a.device_id, k) : `/devices/${enc(a.device_id)}`;
}
const SECTION_NAMES = { "/updates": "Updates", "/eventlog": "Systemprotokolle", "/backups": "Sicherungen" };
const SECTION_ICONS = { "/updates": "shield", "/eventlog": "eventlog", "/backups": "archive" };
// sectionHref is the page a check with its own page belongs to (updates, system logs, backups).
function sectionHref(k) {
  k = String(k || "");
  if (k === "updates" || k.startsWith("pve:updates:")) return "/updates";
  if (k === "eventlog" || k.startsWith("ev:")) return "/eventlog";
  return backupCheck(k) ? "/backups" : "";
}

// problemHref is where a line of the open problems leads: updates to their page, with the filter that
// lists them, everything else to its check or device.
const problemHref = (p) => p.key === "reach" ? `/devices/${enc(p.device_id)}` : sectionHref(p.key) === "/updates" ? `/updates#${p.state === "info" ? "open" : "todo"}` : checkPath(p.device_id, p.key);

function bindAck(root, after) {
  qsa("[data-ack]", root).forEach((b) => b.onclick = () => ackDialog([b.dataset.ack], b.dataset.ackLabel || "", async () => {
    state.ovAt = 0;
    await Promise.all([after ? after() : null, loadOverview().catch(() => {})]);
  }));
  qsa("[data-unack]", root).forEach((b) => b.onclick = () => run(b, async () => {
    await POST(`/api/alerts/${enc(b.dataset.unack)}/unack`);
    toast("Quittierung aufgehoben – der Alarm ist wieder offen.");
    state.ovAt = 0;
    await Promise.all([after ? after() : null, loadOverview().catch(() => {})]);
  }));
}

// ---------- overview ----------

// The dashboard answers one question first: what is broken. Two groups of badges count the devices
// (online, offline red) and the services (OK, warning yellow, critical red); the good ones stay
// neutral with a green number, so colour points at problems. An offline device is only counted as a
// device, its services are left out. Yellow and red filter the open problems; above them stays the
// outlook (backups, storage, expiry, updates), the last events follow below.
const DASH_EVENTS = 15; // events shown before "Alle Ereignisse"; open problems are always all there
// the row of small fields below the badges: did the backups run, what runs out next, pending updates.
// A field leads to its page and is gray as long as there is nothing to do; without data it is missing.
function outlookRow(o) {
  const days = (n) => `${n} ${n === 1 ? "Tag" : "Tage"}`, inDays = (n) => `${n} ${n === 1 ? "Tag" : "Tagen"}`;
  const tile = (href, ic, label, state, value, sub, more = 0) => `<a class="otile ${state === "crit" || state === "warn" ? state : ""}" href="${href}" data-go>
    <span class="ot-ic">${icon(ic)}</span><span class="ot-tx"><span class="ot-l">${label}</span><span class="ot-v">${value}${more ? ` <span class="ot-m" title="${more} weitere">+${more}<span class="sr-only"> weitere</span></span>` : ""}</span><span class="ot-s" title="${esc(sub)}">${esc(sub)}</span></span></a>`;
  const tiles = [], b = o.backups, st = o.storage, ex = o.expiry, u = o.updates;
  if (b) {
    const rest = [b.crit && b.warn ? `${int(b.warn)} ${b.warn === 1 ? "Warnung" : "Warnungen"}` : "", `${int(b.ok)} von ${int(b.total)} OK`].filter(Boolean).join(" · ");
    tiles.push(tile("/backups", "archive", "Sicherungen", b.state, b.crit ? `${int(b.crit)} fehlgeschlagen` : b.warn ? `${int(b.warn)} ${b.warn === 1 ? "Warnung" : "Warnungen"}` : b.ok === b.total ? "Alle OK" : "Nichts offen", rest));
  }
  const what = (r) => `${r.device} · ${r.name}`, handled = (n) => `${int(n)} quittiert oder nur Anzeige`;
  if (st) {
    const r = st.next, d = r && Math.round(r.days);
    tiles.push(r ? tile("/expiry", "database", "Speicher", st.state, d < 1 ? "voll in unter einem Tag" : `voll in ${inDays(d)}`, what(r), int(st.more))
      : tile("/expiry", "database", "Speicher", "", st.handled ? "Nichts offen" : "Nichts läuft voll", st.handled ? handled(st.handled) : "in den nächsten 90 Tagen"));
  }
  if (ex) {
    const r = ex.next, d = r && Math.round(r.days);
    tiles.push(r ? tile("/expiry", "calendar", "Ablaufdaten", ex.state, d < 0 ? `seit ${inDays(-d)} abgelaufen` : d === 0 ? "läuft heute ab" : `noch ${days(d)}`, what(r), int(ex.more))
      : tile("/expiry", "calendar", "Ablaufdaten", "", ex.handled ? "Nichts offen" : "Kein Datum bekannt", ex.handled ? handled(ex.handled) : `${int(ex.total)} überwacht`));
  }
  if (u) {
    const n = int(u.pending), todo = u.state === "warn" || u.state === "crit";
    tiles.push(tile("/updates", "shield", "Updates", u.state, n ? `${n} ${n === 1 ? "System" : "Systeme"} offen` : todo ? "Bitte prüfen" : "Alle aktuell",
      u.security ? `${int(u.security)} mit Sicherheitsupdates` : n ? `von ${int(u.total)}, keine Sicherheitsupdates` : todo ? "Neustart, Fehler oder lange nicht gepatcht" : `${int(u.total)} ${u.total === 1 ? "System" : "Systeme"}`));
  }
  return tiles.length ? `<nav class="outlook" aria-label="Sicherungen, Speicher, Ablaufdaten und Updates">${tiles.join("")}</nav>` : "";
}

// ovFrame is what the overview says above its content: when it was checked last, that notifications
// fail (the monitoring itself has a problem: everything may look green while no alert arrives) and
// what is neither good nor bad.
function ovFrame(r) {
  const t = r.totals || {}, failed = r.notify_failed || [], lastPoll = (r.devices || []).reduce((a, d) => Math.max(a, d.last_poll || 0), 0);
  const notice = failed.length ? callout("red", `Benachrichtigungen kommen nicht an: ${failed.map((f) => f.channel).join(", ")}`,
    failed.map((f) => `${failed.length > 1 ? `<b>${esc(f.channel)}</b> ` : ""}Seit ${esc(fmtTime(f.since))}: ${esc(f.error)}`).join("<br>"), `<a class="btn gray sm" href="/settings#notify" data-go>Einstellungen prüfen</a>`) : "";
  const noData = int(t.devices) - int(t.online) - int(t.devices_offline) - int(t.maintenance);
  const more = [
    noData > 0 ? `<span title="Noch nicht abgefragt oder noch keine Meldung seit dem Start">${plural(noData, "Gerät", "Geräte")} ohne Daten</span>` : "",
    int(t.checks_unknown) ? `<span title="Dienste ohne aktuelle Werte">${plural(int(t.checks_unknown), "Dienst", "Dienste")} ohne Werte</span>` : "",
    int(t.maintenance) ? `<a href="/devices?state=maintenance" data-go>${plural(int(t.maintenance), "Gerät", "Geräte")} in Wartung</a>` : "",
    int(t.disabled) ? `<a href="/devices?state=disabled" data-go>${plural(int(t.disabled), "Gerät", "Geräte")} deaktiviert</a>` : "",
  ].filter(Boolean);
  return { notice, sub: `${state.instance ? esc(state.instance) + " · " : ""}<span title="${esc(fmtTime(lastPoll, true))}">Zuletzt geprüft ${esc(fmtAgo(lastPoll))}</span>`,
    meta: more.length ? `<div class="dash-meta">${more.join('<span aria-hidden="true">·</span>')}</div>` : "" };
}
const ovActions = (custom) => `<button class="ib" type="button" data-refresh title="Aktualisieren" aria-label="Aktualisieren">${icon("refresh")}</button>${custom ? `<button class="btn gray" type="button" data-b-edit>${icon("pencil")} Anpassen</button>` : ""}<button class="btn need-admin" type="button" data-add>${icon("plus")} Gerät hinzufügen</button>`;

// HOME is the dashboard shown as the overview once somebody has arranged it their own way
// (internal/core/boards.go); until then, and without devices, it is the built-in page.
const HOME = "home";
let homeEdit = false; // open it in edit mode, once
async function customizeHome() {
  const tiles = await templateTiles(OVERVIEW_TILES, { devices: [], folders: [] });
  try { await PUT("/api/dashboards/" + HOME, { name: "Übersicht", rev: 0, tiles }); }
  catch (e) { if (e.status !== 409) throw e; } // somebody else was faster: go on with theirs
  homeEdit = true;
  await render();
}

PAGES["/"] = async (el, token) => {
  el.innerHTML = pageHead("Übersicht", "Lade …");
  const [bl, ov] = await Promise.all([GET("/api/dashboards"), Date.now() - state.ovAt > 5000 || !state.ov ? loadOverview() : state.ov]);
  if (token !== pageToken) return;
  if ((bl.dashboards || []).some((b) => b.id === HOME) && (ov.devices || []).length) {
    boardEdit = homeEdit ? HOME : ""; homeEdit = false;
    return boardPage(el, token, true);
  }
  let evFilter = lsGet("pk95mon-dash-ev") === "warn" ? "warn" : "all";
  let only = "", ackedOpen = false; // filter ("offline", "warn", "crit"), acknowledged part
  const draw = async (fresh) => {
    const r = fresh || Date.now() - state.ovAt > 5000 || !state.ov ? await loadOverview() : state.ov;
    if (token !== pageToken) return;
    const devs = r.devices || [], alerts = r.alerts || [];
    const head = (sub) => pageHead("Übersicht", sub, ovActions(devs.length));
    if (!devs.length) {
      el.innerHTML = `<div class="dash">` + head("Noch nichts eingerichtet.") +
        empty("Noch keine Geräte", "Proxmox VE (über die API), SNMP-Geräte wie Switches, USVs und Drucker sowie Netzwerk-Checks fügst du hier hinzu. Linux- und Windows-Server meldest du mit dem Agent an.",
          `<div class="flex" style="justify-content:center;margin-top:8px"><button class="btn need-admin" type="button" data-add2>${icon("plus")} Gerät hinzufügen</button><a class="btn gray" href="/agents" data-go>${icon("download")} Agent installieren</a></div>`, "server") +
        `<div class="panel need-admin"><div class="panel-head"><div class="panel-title">Erste Schritte</div></div><ol class="steps">
          <li><span><b>Proxmox VE</b> – API-Token anlegen (nur Leserechte) und über „Gerät hinzufügen“ eintragen. Knoten, VMs, Container, Speicher, Platten, Updates und Sicherungen werden dann überwacht.</span></li>
          <li><span><b>Server mit dem Agent</b> – unter <a href="/agents" data-go>Agents</a> den Befehl für Linux oder Windows kopieren und auf dem Server ausführen.</span></li>
          <li><span><b>Netzwerk</b> – Switches, USV und Drucker per SNMP, Websites und Dienste per Ping, HTTP, TCP, DNS oder TLS.</span></li>
          <li><span><b>Benachrichtigungen</b> unter <a href="/settings#notify" data-go>Einstellungen → Benachrichtigungen</a> einrichten – per E-Mail, Telegram oder Push.</span></li></ol></div></div>`;
      qsa("[data-add], [data-add2]", el).forEach((b) => b.onclick = () => addDevice());
      qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => draw(true));
      return;
    }
    const t = r.totals || {}, offline = r.offline || [], problems = r.problems || [], infos = r.infos || [], recent = r.recent || [];
    // acknowledged problems count as OK: they are listed apart (green "Quittiert"), not as errors
    const open = problems.filter((p) => !p.acked), ackedProb = problems.filter((p) => p.acked);
    const openOff = offline.filter((p) => !p.acked), ackedOff = offline.filter((p) => p.acked);
    const nCrit = open.filter((p) => p.state === "crit").length, nWarn = open.length - nCrit;
    if (only && !{ offline: offline.length, warn: nWarn, crit: nCrit }[only]) only = "";
    // the open alert of a line (device and check), to acknowledge it from here
    const alertOf = new Map(alerts.map((a) => [`${a.device_id}|${a.check_key}`, a]));
    const ackBtn = (p) => { const a = alertOf.get(`${p.device_id}|${p.key}`); return a && !a.acked_by ? `<button class="ib" type="button" title="Quittieren" aria-label="${esc(`${p.device} · ${p.key === "reach" ? "Erreichbarkeit" : p.name} quittieren`)}" data-ack="${esc(a.id)}" data-ack-label="${esc(`${p.device} · ${p.key === "reach" ? "Erreichbarkeit" : p.name}`)}">${icon("check")}</button>` : ""; };
    const devLabel = (p) => `${icon(devIcon({ icon: p.icon, type: p.device_type }), "sm")}<b>${esc(p.device)}</b>`;
    // key "" = a link to the devices, otherwise the filter; gray = nothing to do (0, or all acknowledged)
    const badge = (key, tone, ic, n, word, sub, gray) => {
      const inner = `<span class="sb-ic">${icon(ic)}</span><span class="sb-n">${n}</span><span class="sb-tx"><span class="sb-w">${word}</span><span class="sb-s">${sub}</span></span>`;
      if (!key) return `<a class="sbadge ${tone} ${gray ? "zero" : ""}" href="/devices" data-go title="Alle Geräte ansehen">${inner}</a>`;
      return `<button class="sbadge ${tone} ${gray ? "zero" : ""}" type="button" data-only="${key}" aria-pressed="${only === key}" ${n ? "" : "disabled"} title="${only === key ? "Wieder alle Probleme zeigen" : `Nur „${word}“ zeigen`}">${inner}</button>`;
    };
    const nOff = int(t.offline), offAtt = nOff - int(t.devices_offline);
    const offSub = [ackedOff.length ? `${ackedOff.length === nOff ? "" : ackedOff.length + " "}quittiert` : "", offAtt > 0 ? `${offAtt} angehängt` : ""].filter(Boolean).join(", ") || "nicht erreichbar";
    const badges = `<div class="sgroups">
      <section class="sgroup two"><h2>${plural(int(t.devices), "Gerät", "Geräte")}</h2><div class="sbadges">
        ${badge("", "ok", "check", int(t.online), "Online", "erreichbar", !int(t.online))}
        ${badge("offline", "crit", "power", nOff, "Offline", offSub, !openOff.length)}</div></section>
      <section class="sgroup three"><h2>${plural(int(t.checks), "Dienst", "Dienste")}</h2><div class="sbadges">
        ${badge("", "ok", "check", int(t.checks_ok), "OK", "in Ordnung", !int(t.checks_ok))}
        ${badge("warn", "warn", "warn", nWarn, "Warnung", "beobachten", !nWarn)}
        ${badge("crit", "crit", "x", nCrit, "Kritisch", "mit Fehler", !nCrit)}</div></section></div>`;
    const frame = ovFrame(r);

    // a problem as a table line; an acknowledged one says who acknowledged it instead of the button
    const HEAD = (cols) => `<thead><tr>${cols.map((c) => `<th>${c}</th>`).join("")}<th><span class="sr-only">Aktion</span></th></tr></thead>`;
    const line = (p, done) => {
      const off = p.key === "reach", a = alertOf.get(`${p.device_id}|${p.key}`), href = problemHref(p);
      const what = off ? "Offline" : p.state === "crit" ? "Kritisch" : "Warnung";
      const name = off ? "Gerät nicht erreichbar" : p.name;
      const note = done ? `<div class="t-sub">${what} · quittiert${a && a.acked_by ? ` von ${esc(a.acked_by)} ${esc(ackWhen(a))}` : ""}</div>${ackNoteHTML(a)}` : "";
      const sev = done ? "" : off ? " sev-crit" : ` sev-${p.state}`;
      return `<tr class="row-link${done ? " ds-done" : ""}${sev}" data-href="${href}">${td("", done ? pill("Quittiert", "green") : off ? pill("Offline", "rose") : sevPill(p.state), "ds-st")}
        ${td("", `<a href="/devices/${enc(p.device_id)}" data-go class="dash-dev">${devLabel(p)}</a>`, "ds-dev")}${td("", `<a class="t-main row-main" href="${href}" data-go>${esc(name)}</a>`, "ds-name")}
        ${td("", `<div class="ds-clamp" title="${esc(p.message || "")}">${esc(p.message || "")}</div>${note}`, "ds-msg")}
        ${td("", `<span title="Seit ${esc(fmtTime(p.since, true))}${p.last_ok ? `, letzter Kontakt ${esc(fmtTime(p.last_ok, true))}` : ""}">${esc(fmtSince(p.since))}</span>`, "ds-when")}<td class="act">${done ? "" : ackBtn(p)}</td></tr>`;
    };
    const shown = (offs, probs) => [...(!only || only === "offline" ? offs : []), ...probs.filter((p) => !only || p.state === only)];
    const lines = shown(openOff, open), acked = shown(ackedOff, ackedProb);
    const table = (cols, rows) => `<table class="dash-tab">${HEAD(cols)}<tbody>${rows.join("")}</tbody></table>`;
    // offline devices first, then critical, then warnings, each under its own heading; at the end what is only worth knowing
    const groups = [["Offline", "error", lines.filter((p) => p.key === "reach")], ["Kritisch", "error", lines.filter((p) => p.key !== "reach" && p.state === "crit")], ["Warnung", "warning", lines.filter((p) => p.key !== "reach" && p.state !== "crit")], ["Info", "blue", only ? [] : infos]].filter(([, , l]) => l.length);
    // the summary next to the title: what is open, in the colours of the badges
    const nOpenOff = lines.filter((p) => p.key === "reach").length, nOpenCrit = lines.filter((p) => p.key !== "reach" && p.state === "crit").length, nOpenWarn = lines.length - nOpenOff - nOpenCrit;
    const probSum = [nOpenOff ? `<span class="ps crit">${nOpenOff} offline</span>` : "", nOpenCrit ? `<span class="ps crit">${nOpenCrit} kritisch</span>` : "",
      nOpenWarn ? `<span class="ps warn">${nOpenWarn} ${nOpenWarn === 1 ? "Warnung" : "Warnungen"}</span>` : "", infos.length ? `<span class="ps info">${infos.length} Info</span>` : ""].filter(Boolean).join("");
    const probTone = nOpenOff || nOpenCrit ? "crit" : nOpenWarn ? "warn" : "ok";
    const probTable = () => `<div class="dash-scroll" tabindex="0" data-fk="problems" role="region" aria-label="Offene Probleme"><table class="dash-tab">${HEAD(PCOLS)}${groups.map(([word, dot, l]) =>
      `<tbody>${only ? "" : `<tr class="ds-group"><th colspan="6" scope="rowgroup"><span class="sdot ${dot}" aria-hidden="true"></span>${word} <span class="muted">${l.length}</span></th></tr>`}${l.map((p) => line(p, false)).join("")}</tbody>`).join("")}</table></div>`;
    const PCOLS = ["Status", "Gerät", "Dienst", "Meldung", "Seit"];
    const probPanel = `<section class="panel flush dash-prob ${probTone}" aria-label="Offene Probleme"><div class="panel-head"><div class="panel-title">${{ offline: "Geräte offline", warn: "Warnungen", crit: "Kritisch" }[only] || "Offene Probleme"}
        ${only || !probSum ? `<span class="muted small">${lines.length || (only ? acked.length : 0)}</span>` : `<span class="ps-row">${probSum}</span>`}</div>
        ${only ? `<button class="btn gray sm" type="button" data-only="">${icon("x")} Filter aufheben</button>` : `<a class="btn gray sm" href="/alerts" data-go>Alle Alarme</a>`}</div>
        ${lines.length || only ? "" : `<div class="dash-ok">${icon("check")}<b>Alles in Ordnung</b><span>${acked.length ? "Es gibt keine offenen Probleme." : "Alle Geräte sind erreichbar, kein Dienst hat ein Problem."}</span></div>`}
        ${groups.length ? probTable() : ""}
        ${acked.length ? `<details class="dash-ackd" ${ackedOpen || (only && !lines.length) ? "open" : ""}><summary data-fk="acked">${icon("chevron-down", "sm")} Quittiert <span class="muted">${acked.length}</span></summary>${table(PCOLS, acked.map((p) => line(p, true)))}</details>` : ""}</section>`;
    const evList = recent.filter((ev) => evFilter === "all" || ["warning", "critical"].includes(ev.severity));
    const evPanel = `<div class="panel flush"><div class="panel-head"><div class="panel-title">Letzte 12 Stunden <span class="muted small">${evList.length}</span></div>
        <div class="seg" role="group" aria-label="Ereignisse filtern">${[["all", "Alle"], ["warn", "Nur Probleme"]].map(([k, l]) => `<button type="button" data-evf="${k}" aria-pressed="${evFilter === k}">${l}</button>`).join("")}</div></div>
        ${evList.length ? table(["Status", "Gerät", "Ereignis", "Details", "Zeit"], evList.slice(0, DASH_EVENTS).map(dashEvent)) : `<div class="rows"><div class="row muted">${recent.length ? "Keine Warnungen oder Fehler in den letzten 12 Stunden." : "In den letzten 12 Stunden ist nichts passiert."}</div></div>`}
        <a class="dash-more" href="/events" data-go>Alle Ereignisse</a></div>`;

    // a refresh keeps the place in the list; another filter starts at the top
    const was = qs(".dash-scroll", el), top = was && was.dataset.only === only ? was.scrollTop : 0;
    keepView(el, () => { el.innerHTML = `<div class="dash">` + head(frame.sub) + frame.notice + badges + frame.meta + outlookRow(r.outlook || {}) + probPanel + evPanel + `</div>`; });
    const box = qs(".dash-scroll", el);
    if (box) { box.dataset.only = only; box.scrollTop = top; }
    // redraw after a click and keep the keyboard focus on the control (or on the first badge button)
    const redraw = async (sel) => { await draw(false); const x = qs(sel, el) || qs(".sbadge:not(:disabled)", el); if (x) x.focus({ preventScroll: true }); };
    qsa("[data-only]", el).forEach((b) => b.onclick = () => { const prev = only; only = b.dataset.only === only ? "" : b.dataset.only; redraw(`.sbadge[data-only="${only || prev}"]`); });
    const ad = qs(".dash-ackd", el);
    if (ad) qs("summary", ad).onclick = () => { ackedOpen = !ad.open; }; // not ontoggle: a filter opens it too
    qsa("[data-evf]", el).forEach((b) => b.onclick = () => { evFilter = b.dataset.evf; lsSet("pk95mon-dash-ev", evFilter); redraw(`[data-evf="${evFilter}"]`); });
    qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => draw(true));
    qs("[data-add]", el).onclick = () => addDevice();
    qs("[data-b-edit]", el).onclick = (e) => run(e.currentTarget, customizeHome);
    bindAck(el, () => draw(true));
    bindRowLinks(el);
  };
  await draw(false);
  every(15000, token, () => draw(false));
};

// ---------- devices ----------
PAGES["/devices"] = async (el, token) => {
  const p = new URLSearchParams(location.search);
  const f = { q: p.get("q") || "", state: p.get("state") || "", type: p.get("type") || "", group: p.get("group") || "" };
  let data = null;
  const syncUrl = () => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v) u.set(k, v);
    history.replaceState({}, "", "/devices" + (u.toString() ? "?" + u : ""));
  };
  // ---- folders: the group of a device is its folder, "/" separates subfolders ----
  const VIEW_KEY_D = "pk95mon-devview", CLOSED_KEY = "pk95mon-folders-closed";
  let view = lsGet(VIEW_KEY_D) === "list" ? "list" : "folders";
  const closed = new Set((() => { try { return JSON.parse(lsGet(CLOSED_KEY) || "[]"); } catch (e) { return []; } })());
  const saveClosed = () => lsSet(CLOSED_KEY, JSON.stringify([...closed]));
  const sel = new Set(); // selected device ids (kept across the 30-s refresh)
  const inFolder = (g, path) => g === path || String(g || "").startsWith(path + "/");
  // folderTree builds {path, name, kids: Map, devs} from the (filtered, sorted) list.
  const folderTree = (list) => {
    const root = { path: "", name: "", kids: new Map(), devs: [] };
    for (const d of list) {
      let node = root;
      const parts = d.group ? d.group.split("/") : [];
      parts.forEach((part, i) => {
        if (!node.kids.has(part)) node.kids.set(part, { path: parts.slice(0, i + 1).join("/"), name: part, kids: new Map(), devs: [] });
        node = node.kids.get(part);
      });
      node.devs.push(d);
    }
    return root;
  };
  const folderDevs = (node) => [...node.devs, ...[...node.kids.values()].flatMap(folderDevs)];
  const devRow = (d, depth, showGroup) => {
    const st = devState(d);
    const meta = [d.host ? `<span class="mono">${esc(d.host)}</span>` : "", `<span class="dt-type"${d.platform ? ` title="${esc(d.platform)}"` : ""}>${icon(devIcon(d), "sm")}${esc(TYPE_LABELS[d.type] || d.type)}</span>`, showGroup && d.group ? esc(d.group) : ""].filter(Boolean).join(`<span class="dt-dot" aria-hidden="true">·</span>`);
    const msg = d.message && st !== "ok" && st !== "disabled" ? `<div class="dt-msg st-${esc(st)}" title="${esc(d.message)}">${esc(d.message)}</div>` : "";
    return `<tr class="row-link dt-row st-${esc(st)}${st === "disabled" ? " off" : ""}${sel.has(d.id) ? " sel" : ""}" data-href="/devices/${enc(d.id)}" data-did="${esc(d.id)}">
      <td class="dt-sel">${selBox(`data-dsel="${esc(d.id)}" ${sel.has(d.id) ? "checked" : ""}`, `${d.name} auswählen`)}</td>
      <td data-l="Zustand" class="dt-state">${statePill(st)}</td>
      <td data-l="Gerät" class="dt-name" style="--d:${depth}"><a class="t-main row-main" href="/devices/${enc(d.id)}" data-go>${esc(d.name)}</a>${attTag(d)}<div class="dt-meta">${meta}</div>${msg}</td>
      <td data-l="Checks" class="small nowrap dt-checks">${checksSummary(d.checks)}<div class="t-sub" title="Letzter Kontakt ${esc(fmtTime(d.last_poll, true))}">Kontakt ${esc(fmtAgo(d.last_poll))}</div></td>
      <td data-l="CPU" class="bar-cell dt-cpu">${isNum(d.cpu) ? pctBar(d.cpu) : '<span class="muted">—</span>'}</td>
      <td data-l="RAM" class="bar-cell dt-ram">${isNum(d.mem) ? pctBar(d.mem) : '<span class="muted">—</span>'}</td>
      <td data-l="Disk" class="bar-cell dt-disk">${isNum(d.disk) ? pctBar(d.disk) : '<span class="muted">—</span>'}</td>
      <td class="act dt-act">${pollBtn(d, true)}</td></tr>`;
  };
  const folderRow = (node, depth, open) => {
    const devs = folderDevs(node), n = { crit: 0, warn: 0, unknown: 0 };
    devs.forEach((d) => { const s = devState(d); if (s in n) n[s]++; });
    const badges = [n.crit ? pill(`${n.crit} kritisch`, "rose") : "", n.warn ? pill(`${n.warn} ${n.warn === 1 ? "Warnung" : "Warnungen"}`, "amber") : "", n.unknown ? pill(`${n.unknown} unbekannt`) : ""].join("");
    const tone = n.crit ? "crit" : n.warn ? "warn" : "ok";
    return `<tr class="fd-row st-${tone}" data-folder="${esc(node.path)}">
      <td class="dt-sel">${node.path ? selBox(`data-fsel="${esc(node.path)}"`, `Alle Geräte in ${node.name} auswählen`) : ""}</td>
      <td colspan="7" class="fd-cell" style="--d:${depth}"><div class="fd-line">
        <button class="fd-toggle" type="button" data-ftoggle="${esc(node.path)}" aria-expanded="${open}">${icon("chevron-down", "fd-chev")}${icon("folder", "fd-ic")}<span class="fd-name">${esc(node.path ? node.name : "Ohne Ordner")}</span><span class="muted fd-n">${devs.length}</span></button>
        <span class="fd-badges">${badges}</span>
        ${node.path ? `<button class="ib sm-ib fd-rename" type="button" data-frename="${esc(node.path)}" title="Ordner umbenennen" aria-label="Ordner ${esc(node.name)} umbenennen">${icon("pencil")}</button>` : ""}</div></td></tr>`;
  };
  // renderTree: folders first (by name), then the devices of the folder; closed folders hide
  // their content (a search opens everything; the filtered folder and its parents stay open).
  const renderTree = (node, depth, expandAll, rows) => {
    const kids = [...node.kids.values()].sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
    for (const k of kids) {
      const open = expandAll || !closed.has(k.path) || (f.group && f.group !== "-" && inFolder(f.group, k.path));
      rows.push(folderRow(k, depth, open));
      if (open) renderTree(k, depth + 1, expandAll, rows);
    }
    if (node.path === "" && node.devs.length && kids.length) {
      const open = expandAll || !closed.has("");
      rows.push(folderRow({ path: "", name: "", kids: new Map(), devs: node.devs }, 0, open));
      if (open) node.devs.forEach((d) => rows.push(devRow(d, 1, false)));
      return rows;
    }
    node.devs.forEach((d) => rows.push(devRow(d, depth, false)));
    return rows;
  };

  const drawList = () => {
    if (token !== pageToken || !data) return;
    const q = f.q.trim().toLowerCase();
    const all = data.devices || [];
    for (const id of [...sel]) if (!all.some((d) => d.id === id)) sel.delete(id);
    const list = all.filter((d) => {
      if (q && !`${d.name} ${d.host} ${d.group} ${d.platform || ""} ${d.message || ""}`.toLowerCase().includes(q)) return false;
      if (f.state && devState(d) !== f.state) return false;
      if (f.type && d.type !== f.type) return false;
      if (f.group && (f.group === "-" ? d.group : !inFolder(d.group, f.group))) return false;
      return true;
    }).sort((a, b) => RANK[devState(b)] - RANK[devState(a)] || byName(a, b));
    const box = qs("[data-list]", el);
    const filtering = !!(q || f.state || f.type);
    const rows = view === "folders" ? renderTree(folderTree(list), 0, filtering, []) : list.map((d) => devRow(d, 0, true));
    const html = list.length ? `<div class="panel flush"><div class="table-wrap"><table class="resp dev-table ${view === "folders" ? "dev-folders" : ""}"><thead><tr><th class="dt-sel">${selBox("data-dsel-all", "Alle angezeigten Geräte auswählen")}</th><th>Zustand</th><th>Gerät</th><th>Checks</th><th>CPU</th><th>RAM</th><th>Disk</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
      ${rows.join("")}
      </tbody></table></div></div><p class="muted small" style="margin:0 12px">${list.length} von ${all.length} Geräten</p>
      <div class="sv-bulk" data-dbulk hidden><span class="sv-bulk-n" data-dbulk-n></span>
        <button class="btn sm" type="button" data-move>${icon("folder")} In Ordner verschieben …</button>
        <button class="btn gray sm" type="button" data-depend>${icon("link")} Abhängigkeit setzen …</button>
        <button class="btn ghost sm" type="button" data-sel-clear>Auswahl aufheben</button></div>` :
      (all.length ? empty("Nichts gefunden", "Kein Gerät passt zu den Filtern.", `<button class="btn gray" type="button" data-reset>Filter zurücksetzen</button>`, "search") :
        empty("Noch keine Geräte", "Proxmox VE, SNMP-Geräte und Netzwerk-Checks fügst du hier hinzu, Linux- und Windows-Server mit dem Agent.", `<div class="flex" style="justify-content:center"><button class="btn need-admin" type="button" data-add2>${icon("plus")} Gerät hinzufügen</button><a class="btn gray" href="/agents" data-go>Agent installieren</a></div>`, "server"));
    keepView(box, () => { box.innerHTML = html; });
    bindPoll(box);
    bindRowLinks(box);
    // folders: open/close, rename
    qsa("[data-ftoggle]", box).forEach((b) => b.onclick = () => {
      if (filtering) return; // a search shows everything
      const p = b.dataset.ftoggle;
      if (closed.has(p)) closed.delete(p); else closed.add(p);
      saveClosed(); drawList();
      const nb = qs(`[data-ftoggle="${CSS.escape(p)}"]`, box);
      if (nb) nb.focus();
    });
    qsa("[data-frename]", box).forEach((b) => b.onclick = () => {
      const path = b.dataset.frename, devs = all.filter((d) => inFolder(d.group, path));
      formDialog({
        title: "Ordner umbenennen", ic: "folder", cls: "", button: "Umbenennen",
        text: `${devs.length} ${devs.length === 1 ? "Gerät liegt" : "Geräte liegen"} in „${esc(path)}“ und seinen Unterordnern. Mit „/“ verschiebst du den Ordner in einen anderen, z. B. <code>Standort A/Server</code>. Gibt es den neuen Ordner schon, werden beide zusammengelegt. Benachrichtigungsregeln, Wartungsfenster, Statusseiten und Dashboards für diesen Ordner ziehen mit um.`,
        fields: [{ name: "group", label: "Neuer Name", value: path, required: true, wide: true }],
        submit: async (v) => {
          const to = v.group.split("/").map((x) => x.trim()).filter(Boolean).join("/");
          if (!to) throw Object.assign(new Error("Bitte die markierten Felder prüfen."), { fields: { group: "Bitte einen Namen eingeben." } });
          if (to === path) return;
          const r = await POST("/api/folders/rename", { from: path, to });
          const moved = (p) => to + p.slice(path.length);
          for (const p of [...closed].filter((x) => inFolder(x, path))) { closed.delete(p); closed.add(moved(p)); }
          to.split("/").slice(0, -1).forEach((_, i, a) => closed.delete(a.slice(0, i + 1).join("/"))); // show where it went
          saveClosed();
          if (inFolder(f.group, path)) { f.group = moved(f.group); syncUrl(); }
          const also = [["rules", "Benachrichtigungsregel", "Benachrichtigungsregeln"], ["windows", "Wartungsfenster", "Wartungsfenster"], ["pages", "Statusseite", "Statusseiten"], ["boards", "Dashboard", "Dashboards"]]
            .filter(([k]) => int(r[k])).map(([k, one, many]) => plural(int(r[k]), one, many));
          toast(`Ordner in „${to}“ umbenannt.${also.length ? ` Angepasst: ${also.join(", ")}.` : ""}`);
          state.ovAt = 0;
          await load();
        },
      });
    });
    // selection and "In Ordner verschieben"
    const syncDSel = () => {
      qsa("input[data-dsel]", box).forEach((cb) => { cb.checked = sel.has(cb.dataset.dsel); cb.closest("tr").classList.toggle("sel", cb.checked); });
      qsa("input[data-fsel]", box).forEach((cb) => {
        const ids = all.filter((d) => inFolder(d.group, cb.dataset.fsel) && list.includes(d)).map((d) => d.id), on = ids.filter((id) => sel.has(id)).length;
        cb.checked = ids.length > 0 && on === ids.length; cb.indeterminate = on > 0 && on < ids.length;
      });
      const allBox = qs("input[data-dsel-all]", box);
      if (allBox) { const ids = list.map((d) => d.id), on = ids.filter((id) => sel.has(id)).length; allBox.checked = ids.length > 0 && on === ids.length; allBox.indeterminate = on > 0 && on < ids.length; }
      const bar = qs("[data-dbulk]", box);
      if (bar) { bar.hidden = sel.size === 0; qs("[data-dbulk-n]", bar).textContent = `${sel.size} ${sel.size === 1 ? "Gerät" : "Geräte"} ausgewählt:`; }
    };
    qsa("input[data-dsel]", box).forEach((cb) => cb.onchange = () => { if (cb.checked) sel.add(cb.dataset.dsel); else sel.delete(cb.dataset.dsel); syncDSel(); });
    qsa("input[data-fsel]", box).forEach((cb) => cb.onchange = () => {
      all.filter((d) => inFolder(d.group, cb.dataset.fsel) && list.includes(d)).forEach((d) => (cb.checked ? sel.add(d.id) : sel.delete(d.id)));
      syncDSel();
    });
    const allBox = qs("input[data-dsel-all]", box);
    if (allBox) allBox.onchange = () => { list.forEach((d) => (allBox.checked ? sel.add(d.id) : sel.delete(d.id))); syncDSel(); };
    const clear = qs("[data-sel-clear]", box);
    if (clear) clear.onclick = () => { sel.clear(); syncDSel(); };
    const depend = qs("[data-depend]", box);
    if (depend) depend.onclick = () => {
      const ids = [...sel];
      dependDialog(ids, "", async () => { sel.clear(); await load(); });
    };
    const move = qs("[data-move]", box);
    if (move) move.onclick = () => {
      const ids = [...sel], groups = data.groups || [];
      formDialog({
        title: `${ids.length} ${ids.length === 1 ? "Gerät" : "Geräte"} verschieben`, ic: "folder", cls: "", button: "Verschieben",
        text: "In einen vorhandenen oder neuen Ordner. Unterordner trennst du mit „/“, z. B. <code>Standort A/Server</code>. Leer = ohne Ordner.",
        fields: [{ name: "group", label: "Ordner", value: f.group && f.group !== "-" ? f.group : "", list: "dl-move-groups", placeholder: "z. B. Server", wide: true }],
        extra: `<datalist id="dl-move-groups">${groups.map((g) => `<option value="${esc(g)}"></option>`).join("")}</datalist>`,
        submit: async (v) => {
          const r = await POST("/api/devices/group", { ids, group: v.group });
          sel.clear();
          const g = v.group.split("/").map((x) => x.trim()).filter(Boolean).join("/");
          if (g) { g.split("/").forEach((_, i, a) => closed.delete(a.slice(0, i + 1).join("/"))); saveClosed(); }
          toast(`${r.changed || 0} ${r.changed === 1 ? "Gerät" : "Geräte"} ${g ? `nach „${g}“` : "aus dem Ordner"} verschoben.`);
          await load();
        },
      });
    };
    syncDSel();
    const reset = qs("[data-reset]", box);
    if (reset) reset.onclick = () => { f.q = f.state = f.type = f.group = ""; syncUrl(); drawToolbar(); drawList(); };
    const add2 = qs("[data-add2]", box);
    if (add2) add2.onclick = () => addDevice(load);
  };
  const drawToolbar = () => {
    const groups = data.groups || [];
    // every folder level is a filter option ("Standort A" and "Standort A/Server")
    const paths = [...new Set(groups.flatMap((g) => g.split("/").map((_, i, a) => a.slice(0, i + 1).join("/"))))].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
    const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`;
    qs("[data-toolbar]", el).innerHTML = `<div class="filters toolbar" role="search">
      <input type="search" data-f="q" value="${esc(f.q)}" placeholder="Suchen: Name, Adresse, Ordner …" aria-label="Geräte durchsuchen">
      <select data-f="state" aria-label="Zustand">${opt("", "Alle Zustände", f.state)}${Object.entries(STATES).map(([k, [l]]) => opt(k, l, f.state)).join("")}</select>
      <select data-f="type" aria-label="Typ">${opt("", "Alle Typen", f.type)}${Object.entries(TYPE_LABELS).map(([k, l]) => opt(k, l, f.type)).join("")}</select>
      <select data-f="group" aria-label="Ordner">${opt("", "Alle Ordner", f.group)}${paths.map((g) => opt(g, g.split("/").length > 1 ? " ".repeat(g.split("/").length - 1) + g.split("/").pop() : g, f.group)).join("")}${opt("-", "Ohne Ordner", f.group)}</select>
      <div class="seg" role="group" aria-label="Darstellung"><button type="button" data-dview="folders" aria-pressed="${view === "folders"}">${icon("folder")}Ordner</button><button type="button" data-dview="list" aria-pressed="${view === "list"}">${icon("list")}Liste</button></div>
      <span class="fd-all" ${view === "folders" ? "" : "hidden"}><button class="btn ghost sm" type="button" data-fopen>Alle aufklappen</button><button class="btn ghost sm" type="button" data-fclose>Alle zuklappen</button></span></div>`;
    qsa("[data-f]", el).forEach((x) => {
      x.oninput = x.onchange = () => { f[x.dataset.f] = x.value; syncUrl(); drawList(); };
    });
    qsa("[data-dview]", el).forEach((b) => b.onclick = () => { view = b.dataset.dview; lsSet(VIEW_KEY_D, view); drawToolbar(); drawList(); });
    const fo = qs("[data-fopen]", el), fc = qs("[data-fclose]", el);
    if (fo) fo.onclick = () => { closed.clear(); saveClosed(); drawList(); };
    if (fc) fc.onclick = () => { (data.groups || []).forEach((g) => g.split("/").forEach((_, i, a) => closed.add(a.slice(0, i + 1).join("/")))); closed.add(""); saveClosed(); drawList(); };
  };
  const load = async () => {
    const r = await GET("/api/devices");
    if (token !== pageToken) return;
    const first = !data, oldGroups = data ? JSON.stringify(data.groups || []) : "";
    data = r; state.groups = r.groups || state.groups;
    // redraw the filters only when new groups appeared and nobody uses them
    const tb = qs("[data-toolbar]", el);
    if (first || (oldGroups !== JSON.stringify(r.groups || []) && !tb.contains(document.activeElement) && !(ssOpen && tb.contains(ssOpen.btn)))) drawToolbar();
    drawList();
  };
  el.innerHTML = pageHead("Geräte", "Alles, was überwacht wird: Proxmox VE, Server mit Agent, SNMP-Geräte und Netzwerk-Checks.",
    `<button class="btn need-admin" type="button" data-add>${icon("plus")} Gerät hinzufügen</button>`) + `<div data-toolbar></div><div data-list>${loadingPanel()}</div>`;
  qs("[data-add]", el).onclick = () => addDevice(load);
  await load();
  if (token === pageToken) onPolled = () => { load().catch(() => {}); };
  every(30000, token, load);
};

// ---------- network map ----------
// The server sends the devices as a tree that starts at the internet (core/netmap.go). A wide page
// draws it from top to bottom or from left to right: on one side of the internet what is in it, on
// the other the routers and what is behind them. The VMs of a host stand in a group below or beside
// it, which folds up to their number. To fit into the width from top to bottom, neighbours with
// nothing behind them stand in blocks; the blocks get higher, the boxes narrower, and then neighbours
// with something behind them join the blocks too, theirs indented below them. From left to right only
// the boxes and gaps get smaller. A narrow page shows the same tree as an indented list.
const NM = { h: 46, gh: 28, gg: 6, pad: 8, gapX: 24, gapY: 10, row: 40, in: 16, fold: 150, narrow: 620, hg: 17 }; // px; gh = height of a VM and of the head of its group, hg = gap between the nodes of a cluster, in = room for the line at a block, fold = width of a folded group
// NM_FITS are the pictures of a tile from top to bottom, from wide to narrow: w = width of a box, cap = nodes in
// a block, hang = how many levels a neighbour in a block may have behind it, top = highest block above
// the internet. NM_FITS_RIGHT: the ones from left to right, row = gap for the lines, rows = VMs in
// a column, lead = a device stands level with the first one behind it, so that a long map starts at the top.
const NM_FITS = [[0, [[212, 1], [212, 2], [212, 3], [212, 4], [180, 3], [180, 5], [150, 4], [150, 7]]], [1, [[212, 8], [180, 10], [150, 12], [180, 20], [150, 20], [180, 32], [150, 32], [212, 1e6]]],
  [2, [[212, 20], [180, 32], [150, 32], [212, 1e6], [180, 1e6]]], [99, [[212, 1e6], [150, 1e6]]]].flatMap(([hang, l]) => l.map(([w, cap]) => ({ w, cap, hang, top: 1, rows: Math.max(6, cap * 2) })));
const NM_FITS_RIGHT = [[212, 40, 8], [212, 28, 8], [212, 28, 1e6], [180, 28, 8], [180, 28, 1e6], [150, 24, 8], [150, 24, 1e6]].map(([w, row, rows]) => ({ w, row, rows, lead: true }));
// NM_PAGE are the pictures of the page, which scrolls and zooms: everything on a level side by side.
const NM_PAGE = { down: { w: 212, cap: 1, hang: -1, top: 1, rows: 8 }, right: { w: 212, row: 40, rows: 8, lead: true } }, NM_ZOOMS = [0.2, 0.25, 0.33, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 2];
const NM_GUESTS_KEY = "pk95mon-map-guests", NM_VIEW_KEY = "pk95mon-map-view"; // the first one is of versions before the second
const NM_FLOWS = [["down", "Von oben nach unten"], ["right", "Von links nach rechts"]], NM_PLACES = [["below", "Darunter"], ["right", "Rechts daneben"]], NM_AS_MAP = [["map", "Wie auf der Netzwerkkarte"], ...NM_PLACES, ["closed", "Eingeklappt (nur die Anzahl)"]];

// netMapTree returns the internet as {root, kids, top, view, line = the device that checks it}, devices as {n: node, kids, up, p}, p =
// the group of its VMs {p: device, guests, open}. top = the devices in the internet itself; k names a
// node on the page. side = where everything behind a device stands, "right", "below" or "" = the way
// the map runs. view = {flow, guests, open(device id)}, guests = side of all devices with VMs instead
// of their own. A VM that is a device of its own (guest_of) goes into the group of its host as well,
// as an entry with dev = its node. One with a place elsewhere (guest_ref) has that and an entry with
// ref = icon that refers to it: an arrow to a device the host is behind, else a link. The open group of
// a cluster has its nodes, p.hosts = {host, guests}. root.hosts = ids of the devices with VMs.
function netMapTree(data, view) {
  const root = { root: true, k: "", kids: [], top: [], view, line: data.internet, hosts: [] }, by = new Map([["", root]]), own = new Map();
  for (const n of data.nodes) {
    const t = { n, k: "n:" + n.id, kids: [], up: by.get(n.up), side: n.internet ? "" : n.side || "" };
    by.set(n.id, t);
    const host = n.guest_of || (n.guest_ref ? n.guest_at.id : "");
    if (host) own.set(host, [...(own.get(host) || []), n]);
    if (n.guest_of) continue;
    (n.internet ? root.top : t.up.kids).push(t); // up comes first, see NetworkMap.Nodes
  }
  for (const t of by.values()) {
    if (t.root || t.n.guest_of) continue;
    const above = (n) => { for (let u = t.up; u && !u.root; u = u.up) if (u.n === n) return true; return false; };
    const seen = new Set(), devs = (own.get(t.n.id) || []).map((n) => {
      const g = n.guest_check, twice = seen.has(g.key), st = !n.enabled ? "disabled" : n.maintenance ? "maintenance" : netMapWorst([g, n]);
      seen.add(g.key); // two devices for the same VM are told apart by their names
      return { ...g, name: twice ? `${g.name} · ${n.name}` : g.name, state: st, monitor: n.monitor, dev: n, ref: !n.guest_ref ? "" : above(n) ? (view.flow === "right" ? "arrow-left" : "arrow-up") : "link" };
    });
    const all = [...t.n.guests, ...devs];
    if (!all.length) continue;
    if (devs.length) all.sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true }));
    t.p = { up: t, p: t.n, k: "p:" + t.n.id, all, open: view.open(t.n.id) };
    t.p.guests = t.p.open ? all : all.filter((g) => g.monitor);
    if (t.p.open && t.n.hosts) {
      t.p.hosts = [...t.n.hosts].sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true })).map((h) => ({ host: h, guests: all.filter((g) => g.node === h.name) }));
      const rest = all.filter((g) => !t.n.hosts.some((h) => h.name === g.node));
      if (rest.length) t.p.hosts.push({ host: { name: "Knoten unbekannt", state: "unknown" }, guests: rest });
    }
    if (!t.n.internet) t.side = view.guests || t.side;
    root.hosts.push(t.n.id);
  }
  return root;
}
const netMapWorst = (list) => ["crit", "warn", "unknown", "info"].find((s) => list.some((g) => g.state === s)) || "ok";
// netMapWord names a state, also the one behind a problem that is not drawn as one.
const NM_WHY = { acked: "quittiert", test: "Testsystem" };
const netMapWord = (x) => (x.was ? `${(STATES[x.was] || STATES.unknown)[0]}, ${NM_WHY[x.why] || x.why}` : x.state === "disabled" ? "Deaktiviert" : x.state === "maintenance" ? "In Wartung" : (STATES[x.state] || STATES.unknown)[0]);
// netMapPeers are the devices that share the line up with t, the ones it can change places with.
const netMapPeers = (t) => (!t.n ? [] : t.n.internet ? t.up.top : t.up.kids);

// netMapLayout sets x, y (the corner), w and h of every node and returns the size and the lines.
// A line runs from a node to the next level (bus = where it branches), down the side of a block
// (side = where) or to what stands to the right of a device (fork = where it branches).
function netMapLayout(root, fit) {
  const right = root.view.flow === "right", row = fit.row || NM.row, { w, hang } = fit;
  let all = [], lines = [], cap = fit.cap, bottom = 0;
  const rows = (h) => (h + NM.gapY) / (NM.h + NM.gapY), high = (k) => k.size * (NM.h + NM.gapY) - NM.gapY; // height of a block in nodes, and back
  const slot = (p) => (p.guests.length ? p.h : NM.h); // height a group takes next to a device
  const size = (t) => {
    t.w = w; t.h = NM.h;
    const p = t.p;
    t.to = t.side || (right ? "right" : "below");
    t.has = !!p || t.kids.length > 0;
    if (p) {
      const n = p.guests.length, grid = (x, n) => { x.rows = Math.ceil(n / Math.ceil(n / fit.rows || 1)); x.cols = n ? Math.ceil(n / x.rows) : 1; return x.cols * (w - 2 * NM.pad - 2) + (x.cols - 1) * NM.gg; };
      let inner;
      if (p.hosts) { // the nodes of a cluster side by side, each with a head of its own
        inner = p.hosts.reduce((a, h) => a + (h.w = grid(h, h.guests.length)), (p.hosts.length - 1) * NM.hg);
        p.rows = 1 + Math.max(...p.hosts.map((h) => h.rows || 0));
      } else inner = grid(p, n);
      p.w = n ? inner + 2 * NM.pad + 2 : Math.min(w, NM.fold);
      p.h = n ? NM.gh + p.rows * (NM.gh + NM.gg) - NM.gg + NM.pad + 2 : NM.gh;
    }
    for (const k of t.kids) size(k);
    // in a block: everything behind the device in one stack, to the right of it or below
    const kids = t.kids.reduce((a, k) => a + k.size, 0);
    if (t.to === "right" && t.has) {
      t.block = NM.in + w + NM.gapX + Math.max(p ? p.w : 0, ...t.kids.map((k) => k.block - NM.in));
      t.size = Math.max(1, (p ? rows(slot(p)) : 0) + kids);
      t.deep = 1;
    } else {
      t.block = NM.in + Math.max(w, p ? NM.in + p.w : 0, ...t.kids.map((k) => k.block));
      t.size = 1 + (p ? rows(p.h) : 0) + kids;
      t.deep = Math.max(0, ...t.kids.map((k) => k.deep + 1), p ? 1 : 0);
    }
  };
  // centre puts a node in the middle of its next level, which gets its places: at = middle of the node, room = all
  const centre = (t, list, gap, half, unit) => {
    let x = 0;
    list.forEach((c, i) => { if (i) x += gap(list[i - 1], c); c.from = x; x += c.room; });
    const last = list[list.length - 1], mid = !last ? half : fit.lead ? list[0].at : (list[0].at + last.from + last.at) / 2, off = Math.max(0, half - mid);
    for (const c of list) c.from += off;
    t.at = mid + off;
    t.room = Math.max(off + x, t.at - half + unit);
  };

  // block puts a node and what is behind it into a block, x = where its line runs down
  const block = (t, l, x, y) => {
    t.x = x + NM.in; t.y = y;
    all.push(t); lines.push(l.fork === undefined ? { ...l, to: t, side: x + 4 } : { ...l, to: t });
    return behind(t);
  };
  // behind places what is behind a node in a block and returns where the next one goes
  const behind = (t) => {
    const p = t.p, aside = t.to === "right" && t.has;
    const x = aside ? t.x + w + NM.gapX : t.x + NM.in, l = aside ? { from: t, fork: x - NM.gapX / 2 } : { from: t, in: true }, next = t.y + NM.h + NM.gapY;
    let y = aside ? t.y : next;
    if (p) {
      const h = aside ? slot(p) : p.h;
      p.x = x; p.y = y + (h - p.h) / 2;
      all.push(p); lines.push(aside ? { ...l, to: p } : { ...l, to: p, side: t.x + 4 });
      y += h + NM.gapY;
    }
    for (const k of t.kids) y = block(k, l, x - NM.in, y);
    y = Math.max(y, next);
    bottom = Math.max(bottom, y - NM.gapY);
    return y;
  };

  // --- from top to bottom ---
  // the columns below a node: one for each neighbour with much behind it, blocks for the others
  const columns = (kids) => {
    const cols = [], small = (k) => k.deep <= hang;
    for (let i = 0; i < kids.length;) {
      if (!small(kids[i])) { cols.push([kids[i++]]); continue; }
      let j = i, rows = 0;
      while (j < kids.length && small(kids[j])) rows += kids[j++].size;
      const max = rows / Math.ceil(rows / cap) + 0.99;
      for (let list = null, n = 0; i < j; i++) {
        if (!list || n + kids[i].size > max) { cols.push(list = []); n = 0; }
        list.push(kids[i]); n += kids[i].size;
      }
    }
    return cols;
  };
  const measure = (t) => {
    t.cols = [];
    if (t.to === "right" && t.has) { t.at = w / 2; t.room = t.block - NM.in; return; }
    t.cols = columns(t.kids).map((list) => {
      if (list.length > 1) return { list, at: NM.in + w / 2, room: Math.max(...list.map((k) => k.block)) };
      measure(list[0]);
      return { list, at: list[0].at, room: list[0].room };
    });
    if (t.p) t.cols.push({ list: [t.p], at: t.p.w / 2, room: t.p.w });
    centre(t, t.cols, () => NM.gapX, w / 2, w);
  };
  const place = (t, x0, y) => {
    t.x = x0 + t.at - w / 2; t.y = y;
    all.push(t);
    if (t.to === "right" && t.has) { behind(t); return; }
    const low = y + NM.h, bus = low + row / 2;
    bottom = Math.max(bottom, low);
    for (const c of t.cols) {
      const x = x0 + c.from;
      let ky = low + row;
      if (c.list.length > 1) { for (const k of c.list) ky = block(k, { from: t, bus }, x, ky); continue; }
      const k = c.list[0];
      if (k.p && !k.n) { k.x = x; k.y = ky; all.push(k); bottom = Math.max(bottom, ky + k.h); } else place(k, x, ky);
      lines.push({ from: t, to: k, bus });
    }
  };

  // --- from left to right ---
  const depths = []; // the widest of every level
  const measureRight = (t, d) => {
    if (t.to === "below") { t.next = []; t.at = NM.h / 2; t.room = high(t); depths[d] = Math.max(depths[d] || 0, t.block - NM.in); return; }
    t.next = t.kids.concat(t.p || []);
    t.kids.forEach((k) => measureRight(k, d + 1));
    if (t.p) { t.p.at = t.p.h / 2; t.p.room = t.p.h; t.p.next = []; depths[d + 1] = Math.max(depths[d + 1] || 0, t.p.w); }
    depths[d] = Math.max(depths[d] || 0, w);
    centre(t, t.next, (a, b) => (a.next.length || b.next.length || a.p || b.p ? 2 : 1) * NM.gapY, NM.h / 2, NM.h);
  };
  const placeRight = (t, y0, x, d) => {
    t.x = x; t.y = y0 + t.at - t.h / 2;
    all.push(t);
    if (t.to === "below") { behind(t); return; }
    bottom = Math.max(bottom, x + depths[d]);
    const next = x + depths[d] + row;
    for (const k of t.next) { placeRight(k, y0 + k.from, next, d + 1); lines.push({ from: t, to: k, bus: next - row / 2 }); }
  };

  // each side of the internet on its own; the first one is turned over. mid and wide are across the
  // flow, long is along it.
  const half = (kids, turn) => {
    const t = { root: true, kids };
    all = []; lines = []; bottom = 0; depths.length = 0;
    size(t);
    if (right) { measureRight(t, 0); placeRight(t, 0, 0, 0); bottom = Math.max(...all.map((x) => x.x + x.w)); } else { measure(t); place(t, 0, 0); }
    return { all: all.slice(1), lines: lines.map((l) => ({ ...l, from: l.from === t ? root : l.from, turn })), long: bottom, mid: t.at, wide: t.room };
  };
  const b = half(root.kids, false);
  cap = fit.top;
  const a = half(root.top, true);
  const mid = Math.max(a.mid, b.mid), wide = mid + Math.max(a.wide - a.mid, b.wide - b.mid);
  root.w = w; root.h = NM.h; root.p = null;
  const box = right ? w : NM.h, start = a.long - box;
  const [cross, along, len] = right ? ["y", "x", "w"] : ["x", "y", "h"];
  root[cross] = mid - (right ? NM.h : w) / 2; root[along] = start;
  for (const p of [a, b]) {
    const shift = mid - p.mid, turned = (v, l) => (p === a ? start + box - v - l : start + v);
    for (const t of p.all) { t[cross] += shift; t[along] = turned(t[along], t[len]); }
    for (const l of p.lines) {
      if (l.bus !== undefined) l.bus = turned(l.bus, 0);
      for (const k of ["side", "fork"]) if (l[k] !== undefined) l[k] = right ? turned(l[k], 0) : l[k] + shift;
    }
  }
  const long = start + b.long;
  return { all: [root, ...a.all, ...b.all], lines: [...a.lines, ...b.lines], fit, right, w: right ? long : wide, h: right ? wide : long, mid: right ? 0 : mid, below: right ? long : b.wide };
}
// netMapBest returns the picture that is largest in W × H, and its scale; wider boxes show more of a name.
function netMapBest(root, W, H) {
  const right = root.view.flow === "right", fits = right ? [4, 0].flatMap((n) => NM_FITS_RIGHT.map((f) => ({ ...f, rows: n || f.rows, lead: false }))) : NM_FITS.flatMap((f) => [1, 2, 4].filter((n) => n === 1 || n / 2 < root.top.length).map((top) => ({ ...f, top })));
  let best = null, score = 0;
  for (const fit of fits) {
    const L = netMapLayout(root, fit), scale = Math.min(1.8, W / L.w, H / L.h), sc = scale * (0.7 + (0.3 * fit.w) / 212);
    if (sc > score + 0.001) { score = sc; best = { fit, scale }; }
  }
  return { L: netMapLayout(root, best.fit), scale: best.scale };
}
// netMapMore returns how much higher than H a map from top to bottom has to be to be readable in the
// width W: 0 = its picture in W × H has at least the scale min, else it is drawn in the scale good.
function netMapMore(root, W, H, min, good) {
  if (netMapBest(root, W, H).scale >= min) return 0;
  const all = NM_FITS.map((fit) => { const L = netMapLayout(root, fit), scale = Math.min(good, W / L.w); return { scale, h: L.h * scale }; });
  const top = Math.max(...all.map((x) => x.scale));
  return Math.max(0, Math.ceil(Math.min(...all.filter((x) => x.scale > top - 0.001).map((x) => x.h))) - H);
}
// netMapPaths draws the lines with rounded corners.
function netMapPaths(L) {
  const f = (v) => Math.round(v * 10) / 10;
  const poly = (pts) => {
    let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [a, p, b] = [pts[i - 1], pts[i], pts[i + 1]], la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(8, la / 2, lb / 2);
      if (r < 0.5) { d += `L${f(p[0])} ${f(p[1])}`; continue; }
      d += `L${f(p[0] + (a[0] - p[0]) / la * r)} ${f(p[1] + (a[1] - p[1]) / la * r)}Q${f(p[0])} ${f(p[1])} ${f(p[0] + (b[0] - p[0]) / lb * r)} ${f(p[1] + (b[1] - p[1]) / lb * r)}`;
    }
    return d + `L${f(pts[pts.length - 1][0])} ${f(pts[pts.length - 1][1])}`;
  };
  return L.lines.map(({ from, to, side, bus, fork, turn, in: within }) => {
    const fx = from.x + from.w / 2, fy = from.y + from.h / 2, tx = to.x + to.w / 2, ty = to.y + to.h / 2;
    let pts;
    if (fork !== undefined) {
      const my = to.n ? ty : fy <= to.y + to.h ? fy : to.y + NM.gh / 2;
      pts = [[from.x + from.w, fy], [fork, fy], [fork, my], [to.x, my]];
    } else if (side !== undefined) {
      const my = to.n ? ty : to.y + NM.gh / 2, end = side < to.x ? to.x : to.x + to.w, y1 = turn && !L.right ? from.y : from.y + from.h;
      pts = within ? [[side, y1], [side, my], [end, my]] : [[fx, y1], [fx, bus], [side, bus], [side, my], [end, my]];
    } else if (L.right) pts = [[turn ? from.x : from.x + from.w, fy], [bus, fy], [bus, ty], [turn ? to.x + to.w : to.x, ty]];
    else pts = [[fx, turn ? from.y : from.y + from.h], [fx, bus], [tx, bus], [tx, turn ? to.y + to.h : to.y]];
    return `<path class="${to.n && to.n.loose ? "loose" : ""}" d="${poly(pts)}"/>`;
  }).join("");
}
const nmMonitor = `<span class="nm-mon" title="Hier läuft das Monitoring">${icon("pulse")}</span>`;
// netMapGroup is the group of the VMs of a device; its head folds it, except in a tile (plain).
function netMapGroup(t, plain) {
  const all = t.all, keys = [...new Set(all.map((g) => g.key))], ct = keys.filter((k) => k.startsWith("pve:ct:")).length, vm = keys.length - ct;
  const worst = netMapWorst(all), bad = all.filter((g) => g.state === worst).length;
  const label = [vm && plural(vm, "VM", "VMs"), ct && `${ct} Container`].filter(Boolean).join(", "), tip = worst === "ok" ? label : `${label} · ${bad} × ${STATES[worst][0]}`;
  const head = `<span class="nm-ic" aria-hidden="true"></span><span class="nm-t">${label}</span>${worst === "ok" ? "" : `<span class="sr-only"> (${esc(`${bad} × ${STATES[worst][0]}`)})</span>`}`;
  return `<div class="nm-group${t.open ? "" : ` closed nm-${worst}`}">${plain ? `<div class="nm-gh nm-${worst}" title="${esc(tip)}">${head}</div>`
    : `<button class="nm-gh nm-${worst}" type="button" data-nm-fold="${esc(t.p.id)}" data-fk="nm-fold:${esc(t.p.id)}" aria-expanded="${t.open}" title="${esc(tip)} – ${t.open ? "einklappen" : "ausklappen"}">${head}${icon("chevron-down")}</button>`}
    ${t.hosts ? `<div class="nm-hosts">${t.hosts.map((h) => netMapHost(h, plain)).join("")}</div>` : t.guests.length ? netMapGuests(t, plain) : ""}</div>`;
}
const netMapGuests = (t, plain) => `<div class="nm-gs"${t.rows ? ` style="grid-template-rows:repeat(${t.rows},${NM.gh}px)"` : ""}>${t.guests.map((g) => netMapGuest(g, plain)).join("")}</div>`;
// netMapHost is a node of a cluster with the VMs that are on it now.
function netMapHost(t, plain) {
  const h = t.host, word = netMapWord(h), n = t.guests.length, tip = `${h.name}: ${h.key ? word : "Zustand nicht überwacht"}`;
  const body = `<span class="nm-ic" aria-hidden="true"></span><span class="nm-t">${esc(h.name)}</span><span class="nm-num" title="VMs und Container">${n}</span>${h.key ? `<span class="sr-only"> (${esc(word)})</span>` : ""}`;
  return `<div class="nm-host"${t.w ? ` style="width:${t.w}px"` : ""}>${h.key ? `<a class="nm-gh nm-${esc(h.state)}" href="${checkPath(h.device_id, h.key)}" data-go draggable="false" title="${esc(tip)}">${body}</a>` : `<div class="nm-gh nm-unknown" title="${esc(tip)}">${body}</div>`}${n ? netMapGuests(t, plain) : ""}</div>`;
}
function netMapGuest(g, plain) {
  const word = netMapWord(g), n = g.dev, cls = `nm-node nm-guest nm-${esc(g.state)}${g.monitor ? " nm-here" : ""}`;
  const body = `<span class="nm-ic" aria-hidden="true"></span><span class="nm-t">${esc(g.name)}</span>${g.monitor ? nmMonitor : ""}<span class="sr-only"> (${esc(word)})</span>`;
  if (!n) return `<a class="${cls}" href="${checkPath(g.device_id, g.key)}" data-go draggable="false" title="${esc(g.name)}: ${esc(word)}">${body}</a>`;
  const tip = [g.name, g.ref && "steht an eigener Stelle auf der Karte", `${n.name}: ${netMapWord({ ...n, state: !n.enabled ? "disabled" : n.maintenance ? "maintenance" : n.state })}`, n.message, g.was && `VM: ${word}`].filter(Boolean).join(" · ");
  return `<div class="${cls}${g.ref ? " nm-ref" : ""}"${g.ref ? ` data-nm-same="${esc(n.id)}"` : ""} data-nm-id="${esc(n.id)}"><a class="nm-l" href="/devices/${enc(n.id)}" data-go draggable="false" title="${esc(tip)}">${body}<span class="nm-own">${icon(g.ref || devIcon({ icon: n.icon_set || n.icon_auto, type: n.type }))}</span></a>${plain || g.ref ? "" : `<span class="nm-btns">${netMapBtn(n, "data-nm-dep", "link", NM_EDIT)}</span>`}</div>`;
}
const NM_EDIT = "Abhängigkeit, Platz und Symbol ändern";
const netMapBtn = (n, attr, ic, l) => `<button class="ib sm-ib need-admin" type="button" ${attr}="${esc(n.id)}" title="${l}" aria-label="${esc(n.name)}: ${l}">${icon(ic)}</button>`;
// netMapAt names the host of a device that is a VM, in a cluster with the node it is on now.
const netMapAt = (n) => (n.guest_check && n.guest_check.node ? `${n.guest_check.node} (${n.guest_at.name})` : n.guest_at.name);
function netMapNode(t, plain) {
  if (t.root && t.line) { // the device that checks the connection is the internet itself
    const n = t.line, st = !n.enabled ? "disabled" : n.maintenance ? "maintenance" : n.state, word = netMapWord(st === n.state ? n : { state: st });
    const sub = st === "crit" || st === "warn" || (st === n.state && n.was) ? n.message || word : st === "ok" ? "Verbindung steht" : word;
    return `<div class="nm-node nm-root nm-line nm-${esc(st)}" data-nm-id=""><a class="nm-l" href="/devices/${enc(n.id)}" data-go draggable="false" title="${esc([n.name, word, n.message].filter(Boolean).join(" · "))}"><span class="nm-ic">${icon("globe")}</span><span class="nm-t"><b>Internet</b><small>${esc(sub)}</small></span><span class="sr-only"> (${esc(word)})</span></a>
      ${plain ? "" : `<span class="nm-btns">${netMapBtn(n, "data-nm-dep", "link", NM_EDIT)}</span>`}</div>`;
  }
  if (t.root) return `<div class="nm-node nm-root" data-nm-id=""><span class="nm-l">${icon("globe")}<span class="nm-t"><b>Internet</b></span></span></div>`;
  if (t.p && !t.n) return netMapGroup(t, plain);
  const n = t.n, st = !n.enabled ? "disabled" : n.maintenance ? "maintenance" : n.state;
  const word = netMapWord(st === n.state ? n : { state: st });
  const sub = st === "crit" || st === "warn" || (st === n.state && n.was) ? n.message || word : n.guest_ref ? `läuft auf ${netMapAt(n)}` : [n.guest, n.router ? "Router" : TYPE_LABELS[n.type] || n.type].filter(Boolean).join(" · ");
  const btn = (attr, ic, l) => netMapBtn(n, attr, ic, l);
  return `<div class="nm-node nm-${esc(st)}${n.monitor ? " nm-here" : ""}"${n.guest_ref ? ` data-nm-same="${esc(n.id)}"` : ""} data-nm-id="${esc(n.id)}"><a class="nm-l" href="/devices/${enc(n.id)}" data-go draggable="false" title="${esc([n.name, word, n.guest && n.guest_at ? `${n.guest} auf ${netMapAt(n)}` : n.guest, n.message].filter(Boolean).join(" · "))}"><span class="nm-ic">${icon(devIcon({ icon: n.icon_set || n.icon_auto, type: n.type }))}</span><span class="nm-t"><b>${esc(n.name)}</b><small>${esc(sub)}</small></span>${n.monitor ? nmMonitor : ""}<span class="sr-only"> (${esc(word)})</span></a>
    ${plain ? "" : `<span class="nm-btns">${t.up && netMapPeers(t).length > 1 ? btn("data-nm-move", "move", "Verschieben: ziehen oder Pfeiltasten") : ""}${t.to && !n.internet && (t.p || t.kids.length) ? btn("data-nm-side", t.to === "right" ? "arrow-down" : "arrow-right", t.to === "right" ? "Alles dahinter darunter anzeigen" : "Alles dahinter rechts daneben anzeigen") : ""}${btn("data-nm-dep", "link", NM_EDIT)}</span>`}</div>`;
}
const nmZoomed = (L, z) => `width:${Math.ceil(L.w * z)}px;height:${Math.ceil(L.h * z)}px`;
const nmAt = (t) => `left:${Math.round(t.x)}px;top:${Math.round(t.y)}px;width:${Math.round(t.w)}px;height:${t.h}px`;
const netMapCanvas = (L, plain) => `<div class="nm-canvas" style="width:${Math.ceil(L.w)}px;height:${Math.ceil(L.h)}px">
    <svg aria-hidden="true">${netMapPaths(L)}</svg>
    ${L.all.map((t) => `<div class="nm-at" data-k="${esc(t.k)}" style="${nmAt(t)}">${netMapNode(t, plain)}</div>`).join("")}</div>`;
function netMapHTML(root, L, plain, zoom) {
  if (!L) {
    const li = (t) => `<li data-k="${esc(t.k)}"${t.n && t.n.loose ? ' class="loose"' : ""}>${netMapNode(t, plain)}${t.kids && (t.kids.length || t.p) ? `<ul>${t.kids.map(li).join("")}${t.p ? li(t.p) : ""}</ul>` : ""}</li>`;
    return `<ul class="nm-list"><li>${netMapNode(root, plain)}<ul>${root.top.map(li).join("")}${root.kids.map(li).join("")}</ul></li></ul>`;
  }
  return `<div class="nm-scroll" tabindex="0" role="group" aria-label="Netzwerkkarte"><div class="nm-zoomed" style="${nmZoomed(L, zoom)}"><div style="transform:scale(${zoom});transform-origin:0 0">${netMapCanvas(L, plain)}</div></div></div>`;
}
// netMapDrag moves a device among those with the same line up, with the mouse everywhere on it, with
// a finger on its handle. The others make room and the lines follow; what is behind the device moves
// with it. On the other side of the device they hang on, a device or the group of the VMs takes
// everything behind that device there. save gets the change for the server, null = as before.
function netMapDrag(box, root, L, zoom, token, save) {
  const nodes = new Map(), walk = (t) => { nodes.set(t.k, t); if (t.p) nodes.set(t.p.k, t.p); [...(t.top || []), ...t.kids].forEach(walk); };
  walk(root);
  let busy = false, saving = false;
  const setOrder = (t, list, side) => {
    if (!t.up.root) t.up.side = side;
    if (!t.n) return;
    if (t.n.internet) t.up.top = list; else t.up.kids = list;
  };
  const canvas = qs(".nm-canvas", box), scroll = qs(".nm-scroll", box);
  const el = (t) => qs(`[data-k="${CSS.escape(t.k)}"]`, box);
  const apply = () => {
    canvas.style.width = Math.ceil(L.w) + "px"; canvas.style.height = Math.ceil(L.h) + "px";
    qs(".nm-zoomed", box).style.cssText = nmZoomed(L, zoom());
    for (const t of L.all) el(t).style.cssText = nmAt(t);
    qs("svg", canvas).innerHTML = netMapPaths(L);
  };
  const start = (e) => {
    const handle = e.target.closest("[data-nm-move]"), at = e.target.closest("[data-k]"), t = at && nodes.get(at.dataset.k);
    if (busy || e.button || !can("admin") || !t || t.root || !e.target.closest(".nm-node, .nm-group") || (!handle && (e.pointerType === "touch" || (t.n && e.target.closest("button"))))) return;
    const peers = netMapPeers(t), side0 = t.up.to, turns = L && !t.up.root;
    if (peers.length < 2 && !turns) return;
    const sx = e.clientX, sy = e.clientY, pid = e.pointerId, rest = peers.filter((x) => x !== t), r0 = at.getBoundingClientRect();
    let px = sx, py = sy, on = false, timer = 0, now = peers, side = side0;
    const step = () => {
      if (!on) {
        if (Math.hypot(px - sx, py - sy) < 6) return;
        on = busy = true;
        at.classList.add("drag"); box.classList.add("nm-moving");
        if (L) timer = setInterval(() => { const r = scroll.getBoundingClientRect(), by = (v, a, b) => (v > b - 30 ? 12 : v < a + 30 ? -12 : 0), x = by(px, r.left, r.right), y = by(py, r.top, r.bottom); if (x || y) { scroll.scrollLeft += x; scroll.scrollTop += y; step(); } }, 16);
      }
      if (!L) { // the list: behind every one whose middle is above the finger
        const li = (x) => el(x), mid = (x) => { const r = qs(".nm-node", li(x)).getBoundingClientRect(); return r.top + r.height / 2; };
        const i = rest.filter((x) => mid(x) < py).length, list = [...rest.slice(0, i), t, ...rest.slice(i)];
        if (list.every((x, j) => x === now[j])) return;
        now = list;
        if (rest[i]) li(rest[i]).before(at); else li(rest[rest.length - 1]).after(at);
        return;
      }
      // the place whose picture has the device closest to the pointer
      const z = zoom(), sr = scroll.getBoundingClientRect(), left = (l) => sr.left - scroll.scrollLeft + Math.max(0, (scroll.clientWidth - l.w * z) / 2), top = canvas.getBoundingClientRect().top;
      const cx = px - sx + r0.left, cy = py - sy + r0.top;
      if (turns) { // next to the device it hangs on, or under it; elsewhere the side stays
        const ux = (cx - left(L)) / z - t.up.x, uy = (cy - top) / z - t.up.y, w = L.fit.w * 0.6;
        if (side === "right" ? ux < w && uy > NM.h * 0.4 : ux > w && uy < NM.h * 0.9) side = side === "right" ? "below" : "right";
      }
      let best = Infinity, list = now;
      for (let i = 0; i <= rest.length; i++) {
        const o = [...rest.slice(0, i), t, ...rest.slice(i)];
        setOrder(t, o, side);
        const l = netMapLayout(root, L.fit), d = Math.hypot(left(l) + t.x * z - cx, top + t.y * z - cy);
        if (d < best - 0.5) { best = d; list = o; }
      }
      now = list;
      setOrder(t, list, side);
      L = netMapLayout(root, L.fit);
      t.x = (cx - left(L)) / z; t.y = (cy - top) / z;
      apply();
    };
    const move = (ev) => { if (ev.pointerId === pid) { px = ev.clientX; py = ev.clientY; step(); } };
    const end = (keep) => {
      for (const [n, f] of evs) removeEventListener(n, f, true);
      clearInterval(timer);
      if (!on) return;
      addEventListener("click", stop, true); // the one that belongs to letting go
      setTimeout(() => removeEventListener("click", stop, true), 0);
      busy = false;
      at.classList.remove("drag"); box.classList.remove("nm-moving");
      if (token !== pageToken) return;
      if (!keep) { now = peers; side = side0; }
      setOrder(t, now, side);
      if (L) { L = netMapLayout(root, L.fit); apply(); }
      const ch = {};
      if (t.n && now.some((x, i) => x !== peers[i])) ch.order = now.map((x) => x.n.id);
      if (side !== side0) ch.sides = { [t.up.n.id]: side };
      save(ch.order || ch.sides ? ch : null);
    };
    const stop = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    const up = (ev) => { if (ev.pointerId === pid) { move(ev); end(true); } }, cancel = (ev) => { if (ev.pointerId === pid) end(false); }, esc1 = (ev) => { if (on && ev.key === "Escape") { ev.preventDefault(); end(false); } };
    const evs = [["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", esc1]];
    for (const [n, f] of evs) addEventListener(n, f, true);
  };
  const key = (e) => {
    const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key], b = e.target.closest("[data-nm-move]");
    if (!d || !b) return;
    e.preventDefault();
    const t = nodes.get("n:" + b.dataset.nmMove), list = [...netMapPeers(t)], i = list.indexOf(t);
    if (busy || saving || !list[i + d]) return;
    [list[i], list[i + d]] = [list[i + d], list[i]];
    saving = true;
    save({ order: list.map((x) => x.n.id) }).finally(() => { saving = false; });
  };
  const part = qs(".nm-scroll, .nm-list", box);
  part.addEventListener("pointerdown", start);
  part.addEventListener("keydown", key);
  part.addEventListener("dragstart", (e) => e.preventDefault());
  return () => busy;
}
// netMapWire sets on the map what a device hangs behind: the two are clicked one after the other, or
// a line is drawn with the mouse from the device to the one before it. While it is on, a click on a
// device does not open it. connect(id, to) saves, to = "" is the internet; changed() shows how far it is.
function netMapWire(box, connect, changed) {
  let on = false, from = "", busy = false, skip = false;
  const hit = (x) => { const n = x && x.closest && x.closest("[data-nm-id]"); return n && box.contains(n) ? n : null; };
  const node = (id) => qs(`[data-nm-id="${CSS.escape(id)}"]`, box);
  const mark = (to) => qsa("[data-nm-id]", box).forEach((x) => {
    const id = x.dataset.nmId;
    x.classList.toggle("nm-from", on && !!from && id === from);
    x.classList.toggle("nm-to", on && !!to && id === to.dataset.nmId && id !== from);
  });
  const set = (id) => { from = id; mark(); changed(); };
  const toggle = (v) => { on = v; box.classList.toggle("nm-wiring", v); set(""); };
  const finish = (id, to) => { set(""); connect(id, to); };
  box.addEventListener("click", (e) => {
    const x = on && hit(e.target);
    if (!x) return;
    e.preventDefault(); e.stopPropagation();
    const id = x.dataset.nmId;
    if (skip) return; // it belongs to letting go of a line
    if (!from) { if (id) set(id); } else if (id === from) set(""); else finish(from, id);
  }, true);
  box.addEventListener("pointerdown", (e) => {
    const x = on && hit(e.target);
    if (!x) return;
    e.stopPropagation(); // the device is not moved
    const id = x.dataset.nmId;
    if (!id || busy || e.button || e.pointerType === "touch") return;
    const sx = e.clientX, sy = e.clientY, pid = e.pointerId, scroll = qs(".nm-scroll", box);
    let px = sx, py = sy, line = null, to = null, timer = 0;
    const step = () => {
      if (!line) {
        if (Math.hypot(px - sx, py - sy) < 6) return;
        busy = true;
        set(id);
        document.body.insertAdjacentHTML("beforeend", `<svg class="nm-wire" aria-hidden="true"><path/><circle r="5"/></svg>`);
        line = document.body.lastElementChild;
        timer = setInterval(() => {
          const r = scroll && scroll.getBoundingClientRect(), by = (v, a, b) => (v > b - 30 ? 12 : v < a + 30 ? -12 : 0);
          if (!r || px < r.left || px > r.right || py < r.top || py > r.bottom) return;
          const dx = by(px, r.left, r.right), dy = by(py, r.top, r.bottom);
          if (dx || dy) { scroll.scrollLeft += dx; scroll.scrollTop += dy; step(); }
        }, 16);
      }
      const r = x.getBoundingClientRect();
      qs("path", line).setAttribute("d", `M${r.left + r.width / 2} ${r.top + r.height / 2}L${px} ${py}`);
      qs("circle", line).setAttribute("cx", px); qs("circle", line).setAttribute("cy", py);
      to = hit(document.elementFromPoint(px, py));
      mark(to);
    };
    const move = (ev) => { if (ev.pointerId === pid) { px = ev.clientX; py = ev.clientY; step(); } };
    const end = (keep) => {
      for (const [n, f] of evs) removeEventListener(n, f, true);
      clearInterval(timer);
      if (!line) return;
      line.remove();
      busy = false; skip = true;
      setTimeout(() => { skip = false; }, 0);
      if (!on || !box.isConnected) return;
      if (keep && to && to.dataset.nmId !== id) finish(id, to.dataset.nmId); else set("");
    };
    const up = (ev) => { if (ev.pointerId === pid) { move(ev); end(true); } }, cancel = (ev) => { if (ev.pointerId === pid) end(false); }, esc1 = (ev) => { if (line && ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); end(false); } };
    const evs = [["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", esc1]];
    for (const [n, f] of evs) addEventListener(n, f, true);
  }, true);
  box.addEventListener("dragstart", (e) => { if (on) e.preventDefault(); });
  box.addEventListener("keydown", (e) => {
    if (!on || busy || e.key !== "Escape") return;
    e.preventDefault();
    if (from) set(""); else toggle(false);
  });
  // sync goes on after the map was drawn again
  const sync = () => { if (!node(from)) from = ""; mark(); changed(); };
  return { toggle, sync, on: () => on, from: () => from, busy: () => busy };
}
// routerDialog asks for the device that stands right below the internet.
function routerDialog(data, done) {
  formDialog({
    title: "Welches Gerät ist dein Router?", ic: "shield", cls: "", button: "Speichern",
    text: "Es steht dann direkt unter dem Internet. An den Alarmen ändert das nichts.",
    fields: [{ name: "place", label: "Router oder Firewall", type: "select", value: "", options: [["", "Bitte wählen"], ...[...data.nodes, ...data.unplaced].sort(byName).map((d) => [d.id, d.name])], wide: true }],
    submit: async (v) => {
      if (!v.place) return;
      await PUT("/api/map", { places: { [v.place]: "router" } });
      toast("Gespeichert.");
      await done();
    },
  });
}
// locationDialog sets where the monitoring runs: a device and, if it has any, one of its VMs.
function locationDialog(data, done) {
  const devs = [...data.nodes, ...data.unplaced].sort(byName), loc = data.location;
  formDialog({
    title: "Wo läuft das Monitoring?", ic: "pulse", cls: "", button: "Speichern",
    text: "Die Karte zeigt es an dieser Stelle. An den Alarmen ändert das nichts.",
    fields: [
      { name: "device", label: "Gerät", type: "select", value: loc.device, options: [["", "Nicht festgelegt"], ...devs.map((d) => [d.id, d.name])], wide: true, hint: "Der Server, auf dem das Monitoring läuft, z. B. der Proxmox-Host." },
      { name: "guest", label: "VM oder Container", type: "select", options: [["", "Direkt auf dem Gerät"]], wide: true, hint: "Ist die VM selbst als Gerät angelegt, wähle oben gleich dieses Gerät." },
    ],
    onMount: (dl) => {
      const dev = qs('[name="device"]', dl), guest = qs('[name="guest"]', dl);
      const fill = () => {
        const d = devs.find((x) => x.id === dev.value), gs = (d && d.guests) || [];
        guest.innerHTML = `<option value="">Direkt auf dem Gerät</option>` + gs.map((g) => `<option value="${esc(g.key)}">${esc(g.name)}</option>`).join("");
        guest.value = dev.value === loc.device && gs.some((g) => g.key === loc.guest) ? loc.guest : "";
        qs('[data-field="guest"]', dl).hidden = !gs.length;
      };
      dev.addEventListener("change", fill);
      fill();
    },
    submit: async (v) => {
      try { await PUT("/api/settings", { location: { device: v.device, guest: v.guest } }); } catch (e) { throw stripErr(e, "location"); }
      toast("Gespeichert.");
      await done();
    },
  });
}
// mapBoardDialog puts the map as it is shown on a dashboard, where a TV can show it too.
async function mapBoardDialog(look) {
  let list;
  try { list = ((await GET("/api/dashboards")).dashboards || []).filter((b) => b.id !== HOME); } catch (e) { toastErr(e); return; }
  formDialog({
    title: "Netzwerkkarte auf ein Dashboard", ic: "desktop", cls: "", button: "Hinzufügen",
    text: "Die Karte wird so übernommen, wie du sie gerade siehst. Auf einen Fernseher kommt das Dashboard unter Dashboards → Fernseher.",
    fields: [
      { name: "board", label: "Dashboard", type: "select", value: "", options: [["", "Neues Dashboard"], ...list.map((b) => [b.id, b.name])], wide: true },
      { name: "name", label: "Name", value: "Netzwerkkarte", wide: true },
    ],
    onMount: (dl) => {
      const b = qs('[name="board"]', dl), sync = () => { qs('[data-field="name"]', dl).hidden = !!b.value; };
      b.addEventListener("change", sync);
      sync();
    },
    submit: async (v) => {
      const [w, h] = tileSize("map"), b = list.find((x) => x.id === v.board), tiles = b ? b.tiles : [];
      const next = { name: b ? b.name : v.name.trim() || "Netzwerkkarte", rev: b ? b.rev : 0, tiles: [...tiles, { kind: "map", ...look, ...freeSpot(tiles, w, h) }] };
      const r = b ? await PUT("/api/dashboards/" + enc(b.id), next) : await POST("/api/dashboards", next);
      toast("Netzwerkkarte hinzugefügt.");
      go("/dashboards/" + enc(r.id));
    },
  });
}
PAGES["/map"] = async (el, token) => {
  let data = null, seen = "", shown = "", moving = () => false;
  // how this browser shows the map: open = whether the VMs are shown, but for the devices in flip
  let view = { flow: "down", zoom: 1, open: lsGet(NM_GUESTS_KEY) !== "off", flip: [] };
  try { view = { ...view, ...JSON.parse(lsGet(NM_VIEW_KEY) || "{}") }; } catch (e) { /* as at the first visit */ }
  if (!(view.zoom >= NM_ZOOMS[0] && view.zoom <= NM_ZOOMS[NM_ZOOMS.length - 1])) view.zoom = 1;
  let anchor = ""; // the device that stays where it is on the screen when the map is drawn again
  let guests = ""; // for those who may not change the map: side of all VMs, until the page is left
  const isOpen = (id) => view.flip.includes(id) !== view.open;
  const setView = (v) => { view = { ...view, ...v }; lsSet(NM_VIEW_KEY, JSON.stringify(view)); draw(); };
  const sel = new Set();
  el.innerHTML = pageHead("Netzwerkkarte", "Vom Internet über den Router bis zum letzten Gerät: was hinter was hängt.",
    `<button class="btn gray need-op" type="button" data-nm-board>${icon("desktop")} Auf ein Dashboard</button>
    <button class="btn gray need-admin" type="button" data-nm-loc>${icon("pulse")} Standort des Monitorings</button>`) + `<div data-map>${loadingPanel()}</div>`;
  const box = qs("[data-map]", el);
  const syncSel = () => {
    const b = qs("[data-nm-assign]", box);
    if (b) { b.disabled = !sel.size; b.lastChild.textContent = sel.size ? ` ${plural(sel.size, "Gerät", "Geräte")} zuordnen` : " Auswahl zuordnen"; }
  };
  const node = (id) => [...data.nodes, ...data.unplaced, ...(data.internet ? [data.internet] : [])].find((n) => n.id === id);
  const wire = netMapWire(box, async (id, to) => {
    const n = node(id), up = to ? node(to) : null;
    if (!n || (to && !up)) return;
    // the picture follows what was drawn: directly at the internet, or no longer there
    const place = !up ? (n.router || n.internet ? null : n.type === "net" || n.type === "m365" ? "internet" : "router") : n.internet ? "network" : n.place === "router" && !n.up ? "" : null;
    try {
      await POST("/api/devices/depends", { ids: [id], depends_on: to });
      if (place !== null) await PUT("/api/map", { places: { [id]: place } });
      toast(up ? `„${n.name}“ hängt jetzt hinter „${up.name}“.` : `„${n.name}“ ${n.internet || place === "internet" ? "steht jetzt im Internet" : "hängt jetzt direkt am Internet"}.`);
    } catch (e) { if (!e.demo) toast(e.fields ? Object.values(e.fields).join(" ") : e.message, "error"); }
    anchor = to && "n:" + to;
    await load().catch(toastErr);
  }, () => {
    const b = qs("[data-nm-wire]", box), h = qs("[data-nm-wirehint]", box), n = wire.from() && node(wire.from());
    if (!b) return;
    b.setAttribute("aria-pressed", wire.on());
    b.classList.toggle("gray", !wire.on());
    b.lastChild.textContent = wire.on() ? " Fertig" : " Verbinden";
    h.hidden = !wire.on();
    qs("span", h).textContent = n ? `Wohinter hängt „${n.name}“? Wähle das Gerät davor, z. B. den Switch, oder das Internet.` : matchMedia("(hover: hover)").matches ? "Ziehe eine Linie von einem Gerät zu dem Gerät davor. Oder klicke beide nacheinander an." : "Tippe zuerst das Gerät an, danach das Gerät davor.";
  });
  let pending = 0, queue = Promise.resolve(); // changes are sent one after the other, the last one brings the new map
  const change = (body) => {
    pending++;
    return (queue = queue.then(async () => {
      try { await PUT("/api/map", body); } catch (e) { toastErr(e); seen = ""; }
      if (!--pending) await load().catch(toastErr);
    }));
  };
  // zoomTo changes the size, the point x, y of the window (without: the middle of the map) stays.
  const zoomTo = (z, x, y) => {
    const sc = qs(".nm-scroll", box), c = sc && qs(".nm-canvas", sc);
    if (!c || moving()) return;
    const r = sc.getBoundingClientRect(), old = view.zoom, a = c.getBoundingClientRect(), w = c.offsetWidth, h = c.offsetHeight;
    if (x === undefined) { x = r.left + sc.clientWidth / 2; y = r.top + sc.clientHeight / 2; }
    view.zoom = z = Math.round(Math.max(NM_ZOOMS[0], Math.min(NM_ZOOMS[NM_ZOOMS.length - 1], z)) * 1000) / 1000;
    const ux = (x - a.left) / old, uy = (y - a.top) / old;
    qs(".nm-zoomed", sc).style.cssText = nmZoomed({ w, h }, z);
    c.parentElement.style.transform = `scale(${z})`;
    const b = c.getBoundingClientRect();
    sc.scrollLeft += b.left + ux * z - x; sc.scrollTop += b.top + uy * z - y;
    qs('[data-nm-zoom="1"]', box).textContent = fmtPct(z * 100);
    lsSet(NM_VIEW_KEY, JSON.stringify(view));
  };
  const zoomFit = () => {
    const sc = qs(".nm-scroll", box), c = qs(".nm-canvas", sc);
    zoomTo(Math.min(1, sc.clientWidth / (c.offsetWidth + 2), (parseFloat(getComputedStyle(sc).maxHeight) - 28) / c.offsetHeight));
    sc.scrollTop = 0;
  };
  // the mouse on a free place moves the picture, the wheel with Ctrl or two fingers on a trackpad zoom
  const bindView = (sc) => {
    sc.addEventListener("wheel", (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(view.zoom * Math.exp(-Math.max(-25, Math.min(25, e.deltaY)) * 0.01), e.clientX, e.clientY);
    }, { passive: false });
    sc.addEventListener("pointerdown", (e) => {
      const r = sc.getBoundingClientRect();
      if (e.button || e.pointerType === "touch" || e.target.closest(".nm-node, .nm-group") || e.clientX > r.left + sc.clientWidth || e.clientY > r.top + sc.clientHeight) return;
      e.preventDefault();
      sc.focus({ preventScroll: true });
      const x = e.clientX + sc.scrollLeft, y = e.clientY + sc.scrollTop, move = (ev) => { sc.scrollLeft = x - ev.clientX; sc.scrollTop = y - ev.clientY; };
      const end = () => { sc.classList.remove("nm-pan"); removeEventListener("pointermove", move); for (const n of ["pointerup", "pointercancel"]) removeEventListener(n, end); };
      sc.classList.add("nm-pan");
      addEventListener("pointermove", move);
      for (const n of ["pointerup", "pointercancel"]) addEventListener(n, end);
    });
  };
  const draw = () => {
    const width = box.clientWidth - 24 - 32, root = netMapTree(data, { flow: view.flow, guests, open: isOpen });
    const L = width < NM.narrow ? null : netMapLayout(root, NM_PAGE[view.flow] || NM_PAGE.down);
    const old = qs(".nm-scroll", box), place = (k) => { const x = qs(`.nm-at[data-k="${CSS.escape(k)}"]`, box), r = x && x.getBoundingClientRect(); return r && [r.left, r.top]; };
    const at = old && shown === String(box.clientWidth) && [old.scrollLeft, old.scrollTop, place(anchor)];
    const hosts = root.hosts, anyOpen = hosts.some(isOpen), un = data.unplaced, order = L && L.all.some((t) => !t.root && (!t.n || !t.up.root || netMapPeers(t).length > 1));
    [...sel].forEach((id) => { if (!un.some((n) => n.id === id)) sel.delete(id); });
    // where the VMs stand, "" = not everywhere on the same side
    const at1 = L ? [...new Set(L.all.filter((t) => t.n && t.p).map((t) => t.to))] : [], look = { flow: view.flow, guests: at1.length === 1 ? at1[0] : "" };
    const seg = (label, key, list) => `<div class="nm-opt"><span class="muted small">${label}</span><div class="seg" role="group" aria-label="${label}">${list.map(([k, l]) => `<button type="button" data-nm-view="${key}:${k}" data-fk="nm-view:${key}:${k}" aria-pressed="${look[key] === k}">${l}</button>`).join("")}</div></div>`;
    keepView(box, () => {
      box.innerHTML = `${data.nodes.some((n) => n.router) || !(data.nodes.length + un.length) ? "" : `<div class="need-admin">${callout("blue", "Welches Gerät ist dein Router?", "Es steht dann direkt unter dem Internet, alles Weitere hängt dahinter.", `<button class="btn sm" type="button" data-nm-router>Festlegen</button>`)}</div>`}
        ${data.location.device || !data.nodes.length ? "" : `<div class="need-admin">${callout("blue", "Wo läuft das Monitoring?", "Leg fest, auf welchem Gerät es läuft, z. B. als VM auf einem Proxmox-Host. Die Karte zeigt es dann dort an.", `<button class="btn sm" type="button" data-nm-loc>Festlegen</button>`)}</div>`}
        <div class="panel nm-panel"><div class="nm-tools">${L ? seg("Ausrichtung", "flow", NM_FLOWS) + (hosts.length ? seg("VMs", "guests", NM_PLACES) : "") : ""}
            ${hosts.length ? `<button class="btn ghost sm" type="button" data-nm-all data-fk="nm-all">${anyOpen ? "Alle VMs einklappen" : "Alle VMs ausklappen"}</button>` : ""}<span class="spacer"></span>
            ${data.nodes.length + un.length > 1 ? `<button class="btn gray sm need-admin" type="button" data-nm-wire data-fk="nm-wire" aria-pressed="false" title="Abhängigkeiten auf der Karte setzen">${icon("link")} Verbinden</button>` : ""}
            ${L ? `<div class="nm-opt"><div class="seg" role="group" aria-label="Größe der Karte"><button type="button" data-nm-zoom="-" data-fk="nm-zoom:-" title="Verkleinern" aria-label="Verkleinern">${icon("minus")}</button><button type="button" data-nm-zoom="1" data-fk="nm-zoom:1" title="Auf 100 % setzen">${fmtPct(view.zoom * 100)}</button><button type="button" data-nm-zoom="+" data-fk="nm-zoom:+" title="Vergrößern" aria-label="Vergrößern">${icon("plus")}</button><button type="button" data-nm-zoom="fit" data-fk="nm-zoom:fit" title="Die ganze Karte zeigen">Einpassen</button></div></div>` : ""}
            ${data.ordered ? `<button class="btn ghost sm need-admin" type="button" data-nm-reset>${icon("sync")} Anordnung zurücksetzen</button>` : ""}</div>
          <div class="nm-wirehint need-admin" data-nm-wirehint role="status" hidden>${icon("link")}<span></span></div>
          ${netMapHTML(root, L, false, view.zoom)}
          ${order ? `<p class="hint nm-hint need-admin">Ziehe ein Gerät, um die Reihenfolge zu ändern. Ziehst du VMs oder ein Gerät neben oder unter ihren Server, steht alles hinter ihm auf dieser Seite. Die Verbindungen bleiben, die änderst du mit „Verbinden“.</p>` : ""}
          ${L ? `<p class="hint nm-hint">Zoomen: Strg oder ⌘ und Mausrad. Zieh an einer freien Stelle, um die Karte zu schieben.</p>` : ""}
          ${data.location.device ? `<p class="hint nm-hint">${nmMonitor} Hier läuft das Monitoring.</p>` : ""}
          ${data.nodes.some((n) => n.loose) ? `<p class="hint nm-hint">Gestrichelt: Es ist noch nicht festgelegt, hinter welchem Router dieses Gerät hängt.</p>` : ""}</div>
        ${un.length ? `<div class="panel"><div class="panel-head"><div><div class="panel-title">Noch ohne Platz</div><p class="panel-intro" style="margin:4px 0 0">Bei diesen Geräten ist nicht festgelegt, wovon sie abhängen.</p></div>
            <div class="actions"><button class="btn sm need-admin" type="button" data-nm-assign disabled>${icon("link")} Auswahl zuordnen</button></div></div>
          <ul class="nm-free">${un.map((n) => `<li><input class="need-admin" type="checkbox" data-nm-sel="${esc(n.id)}" ${sel.has(n.id) ? "checked" : ""} aria-label="${esc(n.name)} auswählen">${netMapNode({ n, kids: [] })}
            ${n.on ? `<button class="btn ghost sm need-admin" type="button" data-nm-on="${esc(n.id)}" title="${esc(n.name)} hängt ab von ${esc(n.on.name)}">VM auf ${esc(n.on.name)}? Übernehmen</button>` : ""}</li>`).join("")}</ul></div>` : ""}`;
    });
    const sc = qs(".nm-scroll", box);
    if (sc) {
      if (at) {
        [sc.scrollLeft, sc.scrollTop] = at;
        const now = at[2] && place(anchor);
        if (now) { sc.scrollLeft += now[0] - at[2][0]; sc.scrollTop += now[1] - at[2][1]; }
      } else sc.scrollLeft = L.mid * view.zoom - sc.clientWidth / 2;
      bindView(sc);
    }
    anchor = "";
    const drag = netMapDrag(box, root, L, () => view.zoom, token, (ch) => (ch ? change(ch) : load().catch(() => {})));
    moving = () => drag() || wire.busy();
    const wb = qs("[data-nm-wire]", box);
    if (wb) wb.onclick = () => wire.toggle(!wire.on());
    wire.sync();
    qsa("[data-nm-zoom]", box).forEach((b) => b.onclick = () => {
      const k = b.dataset.nmZoom, z = view.zoom;
      if (k === "fit") zoomFit(); else zoomTo(k === "1" ? 1 : k === "+" ? NM_ZOOMS.find((x) => x > z + 0.01) || z : [...NM_ZOOMS].reverse().find((x) => x < z - 0.01) || z);
    });
    // a device and the entry that refers to it light up together
    qsa("[data-nm-same]", box).forEach((x) => {
      const light = (on) => qsa(`[data-nm-same="${CSS.escape(x.dataset.nmSame)}"]`, box).forEach((y) => y.classList.toggle("nm-lit", on));
      x.onmouseenter = () => light(true);
      x.onmouseleave = () => light(false);
      x.addEventListener("focusin", () => light(true));
      x.addEventListener("focusout", () => light(false));
    });
    qsa("[data-nm-loc]", el).forEach((b) => b.onclick = () => locationDialog(data, load));
    qsa("[data-nm-router]", box).forEach((b) => b.onclick = () => routerDialog(data, load));
    qsa("[data-nm-reset]", box).forEach((b) => b.onclick = () => change({ reset: true }));
    qsa("[data-nm-side]", box).forEach((b) => b.onclick = () => {
      const t = L.all.find((x) => x.n && x.n.id === b.dataset.nmSide);
      anchor = t.k;
      change({ sides: { [t.n.id]: t.to === "right" ? "below" : "right" } });
    });
    qsa("[data-nm-dep]", box).forEach((b) => b.onclick = () => { const n = node(b.dataset.nmDep); dependDialog([n.id], n.depends_on || "", load, n.name, n.place || "", { set: n.icon_set || "", auto: devIcon({ icon: n.icon_auto, type: n.type }) }, { data, set: n.guest_set || "" }); });
    qsa("[data-nm-on]", box).forEach((b) => b.onclick = () => run(b, async () => { const n = node(b.dataset.nmOn); await POST("/api/devices/depends", { ids: [n.id], depends_on: n.on.id }); await load(); }, "Gespeichert."));
    qsa("[data-nm-sel]", box).forEach((c) => c.onchange = () => { if (c.checked) sel.add(c.dataset.nmSel); else sel.delete(c.dataset.nmSel); syncSel(); });
    const as = qs("[data-nm-assign]", box), all = qs("[data-nm-all]", box);
    if (as) as.onclick = () => dependDialog([...sel], "", async () => { sel.clear(); await load(); }, "", "");
    if (all) all.onclick = () => setView({ open: !anyOpen, flip: [] });
    qsa("[data-nm-view]", box).forEach((b) => b.onclick = () => {
      const [k, v] = b.dataset.nmView.split(":");
      shown = "";
      if (k === "flow") { setView({ flow: v }); return; }
      if (!can("admin")) { guests = v; draw(); return; }
      const on = data.nodes.filter((n) => root.hosts.includes(n.id));
      on.forEach((n) => { n.side = v; });
      draw(); // at once, the server follows
      change({ sides: Object.fromEntries(on.map((n) => [n.id, v])) });
    });
    qsa("[data-nm-fold]", box).forEach((b) => b.onclick = () => { const id = b.dataset.nmFold; anchor = "n:" + id; setView({ flip: view.flip.includes(id) ? view.flip.filter((x) => x !== id) : [...view.flip, id] }); });
    qs("[data-nm-board]", el).onclick = () => mapBoardDialog({ flow: view.flow, guests: anyOpen || !hosts.length ? guests || "map" : "closed" });
    syncSel();
    shown = String(box.clientWidth);
  };
  const load = async () => {
    const r = await GET("/api/map");
    if (token !== pageToken || moving() || pending) return; // a device is being moved: the next round brings it
    const now = JSON.stringify(r);
    data = r;
    if (now !== seen) { seen = now; draw(); }
  };
  await load();
  if (token !== pageToken) return;
  // not only the window: folding the navigation changes the width too
  const sizes = new ResizeObserver(() => {
    if (token !== pageToken) sizes.disconnect();
    else if (String(box.clientWidth) !== shown && !moving()) draw();
  });
  sizes.observe(box);
  onPolled = () => { load().catch(() => {}); };
  every(30000, token, load);
};

async function deleteDevice(d, done) {
  if (!d) return;
  if (await confirmDialog({ title: `${d.name} löschen?`, text: "Das Gerät, seine Messwerte und seine Alarme werden gelöscht. Das lässt sich nicht rückgängig machen." + (d.type === "agent" ? " Der Agent auf dem Server meldet sich danach nicht mehr an – deinstalliere ihn dort mit <code>pk95agent uninstall</code>." : "") +
    (d.attached > 0 ? ` ${d.attached === 1 ? "Das angehängte Gerät bleibt" : `Die ${int(d.attached)} angehängten Geräte bleiben`} als eigenes Gerät erhalten.` : ""), button: "Löschen" }))
    await run(null, async () => { await DEL(`/api/devices/${enc(d.id)}`); state.ovAt = 0; if (done) await done(); }, `${d.name} gelöscht.`);
}

// ---------- add / edit device ----------
function addDevice(done) {
  formDialog({
    title: "Gerät hinzufügen", ic: "plus", button: "Weiter", text: "Was möchtest du überwachen?",
    fields: [{ name: "type", type: "radio", value: "proxmox", options: [
      ["proxmox", "Proxmox VE (API)", "Knoten, VMs, Container, Speicher, Platten, Updates und Sicherungen über einen API-Token."],
      ["agent", "Linux / Windows (Agent)", "Debian, Ubuntu, Windows Server … – der Agent meldet CPU, RAM, Platten, Dienste und Updates."],
      ["snmp", "SNMP-Gerät", "Switch, USV, Drucker, NAS – Schnittstellen, Akku, Toner, Speicher."],
      ["nut", "USV (NUT-Server)", "USV über Network UPS Tools, z. B. UniFi-USV – Akku, Restlaufzeit, Last, Spannungen."],
      ["redfish", "Server-Hardware (iDRAC, iLO, XCC)", "Über den Management-Controller per Redfish – Netzteile, Lüfter, Temperaturen, RAID und Platten, auch wenn das Betriebssystem steht."],
      ["unifi", "UniFi-Konsole (Dream Machine, Cloud Key, UNVR)", "UniFi Network und Protect: Access Points, Switches, Internetverbindung, Kameras, Aufzeichnung und Festplatten."],
      ["opnsense", "OPNsense-Firewall", "Über die API: Gateways und WAN-Ausfall, IPsec- und WireGuard-Tunnel, CARP-Hochverfügbarkeit, Dienste und Firmware-Updates. Sophos und Securepoint: als SNMP-Gerät."],
      ["m365", "Microsoft 365 / Entra ID", "Mandant über Microsoft Graph – Entra-Connect-Sync, Lizenzen, ablaufende App-Geheimnisse, Domains und der Microsoft-Dienststatus."],
      ["net", "Netzwerk / Website", "Ping, HTTP(S), TCP-Port, DNS und TLS-Zertifikat – ohne Software auf dem Ziel."]] }],
    submit: async (v) => {
      if (v.type === "agent") { go("/agents"); return; }
      setTimeout(() => deviceForm(null, v.type || "proxmox", done), 0);
    },
  });
}

const NC_TYPES = [["ping", "Ping"], ["http", "HTTP(S)"], ["tcp", "TCP-Port"], ["dns", "DNS"], ["tls", "TLS-Zertifikat"], ["domain", "Domain-Ablauf"]];
const NC_TARGET = {
  ping: ["Ziel", "leer = Host des Geräts"], http: ["URL", "https://example.org/"], tcp: ["Ziel (Host:Port)", "10.0.0.5:3389"],
  dns: ["Name", "example.org"], tls: ["Ziel (Host:Port)", "mail.example.org:993"], domain: ["Domain", "example.org (leer = Host des Geräts)"],
};

// netChecksEditor: rows of network checks with type-specific fields and a "Testen" button per row.
function netChecksEditor(box, checks, hostValue) {
  let list = (checks || []).map((c) => ({ ...c }));
  const fld = (i, k, label, inner, cls = "") => `<div class="field ${cls}" data-field="checks.${i}.${k}"><label class="fl" for="nc-${i}-${k}">${esc(label)}</label>${inner}<span class="err" hidden></span></div>`;
  const inp = (i, k, v, attrs = "") => `<input type="text" id="nc-${i}-${k}" data-k="${k}" value="${esc(v ?? "")}" ${attrs} autocomplete="off" spellcheck="false">`;
  const num = (i, k, v, ph) => `<input type="number" id="nc-${i}-${k}" data-k="${k}" value="${v ? esc(v) : ""}" min="0" placeholder="${esc(ph)}">`;
  const sel = (i, k, v, opts) => `<select id="nc-${i}-${k}" data-k="${k}">${opts.map(([o, l]) => `<option value="${esc(o)}" ${o === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const row = (c, i) => {
    const t = c.type || "ping";
    return `<div class="ed-row nc-row" data-i="${i}">
      <div class="ed-grid">
        ${fld(i, "type", "Art", sel(i, "type", t, NC_TYPES))}
        ${fld(i, "name", "Name", inp(i, "name", c.name, `placeholder="z. B. Weboberfläche"`))}
        ${fld(i, "target", NC_TARGET[t][0], inp(i, "target", c.target, `class="mono" placeholder="${esc(NC_TARGET[t][1])}"`), "span2")}
        ${t === "http" ? fld(i, "method", "Methode", sel(i, "method", c.method || "GET", [["GET", "GET"], ["HEAD", "HEAD"]])) +
          fld(i, "expect_status", "Erwarteter Status", num(i, "expect_status", c.expect_status, "2xx/3xx")) +
          fld(i, "keyword", "Seite enthält", inp(i, "keyword", c.keyword, `placeholder="optional"`)) +
          `<div class="field cbf" data-field="checks.${i}.ignore_tls"><label class="check"><input type="checkbox" data-k="ignore_tls" ${c.ignore_tls ? "checked" : ""}><span>Zertifikatsfehler ignorieren</span></label><span class="err" hidden></span></div>` : ""}
        ${t === "dns" ? fld(i, "server", "DNS-Server", inp(i, "server", c.server, `class="mono" placeholder="leer = System"`)) +
          fld(i, "record_type", "Eintrag", sel(i, "record_type", c.record_type || "A", ["A", "AAAA", "CNAME", "MX", "TXT", "NS"].map((x) => [x, x]))) +
          fld(i, "expect", "Erwartete Antwort", inp(i, "expect", c.expect, `class="mono" placeholder="optional"`)) : ""}
        ${fld(i, "timeout", "Timeout (s)", num(i, "timeout", c.timeout, "10"))}
      </div>
      <div class="ed-actions"><button class="btn gray sm" type="button" data-nc-test>${icon("play")} Testen</button>
        <button class="ib red" type="button" data-nc-del title="Check entfernen" aria-label="Check entfernen">${icon("trash")}</button></div>
      <div class="nc-result" data-nc-out></div></div>`;
  };
  const readRow = (el, old) => {
    const g = (k) => { const x = qs(`[data-k="${k}"]`, el); return x ? (x.type === "checkbox" ? x.checked : x.value.trim()) : undefined; };
    const c = { id: old.id || rid(), type: g("type") || "ping", name: g("name") || "", target: g("target") || "" };
    if (c.type === "http") { c.method = g("method") || "GET"; c.expect_status = Number(g("expect_status")) || 0; c.keyword = g("keyword") || ""; c.ignore_tls = !!g("ignore_tls"); }
    if (c.type === "dns") { c.server = g("server") || ""; c.record_type = g("record_type") || "A"; c.expect = g("expect") || ""; }
    const to = Number(g("timeout"));
    if (to > 0) c.timeout = to;
    return c;
  };
  const sync = () => { list = qsa(".nc-row", box).map((el, i) => readRow(el, list[i] || {})); };
  const draw = () => {
    box.innerHTML = list.length ? list.map(row).join("") : `<div class="muted small">Keine Netzwerk-Checks.</div>`;
    qsa(".nc-row", box).forEach((el) => {
      const i = +el.dataset.i;
      qs('[data-k="type"]', el).onchange = () => { sync(); draw(); const t = qs(`.nc-row[data-i="${i}"] [data-k="target"]`, box); if (t) t.focus(); };
      qs("[data-nc-del]", el).onclick = () => { sync(); list.splice(i, 1); draw(); };
      const tb = qs("[data-nc-test]", el);
      tb.onclick = () => run(tb, async () => {
        sync();
        const out = qs(`.nc-row[data-i="${i}"] [data-nc-out]`, box);
        out.innerHTML = ""; // the button shows that it runs
        try {
          const r = await POST("/api/test/netcheck", { host: hostValue(), check: list[i] });
          out.innerHTML = `${statePill(r.state || "unknown")}<span>${esc(r.msg || "")}</span>${(r.metrics || []).map((m) => `<span class="mchip"><span class="muted">${esc(metricLabel(m.n))}</span> ${esc(fmtVal(m.v, mUnit(m)))}</span>`).join("")}`;
        } catch (e) { out.innerHTML = `${pill("Fehler", "rose")}<span class="bad">${esc(e.fields ? Object.values(e.fields).join(" ") : e.message)}</span>`; }
      });
    });
  };
  draw();
  return {
    add(type = "http") { sync(); list.push({ id: rid(), type, name: "", target: "" }); draw(); const rows = qsa(".nc-row", box); const t = qs('[data-k="target"]', rows[rows.length - 1]); if (t) t.focus(); },
    read() { sync(); return list; },
  };
}

// oidEditor: custom SNMP values (OID, name, unit, factor).
function oidEditor(box, oids) {
  let list = (oids || []).map((o) => ({ ...o }));
  const row = (o, i) => `<div class="ed-row oid-row" data-i="${i}"><div class="ed-grid">
      <div class="field span2" data-field="snmp.oids.${i}.oid"><label class="fl" for="oid-${i}-oid">OID</label><input type="text" id="oid-${i}-oid" data-k="oid" class="mono" value="${esc(o.oid)}" placeholder="1.3.6.1.4.1.…" autocomplete="off" spellcheck="false"><span class="err" hidden></span></div>
      <div class="field" data-field="snmp.oids.${i}.name"><label class="fl" for="oid-${i}-name">Name</label><input type="text" id="oid-${i}-name" data-k="name" value="${esc(o.name)}" placeholder="z. B. Lüfter 1" autocomplete="off"><span class="err" hidden></span></div>
      <div class="field" data-field="snmp.oids.${i}.unit"><label class="fl" for="oid-${i}-unit">Einheit</label><input type="text" id="oid-${i}-unit" data-k="unit" value="${esc(o.unit)}" placeholder="z. B. °C, %, rpm" autocomplete="off"><span class="err" hidden></span></div>
      <div class="field" data-field="snmp.oids.${i}.scale"><label class="fl" for="oid-${i}-scale">Faktor</label><input type="number" step="any" id="oid-${i}-scale" data-k="scale" value="${o.scale ? esc(o.scale) : ""}" placeholder="1"><span class="err" hidden></span></div>
    </div><div class="ed-actions"><button class="ib red" type="button" data-oid-del title="Entfernen" aria-label="OID entfernen">${icon("trash")}</button></div></div>`;
  const sync = () => {
    list = qsa(".oid-row", box).map((el) => {
      const g = (k) => qs(`[data-k="${k}"]`, el).value.trim();
      return { oid: g("oid"), name: g("name"), unit: g("unit"), scale: Number(g("scale").replace(",", ".")) || 0 };
    });
  };
  const draw = () => {
    box.innerHTML = list.map(row).join("") || `<div class="muted small">Keine eigenen Werte.</div>`;
    qsa(".oid-row", box).forEach((el) => { qs("[data-oid-del]", el).onclick = () => { sync(); list.splice(+el.dataset.i, 1); draw(); }; });
  };
  draw();
  return { add() { sync(); list.push({ oid: "", name: "", unit: "", scale: 0 }); draw(); const r = qsa(".oid-row", box); qs('[data-k="oid"]', r[r.length - 1]).focus(); }, read() { sync(); return list.filter((o) => o.oid || o.name); } };
}

// interfacePicker: SNMP interfaces whose link must be up. Filled from the config, then from "Verbindung testen".
function interfacePicker(box, chosen) {
  let items = (chosen || []).map((n) => ({ name: n, descr: "", speed: 0, oper: "", on: true }));
  const isUp = (o) => o === "up" || o === 1 || o === "1" || o === true;
  const sync = () => { const on = new Set(qsa("[data-if]:checked", box).map((x) => x.dataset.if)); items.forEach((x) => { x.on = on.has(x.name); }); };
  const draw = () => {
    if (!items.length) { box.innerHTML = `<div class="muted small">Noch keine Schnittstellen bekannt – „Verbindung testen“ liest sie vom Gerät.</div>`; return; }
    box.innerHTML = `<div class="pick-list">${items.map((x) => `<label class="check"><input type="checkbox" data-if="${esc(x.name)}" ${x.on ? "checked" : ""}><span><b>${esc(x.name)}</b>${x.descr && x.descr !== x.name ? ` <span class="muted small">${esc(x.descr)}</span>` : ""} ${x.oper !== "" ? (isUp(x.oper) ? pill("up", "green") : pill("down")) : ""} ${x.speed ? `<span class="muted small">${esc(fmtSpeed(x.speed))}</span>` : ""}</span></label>`).join("")}</div>
      <div class="flex mt"><button class="btn gray sm" type="button" data-if-up>Alle verbundenen</button><button class="btn gray sm" type="button" data-if-none>Keine</button></div>`;
    qs("[data-if-up]", box).onclick = () => { items.forEach((x) => { x.on = isUp(x.oper); }); draw(); };
    qs("[data-if-none]", box).onclick = () => { items.forEach((x) => { x.on = false; }); draw(); };
  };
  draw();
  return {
    set(list) {
      sync();
      const on = new Set(items.filter((x) => x.on).map((x) => x.name));
      items = (list || []).map((x) => ({ name: x.name, descr: x.descr || "", speed: x.speed || 0, oper: x.oper ?? "", on: on.has(x.name) }));
      // keep chosen interfaces the device did not report (e.g. currently missing)
      for (const n of on) if (!items.some((x) => x.name === n)) items.push({ name: n, descr: "nicht gefunden", speed: 0, oper: "", on: true });
      draw();
    },
    read() { sync(); return items.filter((x) => x.on).map((x) => x.name); },
  };
}

// SNMP_PROFILES: values of model.SNMPConfig.Profile with their labels.
const SNMP_PROFILES = { auto: "Automatisch erkennen", generic: "Allgemein (nur Standardwerte)", switch: "Switch", unifi: "UniFi-Switch", ups: "USV", printer: "Drucker", nas: "NAS", sophos: "Sophos Firewall", securepoint: "Securepoint UTM" };

const PVE_TOKEN_CMDS = `pveum user add pk95mon@pve --comment "PK95 Monitoring"
pveum acl modify / --users pk95mon@pve --roles PVEAuditor
pveum user token add pk95mon@pve monitoring --privsep 0`;
const PBS_TOKEN_CMDS = `proxmox-backup-manager user create pk95mon@pbs --comment "PK95 Monitoring"
proxmox-backup-manager user generate-token pk95mon@pbs monitoring
proxmox-backup-manager acl update / Audit --auth-id pk95mon@pbs
proxmox-backup-manager acl update / Audit --auth-id 'pk95mon@pbs!monitoring'`;

// deviceForm adds (dev = null; pre prefills fields, e.g. from the network scan) or edits a device.
// fillDepends loads the devices another one can depend on into a select and keeps its choice.
// dependDialog sets the device others are reached through; on = the present one, name = the only
// device, place = its place on the network map, null = the dialog is not about the map.
const MAP_PLACES = [["", "Automatisch"], ["router", "Direkt am Internet (Router, Firewall)"], ["internet", "Im Internet (Webseite, Cloud-Dienst)"], ["line", "Das Internet selbst (Prüfung der Verbindung)"], ["network", "Im Netzwerk"]];
// dependDialog sets what devices depend on; on the map also place, symbol (sym) and which VM of the
// host a device is (vm = {data: the map, set: the chosen one}).
function dependDialog(ids, on, done, name = "", place = null, sym = null, vm = null) {
  // the VMs to choose from, also those that are devices of their own or whose check is switched off:
  // the ones of the host it depends on, otherwise of all hosts (a firewall is in front of its host);
  // then without those that several hosts have, which only the dependency tells apart
  const guestsOf = (id) => {
    const nodes = vm ? vm.data.nodes : [], of = (h) => new Map([...h.guests, ...(h.guests_off || []), ...nodes.filter((n) => n.guest_at && n.guest_at.id === h.id).map((n) => n.guest_check)].map((g) => [g.key, g.name]));
    const h = nodes.find((n) => n.id === id);
    let l = h ? [...of(h)] : [];
    if (!l.length) {
      l = nodes.flatMap((x) => [...of(x)].map(([k, name]) => [k, `${name} (${x.name})`]));
      l = l.filter(([k]) => l.filter(([o]) => o === k).length === 1);
    }
    return l.sort((a, b) => a[1].localeCompare(b[1], "de", { numeric: true }));
  };

  formDialog({
    title: `${sym ? "Abhängigkeit, Platz und Symbol" : "Abhängigkeit"} für ${name || plural(ids.length, "Gerät", "Geräte")}`, ic: "link", cls: "", button: "Speichern",
    text: `Wähle das Gerät, über das ${name ? "dieses" : "die ausgewählten"} erreicht ${name ? "wird" : "werden"}, z. B. den Switch, die Firewall oder den Host. Ist es ausgefallen, meldet sich nur dieses eine Gerät.`,
    fields: [{ name: "depends_on", label: "Hängt ab von", type: "select", value: on, options: [["", "Keinem Gerät"], ...(on ? [[on, "…"]] : [])], wide: true },
      ...(place === null ? [] : [{ name: "place", label: "Platz auf der Karte", type: "select", value: place, options: MAP_PLACES, wide: true, hint: "Ändert nur die Zeichnung, nicht die Alarme." }]),
      ...(vm ? [{ name: "guest", label: "Ist diese VM oder dieser Container", type: "select", value: vm.set, options: [["", "Automatisch (am Namen erkannt)"], ["none", "Keine davon"], ...(vm.set && vm.set !== "none" ? [[vm.set, vm.set]] : [])], wide: true, hint: "Das Gerät steht dann in der Liste seines Servers und nicht noch einmal daneben." }] : []),
      ...(sym ? [{ ...symbolField(sym.set, sym.auto), wide: true }] : [])],
    onMount: (dlg) => {
      const dep = qs('[name="depends_on"]', dlg), guest = qs('[name="guest"]', dlg);
      const fill = () => {
        const list = guestsOf(dep.value), cur = guest.value;
        guest.innerHTML = [["", "Automatisch (am Namen erkannt)"], ["none", "Keine davon"], ...list].map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join("");
        guest.value = cur === "none" || list.some(([k]) => k === cur) ? cur : "";
        qs('[data-field="guest"]', dlg).hidden = !list.length;
      };
      if (guest) { fill(); dep.addEventListener("change", fill); }
      return fillDepends(dep, ids);
    },
    submit: async (v) => {
      const at = place !== null && v.place !== place, is = vm && guestsOf(v.depends_on).length > 0 && v.guest !== vm.set, moved = at || is;
      if (moved) await PUT("/api/map", { ...(at ? { places: Object.fromEntries(ids.map((id) => [id, v.place])) } : {}), ...(is ? { guests: { [ids[0]]: v.guest } } : {}) });
      const redrawn = sym && v.icon !== sym.set;
      if (redrawn) await POST("/api/devices/icon", { ids, icon: v.icon });
      if ((moved || redrawn) && v.depends_on === on) { toast("Gespeichert."); await done(); return; }
      const r = await POST("/api/devices/depends", { ids, depends_on: v.depends_on });
      toast(`Bei ${plural(r.changed || 0, "Gerät", "Geräten")} geändert.`);
      await done();
    },
  });
}
async function fillDepends(sel, without) {
  try {
    const list = ((await GET("/api/devices")).devices || []).filter((x) => !without.includes(x.id)).sort(byName);
    const cur = sel.value;
    sel.innerHTML = `<option value="">Keinem Gerät</option>` + list.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}${x.group ? ` (${esc(x.group)})` : ""}</option>`).join("");
    if (cur && !list.some((x) => x.id === cur)) sel.insertAdjacentHTML("beforeend", `<option value="${esc(cur)}">Bisheriges Gerät</option>`);
    sel.value = cur;
  } catch (e) { toastErr(e); }
}
async function editDevice(id, done) {
  const r = await GET(`/api/devices/${enc(id)}`);
  deviceForm(r.device, r.device.type, done, null, devIcon({ icon: r.icon_auto, type: r.device.type }));
}
// autoIc is the drawing of an existing device without a symbol of its own.
function deviceForm(dev, type, done, pre, autoIc) {
  const edit = !!dev;
  const d0 = dev ? structuredClone(dev) : { type, enabled: true, checks: [], thresholds: [], rules: [], ...(pre || {}) };
  type = d0.type || type;
  const px = d0.proxmox || { port: 8006, watch_guests: "onboot", ignore_guests: [] };
  const sn = d0.snmp || { version: "2c", port: 161, profile: "auto", interfaces: [], oids: [] };
  const nu = d0.nut || { port: 3493, ups: "", username: "" };
  const vb = d0.veeam || { port: 9419, username: "", fingerprint: "" };
  const pb = d0.pbs || { port: 8007, token_id: "", fingerprint: "" };
  const rf = d0.redfish || { port: 443, username: "", fingerprint: "" };
  const ms = d0.m365 || { tenant_id: "", client_id: "" };
  const uf = d0.unifi || { port: 443, username: "", fingerprint: "", site: "" };
  const op = d0.opnsense || { port: 443, key: "", fingerprint: "" };
  const groups = [...new Set([...(state.groups || []), ...(d0.group ? [d0.group] : [])])].sort((a, b) => a.localeCompare(b, "de"));
  const hostReq = type === "proxmox" || type === "snmp" || type === "nut" || type === "veeam" || type === "pbs" || type === "redfish" || type === "unifi" || type === "opnsense";
  const namePh = { proxmox: "z. B. Cluster Büro", snmp: "z. B. Switch Keller", nut: "z. B. USV Serverraum", net: "z. B. Website", veeam: "z. B. Veeam Backup", pbs: "z. B. Backup-Server", redfish: "z. B. iDRAC hv01", m365: "z. B. Microsoft 365", unifi: "z. B. UDM Pro Büro", agent: "" }[type];
  const fields = [
    { name: "name", label: "Name", value: d0.name, required: true, placeholder: namePh },
    { name: "host", label: type === "proxmox" ? "Adresse eines Knotens" : type === "nut" ? "NUT-Server (Host / IP)" : type === "veeam" ? "Veeam-Server (Host / IP)" : type === "pbs" ? "Backup-Server (Host / IP)" : type === "redfish" ? "Management-Controller (Host / IP)" : type === "unifi" ? "Konsole (Host / IP)" : type === "opnsense" ? "Firewall (Host / IP)" : "Host / IP", value: d0.host, required: hostReq, mono: true,
      placeholder: type === "net" ? "optional, z. B. 192.168.1.1" : "192.168.1.10",
      hint: type === "agent" ? "Meldet der Agent selbst; nur für Ping-Checks und die Anzeige." : type === "net" ? "Standardziel für Ping-Checks ohne eigenes Ziel." : type === "nut" ? "Die USV selbst (z. B. UniFi) oder der Server, an dem sie per USB hängt." : "" },
    { name: "group", label: "Gruppe", value: d0.group, list: "dl-groups", placeholder: "z. B. Server, Netzwerk" },
    { name: "interval", label: type === "agent" ? "Meldeintervall (s)" : "Intervall (s)", type: "number", min: 0, value: d0.interval || "", placeholder: type === "m365" ? "300" : "60", hint: type === "m365" ? "Leer = 300 Sekunden. Lizenzen, Apps und Domains liest der Server nur alle 30 Minuten neu." : "Leer = 60 Sekunden." },
    { name: "depends_on", label: "Hängt ab von", type: "select", value: d0.depends_on || "", options: [["", "Keinem Gerät"], ...(d0.depends_on ? [[d0.depends_on, "…"]] : [])], hint: "Der Switch, die Firewall oder der Host davor. Ist er ausgefallen, meldet sich nur er." },
    symbolField(d0.icon, autoIc || TYPE_ICONS[type]),
    { name: "notes", label: "Notizen", type: "textarea", value: d0.notes, wide: true, rows: 2, placeholder: "z. B. Standort, Ansprechpartner, Besonderheiten" },
    { name: "enabled", label: "Aktiv", type: "checkbox", value: d0.enabled !== false, hint: "Ausgeschaltet wird nichts abgefragt." },
    { name: "no_alerts", label: "Keine Alarme", type: "checkbox", value: d0.no_alerts, hint: "Zustände werden angezeigt, aber es gibt keine Alarme und Benachrichtigungen." },
    { name: "test", label: "Testsystem", type: "checkbox", value: d0.test, hint: "Nichts davon ist betriebskritisch: Ausfälle und Fehler stehen im Bericht nur als Hinweis, die Verfügbarkeit bleibt unberührt. Alarme gibt es weiter." },
    { name: "auto_accept", label: "Neue Dienste automatisch überwachen", type: "checkbox", value: d0.auto_accept, hint: "Sonst erscheinen später gefundene Dienste unter „Neu gefunden“ und lösen erst nach dem Übernehmen Alarme aus." },
  ];
  if (type === "m365") fields.splice(fields.findIndex((f) => f.name === "host"), 1); // a cloud tenant has no host
  let extra = `<datalist id="dl-groups">${groups.map((g) => `<option value="${esc(g)}"></option>`).join("")}</datalist>`;
  if (type === "proxmox") {
    extra += `<div class="section"><div class="section-title">Proxmox VE</div><div class="form-grid">
      ${field({ name: "proxmox.port", label: "Port", type: "number", value: px.port || 8006 })}
      ${field({ name: "proxmox.token_id", label: "Token-ID", required: true, value: px.token_id, mono: true, placeholder: "pk95mon@pve!monitoring" })}
      ${field({ name: "proxmox.secret", label: "Secret", type: "password", required: !px.has_secret, mono: true, placeholder: px.has_secret ? "unverändert (gleicher Host und Port)" : "xxxxxxxx-xxxx-…" })}
      ${field({ name: "proxmox.fingerprint", label: "Fingerabdruck des Zertifikats", value: px.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Steht in Proxmox VE unter Knoten → System → Zertifikate. Leer = das Zertifikat muss von einer bekannten Stelle signiert sein." })}
      ${field({ name: "proxmox.watch_guests", label: "Gäste überwachen", type: "select", value: px.watch_guests || "onboot", options: [["onboot", "Gäste mit Autostart"], ["all", "Alle Gäste"], ["none", "Keine (nur Werte)"]], hint: "Diese Gäste müssen laufen, sonst gibt es einen Alarm." })}
      ${field({ name: "proxmox.ignore_guests", label: "Gäste ignorieren", value: (px.ignore_guests || []).join(", "), mono: true, placeholder: "z. B. 9000, 9001", hint: "VMIDs, die nie Alarm auslösen (Vorlagen, Testsysteme)." })}
      <div class="field wide"><div class="flex"><button class="btn gray" type="button" data-test-pve>${icon("signal")} Verbindung testen</button></div><div class="test-out" data-test-out></div></div>
      <details class="howto wide"><summary>So legst du den API-Token an</summary>
        <p class="hint">In der Shell eines Knotens (Weboberfläche → Knoten → Shell). Der Benutzer bekommt nur Leserechte (Rolle PVEAuditor):</p>
        ${codeBlock(PVE_TOKEN_CMDS)}
        <p class="hint">Die Ausgabe zeigt Token-ID (<code>pk95mon@pve!monitoring</code>) und Secret – das Secret erscheint nur einmal.</p></details>
    </div></div>`;
  }
  if (type === "snmp") {
    const secv = (k) => (sn["has_" + k] ? "unverändert (gleicher Host und Port)" : "");
    extra += `<div class="section"><div class="section-title">SNMP</div><div class="form-grid">
      ${field({ name: "snmp.version", label: "Version", type: "select", value: sn.version || "2c", options: [["1", "v1"], ["2c", "v2c"], ["3", "v3"]] })}
      ${field({ name: "snmp.port", label: "Port", type: "number", value: sn.port || 161 })}
      ${field({ name: "snmp.community", label: "Community", type: "password", mono: true, placeholder: secv("community") || "public", hint: "Nur-Lese-Community des Geräts, meist „public“." })}
      ${field({ name: "snmp.user", label: "Benutzer", value: sn.user, mono: true })}
      ${field({ name: "snmp.sec_level", label: "Sicherheitsstufe", type: "select", value: sn.sec_level || "authPriv", options: [["noAuthNoPriv", "Ohne Anmeldung"], ["authNoPriv", "Anmeldung, nicht verschlüsselt"], ["authPriv", "Anmeldung und Verschlüsselung"]] })}
      ${field({ name: "snmp.auth_proto", label: "Auth-Protokoll", type: "select", value: sn.auth_proto || "SHA", options: ["MD5", "SHA", "SHA224", "SHA256", "SHA384", "SHA512"] })}
      ${field({ name: "snmp.auth_pass", label: "Auth-Passwort", type: "password", placeholder: secv("auth_pass") })}
      ${field({ name: "snmp.priv_proto", label: "Privacy-Protokoll", type: "select", value: sn.priv_proto || "AES", options: ["DES", "AES", "AES192", "AES256"] })}
      ${field({ name: "snmp.priv_pass", label: "Privacy-Passwort", type: "password", placeholder: secv("priv_pass") })}
      ${field({ name: "snmp.profile", label: "Profil", type: "select", value: sn.profile || "auto", options: Object.entries(SNMP_PROFILES), hint: "Bestimmt die zusätzlichen Werte (Ports, PoE, Akku, Toner …)." })}
      <div class="field wide"><div class="flex"><button class="btn gray" type="button" data-test-snmp>${icon("signal")} Verbindung testen</button></div><div class="test-out" data-test-out></div></div>
      <div class="field wide" data-field="snmp.interfaces"><span class="fl">Alarm bei Link-Ausfall</span><div data-ifs></div><span class="hint">Alle Ports werden angezeigt und aufgezeichnet. Angehakte Ports melden einen Alarm, wenn der Link weg ist.</span><span class="err" hidden></span></div>
      <div class="field wide" data-field="snmp.oids"><span class="fl">Eigene Werte (OIDs)</span><div class="ed-rows" data-oids></div><div><button class="btn gray sm" type="button" data-add-oid>${icon("plus")} OID hinzufügen</button></div><span class="err" hidden></span></div>
    </div></div>`;
  }
  if (type === "nut") {
    extra += `<div class="section"><div class="section-title">NUT-Server</div><div class="form-grid">
      ${field({ name: "nut.port", label: "Port", type: "number", min: 1, max: 65535, value: nu.port || 3493 })}
      ${field({ name: "nut.ups", label: "UPS-Name", value: nu.ups, mono: true, placeholder: "leer = alle", hint: "Name der USV auf dem NUT-Server. Leer = jede USV, die der Server meldet." })}
      ${field({ name: "nut.username", label: "Benutzer", value: nu.username, mono: true, placeholder: "optional", hint: "Nur nötig, wenn der Server zum Lesen eine Anmeldung verlangt." })}
      ${field({ name: "nut.password", label: "Passwort", type: "password", placeholder: nu.has_password ? "unverändert (gleicher Host und Port)" : "optional" })}
      <div class="field wide"><div class="flex"><button class="btn gray" type="button" data-test-nut>${icon("signal")} Verbindung testen</button></div><div class="test-out" data-test-out></div><div data-nut-ups></div></div>
    </div></div>`;
  }
  if (type === "veeam") {
    extra += `<div class="section"><div class="section-title">Veeam Backup & Replication</div><div class="form-grid">
      ${field({ name: "veeam.port", label: "Port", type: "number", min: 1, max: 65535, value: vb.port || 9419, hint: "REST-API, Standard 9419." })}
      ${field({ name: "veeam.username", label: "Benutzer", required: true, value: vb.username, mono: true, placeholder: "VEEAM01\\monitoring" })}
      ${field({ name: "veeam.password", label: "Kennwort", type: "password", required: !vb.has_password, placeholder: vb.has_password ? "unverändert (gleicher Host und Port)" : "" })}
      ${field({ name: "veeam.fingerprint", label: "Fingerabdruck des Zertifikats", value: vb.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Veeam nutzt ein selbst signiertes Zertifikat – „Abrufen“ übernimmt seinen Fingerabdruck. Leer = das Zertifikat muss von einer bekannten Stelle signiert sein." })}
      <div class="field wide"><div class="flex"><button class="btn gray" type="button" data-test-veeam>${icon("signal")} Verbindung testen</button></div><div class="test-out" data-test-out></div></div>
      <details class="howto wide"><summary>Welcher Benutzer?</summary>
        <p class="hint">Ein Windows- bzw. Veeam-Benutzer, der sich an der Veeam-Konsole anmelden darf. Zum Lesen der Jobs und Repositories genügt in Veeam (Menü → Benutzer und Rollen) die Rolle <b>Restore Operator</b> – keine Administratorrechte nötig. Die REST-API (Dienst „Veeam Backup Server RESTful API“) ist ab Version 12 dabei; in der Windows-Firewall muss Port 9419 vom Monitoring aus erreichbar sein.</p></details>
    </div></div>`;
  }
  if (type === "pbs") {
    extra += `<div class="section"><div class="section-title">Proxmox Backup Server</div><div class="form-grid">
      ${field({ name: "pbs.port", label: "Port", type: "number", min: 1, max: 65535, value: pb.port || 8007, hint: "API und Weboberfläche, Standard 8007." })}
      ${field({ name: "pbs.token_id", label: "Token-ID", required: true, value: pb.token_id, mono: true, placeholder: "pk95mon@pbs!monitoring" })}
      ${field({ name: "pbs.secret", label: "Secret", type: "password", required: !pb.has_secret, mono: true, placeholder: pb.has_secret ? "unverändert (gleicher Host und Port)" : "xxxxxxxx-xxxx-…" })}
      ${field({ name: "pbs.fingerprint", label: "Fingerabdruck des Zertifikats", value: pb.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Steht im Backup-Server unter Dashboard → Fingerabdruck anzeigen. Leer = das Zertifikat muss von einer bekannten Stelle signiert sein." })}
      <div class="field wide"><div class="flex"><button class="btn gray" type="button" data-test-pbs>${icon("signal")} Verbindung testen</button></div><div class="test-out" data-test-out></div></div>
      <details class="howto wide"><summary>So legst du den API-Token an</summary>
        <p class="hint">In der Shell des Backup-Servers (Weboberfläche → Verwaltung → Shell). Benutzer und Token bekommen nur Leserechte (Rolle Audit):</p>
        ${codeBlock(PBS_TOKEN_CMDS)}
        <p class="hint">Die Ausgabe zeigt Token-ID (<code>pk95mon@pbs!monitoring</code>) und Secret (<code>value</code>) – das Secret erscheint nur einmal.</p></details>
    </div></div>`;
  }
  if (type === "redfish") {
    extra += `<div class="section"><div class="section-title">Management-Controller (Redfish)</div><div class="form-grid">
      ${field({ name: "redfish.port", label: "Port", type: "number", min: 1, max: 65535, value: rf.port || 443, hint: "HTTPS, Standard 443." })}
      ${field({ name: "redfish.username", label: "Benutzer", required: true, value: rf.username, mono: true, placeholder: "monitoring" })}
      ${field({ name: "redfish.password", label: "Kennwort", type: "password", required: !rf.has_password, placeholder: rf.has_password ? "unverändert (gleicher Host und Port)" : "" })}
      ${field({ name: "redfish.fingerprint", label: "Fingerabdruck des Zertifikats", value: rf.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Controller haben meist ein selbst signiertes Zertifikat – „Abrufen“ übernimmt seinen Fingerabdruck. Leer = das Zertifikat muss von einer bekannten Stelle signiert sein." })}
      <div class="field wide"><div class="flex"><button class="btn gray" type="button" data-test-redfish>${icon("signal")} Verbindung testen</button></div><div class="test-out" data-test-out></div></div>
      <details class="howto wide"><summary>Welcher Benutzer?</summary>
        <p class="hint">Lege im Controller einen eigenen Benutzer mit <b>Nur-Lese-Rechten</b> an und erlaube ihm Redfish (bzw. den Web-/API-Zugang):</p>
        <ul class="hint"><li><b>Dell iDRAC:</b> iDRAC-Einstellungen → Benutzer → Rolle „Read Only“.</li>
          <li><b>HPE iLO:</b> Benutzerverwaltung → nur „Login“-Recht.</li>
          <li><b>Lenovo XCC:</b> Benutzer/LDAP → Rolle „ReadOnly“.</li>
          <li><b>Supermicro:</b> Benutzer mit Rolle „User“ (Redfish braucht je nach Board eine Lizenz).</li></ul>
        <p class="hint">Der Management-Port (meist ein eigenes Netz) muss vom Monitoring aus per HTTPS erreichbar sein. Gelesen werden Netzteile, Lüfter, Temperaturen, Arbeitsspeicher, Prozessoren und die RAID-Controller mit Volumes und Platten.</p></details>
    </div></div>`;
  }
  if (type === "opnsense") {
    extra += `<div class="section"><div class="section-title">OPNsense-API</div><div class="form-grid">
      ${field({ name: "opnsense.port", label: "Port", type: "number", min: 1, max: 65535, value: op.port || 443, hint: "Port der Weboberfläche, Standard 443." })}
      ${field({ name: "opnsense.key", label: "API-Schlüssel", required: true, value: op.key, mono: true, wide: true })}
      ${field({ name: "opnsense.secret", label: "API-Geheimnis", type: "password", required: !op.has_secret, wide: true, placeholder: op.has_secret ? "unverändert (gleicher Host und Port)" : "" })}
      ${field({ name: "opnsense.fingerprint", label: "Fingerabdruck des Zertifikats", value: op.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "OPNsense hat meist ein selbst signiertes Zertifikat – „Abrufen“ übernimmt seinen Fingerabdruck. Leer bei einem gültigen Zertifikat." })}
      <div class="field wide"><div class="flex"><button class="btn gray" type="button" data-test-opnsense>${icon("signal")} Verbindung testen</button></div><div class="test-out" data-test-out></div></div>
      <details class="howto wide"><summary>Wie bekomme ich einen API-Schlüssel?</summary>
        <ol class="hint"><li>Unter <b>System → Zugang → Gruppen</b> eine Gruppe „monitoring“ anlegen und ihr nur lesende Rechte geben: <b>Dashboard (all)</b> bzw. <b>Diagnostics: System Activity</b>, <b>Status: Gateways</b>, <b>Status: CARP</b>, <b>Status: Services</b>, <b>System: Firmware</b>, <b>VPN: IPsec: Status</b> und <b>VPN: WireGuard</b>.</li>
          <li>Unter <b>System → Zugang → Benutzer</b> einen Benutzer „monitoring“ in dieser Gruppe anlegen (zufälliges Kennwort, keine Shell).</li>
          <li>Beim Benutzer unter <b>API-Schlüssel</b> auf „+“ klicken – die heruntergeladene Datei enthält <code>key</code> und <code>secret</code>.</li>
          <li>Die Firewall-Regel muss dem Monitoring den Zugriff auf die Weboberfläche erlauben.</li></ol>
        <p class="hint">Gelesen wird nur (GET): System, Firmware-Updates, Gateways, IPsec- und WireGuard-Tunnel, CARP und Dienste. Fehlt ein Recht, meldet der Check „API-Abfrage“, welcher Bereich nicht lesbar ist. Damit Updates erkannt werden, sollte OPNsense regelmäßig selbst danach suchen (System → Einstellungen → Cron: „Firmware-Updates prüfen“).</p></details>
    </div></div>`;
  }
  if (type === "unifi") {
    extra += `<div class="section"><div class="section-title">UniFi-Konsole</div><div class="form-grid">
      ${field({ name: "unifi.port", label: "Port", type: "number", min: 1, max: 65535, value: uf.port || 443, hint: "HTTPS, Standard 443." })}
      ${field({ name: "unifi.site", label: "Standort (optional)", value: uf.site, placeholder: "alle", hint: "Name eines UniFi-Network-Standorts; leer = alle." })}
      ${field({ name: "unifi.username", label: "Lokaler Benutzer", required: true, value: uf.username, mono: true, placeholder: "monitoring" })}
      ${field({ name: "unifi.password", label: "Kennwort", type: "password", required: !uf.has_password, placeholder: uf.has_password ? "unverändert (gleicher Host und Port)" : "" })}
      ${field({ name: "unifi.fingerprint", label: "Fingerabdruck des Zertifikats", value: uf.fingerprint, wide: true, mono: true, button: "Abrufen", hint: "Konsolen haben ein selbst signiertes Zertifikat – „Abrufen“ übernimmt seinen Fingerabdruck." })}
      <div class="field wide"><div class="flex"><button class="btn gray" type="button" data-test-unifi>${icon("signal")} Verbindung testen</button></div><div class="test-out" data-test-out></div></div>
      <details class="howto wide"><summary>Welcher Benutzer?</summary>
        <ol class="hint"><li>In der Konsole unter <b>Admins &amp; Benutzer</b> einen Admin anlegen, z. B. „monitoring“, mit <b>„Nur lokaler Zugriff“</b> (ohne UI-Konto, ohne Zwei-Faktor-Anmeldung).</li>
          <li>Rollen: <b>UniFi Network – Nur anzeigen</b> und <b>UniFi Protect – Nur anzeigen</b>, alle anderen Anwendungen ohne Zugriff.</li></ol>
        <p class="hint">Gelesen werden – über dieselbe Schnittstelle wie die UniFi-Oberfläche – die Access Points, Switches und Gateways mit Zustand und Firmware, die Internetverbindung sowie in Protect die Kameras, ob sie aufnehmen, und Speicher und Festplatten. Diese Schnittstelle dokumentiert Ubiquiti nicht; nach größeren Updates kann sich etwas ändern.</p></details>
    </div></div>`;
  }
  if (type === "m365") {
    extra += `<div class="section"><div class="section-title">Microsoft 365 (App-Registrierung)</div><div class="form-grid">
      ${field({ name: "m365.tenant_id", label: "Mandanten-ID (Verzeichnis-ID)", required: true, value: ms.tenant_id, mono: true, placeholder: "00000000-0000-0000-0000-000000000000", hint: "Oder eine Domain des Mandanten, z. B. kunde.onmicrosoft.com." })}
      ${field({ name: "m365.client_id", label: "Anwendungs-ID (Client-ID)", required: true, value: ms.client_id, mono: true, placeholder: "00000000-0000-0000-0000-000000000000" })}
      ${field({ name: "m365.secret", label: "Geheimer Clientschlüssel (Wert)", type: "password", required: !ms.has_secret, placeholder: ms.has_secret ? "unverändert lassen" : "", wide: true, hint: "Der Wert des Geheimnisses, nicht seine ID." })}
      <div class="field wide"><div class="flex"><button class="btn gray" type="button" data-test-m365>${icon("signal")} Verbindung testen</button></div><div class="test-out" data-test-out></div></div>
      <details class="howto wide"><summary>So legst du die App-Registrierung an</summary>
        <ol class="hint"><li>Im <b>Microsoft Entra Admin Center</b> unter Anwendungen → App-Registrierungen → <b>Neue Registrierung</b>, z. B. „PK95 Monitoring“, nur Konten in diesem Verzeichnis.</li>
          <li><b>API-Berechtigungen</b> → Berechtigung hinzufügen → Microsoft Graph → <b>Anwendungsberechtigungen</b>: <code>Organization.Read.All</code>, <code>Domain.Read.All</code>, <code>LicenseAssignment.Read.All</code>, <code>Application.Read.All</code>, <code>ServiceHealth.Read.All</code> – dann <b>Administratorzustimmung erteilen</b>.</li>
          <li><b>Zertifikate &amp; Geheimnisse</b> → Neuer geheimer Clientschlüssel (z. B. 24 Monate) und den <b>Wert</b> sofort kopieren – er wird nur einmal angezeigt.</li>
          <li>Mandanten-ID (Verzeichnis-ID) und Anwendungs-ID stehen auf der Übersicht der App.</li></ol>
        <p class="hint">Alle Rechte sind nur lesend; Benutzer, Postfächer und Dateien liest das Monitoring nicht. Wann das Geheimnis dieser App abläuft, überwacht es selbst mit – rechtzeitig ein neues anlegen und hier eintragen.</p></details>
    </div></div>`;
  }
  extra += `<div class="section"><div class="section-title">Netzwerk-Checks</div>
    <div class="hint">${type === "net" ? "Ein Netzwerk-Gerät besteht aus seinen Checks. Ping ohne Ziel prüft den Host des Geräts." : "Zusätzliche Prüfungen von hier aus, z. B. ob die Weboberfläche antwortet oder das Zertifikat bald abläuft."}</div>
    <div class="ed-rows" data-checks></div>
    <div class="flex"><button class="btn gray sm" type="button" data-add-check>${icon("plus")} Check hinzufügen</button></div></div>`;

  let nc, oids, ifs;
  const title = edit ? `${dev.name} bearbeiten` : { proxmox: "Proxmox VE hinzufügen", snmp: "SNMP-Gerät hinzufügen", nut: "USV (NUT) hinzufügen", veeam: "Veeam-Server hinzufügen", pbs: "Proxmox Backup Server hinzufügen", redfish: "Server-Hardware hinzufügen", m365: "Microsoft 365 hinzufügen", unifi: "UniFi-Konsole hinzufügen", net: "Netzwerk-Checks hinzufügen", agent: "Agent" }[type];
  const text = !edit ? { proxmox: "Ein Knoten genügt, auch bei einem Cluster. Zugang über einen API-Token mit Leserechten.", snmp: "Switch, USV, Drucker oder NAS mit eingeschaltetem SNMP.", nut: "USV über einen NUT-Server (Network UPS Tools) – z. B. eine UniFi-USV oder ein Server mit angeschlossener USV.", veeam: "Jobs und Repositories eines Veeam-Backup-&-Replication-Servers (ab Version 12) über seine REST-API.", pbs: "Datastores, Sicherungsgruppen, Verifizierung und Jobs eines Proxmox Backup Servers über einen API-Token mit Leserechten.", redfish: "Hardware eines Servers über seinen Management-Controller (Dell iDRAC, HPE iLO, Lenovo XCC, Supermicro) per Redfish.", m365: "Ein Microsoft-365-Mandant über Microsoft Graph – mit einer eigenen App-Registrierung, die nur lesen darf.", unifi: "Eine UniFi-OS-Konsole mit UniFi Network und Protect – über einen lokalen Benutzer mit Leserechten.", net: "Erreichbarkeit, Antwortzeit und Zertifikate von Diensten und Websites." }[type] : esc(TYPE_LABELS[type] || type);
  const pxValues = (v) => ({
    port: Number(v["proxmox.port"]) || 8006, token_id: (v["proxmox.token_id"] || "").trim(), secret: v["proxmox.secret"] || "",
    fingerprint: (v["proxmox.fingerprint"] || "").trim(), watch_guests: v["proxmox.watch_guests"] || "onboot",
    ignore_guests: (v["proxmox.ignore_guests"] || "").split(/[\s,;]+/).filter(Boolean),
  });
  const snValues = (v) => {
    const s = { version: v["snmp.version"] || "2c", port: Number(v["snmp.port"]) || 161, profile: v["snmp.profile"] || "auto", interfaces: ifs ? ifs.read() : sn.interfaces || [], oids: oids ? oids.read() : [] };
    if (s.version === "3") Object.assign(s, { user: v["snmp.user"].trim(), sec_level: v["snmp.sec_level"], auth_proto: v["snmp.auth_proto"], auth_pass: v["snmp.auth_pass"], priv_proto: v["snmp.priv_proto"], priv_pass: v["snmp.priv_pass"] });
    else s.community = v["snmp.community"];
    return s;
  };
  const vbValues = (v) => ({
    port: Number(v["veeam.port"]) || 9419, username: (v["veeam.username"] || "").trim(), password: v["veeam.password"] || "", fingerprint: (v["veeam.fingerprint"] || "").trim(),
  });
  const pbValues = (v) => ({
    port: Number(v["pbs.port"]) || 8007, token_id: (v["pbs.token_id"] || "").trim(), secret: (v["pbs.secret"] || "").trim(), fingerprint: (v["pbs.fingerprint"] || "").trim(),
  });
  const rfValues = (v) => ({
    port: Number(v["redfish.port"]) || 443, username: (v["redfish.username"] || "").trim(), password: v["redfish.password"] || "", fingerprint: (v["redfish.fingerprint"] || "").trim(),
  });
  const ufValues = (v) => ({
    port: Number(v["unifi.port"]) || 443, username: (v["unifi.username"] || "").trim(), password: v["unifi.password"] || "",
    fingerprint: (v["unifi.fingerprint"] || "").trim(), site: (v["unifi.site"] || "").trim(),
  });
  const opValues = (v) => ({
    port: Number(v["opnsense.port"]) || 443, key: (v["opnsense.key"] || "").trim(), secret: (v["opnsense.secret"] || "").trim(),
    fingerprint: (v["opnsense.fingerprint"] || "").trim(),
  });
  const msValues = (v) => ({
    tenant_id: (v["m365.tenant_id"] || "").trim(), client_id: (v["m365.client_id"] || "").trim(), secret: (v["m365.secret"] || "").trim(),
  });
  const nuValues = (v) => ({
    port: Number(v["nut.port"]) || 3493, ups: (v["nut.ups"] || "").trim(), username: (v["nut.username"] || "").trim(), password: v["nut.password"] || "",
  });
  formDialog({
    title, text, ic: TYPE_ICONS[type] || "server", cls: "xwide", fields, extra,
    button: edit ? "Speichern" : "Hinzufügen",
    onMount: (d) => {
      const form = qs("form", d);
      const host = () => ((qs('[name="host"]', d) || {}).value || "").trim();
      nc = netChecksEditor(qs("[data-checks]", d), d0.checks, host);
      qs("[data-add-check]", d).onclick = () => nc.add(type === "net" ? "ping" : "http");
      fillDepends(qs('[name="depends_on"]', d), dev ? [dev.id] : []);
      if (type === "net" && !edit && !(d0.checks || []).length) { nc.add("ping"); qs('[name="name"]', d).focus(); }
      bindCopy(d);
      if (type === "proxmox") {
        const fb = qs('[data-fbtn="proxmox.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="proxmox.port"]', d).value) || 8006 });
            qs('[name="proxmox.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen – bitte mit dem in Proxmox VE vergleichen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "proxmox.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-pve]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/proxmox", { id: dev ? dev.id : "", host: host(), proxmox: pxValues(formValues(form)) });
            const nodes = (r.nodes || []).map((n) => (typeof n === "string" ? n : n.node || n.name || ""));
            const guests = Array.isArray(r.guests) ? r.guests.length : r.guests;
            out.innerHTML = r.ok === false ? `${pill("Fehler", "rose")} <span class="bad">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span>Proxmox VE ${esc(r.version || "")} · ${nodes.length} ${nodes.length === 1 ? "Knoten" : "Knoten"}${nodes.length ? " (" + nodes.map(esc).join(", ") + ")" : ""}${isNum(guests) ? ` · ${guests} Gäste` : ""}</span>${r.message ? `<div class="t-sub">${esc(r.message)}</div>` : ""}`;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "snmp") {
        ifs = interfacePicker(qs("[data-ifs]", d), sn.interfaces);
        oids = oidEditor(qs("[data-oids]", d), sn.oids);
        qs("[data-add-oid]", d).onclick = () => oids.add();
        const toggle = () => {
          const v3 = qs('[name="snmp.version"]', d).value === "3";
          ["snmp.user", "snmp.sec_level", "snmp.auth_proto", "snmp.auth_pass", "snmp.priv_proto", "snmp.priv_pass"].forEach((n) => { qs(`[data-field="${n}"]`, d).hidden = !v3; });
          qs('[data-field="snmp.community"]', d).hidden = v3;
          const lvl = qs('[name="snmp.sec_level"]', d).value;
          if (v3) {
            qs('[data-field="snmp.auth_proto"]', d).hidden = qs('[data-field="snmp.auth_pass"]', d).hidden = lvl === "noAuthNoPriv";
            qs('[data-field="snmp.priv_proto"]', d).hidden = qs('[data-field="snmp.priv_pass"]', d).hidden = lvl !== "authPriv";
          }
        };
        qs('[name="snmp.version"]', d).onchange = toggle;
        qs('[name="snmp.sec_level"]', d).onchange = toggle;
        toggle();
        const tb = qs("[data-test-snmp]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/snmp", { id: dev ? dev.id : "", host: host(), snmp: snValues(formValues(form)) });
            if (r.ok === false) { out.innerHTML = `${pill("Fehler", "rose")} <span class="bad">${esc(r.message || "Keine Antwort.")}</span>`; return; }
            const prof = SNMP_PROFILES[r.profile] || r.profile || "";
            out.innerHTML = `${pill("Antwortet", "green", true)} <span><b>${esc(r.sys_name || "")}</b>${prof ? ` · erkannt als ${esc(prof)}` : ""}${(r.interfaces || []).length ? ` · ${r.interfaces.length} Schnittstellen` : ""}</span>${r.sys_descr ? `<div class="t-sub">${esc(r.sys_descr)}</div>` : ""}${r.message ? `<div class="t-sub">${esc(r.message)}</div>` : ""}`;
            if (!qs('[name="name"]', d).value && r.sys_name) qs('[name="name"]', d).value = r.sys_name;
            if ((r.interfaces || []).length) ifs.set(r.interfaces);
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "veeam") {
        const fb = qs('[data-fbtn="veeam.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="veeam.port"]', d).value) || 9419 });
            qs('[name="veeam.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "veeam.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-veeam]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/veeam", { id: dev ? dev.id : "", host: host(), veeam: vbValues(formValues(form)) });
            const jobs = r.jobs || [];
            out.innerHTML = r.ok === false ? `${pill("Fehler", "rose")} <span class="bad">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span>Veeam ${esc(r.version || "")}${r.name ? ` auf <b>${esc(r.name)}</b>` : ""} · ${jobs.length} ${jobs.length === 1 ? "Job" : "Jobs"}</span>${jobs.length ? `<div class="t-sub">${jobs.slice(0, 8).map(esc).join(", ")}${jobs.length > 8 ? " …" : ""}</div>` : ""}`;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "pbs") {
        const fb = qs('[data-fbtn="pbs.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="pbs.port"]', d).value) || 8007 });
            qs('[name="pbs.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "pbs.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-pbs]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/pbs", { id: dev ? dev.id : "", host: host(), pbs: pbValues(formValues(form)) });
            const ds = r.datastores || [];
            out.innerHTML = r.ok === false ? `${pill("Fehler", "rose")} <span class="bad">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span>Proxmox Backup Server ${esc(r.version || "")} · ${ds.length} ${ds.length === 1 ? "Datastore" : "Datastores"}</span>${ds.length ? `<div class="t-sub">${ds.slice(0, 8).map(esc).join(", ")}${ds.length > 8 ? " …" : ""}</div>` : ""}`;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "redfish") {
        const fb = qs('[data-fbtn="redfish.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="redfish.port"]', d).value) || 443 });
            qs('[name="redfish.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "redfish.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-redfish]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/redfish", { id: dev ? dev.id : "", host: host(), redfish: rfValues(formValues(form)) });
            const power = { On: "eingeschaltet", Off: "ausgeschaltet" }[r.power] || r.power || "";
            out.innerHTML = r.ok === false ? `${pill("Fehler", "rose")} <span class="bad">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span><b>${esc([r.vendor, r.model].filter(Boolean).join(" "))}</b>${r.serial ? ` · ${esc(r.serial)}` : ""}${power ? ` · ${esc(power)}` : ""}</span>${r.firmware ? `<div class="t-sub">Controller ${esc(r.firmware)}</div>` : ""}`;
            const nm = qs('[name="name"]', d);
            if (r.ok !== false && !nm.value.trim() && r.model) nm.value = r.model;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "unifi") {
        const fb = qs('[data-fbtn="unifi.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="unifi.port"]', d).value) || 443 });
            qs('[name="unifi.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "unifi.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-unifi]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/unifi", { id: dev ? dev.id : "", host: host(), unifi: ufValues(formValues(form)) });
            out.innerHTML = r.ok === false ? `${pill("Fehler", "rose")} <span class="bad">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>` :
              `${pill("Verbunden", "green", true)} <span><b>${esc(r.console)}</b>${r.network ? ` · Network ${esc(r.network)} · ${int(r.devices)} ${r.devices === 1 ? "Gerät" : "Geräte"}` : ""}${r.protect ? ` · Protect ${esc(r.protect)} · ${int(r.cameras)} ${r.cameras === 1 ? "Kamera" : "Kameras"}` : " · ohne Protect"}</span>`;
            const nm = qs('[name="name"]', d);
            if (r.ok !== false && !nm.value.trim() && r.console) nm.value = r.console;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "opnsense") {
        const fb = qs('[data-fbtn="opnsense.fingerprint"]', d);
        fb.onclick = () => run(fb, async () => {
          showErrors(d, null);
          try {
            const r = await POST("/api/probe", { host: host(), port: Number(qs('[name="opnsense.port"]', d).value) || 443 });
            qs('[name="opnsense.fingerprint"]', d).value = r.fingerprint;
            toast("Fingerabdruck abgerufen.");
          } catch (e) { showErrors(d, e.fields ? e : Object.assign(e, { fields: { "opnsense.fingerprint": e.message } })); }
        });
        const tb = qs("[data-test-opnsense]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/opnsense", { id: dev ? dev.id : "", host: host(), opnsense: opValues(formValues(form)) });
            if (r.ok === false) { out.innerHTML = `${pill("Fehler", "rose")} <span class="bad">${esc(r.message || "Verbindung fehlgeschlagen.")}</span>`; return; }
            const miss = r.missing || [];
            out.innerHTML = `${pill("Verbunden", "green", true)} <span><b>${esc(r.version)}</b>${r.name ? ` · ${esc(r.name)}` : ""} · ${int(r.gateways)} ${r.gateways === 1 ? "Gateway" : "Gateways"} · ${int(r.tunnels)} ${r.tunnels === 1 ? "Tunnel" : "Tunnel"} · ${int(r.services)} Dienste</span>` +
              (miss.length ? `<div class="t-sub warn-ink">Keine Leserechte für: ${miss.map(esc).join(", ")} – dem API-Benutzer die Rechte geben (siehe unten).</div>` : `<div class="t-sub">Alle Bereiche lesbar.</div>`);
            const nm = qs('[name="name"]', d);
            if (!nm.value.trim() && r.name) nm.value = r.name.split(".")[0];
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "m365") {
        const tb = qs("[data-test-m365]", d), out = qs("[data-test-out]", d);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          try {
            const r = await POST("/api/test/m365", { id: dev ? dev.id : "", m365: msValues(formValues(form)) });
            if (r.ok === false) { out.innerHTML = `${pill("Fehler", "rose")} <span class="bad">${esc(r.message || "Anmeldung fehlgeschlagen.")}</span>`; return; }
            const miss = r.missing || [];
            out.innerHTML = `${pill("Verbunden", "green", true)} <span><b>${esc(r.tenant)}</b>${r.domain ? ` · ${esc(r.domain)}` : ""} · ${int(r.licenses)} ${r.licenses === 1 ? "Lizenzprodukt" : "Lizenzprodukte"} · ${int(r.apps)} ${r.apps === 1 ? "App" : "Apps"} mit Geheimnis${r.sync ? " · Entra Connect" : ""}</span>` +
              (miss.length ? `<div class="t-sub warn-ink">Es fehlen Berechtigungen (Administratorzustimmung?): ${miss.map((x) => `<code>${esc(x)}</code>`).join(", ")}</div>` : `<div class="t-sub">Alle Berechtigungen vorhanden.</div>`);
            const nm = qs('[name="name"]', d);
            if (!nm.value.trim() && r.tenant) nm.value = `Microsoft 365 ${r.tenant}`;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
      if (type === "nut") {
        const tb = qs("[data-test-nut]", d), out = qs("[data-test-out]", d), box = qs("[data-nut-ups]", d);
        const upsInput = qs('[name="nut.ups"]', d);
        const mark = () => qsa("[data-pick-ups]", box).forEach((b) => b.setAttribute("aria-pressed", b.dataset.pickUps === upsInput.value.trim()));
        upsInput.addEventListener("input", mark);
        tb.onclick = () => run(tb, async () => {
          showErrors(d, null);
          out.innerHTML = ""; // the button shows that it runs
          box.innerHTML = "";
          try {
            const r = await POST("/api/test/nut", { id: dev ? dev.id : "", host: host(), nut: nuValues(formValues(form)) });
            if (r.ok === false) { out.innerHTML = `${pill("Fehler", "rose")} <span class="bad">${esc(r.message || "Keine Antwort.")}</span>`; return; }
            const ups = r.ups || [];
            out.innerHTML = `${pill("Verbunden", "green", true)} <span>${r.server ? `<b>${esc(r.server)}</b> · ` : ""}${ups.length === 1 ? "1 USV gefunden" : `${ups.length} USVs gefunden`}</span>${r.message ? `<div class="t-sub">${esc(r.message)}</div>` : ""}`;
            if (!ups.length) return;
            box.innerHTML = `<div class="nut-ups-list" role="group" aria-label="Gefundene USVs – eine übernehmen">${ups.map((u) => `<button type="button" class="nut-ups" data-pick-ups="${esc(u.name)}" aria-pressed="false">
                <span class="nu-main"><b class="mono">${esc(u.name)}</b>${u.desc && u.desc !== u.name ? ` <span class="muted">${esc(u.desc)}</span>` : ""}</span>
                <span class="nu-sub">${esc(u.model || "Modell unbekannt")}${u.status ? ` · ${esc(nutStatusText(u.status))}` : ""}</span></button>`).join("")}
              ${ups.length > 1 ? `<button type="button" class="nut-ups" data-pick-ups="" aria-pressed="false"><span class="nu-main"><b>Alle</b></span><span class="nu-sub">Jede USV des Servers überwachen</span></button>` : ""}</div>
              <span class="hint">Auswählen übernimmt den Namen ins Feld „UPS-Name“.</span>`;
            mark();
            qsa("[data-pick-ups]", box).forEach((b) => b.onclick = () => {
              upsInput.value = b.dataset.pickUps;
              mark();
              const u = ups.find((x) => x.name === b.dataset.pickUps);
              const nm = qs('[name="name"]', d);
              if (u && !nm.value.trim()) nm.value = u.desc || u.model || u.name;
            });
            if (ups.length === 1 && !qs('[name="name"]', d).value.trim()) qs('[name="name"]', d).value = ups[0].desc || ups[0].model || ups[0].name;
          } catch (e) { out.innerHTML = ""; showErrors(d, e); }
        });
      }
    },
    submit: async (v) => {
      const out = structuredClone(d0);
      out.type = type;
      out.name = (v.name || "").trim();
      out.host = (v.host || "").trim();
      out.group = (v.group || "").trim();
      out.depends_on = v.depends_on || "";
      out.icon = v.icon || "";
      out.notes = v.notes || "";
      out.interval = Number(v.interval) || 0;
      out.enabled = !!v.enabled;
      out.no_alerts = !!v.no_alerts;
      out.test = !!v.test;
      out.auto_accept = !!v.auto_accept;
      out.checks = nc.read();
      out.thresholds = out.thresholds || [];
      if (type === "proxmox") out.proxmox = pxValues(v);
      if (type === "snmp") out.snmp = snValues(v);
      if (type === "nut") out.nut = nuValues(v);
      if (type === "veeam") out.veeam = vbValues(v);
      if (type === "pbs") out.pbs = pbValues(v);
      if (type === "redfish") out.redfish = rfValues(v);
      if (type === "m365") out.m365 = msValues(v);
      if (type === "unifi") out.unifi = ufValues(v);
      if (type === "opnsense") out.opnsense = opValues(v);
      const r = edit ? await PUT(`/api/devices/${enc(dev.id)}`, out) : await POST("/api/devices", out);
      state.ovAt = 0;
      toast(edit ? "Gespeichert." : `${out.name} hinzugefügt – die erste Abfrage läuft.`);
      if (!edit && r && r.id && type !== "veeam" && type !== "pbs") go(`/devices/${enc(r.id)}`); // backup servers stay under Sicherungen
      else if (done) await done(r);
    },
  });
}

// ---------- device detail ----------
// The overview shows every monitored check as a card (tables for large groups); a check opens its
// own page with the charts. "Alle Diagramme" is the free multi-series view.
const DTABS = [["overview", "Übersicht", "apps"], ["charts", "Alle Diagramme", "chart"], ["alerts", "Alarme", "bell"], ["settings", "Einstellungen", "cog"]];

PAGES["/devices/:id"] = async (el, token) => {
  const id = decodeURIComponent(location.pathname.slice("/devices/".length));
  let data;
  try { data = await GET(`/api/devices/${enc(id)}`); }
  catch (e) {
    if (e.status !== 404) throw e;
    el.innerHTML = pageHead("Gerät nicht gefunden", "", "", ["/devices", "Geräte"]) + empty("Dieses Gerät gibt es nicht (mehr)", "", `<a class="btn" href="/devices" data-go>Zu den Geräten</a>`, "server");
    return;
  }
  if (token !== pageToken) return;
  const [hash, hashDev] = location.hash.slice(1).split("=").map((x) => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  // moved: an attached device has no page of its own, its main device shows everything
  const moved = (r) => {
    if (!r.parent) return false;
    history.replaceState({}, "", hash === "settings" ? setPath(r.parent.id, id) : `/devices/${enc(r.parent.id)}${location.hash}`);
    render();
    return true;
  };
  if (moved(data)) return;
  const shown = DTABS.filter(([k]) => k !== "settings" || can("admin"));
  let tab = shown.some(([k]) => k === hash) ? hash : "overview";
  let seq = 0;
  el.innerHTML = `<div data-head></div><div class="tabs" role="tablist" aria-label="Ansicht">${shown.map(([k, l, ic]) => `<button type="button" role="tab" id="tab-${k}" aria-controls="tabpanel" data-tab="${k}" aria-selected="${k === tab}" tabindex="${k === tab ? 0 : -1}">${icon(ic)}${l}</button>`).join("")}</div><div data-body id="tabpanel" role="tabpanel"></div>`;
  const head = qs("[data-head]", el), body = qs("[data-body]", el);
  const reload = async () => { const r = await GET(`/api/devices/${enc(id)}`); if (token !== pageToken || moved(r)) return; data = r; state.ovAt = 0; drawHead(); if (tab === "overview") drawTab(); };
  const ovAlive = () => token === pageToken && tab === "overview";
  // view: the status with the device's current rules applied (see projectStatus), without the
  // separate checks (updates, Windows events: own pages).
  const view = () => deviceView(projectStatus(data.status || {}, data.device.rules, data.device.type), data.device.type);
  // attachedViews: the agents attached to this device, each with its own rules applied.
  const attachedViews = () => (data.attached || []).filter((a) => a && a.device).map((a) => ({ device: a.device, status: deviceView(projectStatus(a.status || {}, a.device.rules, a.device.type), a.device.type) }));
  // fullView: the overview's checks – the device's own and those of its enabled attached devices
  // as one list (they carry dev, see ckUid); rules, alerts and check pages stay each device's.
  // In a cluster an agent's checks are named after its node ("pve1 · CPU"), on a host named like
  // the node they look like the host's own; the reachability checks say which way they test.
  const fullView = () => {
    const st = view(), on = attachedViews().filter((a) => a.device.enabled !== false);
    if (!on.length) return st;
    const reach = (c, typ) => (c.key === REACH_KEY ? { ...c, name: `${c.name || c.key} (${srcLabel(typ)})` } : c);
    const all = (f) => [...(st[f] || []).map((c) => reach(c, data.device.type)), ...on.flatMap((a) => {
      const lab = attLabel(a.device, data.device);
      return (a.status[f] || []).map((c) => reach({ ...c, dev: a.device.id, watch: (a.device.snmp || {}).interfaces, name: lab ? `${lab} · ${c.name || c.key}` : c.name }, a.device.type));
    })];
    return { ...st, checks: all("checks"), hidden: all("hidden"), vanished: all("vanished") };
  };
  // devOf: this device or one attached to it, by id.
  const devOf = (d) => (d === id ? data.device : ((data.attached || []).find((a) => a && a.device && a.device.id === d) || {}).device);
  const rulesOf = (d) => (devOf(d) || {}).rules || [];
  // setDev: the device the settings tab shows, this one or an attached one
  let setDev = devOf(hashDev) ? hashDev : id;
  // saveDevice changes a stored device (this one or an attached one): fresh GET, mutate, PUT (empty
  // secrets keep the stored ones). Saves run one after another, so quick clicks do not overwrite each other.
  let saveQ = Promise.resolve(), busy = 0, wantFocus = null;
  const saveDevice = (mutate, devId = id) => {
    busy++;
    const p = saveQ.then(async () => {
      const cur = (await GET(`/api/devices/${enc(devId)}`)).device;
      mutate(cur);
      return PUT(`/api/devices/${enc(devId)}`, cur);
    });
    saveQ = p.catch(() => {});
    return p.finally(() => { busy--; });
  };
  // acceptKeys takes new checks of a device into monitoring (their rules decide the mode).
  const acceptKeys = (keys, devId = id) => POST(`/api/devices/${enc(devId)}/discovery`, { accept: keys });
  // saveRules changes the rules with fns: fn(rules) for this device, or a Map device id → fn for
  // several (attached checks keep their rules on their own device); done runs after a successful
  // save, before the redraw.
  const saveRules = (btn, fns, done, okText = "Gespeichert.") => {
    wantFocus = btn && btn.dataset.fk ? btn.dataset.fk : null;
    const plan = typeof fns === "function" ? new Map([[id, fns]]) : fns;
    return run(btn, async () => {
      for (const [d, fn] of plan) {
        let rules = null;
        const r = await saveDevice((cur) => { cur.rules = rules = fn(cur.rules || []); }, d);
        const dv = devOf(d);
        if (dv) dv.rules = (r && Array.isArray(r.rules)) ? r.rules : rules;
      }
      if (done) await done();
      await reload();
    }, okText);
  };
  // byDevice groups check uids by device: Map id → keys.
  const byDevice = (uids) => {
    const out = new Map();
    for (const u of uids) { const { dev, key } = parseUid(u, id); if (!out.has(dev)) out.set(dev, []); out.get(dev).push(key); }
    return out;
  };

  const drawHead = () => {
    const dv = data.device, st = view(), att = attachedViews();
    let s = devState({ ...dv, state: st.state });
    // a parent shows the worst state of itself and its attached agents (as in the device list)
    if (s !== "disabled" && s !== "maintenance") for (const a of att) { const x = devState({ ...a.device, state: a.status.state }); if (RANK[x] > RANK[s] && STATES[x]) s = x; }
    const ag = dv.agent || {};
    // the facts under the name: one item each, with an icon and a label for screen readers; an
    // item wraps as a whole, never in the middle
    const mi = (ic, label, html, tip = label) => `<li title="${esc(tip)}">${icon(ic)}<span class="sr-only">${esc(label)}: </span><span>${html}</span></li>`;
    const os = dv.type === "agent" && ag.platform ? [ag.platform, ag.platform_version].filter(Boolean).join(" ") : "";
    const wins = data.windows || [], dep = data.depends || {}, behind = dep.behind || [];
    const sub = `<ul class="dev-meta">${[
      mi(devIcon({ icon: data.icon, type: dv.type }), "Typ", esc(TYPE_LABELS[dv.type] || dv.type)),
      dv.host ? mi("globe", "Adresse", `<span class="mono">${esc(dv.host)}</span>`) : "",
      dv.group ? mi("folder", "Gruppe", esc(dv.group)) : "",
      os ? mi(/windows/i.test(os) ? "desktop" : "terminal", "Betriebssystem", esc(os)) : "",
      mi("clock", "Letzter Kontakt", st.last_poll ? `Kontakt ${esc(fmtAgo(st.last_poll))}` : "noch kein Kontakt", st.last_poll ? `Letzter Kontakt ${fmtTime(st.last_poll, true)}` : "Letzter Kontakt"),
      // attached devices: one device – the sources next to the name, each with a link to its settings
      ...att.map((a) => mi("link", "Angehängt", `${esc(srcName(a.device))} ${can("admin") ? `<a href="${setPath(id, a.device.id)}" data-go title="Einstellungen">${esc(a.device.name)}</a>` : esc(a.device.name)}${a.device.agent && a.device.agent.version ? ` <span class="mono">${esc(a.device.agent.version)}</span>` : ""}`)),
      dep.on ? mi("link", "Hängt ab von", `hängt ab von <a href="/devices/${enc(dep.on.id)}" data-go>${esc(dep.on.name)}</a>`, dep.inherited ? "Vom übergeordneten Gerät übernommen" : "Ist dieses Gerät ausgefallen, meldet sich nur dieses") : "",
      behind.length ? mi("link", "Dahinter", `dahinter ${plural(behind.length, "Gerät", "Geräte")}`, "Diese Geräte hängen davon ab:\n" + behind.map((x) => x.name).join("\n")) : "",
      wins.length ? mi("wrench", "Wartungsfenster", `<a href="/maintenance" data-go>${wins.length === 1 ? esc(wins[0].name) : `${wins.length} Wartungsfenster`}</a>${wins[0].next ? ` <span class="dm-next">nächstes ${esc(fmtTime(wins[0].next))}</span>` : ""}`, wins.map((w) => w.name + ": " + w.schedule).join("\n")) : "",
    ].join("")}</ul>`;
    const mt = dv.maintenance && dv.maintenance.until > nowSec();
    const cause = dep.cause || null;
    let notes = "";
    (data.suggest || []).slice(0, 3).forEach((g, i) => {
      const agent = dv.type === "agent";
      notes += callout("", `Gehört ${agent ? "dieser Server" : "dieses Gerät"} zu ${g.name}${g.node ? ` (Knoten ${g.node})` : ""}?`,
        `${agent ? "Hostname oder IP-Adressen passen" : "Die Adresse passt"} zu <b>${esc(g.name)}</b> (${esc(TYPE_LABELS[g.type] || g.type)}). Zugeordnet ist es ein Gerät: Die Checks ${agent ? "des Agents" : "dieses Geräts"} stehen dort in der Liste wie die eigenen, in den Listen steht nur noch ${esc(g.name)}.`,
        `<button class="btn sm" type="button" data-suggest="${i}" data-fk="sug:${esc(g.id)}">${icon("link")} Zuordnen</button>`);
    });
    if (mt) notes += callout("", `Wartung bis ${fmtTime(dv.maintenance.until, true)}`, (dv.maintenance.note ? esc(dv.maintenance.note) + " – " : "") + "Alarme und Benachrichtigungen sind bis dahin stumm, die Werte werden weiter aufgezeichnet.", `<button class="btn gray sm" type="button" data-maint-end>${icon("stop")} Wartung beenden</button>`);
    if (dv.enabled === false) notes += callout("yellow", "Deaktiviert", "Dieses Gerät wird nicht abgefragt." + (can("admin") ? " Unter „Bearbeiten“ schaltest du es wieder ein." : ""));
    if (cause && dv.enabled !== false) notes += callout("red", `Nicht erreichbar wegen „${cause.name}“`, `<a href="/devices/${enc(cause.id)}" data-go>${esc(cause.name)}</a> ist ausgefallen, dieses Gerät hängt davon ab. Eine eigene Benachrichtigung kommt nur, wenn es danach weiter fehlt.${st.last_ok ? ` Zuletzt erreichbar ${esc(fmtAgo(st.last_ok))}.` : ""}`);
    else if (st.error && dv.enabled !== false) notes += callout("red", "Nicht erreichbar", esc(st.error) + (st.last_ok ? ` · zuletzt erreichbar ${esc(fmtAgo(st.last_ok))} (${esc(fmtTime(st.last_ok, true))})` : ""));
    if (dv.no_alerts) notes += callout("", "Keine Alarme", "Für dieses Gerät gibt es keine Alarme und Benachrichtigungen – die Zustände werden nur angezeigt.");
    if (dv.test) notes += callout("", "Testsystem", "Ausfälle und Fehler dieses Geräts stehen im Bericht nur als Hinweis und senken die Verfügbarkeit nicht." + (can("admin") ? " Unter „Bearbeiten“ änderst du das." : ""));
    // problems that live on other pages (system logs, backups) do not show below; the
    // dashboard links the device, so its page says where they are
    const srcDevs = [[dv, data.status], ...(data.attached || []).filter((a) => a && a.device && a.device.enabled !== false).map((a) => [a.device, a.status])];
    const elsewhere = srcDevs.flatMap(([d, s]) => (projectStatus(s || {}, d.rules, d.type).checks || [])
      .filter((c) => !ownCheck(d.type, c.key) && (c.state === "warn" || c.state === "crit") && !c.acked).map((c) => ({ ...c, dev: d.id })));
    for (const [sec, list] of groupBy(elsewhere, (c) => sectionHref(c.key))) {
      const label = SECTION_NAMES[sec] || "Weitere Checks";
      notes += callout(list.some((c) => c.state === "crit") ? "red" : "yellow", `${label}: ${plural(list.length, "Problem", "Probleme")}`,
        list.map((c) => `<a href="${checkPath(c.dev, c.key)}" data-go>${esc(c.name || c.key)}</a>${reasonText(c) ? ` <span class="muted" title="${esc(reasonText(c))}">– ${esc(reasonText(c).length > 110 ? reasonText(c).slice(0, 108) + " …" : reasonText(c))}</span>` : ""}`).join("<br>"),
        sec ? `<a class="btn gray sm" href="${sec}" data-go>${icon(SECTION_ICONS[sec] || "list")} Zu ${esc(label)}</a>` : "");
    }
    // the same for the attached devices: they have no page of their own
    for (const { device: d } of att) {
      const what = `${srcName(d)} ${d.name}`;
      if (d.enabled === false) { notes += callout("yellow", `${what} ist deaktiviert`, "Seine Checks fehlen hier." + (can("admin") ? ` In den <a href="${setPath(id, d.id)}" data-go>Einstellungen</a> schaltest du es unter „Bearbeiten“ wieder ein.` : "")); continue; }
      if (!mt && d.maintenance && d.maintenance.until > nowSec()) notes += callout("", `${what}: Wartung bis ${fmtTime(d.maintenance.until, true)}`, (d.maintenance.note ? esc(d.maintenance.note) + " – " : "") + "Seine Alarme und Benachrichtigungen sind bis dahin stumm.", `<button class="btn gray sm" type="button" data-maint-end="${esc(d.id)}">${icon("stop")} Wartung beenden</button>`);
      if (d.no_alerts && !dv.no_alerts) notes += callout("", `${what}: keine Alarme`, "Seine Zustände werden nur angezeigt.");
    }
    for (const w of [{ device: dv, status: st }, ...att]) if (w.device.type === "agent" && w.device.enabled !== false && !w.status.last_poll) notes += callout("", `Wartet auf den Agent${w.device === dv ? "" : " " + w.device.name}`, "Der Agent hat noch keinen Bericht geschickt. Läuft der Dienst <code>pk95agent</code> auf dem Server?");
    const html = pageHead(`${esc(dv.name)} ${statePill(s)}${att.length ? attTag(dv, att.map((a) => a.device.type)) : ""}`, sub,
      `${pollBtn(dv)}
       ${dv.type !== "agent" && dv.type !== "m365" ? `<button class="btn gray" type="button" data-attach>${icon("link")} Anhängen</button>` : ""}
       <button class="btn gray" type="button" data-maint>${icon("wrench")} Wartung</button>
       <button class="btn gray need-admin" type="button" data-edit>${icon("pencil")} Bearbeiten</button>
       <button class="ib red need-admin" type="button" data-del title="Löschen" aria-label="Gerät löschen">${icon("trash")}</button>`, ["/devices", "Geräte"]) + notes;
    keepView(head, () => { head.innerHTML = html; });
    bindPoll(head);
    qs("[data-maint]", head).onclick = () => maintenanceDialog(data.device, reload);
    qsa("[data-maint-end]", head).forEach((me) => me.onclick = () => run(me, async () => { await POST(`/api/devices/${enc(me.dataset.maintEnd || id)}/maintenance`, { until: 0, note: "" }); await reload(); }, "Wartung beendet."));
    qs("[data-edit]", head).onclick = (e) => run(e.currentTarget, async () => editDevice(id, reload));
    qs("[data-del]", head).onclick = () => deleteDevice({ ...data.device, attached: att.length }, async () => go("/devices"));
    const ab = qs("[data-attach]", head);
    if (ab) ab.onclick = () => attachDialog(data.device, view(), reload);
    qsa("[data-suggest]", head).forEach((b) => b.onclick = () => {
      const g = (data.suggest || [])[+b.dataset.suggest];
      if (g) run(b, async () => { await POST(`/api/devices/${enc(g.id)}/attach`, { agent_id: id, node: g.node || "" }); seriesCache.clear(); await reload(); }, `${dv.name} gehört jetzt zu ${g.name}.`);
    });
  };

  const drawTab = async () => {
    const my = ++seq;
    const alive = () => my === seq && token === pageToken;
    onResize = null;
    try {
      if (tab === "overview") drawOverview();
      else if (tab === "charts") await chartsTab(body, data.device, data.status || {}, alive, attachedViews());
      else if (tab === "alerts") { body.innerHTML = ""; await alertsBlock(body, `device=${enc(id)}&state=all`, { device: false, emptyTitle: "Noch keine Alarme", emptyText: "Hier erscheint, wann welcher Check auffällig war." }, alive); }
      else await settingsTab(alive);
    } catch (e) { if (alive()) body.innerHTML = callout("red", "Konnte nicht geladen werden", esc(e.message)); }
  };

  // settingsTab: with attached devices a switch chooses whose settings are shown; an attached one
  // also gets what the page head offers for the device itself.
  const settingsTab = async (alive) => {
    const att = attachedViews(), a = att.find((x) => x.device.id === setDev);
    if (!a && setDev !== id) { setDev = id; history.replaceState({}, "", setPath(id)); } // detached or deleted meanwhile
    if (!att.length) return deviceSettingsTab(body, data.device, alive, reload, view());
    const dv = a ? a.device : data.device, ag = dv.agent || {};
    const facts = a ? [dv.host ? `<span class="mono">${esc(dv.host)}</span>` : "", ag.platform ? esc([ag.platform, ag.platform_version].filter(Boolean).join(" ")) : "", ag.version ? `Agent <span class="mono">${esc(ag.version)}</span>` : "", dv.node ? `Knoten ${esc(dv.node)}` : "", a.status.last_poll ? `Kontakt ${esc(fmtAgo(a.status.last_poll))}` : "noch kein Kontakt"].filter(Boolean).join(" · ") : "";
    body.innerHTML = `<div class="set-src"><div class="seg" role="group" aria-label="Einstellungen für">${[data.device, ...att.map((x) => x.device)].map((d) => `<button type="button" data-set-dev="${esc(d.id)}" aria-pressed="${d.id === dv.id}">${esc(d.id === id ? `${d.name} (${srcLabel(d.type)})` : `${srcName(d)} ${d.name}`)}</button>`).join("")}</div>
      ${a ? `<div class="set-src-dev"><span class="muted small">${facts}</span><div class="flex">${pollBtn(dv)}
        <button class="btn gray" type="button" data-src-edit>${icon("pencil")} Bearbeiten</button>
        <button class="btn gray" type="button" data-src-detach>${icon("eject")} Lösen</button>
        <button class="ib red" type="button" data-src-del title="Löschen" aria-label="${esc(dv.name)} löschen">${icon("trash")}</button></div></div>` : ""}</div><div data-set-body></div>`;
    qsa("[data-set-dev]", body).forEach((b) => b.onclick = async () => {
      setDev = b.dataset.setDev;
      history.replaceState({}, "", setPath(id, setDev));
      await drawTab();
      const n = qs(`[data-set-dev="${CSS.escape(setDev)}"]`, body);
      if (n) n.focus();
    });
    if (a) {
      bindPoll(body);
      const changed = async () => { await reload(); if (tab === "settings") await drawTab(); };
      qs("[data-src-edit]", body).onclick = (e) => run(e.currentTarget, async () => editDevice(dv.id, changed));
      qs("[data-src-del]", body).onclick = () => deleteDevice(dv, changed);
      const db = qs("[data-src-detach]", body);
      db.onclick = async () => {
        if (!(await confirmDialog({ title: `${dv.name} von ${data.device.name} lösen?`, text: `${dv.type === "agent" ? "Der Agent" : "Das Gerät"} ist danach wieder ein eigenes Gerät in der Liste. Werte, Einstellungen und Alarme bleiben erhalten.`, button: "Lösen", tone: "", ic: "eject" }))) return;
        run(db, async () => { await POST(`/api/devices/${enc(dv.id)}/detach`); seriesCache.clear(); await changed(); }, `${dv.name} ist wieder ein eigenes Gerät.`);
      };
    }
    await deviceSettingsTab(qs("[data-set-body]", body), dv, alive, reload, a ? a.status : view());
  };

  // drawOverview renders the checks and keeps focus, inner scroll positions and open panels.
  const drawOverview = () => {
    closeModeMenu(false);
    const ae = document.activeElement;
    const fk = wantFocus || (ae && body.contains(ae) ? ae.getAttribute("data-fk") : null);
    wantFocus = null;
    const scroll = Object.fromEntries(qsa("[data-keep-scroll]", body).map((x) => [x.dataset.keepScroll, x.scrollTop]));
    const open = Object.fromEntries(qsa("details[data-keep]", body).map((x) => [x.dataset.keep, x.open]));
    const st = fullView();
    const att = attachedViews();
    const list = ckViewMode() === "list";
    ckAlerts = new Map((data.alerts || []).filter((a) => !a.ended && !a.acked_by).map((a) => [alertUid(a, id), a]));
    body.innerHTML = list ? svcList(data.device, st, data.alerts || []) : checksView(data.device, st);
    ckAlerts = new Map(); // only for this render: other pages show modeBtn, too
    bindCopy(body);
    qsa("[data-keep-scroll]", body).forEach((x) => { if (scroll[x.dataset.keepScroll]) x.scrollTop = scroll[x.dataset.keepScroll]; });
    // panels keep the state the user gave them (open by default or closed by default)
    qsa("details[data-keep]", body).forEach((x) => { if (x.dataset.keep in open) x.open = open[x.dataset.keep]; });
    if (list) { applySvFilter(body, svcFilter.get(id) || { q: "", bad: false }); syncSel(body, svcSel.get(id) || new Set()); }
    if (fk) {
      const n = qs(`[data-fk="${CSS.escape(fk)}"]`, body);
      if (n && !n.closest("[hidden]")) {
        n.focus({ preventScroll: true });
        if (n.type === "search") n.setSelectionRange(n.value.length, n.value.length);
      }
    }
    bindOverview(st);
    // sparklines: one request per device (and attached agent) and minute, never one per card
    loadSparks([id, ...att.map((a) => a.device.id)]).then((got) => { if (got && ovAlive()) fillSparks(body); }).catch(() => {});
  };
  const bindOverview = (st) => {
    const dv = data.device;
    bindAck(body, reload);
    // checks by uid (attached devices' checks are part of the list, see fullView)
    const byKey = new Map([...(st.checks || []), ...(st.hidden || [])].map((c) => [ckUid(c), c]));
    // per check
    qsa("[data-mode-key]", body).forEach((b) => b.onclick = () => {
      const { dev, key } = parseUid(b.dataset.modeKey, id), c = byKey.get(b.dataset.modeKey) || { name: key };
      const rules = rulesOf(dev), r = ruleFor(rules, key), nw = isNew(c);
      const hint = nw ? "Neu gefunden – noch nicht entschieden." : !r ? "" : r.match === key ? "Eigene Einstellung für diesen Check." : `Zurzeit durch die Regel <code>${esc(r.match)}</code>.`;
      modeMenu(b, { title: c.name || key, current: nw ? "" : ruleMode(rules, key), hint,
        onPick: (m) => saveRules(b, new Map([[dev, (rs) => setExactRule(rs, key, m)]]), nw ? () => acceptKeys([key], dev) : null) });
    });
    // per group (its checks may belong to this device and attached ones: each gets its own rules)
    qsa("[data-mode-group]", body).forEach((b) => b.onclick = () => {
      const g = b.dataset.modeGroup, per = groupKeys(st, g, id);
      const plans = [...per].map(([d, v]) => [d, groupPlan(v.keys, v.outside)]);
      const patterns = plans.flatMap(([, p]) => p.patterns), exact = plans.reduce((n, [, p]) => n + p.exact.length, 0);
      const modes = new Set([...per].flatMap(([d, v]) => v.keys.map((k) => ruleMode(rulesOf(d), k))));
      const hint = [patterns.length ? `${patterns.length === 1 ? "Regel" : "Regeln"} ${[...new Set(patterns)].map((p) => `<code>${esc(p)}</code>`).join(", ")}` : "",
        exact ? `${exact === 1 ? "eine Einzelregel" : `${exact} Einzelregeln`}` : ""].filter(Boolean).join(" und ") +
        ". Einzeln eingestellte Checks behalten ihre Einstellung." + (modes.size > 1 ? " Zurzeit gemischt." : "");
      modeMenu(b, { title: `Alle in dieser Gruppe: ${g}`, current: modes.size === 1 ? [...modes][0] : "", hint: hint.charAt(0).toUpperCase() + hint.slice(1),
        onPick: (m) => saveRules(b, new Map(plans.map(([d, p]) => [d, (rs) => applyGroupMode(rs, p, m)]))) });
    });
    // hidden checks
    qsa("[data-unhide]", body).forEach((b) => b.onclick = () => {
      const { dev, key } = parseUid(b.dataset.unhide, id);
      saveRules(b, new Map([[dev, (rs) => setExactRule(rs, key, "alert")]]));
    });
    qsa("[data-unhide-group]", body).forEach((b) => b.onclick = () => {
      const g = b.dataset.unhideGroup, per = groupKeys(st, g, id);
      const hk = new Set((st.hidden || []).map(ckUid));
      saveRules(b, new Map([...per].map(([d, { keys, outside }]) => [d, (rs) => {
        let out = applyGroupMode(rs, groupPlan(keys, outside), "alert");
        for (const k of keys) if (hk.has(ckUid({ key: k, dev: d === id ? "" : d })) && ruleMode(out, k) === "off") out = setExactRule(out, k, "alert"); // exact "off" rules of single checks
        return out;
      }])));
    });
    // list or cards
    qsa("[data-ckview]", body).forEach((b) => b.onclick = () => {
      if (b.getAttribute("aria-pressed") === "true") return;
      lsSet(VIEW_KEY, b.dataset.ckview);
      wantFocus = b.dataset.fk;
      drawOverview();
    });
    // service list: filter, checkboxes and the actions for the checked checks
    const sel = svcSel.get(dv.id);
    if (sel && qs(".sv-sec", body)) {
      const f = svcFilter.get(dv.id) || { q: "", bad: false };
      svcFilter.set(dv.id, f);
      const refilter = () => { applySvFilter(body, f); syncSel(body, sel); };
      const q = qs("[data-svq]", body);
      if (q) q.oninput = () => { f.q = q.value; refilter(); };
      qsa("[data-svb]", body).forEach((b) => b.onclick = () => {
        f.bad = !!b.dataset.svb;
        qsa("[data-svb]", body).forEach((x) => x.setAttribute("aria-pressed", x === b));
        refilter();
      });
      qsa("input[data-sel]", body).forEach((cb) => cb.onchange = () => { if (cb.checked) sel.add(cb.dataset.sel); else sel.delete(cb.dataset.sel); syncSel(body, sel); });
      const setRows = (rows, on) => rows.filter((tr) => !tr.hidden).forEach((tr) => { const b = qs("input[data-sel]", tr); if (b) { if (on) sel.add(b.dataset.sel); else sel.delete(b.dataset.sel); } });
      qsa("input[data-selg]", body).forEach((cb) => cb.onchange = () => { setRows(groupRowsOf(cb.closest("tr")), cb.checked); syncSel(body, sel); });
      qsa("input[data-sela]", body).forEach((cb) => cb.onchange = () => { setRows(qsa("tr.sv-row", cb.closest("table")), cb.checked); syncSel(body, sel); });
      const ackB = qs("[data-bulk-ack]", body);
      if (ackB) ackB.onclick = () => {
        const ids = qsa("tr.sv-row[data-ack-id]", body).filter((tr) => { const b = qs("input[data-sel]", tr); return b && sel.has(b.dataset.sel); }).map((tr) => tr.dataset.ackId);
        if (!ids.length) return;
        ackDialog(ids, "", async () => {
          wantFocus = "svq";
          sel.clear(); state.ovAt = 0;
          await reload();
          loadOverview().catch(() => {});
        });
      };
      const clear = qs("[data-bulk-clear]", body);
      if (clear) clear.onclick = () => { sel.clear(); syncSel(body, sel); const n = qs("[data-svq]", body); if (n) n.focus(); };
      // a mode for the checked checks: pattern rules where they cover a whole family ("snmp:if:*"),
      // exact rules for the rest, so every checked check gets the mode
      // (per device: the checked checks of an attached device get rules on that device)
      qsa("[data-bulk]", body).forEach((b) => b.onclick = () => {
        const mode = b.dataset.bulk, uids = [...sel];
        if (!uids.length) return;
        const all = byDevice([...byKey.keys()].filter((u) => parseUid(u, id).key !== REACH_KEY));
        const fns = new Map(), fresh = [];
        for (const [d, keys] of byDevice(uids)) {
          const outside = (all.get(d) || []).filter((k) => !keys.includes(k));
          const nw = keys.filter((k) => isNew(byKey.get(ckUid({ key: k, dev: d === id ? "" : d })) || {}));
          if (nw.length) fresh.push([d, nw]);
          fns.set(d, (rs) => {
            let out = applyGroupMode(rs, groupPlan(keys, outside), mode);
            for (const k of keys) if (ruleMode(out, k) !== mode) out = setExactRule(out, k, mode);
            return out;
          });
        }
        saveRules(b, fns, async () => { for (const [d, keys] of fresh) await acceptKeys(keys, d); sel.clear(); wantFocus = "svq"; }, `${uids.length} ${uids.length === 1 ? "Dienst" : "Dienste"}: ${RULE_MODE_SHORT[mode]}.`);
      });
      // discovery: accept all new checks, remove vanished ones (per device)
      const discoveryRun = (btn, field, uids, okText) => run(btn, async () => {
        for (const [d, keys] of byDevice(uids)) await POST(`/api/devices/${enc(d)}/discovery`, { [field]: keys });
        wantFocus = "svq"; await reload();
      }, okText);
      qsa("[data-accept-all]", body).forEach((b) => b.onclick = () => {
        const uids = (st.checks || []).filter(isNew).map(ckUid);
        discoveryRun(b, "accept", uids, `${uids.length} ${uids.length === 1 ? "Dienst wird" : "Dienste werden"} jetzt überwacht.`);
      });
      qsa("[data-remove]", body).forEach((b) => b.onclick = () => discoveryRun(b, "remove", [b.dataset.remove], "Aus der Inventur entfernt."));
      // a vanished disk is a removable medium: it stays, as "nicht angesteckt", without alarm
      qsa("[data-removable]", body).forEach((b) => b.onclick = () => run(b, async () => {
        const { dev, key } = parseUid(b.dataset.removable, id);
        wantFocus = "svq";
        await saveDevice((cur) => { cur.removable = setRemovable(cur.removable || [], key, "ok", false); }, dev);
        await reload();
      }, "Als Wechseldatenträger markiert – fehlt er, gibt es keinen Alarm."));
      qsa("[data-remove-all]", body).forEach((b) => b.onclick = () => {
        const uids = (st.vanished || []).map(ckUid);
        discoveryRun(b, "remove", uids, `${uids.length} ${uids.length === 1 ? "Dienst" : "Dienste"} aus der Inventur entfernt.`);
      });
    }
    // switch ports: filter and "Alarm bei Link-Ausfall"
    qsa("[data-pf]", body).forEach((b) => b.onclick = () => {
      const f = b.dataset.pf, sec = b.closest(".ck-group");
      portFilters.set(dv.id, f);
      qsa("[data-pf]", sec).forEach((x) => x.setAttribute("aria-pressed", x === b));
      let n = 0;
      qsa("tr[data-pst]", sec).forEach((tr) => { tr.hidden = !portShown(tr.dataset.pst, f); if (!tr.hidden) n++; });
      const none = qs("tr.pt-none", sec);
      if (none) none.hidden = n > 0;
    });
    bindRowLinks(body);
    qsa("[data-port-alarm]", body).forEach((cb) => cb.onchange = async () => {
      const name = cb.dataset.portAlarm, descr = cb.dataset.descr, dev = cb.dataset.dev, on = cb.checked;
      const same = (x) => lc(x) === lc(name) || (descr && lc(x) === lc(descr));
      const edit = (list) => { const out = (list || []).filter((x) => !same(x)); if (on) out.push(name); return out; };
      cb.disabled = true;
      try {
        let next = null;
        const r = await saveDevice((cur) => { cur.snmp = { ...(cur.snmp || {}) }; cur.snmp.interfaces = next = edit(cur.snmp.interfaces); }, dev);
        const own = devOf(dev);
        if (own) own.snmp = { ...(own.snmp || {}), interfaces: r && r.snmp && Array.isArray(r.snmp.interfaces) ? r.snmp.interfaces : next };
        const sec = cb.closest(".ck-group"), cnt = sec && qs("[data-port-count]", sec);
        if (cnt) cnt.textContent = portCount((fullView().checks || []).filter((c) => c.key.startsWith("snmp:if:") && (c.group || "Weitere") === (sec.dataset.group || "")), data.device);
        toast(`Link-Alarm für ${name} ${on ? "eingeschaltet" : "ausgeschaltet"} – gilt ab der nächsten Abfrage.`);
      } catch (e) { if (cb.isConnected) cb.checked = !on; toastErr(e); }
      finally { if (cb.isConnected) { cb.disabled = false; cb.focus(); } }
    });
  };
  const tabs = qsa("[data-tab]", el);
  const select = (b, focus) => {
    tab = b.dataset.tab;
    tabs.forEach((x) => { x.setAttribute("aria-selected", x === b); x.tabIndex = x === b ? 0 : -1; });
    if (focus) b.focus();
    history.replaceState({}, "", location.pathname + (tab === "overview" ? "" : tab === "settings" && setDev !== id ? "#settings=" + enc(setDev) : "#" + tab));
    drawTab();
  };
  tabs.forEach((b, i) => {
    b.onclick = () => select(b);
    b.onkeydown = (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); select(tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length], true); }
    };
  });
  drawHead();
  await drawTab();
  const show = (r) => {
    if (moved(r)) return;
    data = r; drawHead();
    // no redraw while a mode menu is open or a change is being saved
    if (tab === "overview" && !modeMenuOpen && !busy) drawTab();
  };
  if (token === pageToken) onPolled = (d, r) => { if (d === id) show(r); else if (devOf(d)) reload(); };
  every(30000, token, async () => {
    const r = await GET(`/api/devices/${enc(id)}`);
    if (token === pageToken) show(r);
  });
};

function localInput(ts) {
  const d = new Date(ts * 1000), p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ackWhen says how long an acknowledgement holds; ackSummary is the plain text of an
// acknowledged alert (titles); ackNoteHTML its note as a line.
const ackWhen = (a) => (a.ack_until ? `bis ${fmtTime(a.ack_until, true)}` : "bis es schlimmer wird");
const ackSummary = (a) => `Quittiert von ${a.acked_by} am ${fmtTime(a.acked_at, true)}, ${ackWhen(a)}${a.ack_note ? ` – Notiz: ${a.ack_note}` : ""}`;
const ackNoteHTML = (a) => (a && a.ack_note ? `<div class="ack-note">${icon("pencil", "sm")}<span>${esc(a.ack_note)}</span></div>` : "");

// ackDialog acknowledges alerts: until they get worse or for a period, with an optional note.
// Getting worse (warning → critical) opens an alert again in any case.
function ackDialog(ids, label, done) {
  const many = ids.length > 1;
  formDialog({
    title: many ? `${ids.length} Alarme quittieren` : label ? `Quittieren: ${label}` : "Alarm quittieren", ic: "check", button: "Quittieren", cls: "",
    text: "Quittierte Alarme zählen als in Ordnung und erinnern nicht mehr. Wird es schlimmer (Warnung → Kritisch), ist der Alarm sofort wieder offen; nach Ablauf der Zeit ebenfalls, mit einer Benachrichtigung.",
    fields: [
      { name: "dur", type: "radio", label: "Wie lange?", value: "worse", options: [["worse", "Bis es schlimmer wird", "ohne Ablauf"], ["86400", "1 Tag"], ["604800", "1 Woche"], ["2592000", "30 Tage"], ["until", "Bis …"]] },
      { name: "until", label: "Bis", type: "datetime-local", value: localInput(nowSec() + 3 * 86400), wide: true },
      { name: "note", label: "Notiz", type: "textarea", rows: 2, placeholder: "z. B. Ersatzplatte ist bestellt, kommt Donnerstag", wide: true, hint: "Steht beim Alarm und im Ereignisprotokoll (höchstens 500 Zeichen)." },
    ],
    onMount: (dl) => {
      const show = () => { qs('[data-field="until"]', dl).hidden = formValues(qs("form", dl)).dur !== "until"; };
      qsa('[name="dur"]', dl).forEach((x) => x.onchange = show);
      show();
      qs('[name="dur"]:checked', dl).focus();
    },
    submit: async (v) => {
      let until = 0;
      if (v.dur === "until") {
        until = Math.floor(new Date(v.until).getTime() / 1000);
        if (!until || until <= nowSec()) throw Object.assign(new Error("Bitte einen Zeitpunkt in der Zukunft wählen."), { fields: { until: "Liegt in der Vergangenheit." } });
      } else if (v.dur !== "worse") until = nowSec() + Number(v.dur);
      const note = (v.note || "").trim();
      if (note.length > 500) throw Object.assign(new Error("Die Notiz ist zu lang."), { fields: { note: "Höchstens 500 Zeichen." } });
      for (const id of ids) await POST(`/api/alerts/${enc(id)}/ack`, { until, note });
      const what = many ? `${ids.length} Alarme quittiert` : "Alarm quittiert";
      toast(until ? `${what} bis ${fmtTime(until, true)}.` : `${what} – bis es schlimmer wird.`);
      await done();
    },
  });
}

function maintenanceDialog(dv, done) {
  const active = dv.maintenance && dv.maintenance.until > nowSec();
  const d = formDialog({
    title: `Wartung: ${dv.name}`, ic: "wrench", button: active ? "Wartung ändern" : "Wartung starten", cls: "",
    text: "Während der Wartung gibt es für dieses Gerät keine Alarme und Benachrichtigungen. Die Werte werden weiter aufgezeichnet." + (active ? ` Läuft zurzeit bis <b>${esc(fmtTime(dv.maintenance.until, true))}</b>.` : ""),
    fields: [
      { name: "dur", type: "radio", label: "Dauer", value: "3600", options: [["3600", "1 Stunde"], ["14400", "4 Stunden"], ["86400", "1 Tag"], ["until", "Bis …"]] },
      { name: "until", label: "Bis", type: "datetime-local", value: localInput(active ? dv.maintenance.until : nowSec() + 2 * 3600), wide: true },
      { name: "note", label: "Notiz", value: active ? dv.maintenance.note : "", placeholder: "z. B. Update auf Proxmox VE 9", wide: true },
    ],
    extraButtons: active ? `<button class="btn gray" type="button" data-end>${icon("stop")} Wartung beenden</button>` : "",
    onMount: (dl) => {
      const show = () => { qs('[data-field="until"]', dl).hidden = formValues(qs("form", dl)).dur !== "until"; };
      qsa('[name="dur"]', dl).forEach((x) => x.onchange = show);
      show();
      qs('[name="dur"]:checked', dl).focus();
    },
    submit: async (v) => {
      let until;
      if (v.dur === "until") {
        until = Math.floor(new Date(v.until).getTime() / 1000);
        if (!until || until <= nowSec()) throw Object.assign(new Error("Bitte einen Zeitpunkt in der Zukunft wählen."), { fields: { until: "Liegt in der Vergangenheit." } });
      } else until = nowSec() + Number(v.dur || 3600);
      await POST(`/api/devices/${enc(dv.id)}/maintenance`, { until, note: (v.note || "").trim() });
      toast(`Wartung bis ${fmtTime(until, true)}.`);
      await done();
    },
  });
  const end = qs("[data-end]", d);
  if (end) end.onclick = () => run(end, async () => { await POST(`/api/devices/${enc(dv.id)}/maintenance`, { until: 0, note: "" }); d.close(); await done(); }, "Wartung beendet.");
}

// attachDialog adds an agent to a device: install a new one for it (one-liners with --device/--node)
// or attach an agent that is already registered and belongs to no device (POST /api/devices/{id}/attach).
function attachDialog(dv, st, done) {
  const nodes = (st.checks || []).filter((c) => c.key.startsWith("pve:node:")).map((c) => c.key.slice("pve:node:".length)).sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  const withNode = dv.type === "proxmox" && nodes.length > 0;
  let free = null, cmdSeq = 0, devs = null;
  const d = formDialog({
    title: `An ${dv.name} anhängen`, ic: "link", button: "Zuordnen", cls: "wide",
    text: "Ein Agent oder ein anderes Gerät ergänzt die Daten dieses Geräts – z. B. ein Agent die Werte aus dem Betriebssystem oder die SNMP-Abfrage einer UniFi-Konsole deren API-Daten. Es behält eigene Checks, Schwellwerte und Alarme, steht in den Listen aber nur noch hier.",
    fields: [
      { name: "mode", type: "radio", value: "new", options: [["new", "Agent neu installieren", "Befehl auf dem Server ausführen – der Agent meldet sich direkt für dieses Gerät an."], ["existing", "Vorhandenen Agent zuordnen", "Ein schon angemeldeter Agent, der noch zu keinem Gerät gehört."],
        ["device", "Anderes Gerät anhängen", "Ein Gerät, das dasselbe auf anderem Weg überwacht – z. B. per SNMP."]] },
      ...(withNode ? [{ name: "node", label: "Knoten", type: "select", value: "", options: [["", "Automatisch"], ...nodes.map((n) => [n, n])], hint: "Auf welchem Proxmox-Knoten läuft der Agent? Automatisch: der Knoten mit dem Hostnamen des Servers." }] : []),
      { name: "agent_id", label: "Agent", type: "select", options: [["", "Lade …"]], wide: true },
      { name: "device_id", label: "Gerät", type: "select", options: [["", "Lade …"]], wide: true, hint: "Nur Geräte, an denen selbst nichts hängt." },
    ],
    extra: `<div class="att-cmds" data-att-cmds aria-live="polite"></div>`,
    onMount: (dl) => {
      const form = qs("form", dl), sb = qs('button[type="submit"]', dl), cmds = qs("[data-att-cmds]", dl);
      const nodeSel = qs('[name="node"]', dl), agSel = qs('[name="agent_id"]', dl);
      const mode = () => formValues(form).mode || "new";
      const loadDevs = async () => {
        if (devs !== null) return;
        devs = [];
        try {
          const r = await GET("/api/devices");
          devs = (r.devices || []).filter((x) => x.id !== dv.id && x.type !== "agent" && x.type !== "m365" && x.type !== "veeam" && x.type !== "pbs" && !int(x.attached)).sort(byName); // backup servers are not attached
        } catch (e) { /* the list stays empty */ }
        const sel = qs('[name="device_id"]', dl);
        sel.innerHTML = devs.length ? [`<option value="">Bitte wählen …</option>`, ...devs.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} · ${esc(TYPE_LABELS[x.type] || x.type)}${x.host ? ` (${esc(x.host)})` : ""}</option>`)].join("")
          : `<option value="">Kein passendes Gerät</option>`;
        show();
      };
      const show = () => {
        const m = mode(), ex = m === "existing", dvm = m === "device";
        qs('[data-field="agent_id"]', dl).hidden = !ex;
        qs('[data-field="device_id"]', dl).hidden = !dvm;
        if (nodeSel) qs('[data-field="node"]', dl).hidden = dvm;
        cmds.hidden = ex || dvm;
        sb.textContent = ex || dvm ? "Zuordnen" : "Fertig";
        sb.disabled = (ex && free !== null && !free.length) || (dvm && devs !== null && !devs.length);
        if (dvm) loadDevs();
        if (nodeSel) {
          const opt0 = qs('option[value=""]', nodeSel);
          if (opt0) opt0.textContent = ex ? "Kein bestimmter Knoten" : "Automatisch";
          const nh = qs('[data-field="node"] .hint', dl);
          if (nh) nh.textContent = ex ? "Auf welchem Proxmox-Knoten läuft der Agent? Wird beim Auswählen des Agents nach seinem Hostnamen vorgeschlagen." : "Auf welchem Proxmox-Knoten läuft der Agent? Automatisch: der Knoten mit dem Hostnamen des Servers.";
        }
      };
      const drawAgents = () => {
        if (!free) return;
        agSel.innerHTML = free.length ? [`<option value="">Bitte wählen …</option>`, ...free.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}${a.host && a.host !== a.name ? ` (${esc(a.host)})` : ""}${a.platform ? ` · ${esc(a.platform)}` : ""}</option>`)].join("")
          : `<option value="">Kein freier Agent</option>`;
        const f = qs('[data-field="agent_id"]', dl);
        let h = qs(".hint", f);
        if (!h) { h = document.createElement("span"); h.className = "hint"; f.insertBefore(h, qs(".err", f)); }
        h.textContent = free.length ? "Nur Agents, die noch zu keinem Gerät gehören." : "Alle angemeldeten Agents gehören schon zu einem Gerät. Installiere einen neuen oder löse einen Agent in den Einstellungen seines Geräts.";
        show();
      };
      // the one-liners depend on the node: GET /api/agents?device=<id>&node=<node>
      const loadCmds = async () => {
        const my = ++cmdSeq, node = nodeSel ? nodeSel.value : "";
        cmds.innerHTML = `<div class="flex muted small"><span class="spinner"></span> Lade die Befehle …</div>`;
        try {
          const r = await GET(`/api/agents?device=${enc(dv.id)}${node ? `&node=${enc(node)}` : ""}`);
          if (my !== cmdSeq || !dl.open) return;
          if (free === null) { free = (r.agents || []).filter((a) => !a.parent_id && a.id !== dv.id).sort(byName); drawAgents(); }
          cmds.innerHTML = `<div class="section-title">Linux <span class="pill">bash</span></div>${r.linux_cmd ? codeBlock(r.linux_cmd) : callout("yellow", "Nicht verfügbar", "Es fehlt die Agent-Datei für Linux.")}
            <div class="section-title">Windows <span class="pill">PowerShell</span></div>${r.windows_cmd ? codeBlock(r.windows_cmd) : callout("yellow", "Nicht verfügbar", "Es fehlt die Agent-Datei für Windows.")}
            <p class="hint">Als root bzw. in einer PowerShell „Als Administrator“ auf dem Server ausführen${node ? ` (Knoten <b>${esc(node)}</b>)` : ""}. Nach etwa einer Minute erscheint der Agent auf dieser Seite.</p>`;
          bindCopy(cmds);
        } catch (e) {
          if (my !== cmdSeq) return;
          cmds.innerHTML = callout("red", "Befehle konnten nicht geladen werden", esc(e.message));
          if (free === null) { free = []; drawAgents(); }
        }
      };
      qsa('[name="mode"]', dl).forEach((x) => x.onchange = () => { show(); if (mode() === "existing") agSel.focus(); });
      if (nodeSel) nodeSel.onchange = () => loadCmds();
      // preselect the node whose name equals the agent's short hostname
      agSel.onchange = () => {
        const a = (free || []).find((x) => x.id === agSel.value);
        if (!a || !nodeSel || nodeSel.value) return;
        const n = nodes.find((x) => lc(x) === shortHost(a.host) || lc(x) === shortHost(a.name));
        if (n) nodeSel.value = n;
      };
      show();
      loadCmds();
      qs('[name="mode"]:checked', dl).focus();
    },
    submit: async (v) => {
      if (v.mode === "device") {
        if (!v.device_id) throw Object.assign(new Error("Bitte ein Gerät auswählen."), { fields: { device_id: "Bitte ein Gerät auswählen." } });
        const x = (devs || []).find((y) => y.id === v.device_id);
        try { await POST(`/api/devices/${enc(dv.id)}/attach`, { agent_id: v.device_id, node: "" }); }
        catch (e) { if (e.fields && e.fields.agent_id) e.fields.device_id = e.fields.agent_id; throw e; }
        seriesCache.clear(); state.ovAt = 0;
        toast(`${x ? x.name : "Das Gerät"} gehört jetzt zu ${dv.name}.`);
        await done();
        return;
      }
      if (v.mode !== "existing") return; // "Fertig": the agent attaches itself when it registers
      if (!v.agent_id) throw Object.assign(new Error("Bitte einen Agent auswählen."), { fields: { agent_id: "Bitte einen Agent auswählen." } });
      const a = (free || []).find((x) => x.id === v.agent_id);
      await POST(`/api/devices/${enc(dv.id)}/attach`, { agent_id: v.agent_id, node: v.node || "" });
      seriesCache.clear();
      toast(`${a ? a.name : "Agent"} gehört jetzt zu ${dv.name}.`);
      await done();
    },
  });
  return d;
}

// ---------- check rules (alert / quiet / off), see model.Device.CheckMode ----------
const REACH_KEY = "reach";
const RULE_MODES = [
  ["alert", "Überwachen", "bell", "Zustand zählt, Alarm bei Problemen"],
  ["quiet", "Nur anzeigen – kein Alarm", "eye", "Werte werden aufgezeichnet, nie Warnung oder Alarm"],
  ["off", "Ausblenden", "eye-off", "Wird verworfen, keine Werte gespeichert"],
];
const RULE_MODE_SHORT = { alert: "Überwachen", quiet: "Nur anzeigen", off: "Ausblenden" };
const normMode = (m) => (m === "quiet" || m === "off" ? m : "alert");
const utf8Len = (s) => new TextEncoder().encode(String(s)).length; // Go's len() of a string
// globMatch mirrors model.GlobMatch: * matches any sequence (also ":" and "/").
function globMatch(pattern, s) {
  const parts = String(pattern).split("*");
  s = String(s);
  if (parts.length === 1) return pattern === s;
  if (!s.startsWith(parts[0])) return false;
  s = s.slice(parts[0].length);
  for (const p of parts.slice(1, -1)) {
    const i = s.indexOf(p);
    if (i < 0) return false;
    s = s.slice(i + p.length);
  }
  return s.endsWith(parts[parts.length - 1]);
}
// ruleFor returns the rule that decides a check key (exact > longest pattern, last on a tie) or null.
function ruleFor(rules, key) {
  if (key === REACH_KEY) return null;
  let win = null, best = -1;
  for (const r of rules || []) {
    const m = String(r.match || "");
    if (m === key) return r;
    if (m.includes("*") && utf8Len(m) >= best && globMatch(m, key)) { win = r; best = utf8Len(m); }
  }
  return win;
}
const ruleMode = (rules, key) => { const r = ruleFor(rules, key); return r ? normMode(r.mode) : "alert"; };
// setExactRule sets the mode of one check: the exact rule is dropped when the patterns give that mode anyway.
function setExactRule(rules, key, mode) {
  const rest = (rules || []).filter((r) => r.match !== key);
  return ruleMode(rest, key) === mode ? rest : [...rest, { match: key, mode }];
}
// ---------- removable media (USB disks), see model.Device.AbsentMode ----------
// absentMode: what it means when the medium of a check is not attached – "ok" (normal, no alarm),
// "warn", or "" (no removable medium: a missing check vanishes). detected: the device reports it
// as removable (a USB disk of an agent, a removable PBS datastore).
const absentMode = (list, key, detected) => { const r = ruleFor(list, key); return r ? (r.absent === "warn" ? "warn" : "ok") : detected ? "ok" : ""; };
// setRemovable sets it for one check; the exact entry is dropped when patterns or the detection give it anyway.
function setRemovable(list, key, mode, detected) {
  const rest = (list || []).filter((r) => r.match !== key);
  return !mode || absentMode(rest, key, detected) === mode ? rest : [...rest, { match: key, absent: mode }];
}
// ---------- updates to install: information or warning ----------
// Two thresholds make it: updates.pending and, where security updates are told apart, updates.security.
// Each warns from 1 or is switched off (disabled) for a mere information.
const UPD_PENDING = "updates.pending", UPD_SECURITY = "updates.security";
// pendingMode: "info", "warn" or "own" for any other threshold (e.g. warn from 5).
const pendingMode = (t) => !t || t.disabled ? "info" : t.warn === 1 && !isNum(t.crit) && !t.below && !(t.count > 1) ? "warn" : "own";
// updMode: "info" for all updates, "sec" when only security updates warn, "warn" for every update, or "own".
const updMode = (pending, security) => { const m = pendingMode(pending); return m === "info" && security && !security.disabled ? "sec" : m; };
const PENDING_WORD = { info: "Info", sec: "Info, Sicherheit warnt", warn: "Warnung", own: "Eigener Schwellwert" };
// setPending sets it for one metric in a list of thresholds; "" drops it (the next list decides).
function setPending(list, metric, mode) {
  const rest = (list || []).filter((t) => t.metric !== metric);
  return !mode ? rest : [...rest, mode === "warn" ? { metric, warn: 1 } : { metric, disabled: true }];
}
// setUpdMode sets both for one instance (":node" or ""). secBelow: the next lists warn about security updates
// already; hasSec: the check tells them apart. An own threshold for them (e.g. warn from 5) stays while they warn.
function setUpdMode(list, inst, mode, secBelow, hasSec) {
  const sec = UPD_SECURITY + inst, l = setPending(list, UPD_PENDING + inst, mode === "sec" ? "info" : mode);
  if (!hasSec) return l;
  if (mode === "info") return setPending(l, sec, "info");
  if (mode && l.some((t) => t.metric === sec && !t.disabled)) return l;
  return setPending(l, sec, mode === "sec" && !secBelow ? "warn" : "");
}
const pendingModes = (def, hasSec) => [
  ["", `Wie eingestellt (${PENDING_WORD[def]})`, "sparkles", "Wie bei „Updates“ für alle Geräte oder im Profil festgelegt"],
  ["info", "Nur Info", "info", hasSec ? "Kein Alarm, auch nicht bei Sicherheitsupdates" : "Offene Updates werden angezeigt, lösen aber keinen Alarm aus"],
  ...(hasSec ? [["sec", "Sicherheitsupdates als Warnung", "shield", "Alle anderen offenen Updates sind nur eine Info"]] : []),
  ["warn", "Warnung", "warn", "Schon ein offenes Update löst einen Alarm aus"],
];
const ABSENT_MODES = [
  ["", "Fest eingebaut", "disk", "Fehlt der Datenträger, meldet die Dienste-Inventur ihn als verschwunden"],
  ["ok", "Wechseldatenträger", "usb", "Nicht angesteckt ist normal: kein Alarm"],
  ["warn", "Wechseldatenträger – Fehlen melden", "bell", "Nicht angesteckt: Warnung, bis er wieder da ist"],
];
const ABSENT_SHORT = { "": "Fest eingebaut", ok: "Wechseldatenträger", warn: "Wechseldatenträger · Fehlen melden" };
// removableCheck: checks that can be a removable medium – disks of agents and what a device reports as removable.
const removableCheck = (dv, key, c) => !!(c && c.removable) || (dv.type === "agent" && key.startsWith("disk:"));
// guestLabel names the kind of a guest check (model.GuestCheck) in reports.
const guestLabel = (key) => key.startsWith("pve:ct:") ? "Container (LXC)" : key.startsWith("docker:ct:") ? "Container" : key.startsWith("unifi:dev:") ? "UniFi-Gerät" : "VM";
// ---------- business impact, see model.Device.Critical ----------
// impactMode: "high" or "low" from a rule (exact or pattern), "" = the default by the kind of check.
const impactMode = (list, key) => { const r = ruleFor(list, key); return r ? (r.impact === "low" ? "low" : "high") : ""; };
// setImpact sets it for one check; "" drops the exact entry (patterns or the default decide).
function setImpact(list, key, mode) {
  const rest = (list || []).filter((r) => r.match !== key);
  return !mode ? rest : [...rest, { match: key, impact: mode }];
}
const IMPACT_SUB = {
  high: "Fällt er aus, kann man nicht normal arbeiten: zählt im Bericht als Beeinträchtigung (eine VM: als Ausfall) und senkt die Verfügbarkeit",
  low: "Beeinflusst den Arbeitsalltag nicht, z. B. eine Test-VM oder ein Testdienst: im Bericht nur ein Hinweis",
};
const impactModes = (def) => [
  ["", `Vorgabe (${def ? "betriebskritisch" : "nicht betriebskritisch"})`, "sparkles", "Nach Art des Checks: Erreichbarkeit, Dienste, Datenbankserver, VMs, Container, Verbindungen, Internet und VPN sind betriebskritisch"],
  ["high", "Betriebskritisch", "warn", IMPACT_SUB.high],
  ["low", "Testsystem / nicht betriebskritisch", "info", IMPACT_SUB.low],
];

// groupPlan derives rules for all checks of a group: one pattern per key family ("snmp:if:*"),
// as short as possible without matching keys outside the group; keys without a family get exact rules.
function groupPlan(keys, outside) {
  const patterns = [], exact = [];
  const rec = (list, k) => {
    const parts = new Map();
    for (const key of list) {
      const seg = key.split(":");
      if (seg.length <= k) { exact.push(key); continue; }
      const pre = seg.slice(0, k).join(":") + ":";
      if (!parts.has(pre)) parts.set(pre, []);
      parts.get(pre).push(key);
    }
    for (const [pre, part] of parts) {
      const p = pre + "*";
      if (!outside.some((o) => globMatch(p, o))) patterns.push(p);
      else rec(part, k + 1);
    }
  };
  rec([...new Set(keys)].filter((k) => k !== REACH_KEY), 1);
  return { keys: [...new Set(keys)].filter((k) => k !== REACH_KEY), patterns, exact };
}
// applyGroupMode sets the mode of a group: pattern rules (exact rules of single checks keep winning).
function applyGroupMode(rules, plan, mode) {
  let out = [...(rules || [])];
  for (const p of plan.patterns) {
    out = out.filter((r) => r.match !== p);
    const covered = plan.keys.filter((k) => globMatch(p, k) && !out.some((r) => r.match === k));
    if (!covered.every((k) => ruleMode(out, k) === mode)) out.push({ match: p, mode });
  }
  for (const k of plan.exact) out = setExactRule(out, k, mode);
  return out;
}
// projectStatus applies the device's current rules to a status computed with older ones (the
// server applies new rules with the next poll or report), so a change shows at once.
// separateCheck: updates, system log rules and backups have their own pages (model.SeparateCheck).
const backupCheck = (k) => k === "pve:backup" || String(k).startsWith("pve:bak:") || String(k).startsWith("veeam:") || String(k).startsWith("pbs:");
const updateCheck = (k) => k === "updates" || String(k).startsWith("pve:updates:");
const separateCheck = (k) => updateCheck(k) || k === "eventlog" || String(k).startsWith("ev:") || backupCheck(k);
// ownCheck: whether a check belongs to a device of type typ (shown on its page, counted, colouring
// it) – separate checks do not, except updates and the backups of a backup server, which are all it
// has (model.OwnCheck).
const ownCheck = (typ, k) => !separateCheck(k) || updateCheck(k) || (BAK_SERVER_TYPES.includes(typ) && backupCheck(k));
// deviceView drops the checks of other pages from a (projected) status for the device page.
const deviceView = (st, typ) => ({ ...st, checks: (st.checks || []).filter((c) => ownCheck(typ, c.key)), hidden: (st.hidden || []).filter((h) => ownCheck(typ, h.key)) });

function projectStatus(st, rules, typ) {
  if (!st) return {};
  const out = { ...st, checks: [], hidden: (st.hidden || []).map((h) => ({ ...h })) };
  const hk = new Set(out.hidden.map((h) => h.key));
  let changed = false;
  for (const c of st.checks || []) {
    if (isNew(c) && !ruleFor(rules, c.key)) { out.checks.push(c); continue; } // a rule decides a new check
    const m = ruleMode(rules, c.key);
    if (m === "off") {
      changed = true;
      if (!hk.has(c.key)) { out.hidden.push({ key: c.key, name: c.name, group: c.group }); hk.add(c.key); }
    } else if (m === "quiet" && c.mode !== "quiet") {
      changed = true;
      const v = c.muted || c.state, bad = v === "warn" || v === "crit";
      out.checks.push({ ...c, mode: "quiet", muted: bad ? v : "", state: bad ? "ok" : v, pending: 0 });
    } else if (m === "alert" && isQuiet(c)) {
      changed = true;
      out.checks.push({ ...c, mode: "", state: c.muted || c.state, muted: "" });
    } else out.checks.push(c);
  }
  for (const h of out.hidden) h.pending = ruleMode(rules, h.key) !== "off"; // shown again with the next poll
  if (changed) {
    const known = out.checks.filter((c) => c.state !== "unknown" && ownCheck(typ, c.key)).map((c) => (c.acked || c.state === "info" ? { ...c, state: "ok" } : c));
    out.state = known.length ? known.reduce((a, c) => (RANK[c.state] > RANK[a] ? c.state : a), "ok") : out.checks.length ? "unknown" : st.state;
  }
  return out;
}

// ---------- mode menu (popover with role=menu) ----------
let modeMenuOpen = null;
function closeModeMenu(focus = true) {
  const m = modeMenuOpen;
  if (!m) return;
  modeMenuOpen = null;
  m.el.remove();
  document.removeEventListener("pointerdown", m.outside, true);
  window.removeEventListener("scroll", m.place, true);
  window.removeEventListener("resize", m.close);
  m.btn.setAttribute("aria-expanded", "false");
  if (focus && m.btn.isConnected) m.btn.focus();
}
// modeMenu opens the Überwachen / Nur anzeigen / Ausblenden menu (or other options: [value, label,
// icon, description]) at btn; onPick(value) runs after it closed.
function modeMenu(btn, { title, current, hint = "", onPick, options = RULE_MODES }) {
  const again = modeMenuOpen && modeMenuOpen.btn === btn;
  closeModeMenu(false);
  if (again) return;
  const el = document.createElement("div");
  const hid = "mm-hint-" + rid();
  el.className = "mode-menu";
  el.setAttribute("role", "menu");
  el.setAttribute("aria-label", title);
  if (hint) el.setAttribute("aria-describedby", hid);
  el.innerHTML = `<div class="mm-title" aria-hidden="true">${esc(title)}</div>
    ${options.map(([m, l, ic, sub]) => `<button type="button" role="menuitemradio" tabindex="-1" aria-checked="${m === current}" data-m="${esc(m)}">${icon(ic)}<span class="mm-l"><b>${esc(l)}</b><small>${esc(sub)}</small></span>${m === current ? icon("check", "mm-on") : ""}</button>`).join("")}
    ${hint ? `<div class="mm-hint" id="${hid}">${hint}</div>` : ""}`;
  document.body.appendChild(el);
  const items = qsa('[role="menuitemradio"]', el);
  const place = () => {
    if (!btn.isConnected) { closeModeMenu(false); return; }
    const r = btn.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, vw = innerWidth, vh = innerHeight;
    const left = Math.max(8, Math.min(r.right - w, vw - w - 8));
    const top = r.bottom + 4 + h > vh - 8 && r.top - 4 - h >= 8 ? r.top - 4 - h : Math.min(r.bottom + 4, Math.max(8, vh - h - 8));
    el.style.left = left + "px"; el.style.top = top + "px";
  };
  const outside = (e) => { if (!el.contains(e.target) && !btn.contains(e.target)) closeModeMenu(false); };
  modeMenuOpen = { el, btn, place, outside, close: () => closeModeMenu(false) };
  btn.setAttribute("aria-expanded", "true");
  place();
  document.addEventListener("pointerdown", outside, true);
  window.addEventListener("scroll", place, true);
  window.addEventListener("resize", modeMenuOpen.close);
  el.addEventListener("keydown", (e) => {
    const i = items.indexOf(document.activeElement);
    const to = (n) => { e.preventDefault(); items[(n + items.length) % items.length].focus(); };
    if (e.key === "ArrowDown") to(i + 1);
    else if (e.key === "ArrowUp") to(i < 0 ? items.length - 1 : i - 1);
    else if (e.key === "Home") to(0);
    else if (e.key === "End") to(items.length - 1);
    else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); closeModeMenu(true); }
  });
  items.forEach((b) => b.onclick = () => { const m = b.dataset.m; closeModeMenu(true); if (m !== current) onPick(m); });
  (items.find((b) => b.dataset.m === current) || items[0]).focus();
}

// ---------- own dropdown menus ----------
// No field opens the menu of the browser: enhanceFields gives every <select> a button in the field
// style with a listbox (searchSelect) and every input with a <datalist> an own list of suggestions
// (suggestInput). It runs on its own for everything that gets into the page (watchFields).
let ssOpen = null;
function closeSearchSelect(focus = true) {
  const s = ssOpen;
  if (!s) return;
  ssOpen = null;
  s.el.remove();
  s.sizes.disconnect();
  document.removeEventListener("pointerdown", s.outside, true);
  window.removeEventListener("scroll", s.place, true);
  window.removeEventListener("resize", s.place);
  s.btn.setAttribute("aria-expanded", "false");
  if (focus && s.btn.isConnected) s.btn.focus();
}
// openPop shows el as the only open popover at the field btn, at least as wide as the field.
function openPop(btn, el, minWidth) {
  closeSearchSelect(false);
  closeModeMenu(false);
  (btn.closest("dialog[open]") || document.body).appendChild(el); // in a modal dialog, or it lies behind it
  const place = () => {
    if (!btn.isConnected) { closeSearchSelect(false); return; }
    const r = btn.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    el.style.minWidth = Math.min(Math.max(r.width, minWidth), vw - 16) + "px";
    el.style.maxWidth = Math.min(Math.max(r.width, 420), vw - 16) + "px";
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(8, Math.min(r.left, vw - w - 8)) + "px";
    el.style.top = (r.bottom + 4 + h > vh - 8 && r.top - 4 - h >= 8 ? r.top - 4 - h : Math.min(r.bottom + 4, Math.max(8, vh - h - 8))) + "px";
  };
  const outside = (e) => { if (!el.contains(e.target) && !btn.contains(e.target)) closeSearchSelect(false); };
  // what loads behind the menu moves the field: a dialog grows and is centred again
  const sizes = new ResizeObserver(place), box = btn.closest("dialog[open]");
  ssOpen = { el, btn, place, outside, sizes };
  btn.setAttribute("aria-expanded", "true");
  document.addEventListener("pointerdown", outside, true);
  window.addEventListener("scroll", place, true);
  place();
  for (const x of box ? [box, ...box.children] : [document.body]) if (x !== el) sizes.observe(x);
  window.addEventListener("resize", place); // also the keyboard of a phone: the menu must stay open
  return place;
}
// showOpt scrolls the list to the option; scrollIntoView would move the dialog behind it as well.
function showOpt(list, opt) {
  const l = list.getBoundingClientRect(), o = opt.getBoundingClientRect();
  if (o.top < l.top) list.scrollTop -= l.top - o.top;
  else if (o.bottom > l.bottom) list.scrollTop += o.bottom - l.bottom;
}
const optHTML = (o, i, lid, on, words) => `<div class="ss-opt" role="option" id="${lid}-${i}" aria-selected="${on}"${o.dis ? ' aria-disabled="true"' : ""} data-i="${i}">${o.ic ? icon(o.ic, "ss-ic") : ""}<span class="ss-v"><b>${markHit(o.l, words)}</b>${o.sub ? `<small>${markHit(o.sub, words)}</small>` : ""}</span>${on ? icon("check", "mm-on") : ""}</div>`;
const foldText = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
// markHit wraps the parts of text that match one of the words in <mark> (escaped).
function markHit(text, words) {
  const t = String(text || ""), f = foldText(t);
  if (!words.length || f.length !== t.length) return esc(t);
  const on = new Array(t.length).fill(false);
  for (const w of words) for (let i = f.indexOf(w); i >= 0; i = f.indexOf(w, i + 1)) for (let j = i; j < i + w.length; j++) on[j] = true;
  let out = "", i = 0;
  while (i < t.length) { let j = i; while (j < t.length && on[j] === on[i]) j++; out += on[i] ? `<mark>${esc(t.slice(i, j))}</mark>` : esc(t.slice(i, j)); i = j; }
  return out;
}
const SS_SEARCH_FROM = 9; // shorter lists need no search field
// searchSelect: the <select> stays (hidden) as the value, so forms read and set it as usual; a pick
// fires "input" and "change" like the browser. Option text is the label, data-sub a second line
// (e.g. the metric key), data-ic a drawing in front of it. Called again for the same field it only takes the new title and placeholder.
function searchSelect(sel, opts = {}) {
  if (sel._ss) { Object.assign(sel._ss.cfg, opts); return sel._ss.btn; }
  const cfg = { title: "", placeholder: "Suchen …", ...opts };
  const btn = document.createElement("button");
  const hadFocus = document.activeElement === sel;
  btn.type = "button";
  btn.className = "ss-btn";
  if (sel.id) btn.id = sel.id; // the label belongs to the button now
  sel.removeAttribute("id");
  sel.hidden = true;
  sel.tabIndex = -1;
  btn.setAttribute("role", "combobox");
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  if (sel.getAttribute("aria-label")) btn.setAttribute("aria-label", sel.getAttribute("aria-label"));
  const show = () => {
    const o = sel.selectedOptions[0];
    btn.innerHTML = o ? `${o.dataset.ic ? icon(o.dataset.ic, "ss-ic") : ""}<span class="ss-v"><b>${esc(o.textContent.trim())}</b>${o.dataset.sub ? `<small>${esc(o.dataset.sub)}</small>` : ""}</span>` : `<span class="ss-v ss-ph">Auswählen …</span>`;
    btn.disabled = sel.disabled;
    if (sel.getAttribute("aria-invalid") === "true") btn.setAttribute("aria-invalid", "true");
    else btn.removeAttribute("aria-invalid");
  };
  // code that sets the value, fills in other options or focuses the field reaches the button too
  const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  Object.defineProperty(sel, "value", { configurable: true, get() { return native.get.call(sel); }, set(v) { native.set.call(sel, v); show(); } });
  sel.focus = (o) => btn.focus(o);
  sel._ss = { cfg, btn };
  show();
  new MutationObserver(show).observe(sel, { attributes: true, attributeFilter: ["aria-invalid", "disabled"], childList: true, subtree: true, characterData: true });
  sel.after(btn);
  if (hadFocus) btn.focus();
  const open = (seed = "") => {
    if (ssOpen && ssOpen.btn === btn) { closeSearchSelect(true); return; }
    const all = [...sel.options].map((o) => ({ v: o.value, l: o.textContent, sub: o.dataset.sub || "", ic: o.dataset.ic || "", dis: o.disabled }));
    const search = all.length >= SS_SEARCH_FROM;
    const lab = btn.id ? qs(`label[for="${CSS.escape(btn.id)}"]`, btn.closest("form, dialog") || document) : null;
    const name = cfg.title || btn.getAttribute("aria-label") || (lab ? lab.textContent.replace(/\*$/, "").trim() : "") || "Auswahl";
    const lid = "ss-" + rid();
    const el = document.createElement("div");
    el.className = "ss-pop";
    el.innerHTML = `${cfg.title ? `<div class="mm-title" aria-hidden="true">${esc(cfg.title)}</div>` : ""}
      ${search ? `<input type="search" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="${lid}" aria-label="${esc(name)} suchen" placeholder="${esc(cfg.placeholder)}" autocomplete="off" spellcheck="false">` : ""}
      <div class="ss-list" role="listbox" id="${lid}" tabindex="-1" aria-label="${esc(name)}"></div>`;
    const inp = qs("input", el), list = qs(".ss-list", el);
    let hits = [], act = -1, typed = "", typedAt = 0;
    const mark = (i, scroll = true) => {
      act = i;
      qsa(".ss-opt", list).forEach((b, k) => b.classList.toggle("on", k === i));
      const cur = i >= 0 ? list.children[i] : null;
      for (const f of [inp, list]) if (f) { if (cur) f.setAttribute("aria-activedescendant", cur.id); else f.removeAttribute("aria-activedescendant"); }
      if (cur && scroll) showOpt(list, cur);
    };
    // step looks from i in direction by for the next option that can be picked
    const step = (i, by) => {
      const n = hits.length;
      for (let k = 0; k < n; k++, i += by) { const j = ((i % n) + n) % n; if (!hits[j].dis) return j; }
      return -1;
    };
    const render = () => {
      const words = foldText(inp ? inp.value : "").split(/\s+/).filter(Boolean);
      hits = all.filter((o) => { const f = foldText(o.l + " " + o.sub); return words.every((w) => f.includes(w)); });
      list.innerHTML = hits.length ? hits.map((o, i) => optHTML(o, i, lid, o.v === sel.value, words)).join("") : `<div class="ss-none">${all.length ? "Keine Treffer" : "Keine Einträge"}</div>`;
      const cur = hits.findIndex((o) => o.v === sel.value);
      mark(words.length || cur < 0 ? step(0, 1) : cur);
    };
    const pick = (i) => {
      const o = hits[i];
      if (!o || o.dis) return;
      closeSearchSelect(true);
      if (o.v === sel.value) return;
      sel.value = o.v;
      for (const t of ["input", "change"]) sel.dispatchEvent(new Event(t, { bubbles: true }));
    };
    const place = openPop(btn, el, search ? 280 : 0);
    if (inp) { inp.value = seed; inp.oninput = () => { render(); place(); }; }
    render();
    place();
    mark(act); // scroll to the current value now that the list has its size
    // letters jump to an option when there is no search field
    const jump = (ch) => {
      typed = Date.now() - typedAt < 700 ? typed + foldText(ch) : foldText(ch);
      typedAt = Date.now();
      const i = hits.findIndex((o) => !o.dis && foldText(o.l).trim().startsWith(typed));
      if (i >= 0) mark(i);
    };
    el.onkeydown = (e) => {
      const inList = e.target !== inp;
      if (e.key === "ArrowDown") { e.preventDefault(); mark(step(act + 1, 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); mark(step(act < 0 ? -1 : act - 1, -1)); }
      else if (e.key === "Home" && inList) { e.preventDefault(); mark(step(0, 1)); }
      else if (e.key === "End" && inList) { e.preventDefault(); mark(step(-1, -1)); }
      else if (e.key === "PageDown" && hits.length) { e.preventDefault(); mark(step(Math.min(hits.length - 1, act + 8), -1)); }
      else if (e.key === "PageUp" && hits.length) { e.preventDefault(); mark(step(Math.max(0, act - 8), 1)); }
      else if (e.key === "Enter" || (e.key === " " && inList)) { e.preventDefault(); pick(act); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSearchSelect(true); }
      else if (e.key === "Tab") closeSearchSelect(true); // back at the field, from there Tab goes on
      else if (inList && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (inp) { inp.value += e.key; inp.focus(); render(); place(); } else jump(e.key);
      }
    };
    list.onpointermove = (e) => { const b = e.target.closest(".ss-opt"); if (b && +b.dataset.i !== act && !hits[+b.dataset.i].dis) mark(+b.dataset.i, false); };
    list.onclick = (e) => { const b = e.target.closest(".ss-opt"); if (b) pick(+b.dataset.i); };
    // on a phone the keyboard opens only for those who tap the search field
    (inp && (seed || !matchMedia("(pointer: coarse)").matches) ? inp : list).focus({ preventScroll: true });
    if (!inp && seed) jump(seed);
  };
  btn.onclick = () => open();
  btn.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== " ") { e.preventDefault(); open(e.key); }
  };
  return btn;
}

// suggestInput: free text with suggestions from the <datalist> the input names; any other text stays allowed.
function suggestInput(inp) {
  const src = inp.getAttribute("list");
  inp.removeAttribute("list"); // or the browser shows its own menu
  inp.classList.add("sg-inp");
  inp.setAttribute("role", "combobox");
  inp.setAttribute("aria-autocomplete", "list");
  inp.setAttribute("aria-expanded", "false");
  let hits = [], act = -1, el = null;
  const isOpen = () => !!el && !!ssOpen && ssOpen.el === el;
  const close = () => { if (isOpen()) closeSearchSelect(false); el = null; act = -1; inp.removeAttribute("aria-activedescendant"); };
  const mark = (i, scroll = true) => {
    act = i;
    const opts = qsa(".ss-opt", el);
    opts.forEach((b, k) => b.classList.toggle("on", k === i));
    if (opts[i]) { inp.setAttribute("aria-activedescendant", opts[i].id); if (scroll) showOpt(opts[i].parentNode, opts[i]); }
    else inp.removeAttribute("aria-activedescendant");
  };
  const pick = (i) => {
    const o = hits[i];
    if (!o) return;
    close();
    inp.value = o.v;
    for (const t of ["input", "change"]) inp.dispatchEvent(new Event(t, { bubbles: true }));
  };
  const open = (every) => {
    const dl = document.getElementById(src);
    // the value is what gets written into the field; a text of its own is the second line
    const all = dl ? [...dl.options].map((o) => ({ v: o.value, l: o.value, sub: o.textContent.trim() !== o.value ? o.textContent.trim() : "" })) : [];
    const words = every ? [] : foldText(inp.value).split(/\s+/).filter(Boolean);
    hits = all.filter((o) => { const f = foldText(o.l + " " + o.sub); return words.every((w) => f.includes(w)); });
    if (!hits.length || (hits.length === 1 && hits[0].v === inp.value)) { close(); return; }
    if (!isOpen()) {
      el = document.createElement("div");
      el.className = "ss-pop";
      const lid = "ss-" + rid();
      el.innerHTML = `<div class="ss-list" role="listbox" id="${lid}" aria-label="Vorschläge"></div>`;
      el.onpointerdown = (e) => e.preventDefault(); // the field keeps the focus
      el.onmousedown = (e) => e.preventDefault();
      el.onclick = (e) => { const b = e.target.closest(".ss-opt"); if (b) pick(+b.dataset.i); };
      el.onpointermove = (e) => { const b = e.target.closest(".ss-opt"); if (b && +b.dataset.i !== act) mark(+b.dataset.i, false); };
      openPop(inp, el, 0);
      inp.setAttribute("aria-controls", lid);
    }
    const list = qs(".ss-list", el);
    list.innerHTML = hits.map((o, i) => optHTML(o, i, list.id, o.v === inp.value, words)).join("");
    ssOpen.place();
    mark(-1);
  };
  inp.addEventListener("input", (e) => { if (e.isTrusted) open(false); });
  inp.addEventListener("click", () => { if (!isOpen()) open(true); });
  inp.addEventListener("blur", close);
  inp.addEventListener("keydown", (e) => {
    const n = hits.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const down = e.key === "ArrowDown";
      if (!isOpen()) { open(true); if (isOpen()) mark(down ? 0 : hits.length - 1); return; }
      mark(down ? (act + 1) % n : act <= 0 ? n - 1 : act - 1);
    } else if (!isOpen()) return;
    else if (e.key === "Enter" && act >= 0) { e.preventDefault(); pick(act); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  });
}

function enhanceFields(root = document) {
  qsa("select", root).forEach((s) => { if (!s._ss) searchSelect(s); });
  qsa("input[list]", root).forEach(suggestInput);
}
// watchFields runs once: every field added later gets its menu before the browser paints it, and a
// menu whose field was redrawn away closes.
function watchFields() {
  enhanceFields();
  new MutationObserver((list) => {
    if (!list.some((m) => m.addedNodes.length || m.removedNodes.length)) return;
    if (ssOpen && !ssOpen.btn.isConnected) closeSearchSelect(false);
    enhanceFields();
  }).observe(document.body, { childList: true, subtree: true });
}
watchFields();

// bindRowLinks: table rows (and toner lines) with data-href open their check page on a click
// anywhere outside the controls; the real link in the first cell serves keyboard and middle click.
function bindRowLinks(root) {
  qsa("[data-href]", root).forEach((row) => row.onclick = (e) => {
    if (e.target.closest("button, a, input, label, select, textarea, summary") || String(getSelection() || "")) return;
    if (e.metaKey || e.ctrlKey) { window.open(row.dataset.href, "_blank", "noopener"); return; }
    go(row.dataset.href);
  });
}

// ---------- check views ----------
const GROUP_ORDER = ["Status", "Cluster", "Knoten", "System", "Hochverfügbarkeit", "Gateways", "VPN", "Festplatten", "Speicher", "VMs", "Container", "VMs / Container", "Active Directory", "Microsoft 365", "Lizenzen", "App-Registrierungen", "SQL Server", "SQL-Datenbanken", "SQL-Agent-Aufträge", "UniFi", "UniFi-Geräte", "UniFi Protect", "Kameras", "Hyper-V", "Hyper-V Replikation", "Docker", "Virenschutz", "Netzteile", "Kühlung", "RAID", "Netzwerk", "Schnittstellen", "PoE", "USV", "Drucker", "Sensoren", "Platten", "Dienste", "Updates", "Sicherungen", "Replikation", "Zertifikate", "Eigene Werte", "Netzwerk-Checks"];
// tableKind: checks of large groups are table rows (Proxmox nodes, guests and storage, switch ports,
// toner); every other check is a card.
// FILL_METRICS: fill levels (percent) the core forecasts (forecast.days, see core/forecast.go).
const FILL_METRICS = ["disk.usage", "storage.usage", "zfs.usage"];
// fullIn: "voll in 23 Tagen" from the storage forecast of a check ("" without one).
// fmtAgeH formats hours as "12 Min.", "3 Std." or "2 Tagen".
const fmtAgeH = (h) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} Min.` : h < 48 ? `${Math.round(h)} Std.` : `${Math.round(h / 24)} Tagen`);
function fullIn(c) {
  const d = mval(c, "forecast.days");
  if (!isNum(d)) return "";
  const n = Math.round(d);
  return n < 1 ? "voll in weniger als einem Tag" : `voll in ${n} ${n === 1 ? "Tag" : "Tagen"}`;
}
function tableKind(key) {
  if (key.startsWith("pve:node:")) return "node";
  if (/^pve:(vm|ct):/.test(key) || key.startsWith("hv:vm:") || key.startsWith("docker:ct:")) return "guest";
  if (/^pve:(storage|zfs):/.test(key)) return "storage";
  if (key.startsWith("snmp:if:")) return "port";
  if (key.startsWith("snmp:toner:")) return "toner";
  return "";
}
const firstMetric = (c, pred) => (c.metrics || []).find(pred);
// An instance that already names the metric stands alone ("Magenta Toner", not "Toner Magenta Toner").
const instLabel = (n, i) => !i ? metricLabel(n) : i.toLowerCase().includes(metricLabel(n).toLowerCase()) ? i : metricLabel(n) + " " + i;
const metricChip = (m) => `<span class="mchip"><span class="muted">${esc(instLabel(m.n, m.i))}</span> ${esc(fmtVal(m.v, mUnit(m)))}</span>`;
const sinceCell = (c) => (c.since ? `<span title="Zustand seit ${esc(fmtTime(c.since, true))}">${esc(fmtSince(c.since))}</span>` : "");
const pendingTag = (c) => (c.pending ? ` <span class="tag" title="Grenze überschritten – wird noch bestätigt">${esc(c.pending)}× auffällig</span>` : "");
const reasonText = (c) => c.reason || c.msg || "";
// isQuiet: checks that never alert – "Nur anzeigen" and new (found, not decided yet) ones.
const isQuiet = (c) => c.mode === "quiet" || c.mode === "new";
const isNew = (c) => c.mode === "new";
const quietWord = (c) => (isNew(c) ? "Neu" : "Nur Anzeige");
const MUTED_TITLE = { warn: "Wäre Warnung", crit: "Wäre kritisch" };
// ckPill: state pill of a check; quiet checks show "Nur Anzeige" instead.
const ckPill = (c, dot = true) => (isNew(c) ? `<span class="pill blue" title="Neu gefunden – noch nicht übernommen, löst keinen Alarm aus">Neu</span>`
  : isQuiet(c) ? `<span class="pill" title="Nur Anzeige – dieser Check löst keinen Alarm aus">Nur Anzeige</span>`
  : c.absent && c.state === "ok" ? `<span class="pill" title="Wechseldatenträger nicht angesteckt – kein Alarm">Nicht angesteckt</span>`
  : c.acked ? `<span class="pill green" title="${esc((STATES[c.state] || STATES.unknown)[0])} – quittiert: zählt als OK, bis es schlimmer wird">${dot ? '<span class="d"></span>' : ""}Quittiert</span>` : statePill(c.state, dot));
// reasonHTML: the reason of a check; for a quiet check that would be warn/crit dimmed with a dot.
function reasonHTML(c, fallback = "") {
  const t = reasonText(c) || fallback;
  if (isQuiet(c) && MUTED_TITLE[c.muted]) return `<span class="ck-muted" title="${MUTED_TITLE[c.muted]}"><span class="sdot ${SDOT[c.muted]}" aria-hidden="true"></span><span>${esc(t || MUTED_TITLE[c.muted])}</span><span class="sr-only"> (${MUTED_TITLE[c.muted]})</span></span>`;
  return esc(t);
}
// modeBtn opens the mode menu of a check (not for the reachability check).
// ckAlerts: the open, unacknowledged alerts of the device page shown, by check key; ackBtn puts a
// "Quittieren" button next to the mode button of such a check (cards, tables and the list).
let ckAlerts = new Map();
function ackBtn(c) {
  const a = ckAlerts.get(ckUid(c));
  return a ? `<button class="ib sm-ib ck-ack" type="button" data-ack="${esc(a.id)}" data-ack-label="${esc(c.name)}" data-fk="a:${esc(ckUid(c))}" title="Quittieren – bis es schlimmer wird oder für eine Zeit, mit Notiz" aria-label="${esc(c.name)} quittieren">${icon("check")}</button>` : "";
}
function modeBtn(c) {
  if (c.key === REACH_KEY) return ackBtn(c);
  const q = isQuiet(c);
  return ackBtn(c) + `<button class="ib sm-ib ck-mode ${q ? "quiet" : ""}" type="button" data-mode-key="${esc(ckUid(c))}" data-fk="m:${esc(ckUid(c))}" aria-haspopup="menu" aria-expanded="false" title="Überwachung: ${isNew(c) ? "neu, noch nicht entschieden" : q ? "nur anzeigen" : "überwachen"}" aria-label="Überwachung von ${esc(c.name)} einstellen">${icon("eye")}</button>`;
}
// cardTone: colour of a check card, its left bar and its sparkline.
const cardTone = (c) => (isQuiet(c) || (c.absent && c.state === "ok") ? "quiet" : c.acked ? "ok" : ["ok", "info", "warn", "crit"].includes(c.state) ? c.state : "unknown");

// checkPath is the URL of the check page; ":" stays readable, "/" is encoded.
// setPath is the settings tab of a device, showing the settings of dev (the device or an attached one).
const setPath = (id, dev = id) => `/devices/${enc(id)}#settings${dev === id ? "" : "=" + enc(dev)}`;
const checkPath = (devId, key) => `/devices/${enc(devId)}/checks/${enc(key).replace(/%3A/gi, ":")}`;
// A device page lists the checks of its attached devices (an agent on a Proxmox host) as its own;
// they carry dev = the attached device's id, so links, rules and alerts stay that device's.
// ckDev is the device of a check shown on devId's page, ckUid tells the checks apart (own ones
// by key, attached ones as "@<device id>|<key>"), parseUid splits it again.
const ckDev = (devId, c) => c.dev || devId;
const ckUid = (c) => (c.dev ? `@${c.dev}|${c.key}` : c.key);
const alertUid = (a, own) => (a.device_id === own ? a.check_key : `@${a.device_id}|${a.check_key}`);
function parseUid(u, own) {
  const i = u.indexOf("|");
  return u.startsWith("@") && i > 0 ? { dev: u.slice(1, i), key: u.slice(i + 1) } : { dev: own, key: u };
}
// ckLink: the real link in the first cell of a check row (the whole row opens the page on click, too).
const ckLink = (devId, c, html) => `<a class="row-main" href="${checkPath(ckDev(devId, c), c.key)}" data-go data-fk="r:${esc(ckUid(c))}">${html}</a>`;
const rowLink = (devId, c) => `data-href="${checkPath(ckDev(devId, c), c.key)}"`;
const instOf = (c, n) => { const m = (c.metrics || []).find((x) => x.n === n); return m ? m.i || "" : undefined; };

// tableOf renders a check table; the last column holds the mode button of each row.
// Heads starting with "#" are numeric columns, with "~" the sparkline column.
function tableOf(head, rows) {
  const th = (h) => h.startsWith("#") ? `<th class="num">${esc(h.slice(1))}</th>` : h.startsWith("~") ? `<th class="spark-h">${esc(h.slice(1))}</th>` : `<th>${esc(h)}</th>`;
  return `<div class="table-wrap"><table class="resp ck-table"><thead><tr>${head.map(th).join("")}<th><span class="sr-only">Überwachung</span></th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}
const actTd = (c) => `<td class="act ck-act">${modeBtn(c)}</td>`;

// ---------- sparklines (GET /api/devices/{id}/sparks: one request per device and minute) ----------
const SPARK_RANGE = "6h";
const sparkCache = new Map(); // device id → {at, missing, byKey: Map(check key → [series])}
const sparkLoading = new Map(); // device id → pending request
// loadSparks fetches the sparklines of the devices whose data are older than a minute; an older
// server without the endpoint (404) is asked again after 10 minutes, the cards render without.
// Returns true when something was requested.
async function loadSparks(ids) {
  const now = Date.now();
  const todo = [...new Set(ids)].filter((id) => {
    const c = sparkCache.get(id);
    return !sparkLoading.has(id) && (!c || now - c.at > (c.missing ? 600000 : 55000));
  });
  await Promise.all(todo.map((id) => {
    const p = (async () => {
      try {
        const r = await GET(`/api/devices/${enc(id)}/sparks?range=${SPARK_RANGE}`);
        const byKey = new Map();
        for (const s of r.series || []) {
          const k = s.check_key || "";
          if (!byKey.has(k)) byKey.set(k, []);
          byKey.get(k).push(s);
        }
        sparkCache.set(id, { at: Date.now(), byKey });
      } catch (e) {
        if (e.status === 404) sparkCache.set(id, { at: Date.now(), missing: true, byKey: new Map() });
      }
    })().finally(() => sparkLoading.delete(id));
    sparkLoading.set(id, p);
    return p;
  }));
  return todo.length > 0;
}
// sparkSVG draws bucket values (oldest first, null = gap) as area and line; b is drawn as a
// dashed second line on the same scale (sent next to received).
function sparkSVG(a, b, unit) {
  const all = [...a, ...(b || [])].filter(isNum).map(Number);
  if (!all.length) return "";
  let lo = Math.min(...all), hi = Math.max(...all);
  if (unit === "%") { lo = Math.min(0, lo); hi = Math.max(100, hi); }
  else if (["°C", "V", "d", "min", "rpm"].includes(unit)) { const pad = Math.max((hi - lo) * 0.25, Math.abs(hi) * 0.02, 0.5); lo -= pad; hi += pad; }
  else { lo = Math.min(0, lo); hi = hi > lo ? hi + (hi - lo) * 0.12 : lo + 1; }
  if (!(hi > lo)) hi = lo + 1;
  const W = 100, H = 30, n = Math.max(a.length, b ? b.length : 0);
  const X = (i) => (n > 1 ? (i * W) / (n - 1) : W / 2);
  const Y = (v) => H - 1 - ((v - lo) / (hi - lo)) * (H - 2);
  const f = (x) => x.toFixed(2);
  const segs = (vals) => {
    const out = [];
    let cur = [];
    vals.forEach((v, i) => { if (!isNum(v)) { if (cur.length) out.push(cur); cur = []; } else cur.push([X(i), Y(Number(v))]); });
    if (cur.length) out.push(cur);
    return out;
  };
  // a single point between gaps becomes a short dash so it stays visible
  const line = (g) => (g.length === 1 ? `M${f(Math.max(0, g[0][0] - 1))} ${f(g[0][1])}H${f(Math.min(W, g[0][0] + 1))}` : "M" + g.map(([x, y]) => `${f(x)} ${f(y)}`).join("L"));
  let s = `<svg class="spk-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true" focusable="false">`;
  for (const g of segs(a)) if (g.length > 1) s += `<path class="spk-a" d="${line(g)}L${f(g[g.length - 1][0])} ${H}L${f(g[0][0])} ${H}Z"/>`;
  if (b) for (const g of segs(b)) s += `<path class="spk-l2" d="${line(g)}"/>`;
  for (const g of segs(a)) s += `<path class="spk-l" d="${line(g)}"/>`;
  return s + "</svg>";
}
// sparkInner draws the sparkline of a check from the cache: names[0] (instance inst when given) and
// optionally names[1] as second line. Empty when there are no data (yet).
function sparkInner(devId, key, names, inst) {
  const c = sparkCache.get(devId);
  const list = (c && c.byKey.get(key)) || [];
  const pick = (n) => list.find((s) => s.name === n && (inst === undefined || (s.instance || "") === inst)) || list.find((s) => s.name === n);
  const a = pick(names[0]);
  if (!a) return "";
  const b = names[1] ? pick(names[1]) : null;
  return sparkSVG(a.values || [], b ? b.values || [] : null, a.unit || metricUnitOf(a.name));
}
// sparkBox reserves the space of a sparkline (no layout shift when the data arrive later) and
// fills it from the cache; fillSparks refills every box after a request.
function sparkBox(devId, key, sp, tone, cls) {
  return `<div class="${cls} spk t-${tone}" data-sdev="${esc(devId)}" data-skey="${esc(key)}" data-sn="${esc(sp.names.join(","))}"${sp.inst !== undefined ? ` data-si="${esc(sp.inst)}"` : ""}>${sparkInner(devId, key, sp.names, sp.inst)}</div>`;
}
function fillSparks(root) {
  qsa("[data-skey]", root).forEach((el) => { el.innerHTML = sparkInner(el.dataset.sdev, el.dataset.skey, el.dataset.sn.split(","), el.dataset.si); });
}

// ---------- check cards ----------
const SPARK_SKIP = new Set(["uptime", "procs", "printer.pages", "http.status", "mem.used", "mem.total", "disk.used", "disk.total", "storage.used", "storage.total", "poe.budget", "updates.security"]);
const cap1 = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
// stateWord: the state of a check as a short word – its message when that is short ("Läuft", "Gestoppt").
function stateWord(c) {
  const m = String(c.msg || "").trim();
  if (m && m.length <= 28) return [cap1(m), true];
  return [(STATES[c.state] || STATES.unknown)[0], false];
}
// ofTotal: "6,1 von 16 GiB" (the unit once when both share it).
function ofTotal(used, total) {
  const a = fmtBytes(used), b = fmtBytes(total);
  return a.split(" ")[1] === b.split(" ")[1] ? `${a.split(" ")[0]} von ${b}` : `${a} von ${b}`;
}
// cardValue picks the primary value of a check card from its metrics: {text, sub, bar, low,
// rxtx, word, fromMsg, generic, spark: {names, inst}}. Counts shown as words (updates, failed
// units, event log errors) get no sparkline – a flat line of small integers is noise; their
// check page has the chart.
function cardValue(c) {
  const v = (n) => mval(c, n), has = (n) => isNum(v(n));
  const sp = (n, n2) => ({ names: n2 ? [n, n2] : [n], inst: instOf(c, n) });
  const fa = c.facts || {};
  // a removable medium that is not attached ("Nicht angesteckt – zuletzt gesehen 14:05")
  if (c.absent) return { word: true, text: "Nicht angesteckt", sub: String(c.msg || "").replace(/^Nicht angesteckt( – )?/, "") };
  // Firewalls: gateways show their latency, tunnels, HA, services and licenses their state
  if (c.key.startsWith("opn:gw:")) {
    const [head, ...rest] = String(c.msg || "").split(" · ");
    return has("gw.latency") && c.state !== "crit" ? { text: fmtVal(v("gw.latency"), "ms"), sub: [head, ...rest.slice(1)].join(" · "), spark: sp("gw.latency") } : { word: true, text: head || "—", sub: rest.join(" · ") };
  }
  if (has("license.days")) return { text: `${Math.max(0, Math.round(v("license.days")))} Tage`, sub: fa["Läuft ab"] ? `gültig bis ${fa["Läuft ab"]}` : "Restlaufzeit", spark: sp("license.days") };
  if (/^(opn:(ipsec|wg|carp|svc|perm)|snmp:(vpn|ha|lic|services|cluster|wg|av|ipsec-subnets)):?/.test(c.key)) {
    const [head, ...rest] = String(c.msg || "").split(" · ");
    return { word: true, text: head || "—", sub: rest.join(" · ") };
  }
  // UniFi: devices, cameras and disks say their state; the recording shows its storage
  if (/^unifi:(dev|cam|disk|console):?/.test(c.key)) {
    const [head, ...rest] = String(c.msg || "").split(" · ");
    return { word: true, text: head || "—", sub: rest.join(" · "), spark: has("unifi.clients") ? sp("unifi.clients") : undefined };
  }
  if (has("unifi.storage_usage")) return { text: fmtPct(v("unifi.storage_usage")), sub: fa.Speicher ? "voll – älteste Aufnahmen werden überschrieben" : "Aufnahmespeicher belegt", bar: v("unifi.storage_usage"), spark: sp("unifi.storage_usage") };
  if (has("ups.battery")) {
    const sub = [has("ups.runtime") ? `Restlaufzeit ${fmtVal(v("ups.runtime"), "min")}` : "", has("ups.load") ? `Last ${fmtPct(v("ups.load"))}` : ""].filter(Boolean).join(" · ");
    return { text: `Akku ${fmtPct(v("ups.battery"))}`, sub, spark: sp("ups.battery") };
  }
  if (has("poe.power")) {
    const bud = v("poe.budget"), u = has("poe.usage") ? v("poe.usage") : isNum(bud) && bud > 0 ? (v("poe.power") * 100) / bud : null;
    return { text: isNum(bud) ? `${fmtVal(v("poe.power"), "W")} von ${fmtVal(bud, "W")}` : fmtVal(v("poe.power"), "W"), sub: isNum(u) ? `Auslastung ${fmtPct(u)}` : "", bar: u, spark: sp("poe.power") };
  }
  for (const [rx, tx] of [["net.rx", "net.tx"], ["if.rx", "if.tx"]]) {
    if (!has(rx) && !has(tx)) continue;
    const er = v("if.errors");
    return { rxtx: [v(rx), v(tx)], text: `Empfangen ${fmtVal(v(rx), "B/s")}, gesendet ${fmtVal(v(tx), "B/s")}`,
      sub: isNum(er) && er > 0 ? `Fehler ${fmtVal(er, "1/s")}` : fa.Geschwindigkeit || "", spark: sp(rx, tx) };
  }
  if (has("http.time")) return { text: fmtVal(v("http.time"), "ms"), sub: [has("http.status") ? `HTTP ${fmtNum(v("http.status"), 0)}` : "", has("cert.days") ? `Zertifikat ${fmtVal(v("cert.days"), "d")}` : ""].filter(Boolean).join(" · "), spark: sp("http.time") };
  if (has("ping.rtt")) return { text: fmtVal(v("ping.rtt"), "ms"), sub: has("ping.loss") ? `${fmtPct(v("ping.loss"))} Verlust` : "", spark: sp("ping.rtt") };
  if (has("tcp.time")) return { text: fmtVal(v("tcp.time"), "ms"), sub: "Verbindungsaufbau", spark: sp("tcp.time") };
  if (has("dns.time")) return { text: fmtVal(v("dns.time"), "ms"), sub: "Antwortzeit", spark: sp("dns.time") };
  if (has("disk.temp") || has("disk.wearout")) {
    // a physical disk (Proxmox): temperature first, wear and power-on hours below
    const sub = [has("disk.temp") && has("disk.wearout") ? `Verschleiß ${fmtPct(v("disk.wearout"))}` : "", fa.Betriebsstunden ? fa.Betriebsstunden.replace(/\s*\(.*\)$/, "") + " Betrieb" : "", fa.Typ || ""].filter(Boolean).join(" · ");
    return has("disk.temp") ? { text: fmtVal(v("disk.temp"), "°C"), sub, spark: sp("disk.temp") } : { text: `Verschleiß ${fmtPct(v("disk.wearout"))}`, sub, bar: v("disk.wearout"), spark: sp("disk.wearout") };
  }
  if (has("zfs.usage")) {
    const sub = [fullIn(c), has("zfs.frag") ? `Fragmentierung ${fmtPct(v("zfs.frag"))}` : "", has("zfs.scrub_age") ? `Scrub vor ${fmtNum(v("zfs.scrub_age"), 0)} Tagen` : "", v("zfs.errors") > 0 ? `${fmtNum(v("zfs.errors"), 0)} Fehler` : ""].filter(Boolean).join(" · ");
    return { text: fmtPct(v("zfs.usage")), sub, bar: v("zfs.usage"), spark: sp("zfs.usage") };
  }
  if (has("repl.age")) return { word: true, text: cap1(String(c.msg || "").split(",")[0]), sub: fa.Zeitplan ? `Zeitplan ${fa.Zeitplan}` : "" };
  if (has("cert.days")) return { text: fmtVal(v("cert.days"), "d"), sub: "Zertifikat gültig", spark: sp("cert.days") };
  if (has("cpu.usage")) return { text: fmtPct(v("cpu.usage")), sub: has("cpu.load1") ? `Load ${fmtNum(v("cpu.load1"), 2)}` : "", spark: sp("cpu.usage") };
  if (has("mem.usage")) return { text: fmtPct(v("mem.usage")), sub: has("mem.used") && v("mem.total") > 0 ? ofTotal(v("mem.used"), v("mem.total")) : "", spark: sp("mem.usage") };
  if (has("swap.usage")) return { text: fmtPct(v("swap.usage")), sub: "belegt", spark: sp("swap.usage") };
  for (const n of ["disk", "storage"]) {
    if (!has(n + ".usage")) continue;
    const used = v(n + ".used"), tot = v(n + ".total");
    const sub = [isNum(used) && tot > 0 ? `${fmtBytes(Math.max(0, tot - used))} frei von ${fmtBytes(tot)}` : "", fullIn(c)].filter(Boolean).join(" · ");
    return { text: fmtPct(v(n + ".usage")), sub, bar: v(n + ".usage"), spark: sp(n + ".usage") };
  }
  if (has("guest.cpu")) return { text: fmtPct(v("guest.cpu")), sub: has("guest.mem") ? `Arbeitsspeicher ${fmtPct(v("guest.mem"))}` : "", spark: sp("guest.cpu") };
  if (has("printer.toner")) return { text: fmtPct(v("printer.toner")), sub: "Füllstand", bar: v("printer.toner"), low: true, spark: sp("printer.toner") };
  if (has("temp")) { const m = firstMetric(c, (x) => x.n === "temp" && isNum(x.v)); return { text: fmtVal(m.v, "°C"), sub: m.i && !String(c.name).includes(m.i) ? m.i : "Temperatur", spark: sp("temp") }; }
  if (has("m365.sync_age")) return { word: true, text: `vor ${fmtAgeH(v("m365.sync_age"))}`, sub: "letzte Synchronisierung aus dem lokalen AD", spark: sp("m365.sync_age") };
  if (has("m365.cred_days")) { const d = Math.floor(v("m365.cred_days")); return { word: true, text: d < 0 ? "abgelaufen" : `noch ${d} ${d === 1 ? "Tag" : "Tage"}`, sub: fa["Gültig bis"] ? `${d < 0 ? "seit" : "bis"} ${fa["Gültig bis"]}` : "" }; }
  if (has("m365.sub_days")) { const d = Math.floor(v("m365.sub_days")); return { word: true, text: d < 0 ? "beendet" : `endet in ${d} ${d === 1 ? "Tag" : "Tagen"}`, sub: String(c.msg || "").split(" · ").find((x) => x.includes("zugewiesen")) || "" }; }
  if (has("m365.lic_free")) { const f = int(v("m365.lic_free")); return { word: true, text: f < 0 ? `${-f} zu viel zugewiesen` : `${f} frei`, sub: String(c.msg || "").split(" · ").find((x) => x.includes("zugewiesen")) || "" }; }
  if (has("ad.repl_age")) return { word: true, text: `vor ${fmtAgeH(v("ad.repl_age"))}`, sub: "letzte erfolgreiche Replikation", spark: sp("ad.repl_age") };
  if (has("ad.time_offset")) return { text: fmtVal(v("ad.time_offset"), "s"), sub: "Abweichung zum PDC-Emulator", spark: sp("ad.time_offset") };
  if (has("power.watts")) return { text: fmtVal(v("power.watts"), "W"), sub: "Leistungsaufnahme", spark: sp("power.watts") };
  if (c.key === "rf:fans") return { word: true, text: cap1(String(c.msg || "").split(" · ")[0]) };
  if (has("fan.rpm")) return { text: fmtVal(v("fan.rpm"), "rpm"), sub: "Drehzahl", spark: sp("fan.rpm") };
  if (has("updates.pending")) {
    const n = int(v("updates.pending")), s = int(v("updates.security"));
    return { word: true, text: n ? `${n.toLocaleString("de-DE")} ${n === 1 ? "Update" : "Updates"}${s ? ` (${s.toLocaleString("de-DE")} Sicherheit)` : ""}` : "Aktuell" };
  }
  if (has("services.failed")) { const n = int(v("services.failed")); return { word: true, text: n ? `${n.toLocaleString("de-DE")} fehlgeschlagen` : "Keine Fehler" }; }
  if (has("mssql.data_size")) {
    const h = has("backup.age") ? v("backup.age") : null, ex = has("mssql.express_usage");
    const age = h == null ? (fa.Art ? "" : "nie gesichert") : `gesichert ${h < 1 ? `vor ${Math.max(1, Math.round(h * 60))} Min.` : h < 48 ? `vor ${Math.round(h)} Std.` : `vor ${Math.round(h / 24)} Tagen`}`;
    return { text: fmtBytes(v("mssql.data_size")), sub: [ex ? `${fmtPct(v("mssql.express_usage"))} von 10 GiB` : "", age].filter(Boolean).join(" · "), bar: ex ? v("mssql.express_usage") : undefined, spark: sp("mssql.data_size") };
  }
  if (has("backup.age") || has("job.age") || has("group.age")) {
    const h = has("backup.age") ? v("backup.age") : has("group.age") ? v("group.age") : v("job.age");
    const txt = h < 1 ? `vor ${Math.max(1, Math.round(h * 60))} Min.` : h < 48 ? `vor ${Math.round(h)} Std.` : `vor ${Math.round(h / 24)} Tagen`;
    return { word: true, text: txt, sub: [has("backup.size") ? fmtBytes(v("backup.size")) : "", fa.Ziel || "", fa.Ergebnis || ""].filter(Boolean).join(" · ") || "letzte Sicherung" };
  }
  if (has("events.count")) { const n = int(v("events.count")); return { word: true, text: n ? `${n.toLocaleString("de-DE")} ${n === 1 ? "Ereignis" : "Ereignisse"}` : "Keine Ereignisse", sub: fa.Alarm || "" }; }
  if (has("eventlog.errors")) { const n = int(v("eventlog.errors")); return { word: true, text: `${n.toLocaleString("de-DE")} Fehler`, sub: "in 24 Std." }; }
  if (has("uptime")) {
    const sub = ["Laufzeit", fa.Betriebssystem || fa.Modell || "", has("procs") ? `${fmtNum(v("procs"), 0)} Prozesse` : ""].filter(Boolean).join(" · ");
    return { text: fmtUptime(v("uptime")), sub };
  }
  const m = firstMetric(c, (x) => !SPARK_SKIP.has(x.n) && isNum(x.v));
  if (has("av.signature_age")) { const d = v("av.signature_age"); return { word: true, text: d < 1 ? "Aktuell" : `${fmtNum(d, 1)} Tage alt`, sub: "Virensignaturen", spark: sp("av.signature_age") }; }
  if (m) return { text: fmtVal(m.v, mUnit(m)), sub: m.i && !String(c.name).includes(m.i) ? instLabel(m.n, m.i) : metricLabel(m.n), spark: { names: [m.n], inst: m.i || "" }, generic: true };
  // SSDs of a Proxmox node (pve:disk:*) have no metrics, only the wear level as a fact
  if (fa["Verschleiß"]) return { word: true, text: `Verschleiß ${fa["Verschleiß"]}`, sub: [fa.Typ, fa["Größe"]].filter(Boolean).join(" · "), generic: true };
  const [w, fromMsg] = stateWord(c);
  return { word: true, text: w, fromMsg, generic: true, stateOnly: !fromMsg };
}
// cardMsg: the small line under the value – the reason of a problem; for cards that only show a
// state also the message of an ok check.
function cardMsg(c, v) {
  const muted = isQuiet(c) && MUTED_TITLE[c.muted];
  if (c.state !== "ok" || muted) {
    const t = reasonText(c);
    if (!t && !muted) return "";
    if (v.fromMsg && t === c.msg && !muted) return "";
    return reasonHTML(c);
  }
  return v.generic && !v.fromMsg && c.msg ? esc(c.msg) : "";
}
function thinBar(p, tone, low) {
  const w = Math.max(0, Math.min(100, p));
  const cls = tone === "crit" ? "bad" : tone === "warn" ? "warn" : tone === "quiet" || tone === "unknown" ? "mute" : low && p <= 25 ? "warn" : "";
  return `<span class="svc-track"><span class="fill ${cls}" style="width:${w.toFixed(1)}%"></span></span>`;
}
// svcCard: one monitored check as a card. The name is a link stretched over the card (Enter and
// click open the check page); the mode button sits above it and stays a separate control.
function svcCard(c, own, { mode = true } = {}) {
  const v = cardValue(c), tone = cardTone(c), devId = ckDev(own, c);
  // a card whose value is only the state word ("Kritisch") shows no extra state pill
  const pillH = isQuiet(c) || c.acked ? ckPill(c) : c.state !== "ok" && !v.stateOnly ? statePill(c.state) : "";
  const stTxt = isQuiet(c) ? quietWord(c) : c.state !== "ok" && !v.stateOnly ? (STATES[c.state] || STATES.unknown)[0] : "";
  const aria = [c.name, v.text, v.sub, stTxt].filter(Boolean).join(", ");
  const val = v.rxtx ? `<span class="svc-rx" title="Empfangen"><span aria-hidden="true">↓</span> ${esc(fmtVal(v.rxtx[0], "B/s"))}</span><span class="svc-tx" title="Gesendet"><span aria-hidden="true">↑</span> ${esc(fmtVal(v.rxtx[1], "B/s"))}</span>` : esc(v.text);
  const msg = cardMsg(c, v);
  return `<div class="svc-card st-${tone}">
    <div class="svc-head"><a class="svc-link" href="${checkPath(devId, c.key)}" data-go data-fk="c:${esc(devId)}|${esc(c.key)}" aria-label="${esc(aria)} – Verlauf anzeigen">${esc(c.name)}</a>${pillH}${mode ? modeBtn(c) : ""}</div>
    <div class="svc-val${v.rxtx ? " rxtx" : v.word ? " word" : ""}" aria-hidden="true">${val}</div>
    ${v.sub ? `<div class="svc-sec" aria-hidden="true">${esc(v.sub)}</div>` : ""}
    ${isNum(v.bar) ? `<div class="svc-bar" aria-hidden="true">${thinBar(v.bar, tone, v.low)}</div>` : ""}
    ${v.spark ? sparkBox(devId, c.key, v.spark, tone, "svc-spark") : ""}
    ${msg || c.pending ? `<div class="svc-msg">${msg}${pendingTag(c)}</div>` : ""}</div>`;
}
// cardsGrid: the cards of a group; very many (Windows services) show problems first and fold the rest.
const CARD_LIMIT = 12;
function cardsGrid(list, devId, opts = {}, keep = "") {
  let cs = list, more = [];
  if (cs.length > CARD_LIMIT + 4) {
    cs = [...cs].sort(stateFirst);
    const n = Math.max(CARD_LIMIT, cs.filter((c) => c.state !== "ok").length);
    more = cs.slice(n); cs = cs.slice(0, n);
  }
  const grid = (l) => `<div class="svc-cards">${l.map((c) => svcCard(c, devId, opts)).join("")}</div>`;
  return grid(cs) + (more.length ? `<details class="svc-more" data-keep="${esc(keep)}"><summary>${more.length} weitere anzeigen</summary>${grid(more)}</details>` : "");
}

// ---------- switch ports (snmp:if:*) ----------
const portFilters = new Map(); // device id → all | up | down (kept across the 30-s refresh)
const PORT_ST = { up: ["Verbunden", "green"], down: ["Kein Link", ""], admin: ["Deaktiviert", ""], unknown: ["Unbekannt", ""] };
function portState(c) {
  const m = String(c.msg || ""), s = String((c.facts || {}).Status || "");
  if (/^Verbunden/.test(m)) return "up";
  if (/deaktiviert/i.test(m) || /deaktiviert/i.test(s)) return "admin";
  if (/kein link|down|nicht verbunden/i.test(m)) return "down";
  return "unknown";
}
const portName = (c) => c.key.slice("snmp:if:".length);
const lc = (s) => String(s ?? "").toLowerCase();
// portWatched: with an alarm when the link fails. The list of these ports belongs to the port's own
// device: an attached one brings its list along (c.watch, see fullView).
const portWatched = (dv, c) => {
  const name = portName(c), descr = (c.facts || {}).Beschreibung;
  return ((c.dev ? c.watch : (dv.snmp || {}).interfaces) || []).some((w) => lc(w) === lc(name) || (descr && lc(w) === lc(descr)));
};
function portCount(list, dv) {
  const up = list.filter((c) => portState(c) === "up").length;
  const al = list.filter((c) => portWatched(dv, c)).length;
  return `${list.length} ${list.length === 1 ? "Port" : "Ports"} · ${up} verbunden · ${al} mit Link-Alarm`;
}
const portShown = (ps, f) => f === "all" || (f === "up" ? ps === "up" : f === "down" ? ps === "down" || ps === "admin" : true);
// poeCell renders the PoE column of a port: delivered power (metric poe.port) or the PoE fact.
function poeCell(c) {
  const w = mval(c, "poe.port"), fa = c.facts || {}, f = String(fa.PoE || ""), cls = fa["PoE-Klasse"];
  const sub = cls ? `<div class="t-sub">Klasse ${esc(cls)}</div>` : "";
  if (/^fehler/i.test(f)) return pill("Fehler", "rose") + sub;
  if (isNum(w) && w > 0) return `<span class="poe-on">${esc(fmtVal(w, "W"))}</span>${sub}`;
  if (f) return `<span class="${/^aus/i.test(f) ? "muted" : ""}">${esc(f)}</span>${sub}`;
  return isNum(w) ? esc(fmtVal(w, "W")) + sub : "";
}
// portTitle: "Port 7" for "7" or "Gi1/0/7"; UniFi names its ports "Port 7" already.
const portTitle = (n) => (/^port\b/i.test(String(n)) ? String(n) : "Port " + n);
// portView: the port table; a click on a row (or the port name) opens the port's check page with its charts.
function portView(list, dv) {
  const f = portFilters.get(dv.id) || "all";
  const hasPoe = list.some((c) => isNum(mval(c, "poe.port")) || (c.facts || {}).PoE);
  const hasNb = list.some((c) => (c.facts || {}).Nachbar || (c.facts || {})["Nachbar-Port"]);
  const cols = 9 + hasPoe + hasNb;
  const rows = [...list].sort(stateFirst).map((c) => {
    const name = portName(c), fa = c.facts || {}, ps = portState(c);
    const on = portWatched(dv, c);
    const rx = mval(c, "if.rx"), tx = mval(c, "if.tx"), er = mval(c, "if.errors");
    const [pl, ptone] = PORT_ST[ps];
    const tone = isQuiet(c) ? "" : c.state === "crit" ? "rose" : c.state === "warn" ? "amber" : ptone;
    const extra = ps === "unknown" ? reasonText(c) : c.reason && c.reason !== c.msg ? c.reason : "";
    const poe = hasPoe ? poeCell(c) : "", nb = fa.Nachbar || "", nbp = fa["Nachbar-Port"] || "";
    const hasTraffic = isNum(rx) || isNum(tx);
    return `<tr data-pst="${ps}" ${rowLink(dv.id, c)} ${portShown(ps, f) ? "" : "hidden"} class="row-link ${ps === "up" ? "" : "pt-off"}">
      ${td("Port", `<a class="row-main" href="${checkPath(ckDev(dv.id, c), c.key)}" data-go data-fk="r:${esc(ckUid(c))}" aria-label="${esc(portTitle(name))} – Verlauf anzeigen"><b>${esc(name)}</b></a>${pendingTag(c)}${fa.Beschreibung && fa.Beschreibung !== name ? `<div class="t-sub" title="${esc(fa.Beschreibung)}">${esc(fa.Beschreibung)}</div>` : ""}`, "pt-port")}
      ${td("Status", `<span class="flex pt-stl">${pill(pl, tone, !!tone && ps !== "up")}${isQuiet(c) ? `<span class="tag" title="${quietWord(c)} – kein Alarm">${quietWord(c)}</span>` : ""}</span>${extra || MUTED_TITLE[c.muted] && isQuiet(c) ? `<div class="t-sub">${reasonHTML({ ...c, reason: extra, msg: "" })}</div>` : ""}${isNum(er) && er > 0 ? `<div class="t-sub">Fehler ${esc(fmtVal(er, "1/s"))}</div>` : ""}`, "pt-st")}
      ${td("Geschwindigkeit", esc(fa.Geschwindigkeit || "—"), "small nowrap pt-meta" + (fa.Geschwindigkeit ? "" : " pt-empty"))}
      ${td("Alias", fa.Alias ? esc(fa.Alias) : '<span class="muted">—</span>', "small pt-meta pt-alias" + (fa.Alias ? "" : " pt-empty"))}
      ${hasPoe ? td("PoE", poe || '<span class="muted">—</span>', "small nowrap pt-meta pt-poe" + (poe ? "" : " pt-empty")) : ""}
      ${hasNb ? td("Nachbar", nb || nbp ? `${esc(nb || "—")}${nbp ? `<div class="t-sub mono">${esc(nbp)}</div>` : ""}` : '<span class="muted">—</span>', "small pt-meta pt-nb" + (nb || nbp ? "" : " pt-empty")) : ""}
      ${td("Empfangen", esc(isNum(rx) ? fmtVal(rx, "B/s") : "—"), "num small pt-meta" + (isNum(rx) ? "" : " pt-empty"))}
      ${td("Senden", esc(isNum(tx) ? fmtVal(tx, "B/s") : "—"), "num small pt-meta" + (isNum(tx) ? "" : " pt-empty"))}
      <td class="spark-cell pt-spark${hasTraffic ? "" : " pt-empty"}">${hasTraffic ? sparkBox(ckDev(dv.id, c), c.key, { names: ["if.rx", "if.tx"], inst: instOf(c, "if.rx") ?? instOf(c, "if.tx") }, cardTone(c), "tspark") : ""}</td>
      <td class="pt-alarm"><label class="check"><input type="checkbox" ${can("admin") ? "" : "disabled"} data-port-alarm="${esc(name)}" data-dev="${esc(ckDev(dv.id, c))}" data-descr="${esc(fa.Beschreibung || "")}" data-fk="pa:${esc(ckUid(c))}" ${on ? "checked" : ""} aria-label="Alarm bei Link-Ausfall für Port ${esc(name)}"><span class="pt-alarm-t" aria-hidden="true">Alarm bei Link-Ausfall</span></label></td>
      <td class="act ck-act pt-mode">${modeBtn(c)}</td></tr>`;
  });
  const none = !list.some((c) => portShown(portState(c), f));
  return `<div class="port-bar"><span class="muted small" data-port-count>${esc(portCount(list, dv))}</span>
      <div class="seg" role="group" aria-label="Ports filtern">${[["all", "Alle"], ["up", "Verbunden"], ["down", "Ohne Link"]].map(([k, l]) => `<button type="button" data-pf="${k}" data-fk="pf:${k}" aria-pressed="${k === f}">${l}</button>`).join("")}</div></div>
    <div class="port-scroll" data-keep-scroll="ports"><table class="resp ck-table port-table"><thead><tr><th>Port</th><th>Status</th><th>Geschwindigkeit</th><th>Alias</th>${hasPoe ? "<th>PoE</th>" : ""}${hasNb ? "<th>Nachbar</th>" : ""}<th class="num">Empfangen</th><th class="num">Senden</th><th class="spark-h" title="Datenverkehr der letzten 6 Stunden">6 Std.</th><th class="pt-alarm-h">Alarm bei Link-Ausfall</th><th><span class="sr-only">Überwachung</span></th></tr></thead>
    <tbody>${rows.join("")}<tr class="pt-none" ${none ? "" : "hidden"}><td colspan="${cols}" class="muted small">Keine Ports in dieser Auswahl.</td></tr></tbody></table></div>`;
}

const seriesCache = new Map(); // device id → {at, series} of GET /api/devices/{id}/series
async function deviceSeries(id, maxAge = 60000) {
  const c = seriesCache.get(id);
  if (c && Date.now() - c.at < maxAge) return c.series;
  const r = await GET(`/api/devices/${enc(id)}/series`);
  seriesCache.set(id, { at: Date.now(), series: r.series || [] });
  return r.series || [];
}

const td = (label, html, cls = "") => `<td data-l="${esc(label)}"${cls ? ` class="${cls}"` : ""}>${html}</td>`;
const stateFirst = (a, b) => RANK[b.state] - RANK[a.state] || String(a.name).localeCompare(String(b.name), "de", { numeric: true });
const sparkTd = (devId, c, n) => `<td class="spark-cell">${isNum(mval(c, n)) ? sparkBox(ckDev(devId, c), c.key, { names: [n], inst: instOf(c, n) }, cardTone(c), "tspark") : ""}</td>`;

const KIND_VIEWS = {
  node: (list, dv) => tableOf(["Knoten", "CPU", "Arbeitsspeicher", "Root-Platte", "Laufzeit", "~CPU · 6 Std."], list.map((c) => {
    const mu = mval(c, "mem.used"), mtot = mval(c, "mem.total");
    const agf = (c.facts || {}).Agent;
    return `<tr class="row-link" ${rowLink(dv.id, c)}>${td("Knoten", `<div class="flex" style="gap:8px">${ckPill(c)}${ckLink(dv.id, c, `<b>${esc(c.name)}</b>`)}</div>${reasonText(c) || isQuiet(c) && MUTED_TITLE[c.muted] ? `<div class="t-sub">${reasonHTML(c)}</div>` : ""}${agf ? `<div class="t-sub node-agent" title="Zugeordneter Agent">${icon("desktop", "sm")}<span>${esc(agf)}</span></div>` : ""}`)}
      ${td("CPU", pctBar(mval(c, "cpu.usage")) + (isNum(mval(c, "cpu.iowait")) ? `<div class="t-sub" title="IO-Wartezeit: Anteil der Zeit, in der die CPUs auf Datenträger warten">IO-Wartezeit ${esc(fmtPct(mval(c, "cpu.iowait")))}</div>` : ""), "bar-cell")}
      ${td("Arbeitsspeicher", pctBar(mval(c, "mem.usage"), mtot ? `${fmtBytes(mu)} von ${fmtBytes(mtot)}` : "") + (mtot ? `<div class="t-sub">${fmtBytes(mu)} von ${fmtBytes(mtot)}</div>` : ""), "bar-cell")}
      ${td("Root-Platte", pctBar(mval(c, "disk.usage")), "bar-cell")}
      ${td("Laufzeit", esc(isNum(mval(c, "uptime")) ? fmtUptime(mval(c, "uptime")) : "—"), "small nowrap")}${sparkTd(dv.id, c, "cpu.usage")}${actTd(c)}</tr>`;
  })),
  guest: (list, dv) => tableOf(["Zustand", "Gast", "Status", "CPU", "Arbeitsspeicher", "#Netz ein/aus", "~CPU · 6 Std."], [...list].sort((a, b) => RANK[b.state] - RANK[a.state] || (parseInt(a.key.split(":")[2], 10) || 0) - (parseInt(b.key.split(":")[2], 10) || 0) || String(a.name).localeCompare(String(b.name), "de", { numeric: true })).map((c) => {
    const kind = c.key.startsWith("pve:ct:") ? "CT" : c.key.startsWith("docker:ct:") ? "Docker" : "VM";
    const mu = mval(c, "guest.mem_used"), sa = mval(c, "snapshot.age"), sn = +((c.facts || {}).Snapshots || 0);
    const snap = isNum(sa) ? `<div class="t-sub ${sa >= 7 ? "warn-ink" : ""}">${sn > 1 ? `${sn} Snapshots, ältester` : "Snapshot"}${sa < 1 ? " von heute" : sa < 2 ? " von gestern" : `${sn > 1 ? " " : ", "}${Math.floor(sa)} Tage alt`}</div>` : "";
    return `<tr class="row-link" ${rowLink(dv.id, c)}>${td("Zustand", ckPill(c))}
      ${td("Gast", `<span class="tag mono">${kind}</span> ${ckLink(dv.id, c, `<b>${esc(c.name.replace(/^(VM|CT|Container)\s+/, ""))}</b>`)}${pendingTag(c)}${snap}`)}
      ${td("Status", `<span class="small">${reasonHTML(c, "—")}</span>`)}
      ${td("CPU", isNum(mval(c, "guest.cpu")) ? pctBar(mval(c, "guest.cpu")) : '<span class="muted">—</span>', "bar-cell")}
      ${td("Arbeitsspeicher", isNum(mval(c, "guest.mem")) ? pctBar(mval(c, "guest.mem")) + (mu ? `<div class="t-sub">${fmtBytes(mu)}</div>` : "") : '<span class="muted">—</span>', "bar-cell")}
      ${td("Netz ein/aus", isNum(mval(c, "guest.netin")) ? `${esc(fmtVal(mval(c, "guest.netin"), "B/s"))}<div class="t-sub">${esc(fmtVal(mval(c, "guest.netout"), "B/s"))}</div>` : '<span class="muted">—</span>', "num small")}${sparkTd(dv.id, c, "guest.cpu")}${actTd(c)}</tr>`;
  })),
  storage: (list, dv) => tableOf(["Zustand", "Speicher", "Belegung", "#Frei", "~Belegung · 6 Std."], [...list].sort(stateFirst).map((c) => {
    const u = firstMetric(c, (m) => mUnit(m) === "%"), used = firstMetric(c, (m) => /\.used$/.test(m.n)), tot = firstMetric(c, (m) => /\.total$/.test(m.n));
    return `<tr class="row-link" ${rowLink(dv.id, c)}>${td("Zustand", ckPill(c))}
      ${td("Speicher", `${ckLink(dv.id, c, `<b>${esc(c.name)}</b>`)}${pendingTag(c)}${reasonText(c) || isQuiet(c) && MUTED_TITLE[c.muted] ? `<div class="t-sub">${reasonHTML(c)}</div>` : ""}`)}
      ${td("Belegung", (u ? pctBar(u.v) : '<span class="muted">—</span>') + (used && tot ? `<div class="t-sub">${fmtBytes(used.v)} von ${fmtBytes(tot.v)}</div>` : ""), "bar-cell")}
      ${td("Frei", (used && tot ? esc(fmtBytes(Math.max(0, tot.v - used.v))) : "—") + (fullIn(c) ? `<div class="t-sub ${mval(c, "forecast.days") < 30 ? "warn-ink" : ""}">${esc(fullIn(c))}</div>` : ""), "num small")}${u ? sparkTd(dv.id, c, u.n) : `<td class="spark-cell"></td>`}${actTd(c)}</tr>`;
  })),
  port: (list, dv) => portView(list, dv),
  toner: (list, dv) => `<div class="toner-list">${[...list].sort(stateFirst).map((c) => { const t = mval(c, "printer.toner"); return `<div class="toner row-link" ${rowLink(dv.id, c)}><a class="toner-name row-main" href="${checkPath(ckDev(dv.id, c), c.key)}" data-go data-fk="r:${esc(ckUid(c))}"><span class="toner-dot ${esc(tonerColor(c.name))}"></span>${esc(c.name.replace(/^Toner\s+/, ""))}</a>${levelBar(t, "", isQuiet(c) ? "" : c.state)}<span${isQuiet(c) && MUTED_TITLE[c.muted] ? ` class="ck-muted" title="${MUTED_TITLE[c.muted]}"` : ""}>${ckPill(c, false)}</span><span>${modeBtn(c)}</span></div>`; }).join("")}</div>`,
};
// nutStatusText turns NUT ups.status flags ("OL CHRG") into German words; unknown flags stay as they are.
// Text that is already German (the server's test answer, e.g. "Netzbetrieb, Akku lädt") is returned unchanged.
const NUT_FLAGS = { OL: "Netzbetrieb", OB: "Läuft auf Batterie", LB: "Akku schwach", HB: "Akku voll", RB: "Akku tauschen", CHRG: "Akku lädt", DISCHRG: "Akku entlädt",
  BYPASS: "Bypass", CAL: "Kalibrierung", OFF: "Ausgeschaltet", OVER: "Überlast", TRIM: "Spannung wird gesenkt", BOOST: "Spannung wird angehoben", FSD: "Wird heruntergefahren", ALARM: "Alarm" };
function nutStatusText(status) {
  if (/[a-zäöü,]/.test(String(status || ""))) return String(status);
  const f = String(status || "").trim().split(/\s+/).filter(Boolean);
  return f.length ? f.map((x) => NUT_FLAGS[x] || x).join(", ") : "";
}
function tonerColor(name) {
  const n = String(name).toLowerCase();
  if (/cyan/.test(n)) return "cyan";
  if (/magenta/.test(n)) return "magenta";
  if (/yellow|gelb/.test(n)) return "yellow";
  if (/black|schwarz|bk/.test(n)) return "black";
  return "";
}

// groupKeys lists, per device (own: the page's device; attached ones by ckDev), the keys of a
// check group (shown and hidden checks) and that device's keys outside it: Map id → {keys, outside},
// only devices with checks in the group.
function groupKeys(st, g, own = "") {
  const out = new Map();
  for (const c of [...(st.checks || []), ...(st.hidden || [])]) {
    if (c.key === REACH_KEY) continue;
    const d = ckDev(own, c);
    if (!out.has(d)) out.set(d, { keys: [], outside: [] });
    out.get(d)[(c.group || "Weitere") === g ? "keys" : "outside"].push(c.key);
  }
  for (const [d, v] of out) if (!v.keys.length) out.delete(d);
  return out;
}
// groupModeBtn opens the mode menu for a whole check group.
function groupModeBtn(st, g) {
  if (!groupKeys(st, g).size) return "";
  return `<button class="ib sm-ib ck-mode" type="button" data-mode-group="${esc(g)}" data-fk="g:${esc(g)}" aria-haspopup="menu" aria-expanded="false" title="Alle in dieser Gruppe" aria-label="Überwachung aller Checks der Gruppe ${esc(g)} einstellen">${icon("eye")}</button>`;
}

// hiddenPanel lists the checks switched off by rules (status.hidden) with "Wieder anzeigen".
function hiddenPanel(st) {
  const hid = st.hidden || [];
  if (!hid.length) return "";
  const off = hid.filter((h) => !h.pending);
  const groups = groupBy([...hid].sort(byName), (h) => h.group || "Weitere");
  groups.sort(([a], [b]) => a.localeCompare(b, "de"));
  return `<details class="panel flush sp ck-hidden" data-keep="hidden"><summary><span class="sp-title">${icon("eye-off")} Ausgeblendet (${off.length})</span>
      <span class="muted small">${off.length ? `${off.length === 1 ? "1 Check wird" : `${off.length} Checks werden`} nicht angezeigt und nicht aufgezeichnet` : `${hid.length === 1 ? "1 Check erscheint" : `${hid.length} Checks erscheinen`} mit der nächsten Abfrage wieder`}</span>${icon("chevron-down", "sp-chev")}</summary>
    <div class="rows">${groups.map(([g, list]) => {
      const n = list.filter((h) => !h.pending).length;
      return `<div class="row hid-head"><div class="grow"><b>${esc(g)}</b> <span class="muted small">${list.length}</span></div>${n > 1 ? `<button class="btn gray sm" type="button" data-unhide-group="${esc(g)}" data-fk="ug:${esc(g)}">${icon("eye")} Alle wieder anzeigen</button>` : ""}</div>` +
        list.map((h) => `<div class="row hid-row"><div class="grow"><div class="title"><b>${esc(h.name || h.key)}</b> <span class="muted small">· ${esc(h.group || "Weitere")}</span></div><div class="t-sub mono">${esc(h.key)}</div></div>
          ${h.pending ? `<span class="t-sub">Erscheint mit der nächsten Abfrage wieder</span>` : `<button class="btn gray sm" type="button" data-unhide="${esc(ckUid(h))}" data-fk="u:${esc(ckUid(h))}" aria-label="${esc(h.name || h.key)} wieder anzeigen">${icon("eye")} Wieder anzeigen</button>`}</div>`).join("");
    }).join("")}</div></details>`;
}

// ---------- check groups (device overview, cards view) ----------
const shortHost = (h) => lc(String(h || "").trim().split(".")[0]);
// attLabel names an attached agent inside its parent: the node, else the agent's name; "" when that
// is the parent's own name (a Proxmox host and the agent on it are one device, as core.labelIn).
const attLabel = (dv, par) => { const l = dv.node || dv.name; return par && shortHost(l) === shortHost(par.name) ? "" : l; };
const groupIndex = (g) => { const i = GROUP_ORDER.indexOf(g); return i < 0 ? 99 : i; };

// checksView renders the check groups of a device: cards, and tables for large groups. st holds
// the checks of its attached devices, too (fullView).
function checksView(dv, st) {
  const checks = st.checks || [];
  if (!checks.length) {
    return (st.hidden || []).length ? empty("Alle Checks ausgeblendet", "Unter „Ausgeblendet“ holst du sie zurück.", "", "eye-off") + hiddenPanel(st) :
      empty("Noch keine Werte", dv.enabled === false ? "Das Gerät ist deaktiviert." : dv.type === "agent" ? "Sobald der Agent seinen ersten Bericht schickt, erscheinen hier die Checks." : "Die erste Abfrage läuft gleich. „Jetzt prüfen“ startet sie sofort.", "", "clock");
  }
  const groups = groupBy(checks, (c) => c.group || "Weitere");
  groups.sort(([a], [b]) => groupIndex(a) - groupIndex(b) || a.localeCompare(b, "de"));
  const summary = ckSummary(st, "cards");
  const notes = dvNotes(dv);
  const order = ["node", "storage", "guest", "port", "card", "toner"];
  return summary + notes + `<div class="ck-groups">` + groups.map(([g, list]) => {
    const bad = list.filter((c) => c.state === "crit" || c.state === "warn").length;
    const parts = groupBy(list, (c) => tableKind(c.key) || "card");
    parts.sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
    const inner = parts.map(([k, cs]) => k === "card" ? `<div class="ck-pad">${cardsGrid(cs, dv.id, {}, "more:" + g)}</div>`
      : k === "toner" ? `<div class="ck-pad">${KIND_VIEWS.toner(cs, dv)}</div>` : KIND_VIEWS[k](cs, dv)).join("");
    const cards = parts.reduce((n, [k, cs]) => n + (k === "card" ? cs.length : 0), 0);
    const wide = parts.some(([k]) => ["node", "guest", "port", "storage"].includes(k)) || cards > 4;
    const gb = groupModeBtn(st, g);
    return `<section class="panel flush ck-group ${wide ? "wide" : ""}" data-group="${esc(g)}"><div class="panel-head"><div class="panel-title">${esc(g)} <span class="muted small">${list.length}</span></div>${bad || gb ? `<div class="actions">${bad ? pill(`${bad} auffällig`, list.some((c) => c.state === "crit") ? "rose" : "amber") : ""}${gb}</div>` : ""}</div>${inner}</section>`;
  }).join("") + `</div>` + hiddenPanel(st);
}

// ckSummary: the counts line above the checks with the switch between list and cards.
function ckSummary(st, view) {
  const checks = st.checks || [];
  const counts = { ok: 0, info: 0, warn: 0, crit: 0, unknown: 0 };
  checks.forEach((c) => { const s = c.acked ? "ok" : c.state; counts[s in counts ? s : "unknown"]++; });
  const acked = checks.filter((c) => c.acked).length;
  const quiet = checks.filter((c) => c.mode === "quiet").length, fresh = checks.filter(isNew).length, gone = (st.vanished || []).length;
  const hidden = (st.hidden || []).filter((h) => !h.pending).length;
  return `<div class="ck-summary">${Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `<span class="flex" style="gap:6px"><span class="sdot ${SDOT[k]}"></span>${n} ${esc(k === "warn" && n !== 1 ? "Warnungen" : STATES[k][0])}</span>`).join("")}<span class="muted">· ${checks.length} ${checks.length === 1 ? "Check" : "Checks"}${acked ? ` · ${acked} quittiert` : ""}${fresh ? ` · ${fresh} neu` : ""}${gone ? ` · ${gone} verschwunden` : ""}${quiet ? ` · ${quiet} nur Anzeige` : ""}${hidden ? ` · ${hidden} ausgeblendet` : ""}</span>${view === "cards" ? `<span class="muted ck-hint">Für den Verlauf einen Check anklicken.</span>` : ""}${viewSeg(view)}</div>`;
}
const dvNotes = (dv) => (dv.notes ? `<div class="panel tight dv-notes"><span class="muted small">Notizen</span><div>${esc(dv.notes)}</div></div>` : "");

// ---------- service list (device overview, list view) ----------
// One row per check: state, name, a summary line with the current values, sparkline, since. Sections
// by monitoring mode (Überwacht / Nur Anzeige / Ausgeblendet); checked rows get a mode at once.
const VIEW_KEY = "pk95mon-ckview";
const ckViewMode = () => (lsGet(VIEW_KEY) === "cards" ? "cards" : "list");
const viewSeg = (cur) => `<div class="seg sv-view" role="group" aria-label="Darstellung">${[["list", "Liste", "list"], ["cards", "Kacheln", "apps"]].map(([k, l, ic]) => `<button type="button" data-ckview="${k}" data-fk="v:${k}" aria-pressed="${k === cur}">${icon(ic)}${l}</button>`).join("")}</div>`;
const svcSel = new Map(); // device id → Set of checked check keys (kept across the 30-s refresh)
const svcFilter = new Map(); // device id → {q, bad}
// svcBad: a check that needs a look – warn, crit, unknown, or quiet but would be warn/crit.
const svcBad = (c) => (["warn", "crit", "unknown"].includes(c.state) && !c.acked) || (isQuiet(c) && !!MUTED_TITLE[c.muted]);
const rxtxText = (rx, tx) => `↓ ${fmtVal(rx, "B/s")}  ↑ ${fmtVal(tx, "B/s")}`;
// svcSummary: the current values of a check as one line ({html, text}); a problem's reason comes first.
function svcSummary(c) {
  const k = c.key, fa = c.facts || {}, v = (n) => mval(c, n), has = (n) => isNum(v(n));
  const parts = [], msgSegs = c.msg && c.state === "ok" ? String(c.msg).split(" · ").filter(Boolean) : [];
  if (k.startsWith("snmp:if:")) {
    parts.push(PORT_ST[portState(c)][0]);
    if (fa.Geschwindigkeit) parts.push(fa.Geschwindigkeit);
    if (has("if.rx") || has("if.tx")) parts.push(rxtxText(v("if.rx"), v("if.tx")));
    if (has("if.errors") && v("if.errors") > 0) parts.push(`Fehler ${fmtVal(v("if.errors"), "1/s")}`);
    if (fa.Alias) parts.push(fa.Alias);
    if (has("poe.port") && v("poe.port") > 0) parts.push(`PoE ${fmtVal(v("poe.port"), "W")}`);
    if (fa.Nachbar) parts.push(`Nachbar ${fa.Nachbar}${fa["Nachbar-Port"] ? ` (${fa["Nachbar-Port"]})` : ""}`);
  } else if (updateCheck(k) || /^pve:(disk|zfs|repl|ha|ceph|cert):/.test(k + ":")) {
    // the collector's message already lists the values ("SMART PASSED · 36 °C · Verschleiß 3 % · …")
    parts.push(...String(c.msg || "").split(" · ").filter(Boolean));
  } else if (k.startsWith("pve:node:")) {
    // the node's message already holds CPU, RAM, load and uptime ("online · CPU 23 % · …")
    if (msgSegs.length) parts.push(...msgSegs);
    else {
      if (has("cpu.usage")) parts.push(`CPU ${fmtPct(v("cpu.usage"))}`);
      if (has("mem.usage")) parts.push(`RAM ${fmtPct(v("mem.usage"))}`);
      if (has("uptime")) parts.push(`Laufzeit ${fmtUptime(v("uptime"))}`);
    }
    if (v("mem.total") > 0) parts.push(`RAM ${ofTotal(v("mem.used"), v("mem.total"))}`);
    if (has("disk.usage")) parts.push(`Root ${fmtPct(v("disk.usage"))}`);
  } else if (/^(pve:(vm|ct)|docker:ct):/.test(k)) {
    if (msgSegs.length) parts.push(...msgSegs);
    else {
      if (has("guest.cpu")) parts.push(`CPU ${fmtPct(v("guest.cpu"))}`);
      if (has("guest.mem")) parts.push(`RAM ${fmtPct(v("guest.mem"))}`);
    }
    if (has("guest.netin") || has("guest.netout")) parts.push(`Netz ${rxtxText(v("guest.netin"), v("guest.netout"))}`);
  } else {
    const cv = cardValue(c);
    if (cv.rxtx) parts.push(rxtxText(cv.rxtx[0], cv.rxtx[1]));
    else if (cv.generic && !cv.word) {
      // generic checks list their values ("Spannung 230 V · Frequenz 50 Hz")
      for (const m of (c.metrics || []).filter((x) => isNum(x.v)).slice(0, 5)) parts.push(`${instLabel(m.n, m.i)} ${fmtVal(m.v, mUnit(m))}`);
    } else if (cv.sub && cv.sub.startsWith("Laufzeit")) parts.push(`Laufzeit ${cv.text}`, ...cv.sub.split(" · ").slice(1));
    else if (!cv.stateOnly) {
      // "1 % belegt", "Drehzahl 3.631 U/min", "63 % · 5,9 TiB frei von 16,0 TiB"
      const sub = cv.sub || "";
      if (/^[a-zäöü]/.test(sub)) parts.push(`${cv.text} ${sub}`);
      else if (sub && !/\d/.test(sub)) parts.push(`${sub} ${cv.text}`);
      else parts.push(cv.text, sub);
    }
    if ((cv.generic || cv.stateOnly) && !cv.fromMsg) parts.push(...msgSegs);
  }
  const why = c.state !== "ok" || (isQuiet(c) && MUTED_TITLE[c.muted]) ? reasonText(c) : "";
  // unique parts (spaces normalised: values use a narrow space before the unit, messages a normal one)
  const norm = (x) => String(x).replace(/[\s\u202f\u00a0]+/g, " ").trim().toLowerCase();
  const seen = new Set(String(why).split(" · ").map(norm).filter(Boolean)), rest = [];
  for (const p of parts.filter(Boolean).map(String)) if (!seen.has(norm(p))) { seen.add(norm(p)); rest.push(p); }
  const tone = isQuiet(c) ? "quiet" : c.acked ? "ok" : c.state;
  const html = [why ? `<span class="sv-why ${tone}">${reasonHTML(c)}</span>` : "", ...rest.map((p) => `<span>${esc(p)}</span>`)].filter(Boolean).join(`<span class="sv-dot" aria-hidden="true"> · </span>`);
  return { html: html || `<span class="muted">—</span>`, text: [why, ...rest].filter(Boolean).join(" · ") };
}
const svcSort = (list) => [...list].sort((a, b) => {
  const ga = a.group || "Weitere", gb = b.group || "Weitere";
  return groupIndex(ga) - groupIndex(gb) || ga.localeCompare(gb, "de") || byName(a, b);
});
const selBox = (attrs, label) => `<label class="sv-cb"><input type="checkbox" ${attrs} aria-label="${esc(label)}"></label>`;
// svcRow: one check; sel = the checked keys (null: no checkbox), mode: with the mode button.
// ackTag marks a check whose open alert is acknowledged.
const ackTag = (a) => (a && a.acked_by ? `<span class="tag ack-tag" title="${esc(ackSummary(a))}">${icon("check")}quittiert${a.ack_note ? ` ${icon("pencil", "sm")}` : ""}</span>` : "");
function svcRow(c, own, sel, mode, alert) {
  const devId = ckDev(own, c), uid = ckUid(c);
  const tone = cardTone(c), s = svcSummary(c), cv = cardValue(c), on = !!sel && sel.has(uid);
  const ackable = alert && !alert.ended && !alert.acked_by ? ` data-ack-id="${esc(alert.id)}"` : "";
  const box = sel && c.key !== REACH_KEY ? selBox(`data-sel="${esc(uid)}" data-fk="s:${esc(devId)}|${esc(c.key)}" ${on ? "checked" : ""}`, `${c.name} auswählen`) : "";
  return `<tr class="row-link sv-row st-${tone}${on ? " sel" : ""}" ${rowLink(devId, c)}${ackable} data-bad="${svcBad(c) ? 1 : ""}" data-q="${esc(lc([c.name, c.key, c.group, s.text].join(" ")))}">
    <td class="sv-sel">${box}</td><td class="sv-st">${ckPill(c)}${c.acked ? "" : ackTag(alert)}</td>
    <td class="sv-name">${ckLink(own, c, esc(c.name))}${pendingTag(c)}</td>
    <td class="sv-sum">${s.html}</td>
    <td class="spark-cell">${cv.spark ? sparkBox(devId, c.key, cv.spark, tone, "tspark") : ""}</td>
    <td class="sv-since">${sinceCell(c)}</td>
    <td class="act ck-act">${mode ? modeBtn(c) : ""}</td></tr>`;
}
// UPS_ROWS: the values of a UPS check (one with "ups.battery") shown as rows of their own below
// it in the service list – each with its value and sparkline, leading to the check page.
const UPS_ROWS = [["ups.battery", "Akku"], ["ups.runtime", "Restlaufzeit"], ["ups.load", "Last"], ["ups.power", "Leistung"],
  ["ups.input", "Eingangsspannung"], ["ups.output", "Ausgangsspannung"], ["ups.battery_voltage", "Akkuspannung"], ["temp", "Temperatur"]];
function upsRows(c, own) {
  if (!isNum(mval(c, "ups.battery"))) return "";
  const devId = ckDev(own, c), href = checkPath(devId, c.key), tone = cardTone(c), bad = svcBad(c) ? 1 : "";
  const base = lc([c.name, c.key, c.group].join(" "));
  const rows = [];
  for (const [n, label] of UPS_ROWS) {
    for (const m of (c.metrics || []).filter((x) => x.n === n && isNum(x.v))) {
      const name = m.i ? `${label} ${m.i}` : label, unit = mUnit(m);
      const val = n === "ups.runtime" && m.v >= 60 ? fmtUptime(m.v * 60) : fmtVal(m.v, unit);
      rows.push(`<tr class="row-link sv-row sv-sub st-${tone}" data-href="${href}" data-bad="${bad}" data-q="${esc(base + " " + lc(name))}">
        <td class="sv-sel"></td><td class="sv-st"></td>
        <td class="sv-name"><a class="row-main" href="${href}" data-go>${esc(name)}</a></td>
        <td class="sv-sum"><b class="sv-val">${esc(val)}</b></td>
        <td class="spark-cell">${sparkBox(devId, c.key, { names: [n], inst: m.i || "" }, tone, "tspark")}</td>
        <td class="sv-since"></td><td class="act"></td></tr>`);
    }
  }
  return rows.join("");
}
// svcHiddenRow: a check switched off by a rule (no values, so no link).
function svcHiddenRow(h, sel) {
  const uid = ckUid(h), on = !h.pending && sel.has(uid);
  return `<tr class="sv-row st-quiet sv-hid${on ? " sel" : ""}" data-bad="" data-q="${esc(lc([h.name, h.key, h.group].join(" ")))}">
    <td class="sv-sel">${h.pending ? "" : selBox(`data-sel="${esc(uid)}" data-fk="s:|${esc(uid)}" ${on ? "checked" : ""}`, `${h.name || h.key} auswählen`)}</td>
    <td class="sv-st">${pill("Ausgeblendet")}</td>
    <td class="sv-name">${esc(h.name || h.key)}</td>
    <td class="sv-sum"><span class="mono t-sub">${esc(h.key)}</span>${h.pending ? `<span class="sv-dot"> · </span><span>Erscheint mit der nächsten Abfrage wieder</span>` : ""}</td>
    <td class="spark-cell"></td><td class="sv-since"></td>
    <td class="act">${h.pending ? "" : `<button class="btn gray sm" type="button" data-unhide="${esc(uid)}" data-fk="u:${esc(uid)}" aria-label="${esc(h.name || h.key)} wieder anzeigen">${icon("eye")} Wieder anzeigen</button>`}</td></tr>`;
}
// svcVanishedRow: a check of the inventory the device no longer reports (its history stays).
function svcVanishedRow(v, own) {
  const devId = ckDev(own, v), uid = ckUid(v);
  return `<tr class="row-link sv-row st-unknown sv-gone" data-href="${checkPath(devId, v.key)}" data-bad="1" data-q="${esc(lc([v.name, v.key, v.group].join(" ")))}">
    <td class="sv-sel"></td><td class="sv-st">${pill("Verschwunden", "amber")}</td>
    <td class="sv-name"><a class="row-main" href="${checkPath(devId, v.key)}" data-go data-fk="r:${esc(uid)}">${esc(v.name || v.key)}</a></td>
    <td class="sv-sum"><span>zuletzt gesehen <span title="${esc(fmtTime(v.last, true))}">${esc(fmtAgo(v.last))}</span></span><span class="sv-dot"> · </span><span class="mono t-sub">${esc(v.key)}</span></td>
    <td class="spark-cell"></td><td class="sv-since"></td>
    <td class="act"><div class="flex nowrap">${v.key.startsWith("disk:") ? `<button class="btn gray sm" type="button" data-removable="${esc(uid)}" data-fk="usb:${esc(uid)}" title="Ein Wechseldatenträger (USB-Festplatte) darf fehlen: kein Alarm, solange er nicht angesteckt ist" aria-label="${esc(v.name || v.key)} ist ein Wechseldatenträger">${icon("usb")} Wechseldatenträger</button>` : ""}<button class="btn gray sm" type="button" data-remove="${esc(uid)}" data-fk="rm:${esc(uid)}" aria-label="${esc(v.name || v.key)} aus der Inventur entfernen">${icon("trash")} Entfernen</button></div></td></tr>`;
}
// svcRows: the rows of a section under group headings ("System 5"), each heading with a checkbox for its group.
function svcRows(list, rowFn, selectable) {
  return groupBy(svcSort(list), (c) => c.group || "Weitere").map(([g, cs]) => {
    const bad = cs.filter((c) => c.state === "crit" || c.state === "warn").length;
    return `<tr class="sv-gh"><td class="sv-sel">${selectable ? selBox("data-selg", `Alle in ${g} auswählen`) : ""}</td><td colspan="6"><span class="sv-gname">${esc(g)}</span> <span class="muted">${cs.length}</span>${bad ? " " + pill(`${bad} auffällig`, cs.some((c) => c.state === "crit") ? "rose" : "amber") : ""}</td></tr>` + cs.map(rowFn).join("");
  }).join("");
}
function svcSection({ id, title, ic, count, sub = "", rows, open = true, selectable = true, extra = "", cls = "", attrs = "" }) {
  return `<details class="panel flush sp sv-sec ${cls}" data-keep="sv:${esc(id)}" ${attrs} ${open ? "open" : ""}><summary><span class="sp-title">${icon(ic)}<span>${title}</span> <span class="sv-n">(${count})</span></span>${sub ? `<span class="muted small sv-sub">${sub}</span>` : ""}${icon("chevron-down", "sp-chev")}</summary>${extra}
    <div class="table-wrap"><table class="sv-table"><thead><tr><th class="sv-sel">${selectable ? selBox("data-sela", `Alle in ${title} auswählen`) : ""}</th><th>Zustand</th><th>Dienst</th><th>Zusammenfassung</th><th class="spark-h" title="Verlauf der letzten 6 Stunden">6 Std.</th><th>Seit</th><th><span class="sr-only">Aktionen</span></th></tr></thead>
    <tbody>${rows}<tr class="sv-none" hidden><td colspan="7" class="muted small">Keine Treffer.</td></tr></tbody></table></div></details>`;
}
// svcList renders the device overview as a service list; st holds the checks of its attached
// devices, too (fullView), alerts their alerts.
function svcList(dv, st, alerts = []) {
  const checks = st.checks || [], hid = st.hidden || [];
  if (!checks.length && !hid.length && !(st.vanished || []).length) return checksView(dv, st);
  const sel = svcSel.get(dv.id) || new Set();
  const known = new Set([...checks.map(ckUid), ...hid.filter((h) => !h.pending).map(ckUid)]);
  for (const k of [...sel]) if (!known.has(k)) sel.delete(k);
  svcSel.set(dv.id, sel);
  const f = svcFilter.get(dv.id) || { q: "", bad: false };
  const mon = checks.filter((c) => !isQuiet(c)), qu = checks.filter((c) => c.mode === "quiet"), nw = checks.filter(isNew);
  const van = st.vanished || [], off = hid.filter((h) => !h.pending).length;
  const nBad = checks.filter(svcBad).length;
  const open = new Map(alerts.filter((a) => !a.ended).map((a) => [alertUid(a, dv.id), a]));
  const row = (c) => svcRow(c, dv.id, sel, true, open.get(ckUid(c))) + upsRows(c, dv.id);
  const tools = `<div class="sv-tools"><input type="search" data-svq data-fk="svq" value="${esc(f.q)}" placeholder="Dienste filtern …" aria-label="Dienste filtern" autocomplete="off">
    <div class="seg" role="group" aria-label="Nach Zustand filtern"><button type="button" data-svb="" data-fk="svb:0" aria-pressed="${!f.bad}">Alle</button><button type="button" data-svb="1" data-fk="svb:1" aria-pressed="${!!f.bad}">Auffällig${nBad ? ` (${nBad})` : ""}</button></div></div>`;
  const secs = [
    nw.length ? svcSection({ id: "new", title: "Neu gefunden", ic: "sparkles", count: nw.length, sub: "noch nicht übernommen – lösen keinen Alarm aus", rows: svcRows(nw, row, true), cls: "sv-new",
      extra: `<div class="sv-sec-act"><button class="btn sm" type="button" data-accept-all data-fk="acc-all">${icon("check")} Alle übernehmen</button><span class="muted small">Oder einzelne anhaken und „Nur anzeigen“ oder „Ausblenden“ wählen.</span></div>` }) : "",
    van.length ? svcSection({ id: "vanished", title: "Verschwunden", ic: "warn", count: van.length, sub: "meldet das Gerät nicht mehr", rows: svcRows(van, (v) => svcVanishedRow(v, dv.id), false), selectable: false, cls: "sv-van",
      extra: `<div class="sv-sec-act"><button class="btn gray sm" type="button" data-remove-all data-fk="rm-all">${icon("trash")} Alle entfernen</button><span class="muted small">Entfernte Dienste gelten als neu, wenn sie wieder auftauchen.</span></div>` }) : "",
    mon.length ? svcSection({ id: "alert", title: "Überwachte Dienste", ic: "bell", count: mon.length, sub: "lösen bei Problemen Alarme aus", rows: svcRows(mon, row, true) }) : "",
    qu.length ? svcSection({ id: "quiet", title: "Nur Anzeige", ic: "eye", count: qu.length, sub: "werden aufgezeichnet, lösen aber keinen Alarm aus", rows: svcRows(qu, row, true) }) : "",
    hid.length ? svcSection({ id: "off", title: "Ausgeblendet", ic: "eye-off", count: off, sub: "werden nicht angezeigt und nicht aufgezeichnet", rows: svcRows(hid, (h) => svcHiddenRow(h, sel), true), open: false }) : "",
  ].join("");
  const bulk = `<div class="sv-bulk" data-sv-bulk role="region" aria-label="Ausgewählte Dienste" hidden><span class="sv-bulk-n" data-sv-n aria-live="polite"></span>
    ${RULE_MODES.map(([m, , ic, sub]) => `<button class="btn ${m === "alert" ? "" : "gray"} sm" type="button" data-bulk="${m}" data-fk="b:${m}" title="${esc(sub)}">${icon(ic)} ${esc(RULE_MODE_SHORT[m])}</button>`).join("")}
    <button class="btn gray sm" type="button" data-bulk-ack data-fk="b:ack" title="Keine Erinnerungen mehr, bis es schlimmer wird">${icon("check")} Quittieren</button>
    <button class="btn ghost sm" type="button" data-bulk-clear data-fk="b:clear">Auswahl aufheben</button></div>`;
  return ckSummary(st, "list") + dvNotes(dv) + tools + secs + bulk;
}
// applySvFilter shows the rows matching the search words (all of them, in name, key, group or
// summary) and, with "Auffällig", only the checks that need a look; empty group headings hide.
function applySvFilter(root, f) {
  const words = lc(f.q).trim().split(/\s+/).filter(Boolean);
  qsa(".sv-sec", root).forEach((sec) => {
    let any = 0, gh = null, n = 0;
    const close = () => { if (gh) gh.hidden = n === 0; };
    qsa("tbody > tr", sec).forEach((tr) => {
      if (tr.classList.contains("sv-gh")) { close(); gh = tr; n = 0; return; }
      if (!tr.classList.contains("sv-row")) return;
      const show = words.every((w) => tr.dataset.q.includes(w)) && (!f.bad || tr.dataset.bad === "1");
      tr.hidden = !show;
      if (show) { n++; any++; }
    });
    close();
    const none = qs("tr.sv-none", sec);
    if (none) none.hidden = any > 0;
  });
}
// groupRowsOf: the check rows under a group heading (up to the next heading).
function groupRowsOf(gh) {
  const out = [];
  for (let tr = gh.nextElementSibling; tr && tr.classList.contains("sv-row"); tr = tr.nextElementSibling) out.push(tr);
  return out;
}
// syncSel brings checkboxes, headings and the action bar in line with the checked keys.
function syncSel(root, sel) {
  const boxOf = (tr) => qs("input[data-sel]", tr);
  qsa("tr.sv-row", root).forEach((tr) => { const b = boxOf(tr); if (b) { b.checked = sel.has(b.dataset.sel); tr.classList.toggle("sel", b.checked); } });
  const mark = (box, rows) => {
    const bs = rows.filter((tr) => !tr.hidden).map(boxOf).filter(Boolean), on = bs.filter((b) => b.checked).length;
    box.checked = bs.length > 0 && on === bs.length;
    box.indeterminate = on > 0 && on < bs.length;
    box.disabled = bs.length === 0;
  };
  qsa("input[data-selg]", root).forEach((b) => mark(b, groupRowsOf(b.closest("tr"))));
  qsa("input[data-sela]", root).forEach((b) => mark(b, qsa("tr.sv-row", b.closest("table"))));
  const bar = qs("[data-sv-bulk]", root);
  if (bar) {
    bar.hidden = sel.size === 0;
    qs("[data-sv-n]", bar).textContent = `${sel.size} ${sel.size === 1 ? "Dienst" : "Dienste"} ausgewählt:`;
    // "Quittieren" only for checked checks with an open, unacknowledged alert
    const ack = qs("[data-bulk-ack]", bar), n = qsa("tr.sv-row[data-ack-id]", root).filter((tr) => { const b = qs("input[data-sel]", tr); return b && sel.has(b.dataset.sel); }).length;
    if (ack) { ack.hidden = n === 0; ack.lastChild.textContent = n > 1 ? ` Quittieren (${n})` : " Quittieren"; }
  }
}

// ---------- alerts table (alerts page, device tab and check page) ----------
// dayLabel names the day of a time: "Heute", "Gestern" or "Di., 08.12.2026".
function dayLabel(ts) {
  const d = new Date(ts * 1000), t = new Date(), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const n = Math.round((day(t) - day(d)) / 864e5);
  return n === 0 ? "Heute" : n === 1 ? "Gestern" : d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
}
// alertSpan is the period of an alert below the heading of its first day: "06:05 – 06:25".
function alertSpan(a) {
  const hm = (ts) => fmtTime(ts).slice(-5);
  if (!a.ended) return `seit ${hm(a.started)}`;
  return `${hm(a.started)} – ${dayLabel(a.started) === dayLabel(a.ended) ? hm(a.ended) : fmtTime(a.ended)}`;
}
// An ended alert is shown as it was at its worst: a critical one often ends as a warning.
const alertWorst = (a) => (a.ended && a.crit_from ? { severity: "crit", message: a.crit_message } : a);
const alertWord = (a) => (a.check_key === "reach" ? "Offline" : alertWorst(a).severity === "crit" ? "Kritisch" : "Warnung");

// alertsTable shows alerts like the problems of the dashboard. opts.mode "open" and "acked" group
// the active alerts by state (offline, critical, warning), "all" is the history by day. device and
// check false leave out these columns; scroll keeps a long list inside the table; foot (the pages) goes below it.
function alertsTable(list, opts) {
  const now = nowSec(), mode = opts.mode || "all", hasDev = !!opts.device, hasCheck = opts.check !== false;
  const devs = new Map(((state.ov && state.ov.devices) || []).map((d) => [d.id, d]));
  const cols = [["st", "Status"], hasDev && ["dev", "Gerät"], hasCheck && ["name", "Dienst"], ["msg", "Meldung"],
    ...(mode === "all" ? [["when", "Zeit"], ["dur", "Dauer"]] : [["when", "Seit"]]), mode === "acked" && ["ack", "Quittiert"]].filter(Boolean);
  const line = (a) => {
    const off = a.check_key === "reach", href = off && hasDev ? `/devices/${enc(a.device_id)}` : alertHref(a), name = off ? "Gerät nicht erreichbar" : a.check_name || a.check_key;
    const label = esc(`${a.device_name} · ${off ? "Erreichbarkeit" : name}`), running = mode === "all" && !a.ended;
    const acked = a.acked_by ? `<div>${esc(a.acked_by)}</div><div class="t-sub">${esc(ackWhen(a))}</div>${ackNoteHTML(a)}` : "";
    const cell = {
      st: pill(alertWord(a), off || alertWorst(a).severity === "crit" ? "rose" : "amber", running, running),
      dev: `<a href="/devices/${enc(a.device_id)}" data-go class="dash-dev">${icon(devIcon(devs.get(a.device_id) || {}), "sm")}<b>${esc(a.device_name)}</b></a>`,
      name: `<a class="t-main row-main" href="${href}" data-go>${esc(name)}</a>`,
      msg: `<div class="ds-clamp" title="${esc(alertWorst(a).message || "")}">${esc(alertWorst(a).message || "")}</div>${mode === "all" && a.acked_by ? `<div class="t-sub">Quittiert von ${esc(a.acked_by)} am ${esc(fmtTime(a.acked_at, true))}</div>${ackNoteHTML(a)}` : ""}`,
      when: `<span title="${esc(`Beginn ${fmtTime(a.started, true)}${a.ended ? `, Ende ${fmtTime(a.ended, true)}` : ""}`)}">${esc(mode === "all" ? alertSpan(a) : fmtSince(a.started))}</span>`,
      dur: running ? `<b>läuft noch</b>` : esc(fmtUptime((a.ended || now) - a.started)),
      ack: `<span title="Quittiert am ${esc(fmtTime(a.acked_at, true))}">${acked}</span>`,
    };
    const act = a.ended ? "" : a.acked_by
      ? `<button class="ib" type="button" data-unack="${esc(a.id)}" title="Quittierung aufheben – der Alarm zählt wieder als offen" aria-label="Quittierung aufheben: ${label}">${icon("restore")}</button>`
      : `<button class="ib" type="button" data-ack="${esc(a.id)}" data-ack-label="${label}" title="Quittieren" aria-label="${label} quittieren">${icon("check")}</button>`;
    return `<tr${hasCheck ? ` class="row-link" data-href="${href}"` : ""}>${cols.map(([k, l]) => td(l, cell[k], "ds-" + k)).join("")}<td class="act">${act}</td></tr>`;
  };
  const groups = mode === "all" ? groupBy(list, (a) => dayLabel(a.started)).map(([l, g]) => [l, "", g])
    : [["Offline", "error"], ["Kritisch", "error"], ["Warnung", "warning"]].map(([w, dot]) => [w, dot, list.filter((a) => alertWord(a) === w).sort((x, y) => y.started - x.started)]).filter(([, , g]) => g.length);
  const table = `<table class="dash-tab al-tab"><thead><tr>${cols.map(([k, l]) => `<th class="al-${k}">${l}</th>`).join("")}<th class="al-act"><span class="sr-only">Aktion</span></th></tr></thead>
    ${groups.map(([l, dot, g]) => `<tbody><tr class="ds-group"><th colspan="${cols.length + 1}" scope="rowgroup">${dot ? `<span class="sdot ${dot}" aria-hidden="true"></span>` : ""}${esc(l)}${dot ? ` <span class="muted">${g.length}</span>` : ""}</th></tr>${g.map(line).join("")}</tbody>`).join("")}</table>`;
  const foot = opts.foot || "";
  return `<div class="panel flush al-panel">${opts.scroll ? `<div class="dash-scroll al-scroll" tabindex="0" role="region" aria-label="Alarme">${table}</div>` : table}${foot}</div>`;
}

// pagerHTML is the line below a paged list; r is the answer of the API.
function pagerHTML(r, noun) {
  const btn = (p, label, ic, after) => `<button class="btn gray sm" type="button" data-pg="${p}" data-pg-k="${label}" ${p < 1 || p > r.pages || p === r.page ? "disabled" : ""}>${after ? "" : icon(ic)}${label}${after ? icon(ic) : ""}</button>`;
  return `<nav class="pager" aria-label="Seiten"><span class="pg-info">${fmtNum(r.total, 0)} ${noun}${r.keep_days ? ` · <a href="/settings#general" data-go title="In den Einstellungen ändern">${fmtNum(r.keep_days, 0)} Tage aufbewahrt</a>` : ""}</span>
    ${r.pages > 1 ? `<span class="pg-btns">${r.page > 2 ? btn(1, "Neueste", "chevron-left") : ""}${btn(r.page - 1, "Neuere", "chevron-left")}<span class="pg-n" aria-live="polite">Seite ${fmtNum(r.page, 0)} von ${fmtNum(r.pages, 0)}</span>${btn(r.page + 1, "Ältere", "chevron-right", true)}</span>` : ""}</nav>`;
}

// pagedList shows a list of the API in pages of 100, newest first. o: url() without the paging, key
// and noun of the entries, html(list, foot), emptyHTML(), bind(), alive() and moved(page), called
// when another page is shown. load(page) shows a page, jump("2026-12-08") the one with that day.
function pagedList(box, o) {
  let page = 1, busy = 0, seq = 0;
  const show = async (p, at) => {
    const my = ++seq;
    busy++;
    let r;
    try { r = await GET(`${o.url()}&limit=100&${at ? `at=${at}` : `page=${p}`}`); } finally { busy--; }
    if (!o.alive() || my !== seq) return null;
    const list = r[o.key] || [], old = qs(".al-scroll", box), same = !at && r.page === page && !!old, top = old ? old.scrollTop : 0;
    // the focus stays on the same control of the new list
    const act = box.contains(document.activeElement) ? document.activeElement : null;
    const ev = act && act.closest("[data-ev]");
    const sel = !act ? "" : act.dataset.pgK ? `[data-pg-k="${act.dataset.pgK}"]:not(:disabled)` : act.dataset.ack ? `[data-ack="${act.dataset.ack}"]` : act.dataset.unack ? `[data-unack="${act.dataset.unack}"]` : ev ? `[data-ev="${ev.dataset.ev}"] [data-ev-open]` : "";
    page = r.page;
    box.innerHTML = list.length ? o.html(list, pagerHTML(r, o.noun)) : o.emptyHTML();
    const sc = qs(".al-scroll", box);
    if (same && sc) sc.scrollTop = top;
    const back = act && ((sel && qs(sel, box)) || sc);
    if (back) back.focus({ preventScroll: true });
    if (!same && old && box.getBoundingClientRect().top < 64) box.scrollIntoView({ block: "start" }); // where the page scrolls, not the table
    o.bind();
    qsa("[data-pg]", box).forEach((b) => b.onclick = () => show(Number(b.dataset.pg)).catch(toastErr)); // not run(): a disabled button loses the focus
    if (!same && o.moved) o.moved(page, !!at);
    return list;
  };
  return {
    load: (p) => show(p, 0),
    refresh: () => show(page, 0),
    // tick is the refresh by the timer: only the first page, older ones would move under the reader
    tick: () => (page === 1 && !busy ? show(1, 0) : null),
    async jump(day) {
      const [y, m, d] = day.split("-").map(Number), from = new Date(y, m - 1, d).getTime() / 1000, want = dayLabel(from);
      const list = await show(0, new Date(y, m - 1, d + 1).getTime() / 1000);
      if (!list || !list.length) return;
      // the heading of the day, or of the next older day with entries
      const heads = qsa(".ds-group", box), ts = list.map((x) => x.ts || x.started), older = ts.find((t) => t < from + 86400);
      const label = older === undefined ? "" : dayLabel(older), head = heads.find((h) => h.textContent.trim() === label);
      const sc = qs(".al-scroll", box);
      if (head && sc && sc.scrollHeight > sc.clientHeight) sc.scrollTop += head.parentElement.getBoundingClientRect().top - sc.getBoundingClientRect().top - 34;
      else if (head) head.scrollIntoView({ block: "start" });
      if (label !== want) toast(label ? `Für ${want} gibt es nichts – hier geht es mit ${label} weiter.` : `So weit zurück gibt es nichts – das sind die ältesten ${o.noun}.`);
    },
  };
}
// jumpField is the date field that jumps to a day in a paged list.
const jumpField = (hidden) => `<label class="pg-date" ${hidden ? "hidden" : ""}><span>Zum Datum</span><input type="date" data-jump></label>`;
function bindJump(el, jump) {
  const i = qs("[data-jump]", el), d = new Date(), p = (x) => String(x).padStart(2, "0");
  i.max = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  // while a year is typed the field passes 0002, 0020 and 0202
  i.onchange = () => { if (i.value >= "2000" && i.value <= i.max) jump(i.value).catch(toastErr); };
  return i;
}

// alertsBlock loads alerts into box: the active ones always completely, the history in pages.
async function alertsBlock(box, query, opts, alive) {
  if (!box.innerHTML.trim()) box.innerHTML = loadingPanel();
  const emptyHTML = () => empty(opts.emptyTitle, opts.emptyText || "", "", "bell");
  if (opts.mode !== "open" && opts.mode !== "acked") {
    const pl = pagedList(box, { url: () => `/api/alerts?${query}`, key: "alerts", noun: "Alarme", alive, emptyHTML, moved: opts.moved,
      html: (list, foot) => alertsTable(list, { ...opts, foot }), bind: () => { bindAck(box, pl.refresh); bindRowLinks(box); } });
    await pl.load(opts.page || 1);
    return pl;
  }
  const refresh = async () => {
    let list = [], r;
    do {
      r = await GET(`/api/alerts?${query}&limit=500${list.length ? `&before=${enc(list[list.length - 1].id)}` : ""}`);
      if (!alive()) return;
      list = list.concat(r.alerts || []);
    } while (r.more && (r.alerts || []).length);
    const was = qs(".al-scroll", box), top = was ? was.scrollTop : 0, focused = !!was && document.activeElement === was;
    box.innerHTML = list.length ? alertsTable(list, opts) : emptyHTML();
    const sc = qs(".al-scroll", box);
    if (sc) { sc.scrollTop = top; if (focused) sc.focus({ preventScroll: true }); }
    bindAck(box, refresh);
    bindRowLinks(box);
  };
  await refresh();
  return { refresh, tick: refresh };
}

// ---------- thresholds editor (device settings and global settings) ----------
function splitMetric(s) { const i = String(s || "").indexOf(":"); return i < 0 ? [s || "", ""] : [s.slice(0, i), s.slice(i + 1)]; }
function thrText(t) {
  if (!t) return "";
  const [n] = splitMetric(t.metric), u = metricUnitOf(n), op = t.below ? "≤" : "≥";
  const parts = [];
  if (t.disabled) return "aus";
  if (isNum(t.warn)) parts.push(`Warnung ${op} ${fmtVal(t.warn, u)}`);
  if (isNum(t.crit)) parts.push(`Kritisch ${op} ${fmtVal(t.crit, u)}`);
  if (t.count > 1) parts.push(`nach ${t.count} Werten`);
  return parts.join(" · ") || "keine Grenze";
}
// belowGlobal are the thresholds that apply where none is set here: those of the Zentrale, then the defaults.
const belowGlobal = (set) => [...(set.central_thresholds || []), ...(set.defaults || [])];
function findThr(list, metric) {
  const [n] = splitMetric(metric);
  return (list || []).find((t) => t.metric === metric) || (list || []).find((t) => t.metric === n) || null;
}

// thresholdEditor: rows {metric (name[:instance]), warn, crit, below, count, disabled}; effective(metric) returns the fallback.
// It lists the thresholds; adding or changing one opens a dialog with the form and a preview chart
// of the metric's history (of all devices, of device or of the devices of profile) with the limits
// drawn in, see thrPreview. With save(list) (returns the stored list) every change is stored at
// once; without, read() returns the list for the form around it.
function thresholdEditor(box, rows, effective, fallbackText, { device = "", profile = "", empty = "Keine eigenen Schwellwerte – es gelten die Standardwerte.", save = null } = {}) {
  let list = (rows || []).map((t) => ({ ...t }));
  const prev = { range: "7d", cache: new Map(), device, profile };
  const names = Object.keys(METRIC_LABELS);
  const row = (t, i) => {
    const [n, inst] = splitMetric(t.metric);
    const opts = (names.includes(n) || !n ? names : [n, ...names]).map((k) => `<option value="${esc(k)}" data-sub="${esc(k)}" ${k === n ? "selected" : ""}>${esc(metricLabel(k))}</option>`).join("");
    const eff = effective(t.metric || n);
    const unit = metricUnitOf(n);
    const numF = (k, label, v) => `<div class="field" data-field="thresholds.${i}.${k}"><label class="fl" for="th-${i}-${k}">${label}${unit ? ` (${esc(unit)})` : ""}</label><input type="number" step="any" id="th-${i}-${k}" data-k="${k}" value="${isNum(v) ? esc(v) : ""}" placeholder="${eff && isNum(eff[k]) ? esc(eff[k]) : "—"}"><span class="err" hidden></span></div>`;
    return `<div class="ed-row th-row" data-i="${i}"><div class="ed-grid th-grid">
        <div class="field span2" data-field="thresholds.${i}.metric"><label class="fl" for="th-${i}-name">Messwert</label><select id="th-${i}-name" data-k="name">${opts}</select><span class="err" hidden></span></div>
        <div class="field" data-field="thresholds.${i}.instance"><label class="fl" for="th-${i}-inst">Instanz</label><input type="text" id="th-${i}-inst" data-k="inst" class="mono" value="${esc(inst)}" placeholder="alle" autocomplete="off" spellcheck="false"><span class="err" hidden></span></div>
        ${numF("warn", "Warnung", t.warn)}${numF("crit", "Kritisch", t.crit)}
        <div class="field" data-field="thresholds.${i}.count"><label class="fl" for="th-${i}-count">Anzahl</label><input type="number" min="1" id="th-${i}-count" data-k="count" value="${t.count > 1 ? esc(t.count) : ""}" placeholder="${eff && eff.count > 1 ? esc(eff.count) : "1"}"><span class="err" hidden></span></div>
        <div class="field cbf span2 th-checks" data-field="thresholds.${i}.below"><label class="check"><input type="checkbox" data-k="below" ${t.below ? "checked" : ""}><span>unterhalb</span></label><label class="check"><input type="checkbox" data-k="disabled" ${t.disabled ? "checked" : ""}><span>deaktiviert</span></label><span class="err" hidden></span></div>
      </div>
      <div class="th-def t-sub">${eff ? `${esc(fallbackText)}: ${esc(thrText(eff))}` : "Ohne Standardwert – nur diese Grenze gilt."}</div>
      <div class="th-prev" data-prev></div></div>`;
  };
  // readRow reads the form of a threshold (the row in the dialog)
  const readRow = (el) => {
    const g = (k) => { const x = qs(`[data-k="${k}"]`, el); return x.type === "checkbox" ? x.checked : x.value.trim(); };
    const num = (k) => { const v = g(k).replace(",", "."); return v === "" || !isFinite(v) ? undefined : Number(v); };
    const inst = g("inst");
    const t = { metric: g("name") + (inst ? ":" + inst : "") };
    const w = num("warn"), c = num("crit"), cnt = num("count");
    if (w !== undefined) t.warn = w;
    if (c !== undefined) t.crit = c;
    if (g("below")) t.below = true;
    if (cnt > 1) t.count = Math.round(cnt);
    if (g("disabled")) t.disabled = true;
    return t;
  };
  const copy = (l) => (l || []).map((t) => ({ ...t }));
  const dash = `<span class="muted">–</span>`;
  const limit = (t, k) => {
    if (t.disabled || !isNum(t[k])) return dash;
    return `${t.below ? "≤" : "≥"} ${esc(fmtVal(t[k], metricUnitOf(splitMetric(t.metric)[0])))}`;
  };
  // draw shows the thresholds as a list; adding and changing one happens in a dialog
  const draw = () => {
    box.innerHTML = (list.length ? `<div class="table-wrap"><table class="resp th-list"><thead><tr><th>Messwert</th><th>Instanz</th><th>Warnung</th><th>Kritisch</th><th>Anzahl</th><th><span class="sr-only">Aktion</span></th></tr></thead><tbody>${list.map((t, i) => {
      const [n, inst] = splitMetric(t.metric), label = metricLabel(n);
      return `<tr class="${t.disabled ? "th-off" : ""}"><td data-l="Messwert"><b>${esc(label)}</b> <span class="muted mono small">${esc(n)}</span>${t.disabled ? ` ${pill("Deaktiviert")}` : ""}${t.below && !t.disabled ? `<div class="t-sub">schlecht, wenn der Wert kleiner ist</div>` : ""}</td>
        <td data-l="Instanz">${inst ? `<span class="mono">${esc(inst)}</span>` : `<span class="muted">alle</span>`}</td>
        <td data-l="Warnung">${limit(t, "warn")}</td><td data-l="Kritisch">${limit(t, "crit")}</td>
        <td data-l="Anzahl">${t.count > 1 && !t.disabled ? `${esc(t.count)} Werte` : dash}</td>
        <td class="act"><button class="ib" type="button" data-th-edit="${i}" title="Bearbeiten" aria-label="${esc(label)} bearbeiten">${icon("pencil")}</button><button class="ib red" type="button" data-th-del="${i}" title="Entfernen" aria-label="${esc(label)} entfernen">${icon("trash")}</button></td></tr>`;
    }).join("")}</tbody></table></div>` : `<div class="muted small">${esc(empty)}</div>`) +
      `<div class="flex mt"><button class="btn gray sm" type="button" data-th-add>${icon("plus")} Schwellwert hinzufügen</button>${save ? "" : `<span class="muted small">Wird mit „Speichern“ übernommen.</span>`}</div>`;
    qs("[data-th-add]", box).onclick = () => dialog(null);
    qsa("[data-th-edit]", box).forEach((b) => b.onclick = () => dialog(+b.dataset.thEdit));
    qsa("[data-th-del]", box).forEach((b) => b.onclick = async () => {
      const i = +b.dataset.thDel, t = list[i], next = list.filter((_, j) => j !== i);
      if (!save) { list = next; draw(); return; }
      const eff = effective(t.metric);
      if (!(await confirmDialog({ title: `Schwellwert „${metricLabel(splitMetric(t.metric)[0])}“ entfernen?`, button: "Entfernen",
        text: eff ? `Danach gilt: ${esc(thrText(eff))} (${esc(fallbackText === "Standard" ? "Standard" : "nächste Stufe")}).` : "Danach gilt für diesen Messwert keine Grenze." }))) return;
      await run(b, async () => { list = copy(await save(next)); draw(); }, "Schwellwert entfernt.");
    });
  };
  // dialog adds a threshold (i == null) or changes threshold i: the form with the preview chart
  const dialog = (i) => {
    const add = i == null, idx = add ? list.length : i;
    let t;
    if (add) {
      const used = new Set(list.map((x) => x.metric));
      const n = ["disk.usage", "cpu.usage", "mem.usage", "ping.rtt"].find((x) => !used.has(x)) || "disk.usage";
      const eff = effective(n);
      t = { metric: n, below: eff ? !!eff.below : false };
    } else t = { ...list[i] };
    const button = add ? "Hinzufügen" : "Übernehmen";
    const d = openDialog(`<form method="dialog" novalidate>
      <div class="dlg-head"><span class="dlg-ic">${icon(add ? "plus" : "pencil")}</span><div class="grow"><div class="dlg-title">${add ? "Schwellwert hinzufügen" : "Schwellwert bearbeiten"}</div>
        <p class="dlg-text">Leere Felder übernehmen den Wert der nächsten Stufe. „Unterhalb“: schlecht, wenn der Wert kleiner ist. „Anzahl“: so viele Werte in Folge, bevor der Zustand wechselt.</p></div></div>
      <div class="dlg-body"><div class="form-error" hidden></div><div data-th-form></div></div>
      <div class="dlg-foot"><span class="spacer"></span><button class="btn gray" type="button" data-cancel>Abbrechen</button><button class="btn" type="submit">${button}</button></div></form>`, "xwide th-dlg");
    const form = qs("form", d), slot = qs("[data-th-form]", d);
    const mount = (focus) => {
      slot.innerHTML = row(t, idx);
      const el = qs(".th-row", slot), sel = qs('[data-k="name"]', el);
      searchSelect(sel, { title: "Messwert", placeholder: "Messwert suchen …" });
      sel.onchange = () => {
        t = readRow(el);
        const eff = effective(t.metric);
        if (eff) { if (eff.below) t.below = true; else delete t.below; }
        mount(true);
      };
      thrPreview(el, prev);
      if (focus) { const b = qs(".ss-btn", el); if (b) b.focus(); }
    };
    mount(false);
    qs("[data-cancel]", d).onclick = () => d.close();
    form.onsubmit = async (e) => {
      e.preventDefault();
      const nt = readRow(qs(".th-row", slot)), next = copy(list);
      if (add) next.push(nt); else next[i] = nt;
      showErrors(d, null);
      if (next.some((x, j) => j !== idx && x.metric === nt.metric)) {
        showErrors(d, Object.assign(new Error("Diesen Schwellwert gibt es schon."), { fields: { [`thresholds.${idx}.metric`]: "Für diesen Messwert und diese Instanz gibt es schon einen Schwellwert – bearbeite ihn in der Liste." } }));
        return;
      }
      if (!save) { list = next; draw(); d.close(); return; }
      const btn = qs('button[type="submit"]', d);
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> ${button}`;
      try {
        list = copy(await save(next));
        draw();
        d.close();
        toast(add ? "Schwellwert hinzugefügt." : "Schwellwert gespeichert.");
      } catch (err) { showErrors(d, err); } finally { btn.disabled = false; btn.textContent = button; }
    };
    if (add) { const b = qs(".ss-btn", d); if (b) b.click(); } // choose the metric first
  };
  draw();
  return { read() { return copy(list).filter((t) => t.metric); }, set(r) { list = copy(r); draw(); } };
}

// ---------- threshold preview (chart under a threshold row) ----------
const PREV_RANGES = [["24h", "24 Std.", "24 Stunden"], ["7d", "7 Tage", "7 Tagen"], ["30d", "30 Tage", "30 Tagen"]];
// rowLimits reads the limits of a threshold row as they would apply: the typed values (an empty
// field is no limit); with both empty the fallback of the placeholders, marked as such.
function rowLimits(el) {
  const g = (k) => qs(`[data-k="${k}"]`, el);
  const num = (v) => { v = String(v || "").trim().replace(",", "."); return v !== "" && isFinite(v) ? Number(v) : undefined; };
  const n = g("name").value, inst = g("inst").value.trim();
  const t = { n, metric: n + (inst ? ":" + inst : ""), warn: num(g("warn").value), crit: num(g("crit").value), below: g("below").checked, disabled: g("disabled").checked, fallback: false };
  if (!isNum(t.warn) && !isNum(t.crit)) { t.warn = num(g("warn").placeholder); t.crit = num(g("crit").placeholder); t.fallback = isNum(t.warn) || isNum(t.crit); }
  return t;
}
// worstState: the worst state the points of a series reach under the limits (the minimum or
// maximum of each bucket, so short peaks count) – "crit", "warn" or "".
function worstState(points, t) {
  let st = "";
  for (const p of points) {
    const v = t.below ? (isNum(p[2]) ? p[2] : p[1]) : (isNum(p[3]) ? p[3] : p[1]);
    if (!isNum(v)) continue;
    const bad = (l) => isNum(l) && (t.below ? v <= l : v >= l);
    if (bad(t.crit)) return "crit";
    if (bad(t.warn)) st = "warn";
  }
  return st;
}
// thrPreview fills [data-prev] of a threshold row and keeps it current while the row is edited:
// limits redraw at once, metric, instance, "unterhalb" and the range load the history again.
// p: {range, cache, device, profile} shared by the rows of one editor.
function thrPreview(el, p) {
  const box = qs("[data-prev]", el);
  let data = null, key = "", timer = 0;
  const load = async () => {
    const t = rowLimits(el);
    if (!t.n) { box.innerHTML = ""; return; }
    const q = new URLSearchParams({ metric: t.metric, range: p.range });
    if (t.below) q.set("below", "1");
    if (p.device) q.set("device", p.device);
    if (p.profile) q.set("profile", p.profile);
    key = q.toString();
    const k = key;
    if (!p.cache.has(k)) p.cache.set(k, GET("/api/thresholds/preview?" + k).catch((e) => { p.cache.delete(k); throw e; }));
    if (!data) box.innerHTML = `<div class="th-prev-msg muted small">Verlauf wird geladen …</div>`;
    try {
      const d = await p.cache.get(k);
      if (k !== key || !el.isConnected) return;
      data = d;
      render();
    } catch (e) {
      if (k === key && el.isConnected) box.innerHTML = `<div class="th-prev-msg muted small">Verlauf nicht verfügbar: ${esc(e.message || e)}</div>`;
    }
  };
  const render = () => {
    const t = rowLimits(el), d = data;
    if (!d) return;
    const unit = metricUnitOf(t.n) || (d.series[0] && d.series[0].unit) || "";
    const seg = `<div class="seg" role="group" aria-label="Zeitraum der Vorschau">${PREV_RANGES.map(([k, l]) => `<button type="button" data-prev-range="${k}" aria-pressed="${k === p.range}">${l}</button>`).join("")}</div>`;
    const many = d.total > d.series.length;
    const scope = p.device ? "dieses Geräts" : p.profile ? "der Geräte im Profil" : "aller Geräte";
    const sub = !d.series.length ? "" : many ? `die ${d.series.length} ${t.below ? "niedrigsten" : "höchsten"} von ${d.total} Messreihen ${scope}` : d.series.length > 1 ? `${d.series.length} Messreihen ${scope}` : "";
    let html = `<div class="th-prev-head"><span class="fl">Vorschau</span>${sub ? `<span class="muted small">${esc(sub)}</span>` : ""}<span class="grow"></span>${seg}</div>`;
    if (!d.series.length) {
      box.innerHTML = html + `<div class="th-prev-msg muted small">${d.total ? "Im gewählten Zeitraum gibt es keine Messwerte." : `Für diesen Messwert gibt es noch keine Messdaten${p.device ? " auf diesem Gerät" : p.profile ? " von Geräten dieses Profils" : ""}.`}</div>`;
    } else {
      const lim = t.disabled ? {} : t;
      const list = d.series.map((s) => ({ ...s, label: p.device ? s.instance || metricLabel(t.n) : s.device + (s.instance ? " · " + s.instance : ""), st: t.disabled ? "" : worstState(s.points, t) }));
      const crit = list.filter((s) => s.st === "crit"), warn = list.filter((s) => s.st === "warn");
      const names = (a) => a.slice(0, 3).map((s) => s.label).join(", ") + (a.length > 3 ? ` und ${a.length - 3} weitere` : "");
      const range = (PREV_RANGES.find(([k]) => k === p.range) || [, , ""])[2];
      let sum;
      if (t.disabled) sum = "Deaktiviert – für diesen Messwert gilt keine Grenze.";
      else if (!isNum(t.warn) && !isNum(t.crit)) sum = "Keine Grenze eingetragen.";
      else if (!crit.length && !warn.length) sum = `In den letzten ${range} hätte ${list.length > 1 ? "keine dieser Messreihen eine" : "der Wert keine"} Grenze erreicht.`;
      else sum = `In den letzten ${range} erreicht – ${[crit.length ? `<b class="tone-crit">Kritisch:</b> ${esc(names(crit))}` : "", warn.length ? `<b class="tone-warn">Warnung:</b> ${esc(names(warn))}` : ""].filter(Boolean).join("; ")}`;
      const notes = [];
      if (t.fallback && !t.disabled) notes.push(`Noch keine eigene Grenze – eingezeichnet ist: ${fallbackLabel(el)}.`);
      const cut = () => { const c = qs(".chart-box", box).dataset.cut; if (c) qs("[data-cut-note]", box).textContent = `Werte über ${fmtVal(Number(c), unit)} sind abgeschnitten.`; };
      const cnt = Number(qs('[data-k="count"]', el).value || qs('[data-k="count"]', el).placeholder || 1);
      if (cnt > 1 && (crit.length || warn.length) && !t.disabled) notes.push(`Ein Alarm kommt erst nach ${cnt} Werten in Folge – kurze Spitzen lösen keinen aus.`);
      html += `<div class="legend">${list.map((s, i) => `<span><i class="sw ${chartCls(list, i)}"></i>${esc(s.label)}${s.st ? ` <b class="tone-${s.st}">${s.st === "crit" ? "kritisch" : "Warnung"}</b>` : ""}</span>`).join("")}</div>
        <div class="chart-box" tabindex="0" aria-label="Verlauf ${esc(metricLabel(t.n))} mit Grenzen"></div>
        <div class="th-prev-sum small">${sum}</div>${notes.map((n) => `<div class="muted small">${esc(n)}</div>`).join("")}<div class="muted small" data-cut-note></div>`;
      box.innerHTML = html;
      drawChart(qs(".chart-box", box), list, unit, d.from, d.to, d.step, null, null, { warn: lim.warn, crit: lim.crit, below: t.below, h: 170 });
      cut();
    }
    qsa("[data-prev-range]", box).forEach((b) => b.onclick = () => { p.range = b.dataset.prevRange; load(); });
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(load, 400); };
  qsa('[data-k="warn"], [data-k="crit"], [data-k="count"], [data-k="disabled"]', el).forEach((x) => x.addEventListener("input", render));
  qs('[data-k="below"]', el).addEventListener("change", load);
  qs('[data-k="inst"]', el).addEventListener("input", later);
  load();
}
// fallbackLabel: the fallback limits shown in the placeholders of a row, as text.
function fallbackLabel(el) {
  const g = (k) => qs(`[data-k="${k}"]`, el).placeholder;
  const below = qs('[data-k="below"]', el).checked, op = below ? "≤" : "≥", u = metricUnitOf(qs('[data-k="name"]', el).value);
  return [isFinite(g("warn")) && g("warn") !== "" ? `Warnung ${op} ${fmtVal(Number(g("warn")), u)}` : "", isFinite(g("crit")) && g("crit") !== "" ? `Kritisch ${op} ${fmtVal(Number(g("crit")), u)}` : ""].filter(Boolean).join(" · ");
}

// ---------- check rules editor (device settings) ----------
// rulesEditor: rows {match, mode}; known = checks of the device [{key, name, group}] for the
// suggestions and the "trifft …" line under each row.
function rulesEditor(box, rules, known) {
  let list = (rules || []).map((r) => ({ match: r.match || "", mode: normMode(r.mode) }));
  const groups = groupBy(known.filter((c) => c.key !== REACH_KEY), (c) => c.group || "Weitere");
  const sugg = [];
  for (const [g, cs] of groups) {
    const keys = cs.map((c) => c.key), outside = known.filter((c) => (c.group || "Weitere") !== g).map((c) => c.key);
    for (const p of groupPlan(keys, outside).patterns) if (!sugg.some((s) => s[0] === p)) sugg.push([p, `Alle: ${g}`]);
  }
  const dl = `<datalist id="dl-rule-keys">${sugg.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("")}${[...known].filter((c) => c.key !== REACH_KEY).sort(byName).map((c) => `<option value="${esc(c.key)}">${esc(c.name || c.key)}</option>`).join("")}</datalist>`;
  const hits = (match) => {
    const m = String(match || "").trim();
    if (!m) return "";
    if (m === REACH_KEY) return "Die Erreichbarkeit wird immer überwacht – diese Regel wirkt nicht.";
    const hit = known.filter((c) => c.key !== REACH_KEY && (c.key === m || (m.includes("*") && globMatch(m, c.key))));
    if (!hit.length) return m.includes("*") ? "Trifft zurzeit keinen Check." : "Kein Check mit diesem Key bekannt (gilt, sobald er auftaucht).";
    const names = hit.slice(0, 4).map((c) => c.name || c.key).join(", ");
    if (hit.length === 1 && !m.includes("*")) return `Check: ${names}`;
    // checks of this pattern that an exact rule or a longer pattern decides instead
    const trimmed = list.map((r) => ({ ...r, match: String(r.match || "").trim() }));
    const other = hit.filter((c) => { const w = ruleFor(trimmed, c.key); return w && w.match !== m; }).length;
    return `Trifft ${hit.length} ${hit.length === 1 ? "Check" : "Checks"}: ${names}${hit.length > 4 ? " …" : ""}${other ? ` (${other} davon durch eine andere Regel bestimmt)` : ""}`;
  };
  const row = (r, i) => `<div class="ed-row ru-row" data-i="${i}"><div class="ed-grid ru-grid">
      <div class="field" data-field="rules.${i}.match"><label class="fl" for="ru-${i}-match">Muster / Check-Key</label><input type="text" id="ru-${i}-match" data-k="match" class="mono" list="dl-rule-keys" value="${esc(r.match)}" placeholder="z. B. snmp:if:* oder pve:vm:105" autocomplete="off" spellcheck="false"><span class="err" hidden></span></div>
      <div class="field" data-field="rules.${i}.mode"><label class="fl" for="ru-${i}-mode">Modus</label><select id="ru-${i}-mode" data-k="mode">${RULE_MODES.map(([m, l]) => `<option value="${m}" ${m === r.mode ? "selected" : ""}>${esc(m === "quiet" ? "Nur anzeigen" : l)}</option>`).join("")}</select><span class="err" hidden></span></div>
    </div><div class="ed-actions"><button class="ib red" type="button" data-ru-del title="Entfernen" aria-label="Regel entfernen">${icon("trash")}</button></div>
    <div class="ru-hit t-sub" data-ru-hit>${esc(hits(r.match))}</div></div>`;
  const sync = () => {
    list = qsa(".ru-row", box).map((el) => ({ match: qs('[data-k="match"]', el).value.trim(), mode: qs('[data-k="mode"]', el).value }));
  };
  const draw = () => {
    box.innerHTML = dl + (list.length ? `<div class="ed-rows">${list.map(row).join("")}</div>` : `<div class="muted small">Keine Regeln – alle Checks werden überwacht.</div>`) +
      `<div class="mt"><button class="btn gray sm" type="button" data-ru-add>${icon("plus")} Regel hinzufügen</button></div>`;
    qsa(".ru-row", box).forEach((el) => {
      qs("[data-ru-del]", el).onclick = () => { sync(); list.splice(+el.dataset.i, 1); draw(); const a = qs("[data-ru-add]", box); if (a) a.focus(); };
      const inp = qs('[data-k="match"]', el);
      // every hit line can change (an exact rule takes checks away from a pattern row)
      inp.oninput = () => { sync(); qsa(".ru-row", box).forEach((r) => { qs("[data-ru-hit]", r).textContent = hits(list[+r.dataset.i].match); }); };
    });
    qs("[data-ru-add]", box).onclick = () => {
      sync();
      list.push({ match: "", mode: "quiet" });
      draw();
      const rows = qsa(".ru-row", box);
      qs('[data-k="match"]', rows[rows.length - 1]).focus();
    };
  };
  draw();
  // every row is sent (also an empty one), so the field errors "rules.N.*" land at the right row
  return { read() { sync(); return list; } };
}

// ---------- device settings tab ----------
async function deviceSettingsTab(box, dv, alive, reload, st = {}) {
  box.innerHTML = loadingPanel();
  const ag = dv.agent || {};
  const win = ag.os === "windows";
  // evOS: the agent's system log is read by rules (Windows event log, Linux journal)
  const evOS = dv.type === "agent" && (ag.os === "windows" || ag.os === "linux") ? ag.os : "";
  const [set, evl] = await Promise.all([GET("/api/settings"), evOS ? GET("/api/eventlog").catch(() => null) : null]);
  if (!alive()) return;
  const global = set.thresholds || [], defs = belowGlobal(set), profiles = set.threshold_profiles || [];
  const evRules = ((evl && evl.rules) || []).filter((r) => ruleOS(r) === evOS), evOff = new Set(ag.event_off || []);
  let evOwn = (ag.event_rules || []).map((r) => ({ ...r }));
  const central = ((set.agent || {})[win ? "windows_services" : "linux_services"]) || [];
  box.innerHTML = `<form class="panel form" data-dset novalidate>
      <div><div class="panel-title">Schwellwerte für dieses Gerät</div>
      <p class="panel-intro" style="margin:4px 0 0">Gehen dem Profil und den Werten für alle Geräte vor (Menü „Schwellwerte“). Mit „Instanz“ gilt eine Grenze nur für eine Platte, einen Port oder einen Gast (z. B. <code>/var</code>, <code>C:</code>, <code>vm/100</code>). „Unterhalb“: schlecht, wenn der Wert kleiner ist (Akku, Toner, Zertifikat). „Anzahl“: so viele Werte in Folge, bevor der Zustand wechselt.</p></div>
      <div class="form-error" hidden></div>
      <div class="form-grid"><div class="field" data-field="threshold_profile"><label class="fl" for="f-th-prof">Schwellwert-Profil</label>
        <select id="f-th-prof" data-th-prof>${[["", "Kein Profil", "nur die Werte für alle Geräte"], ...profiles.map((p) => [p.id, p.name, ""])].map(([v, l, sub]) => `<option value="${esc(v)}" ${sub ? `data-sub="${esc(sub)}"` : ""} ${v === (dv.threshold_profile || "") ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <span class="hint">Profile wie „Server“ oder „Clients“ legst du im Menü <a href="/thresholds" data-go>Schwellwerte</a> an.</span><span class="err" hidden></span></div></div>
      <div data-th></div>
      <div class="section"><div class="section-title">Überwachung – Regeln</div>
        <p class="hint ru-help">Lege fest, was überwacht wird. <b>Überwachen</b>: der Zustand zählt und löst Alarme aus (Standard). <b>Nur anzeigen</b>: Werte werden aufgezeichnet und angezeigt, aber nie als Warnung oder kritisch gewertet. <b>Ausblenden</b>: der Check wird verworfen, es werden keine Werte gespeichert.
          Muster: <code>*</code> steht für beliebige Zeichen, z. B. <code>snmp:if:*</code> (alle Ports) oder <code>pve:vm:*</code> (alle VMs). Ein exakter Check-Key gilt vor jedem Muster, unter mehreren passenden Mustern gewinnt das längere. Die Erreichbarkeit wird immer überwacht.</p>
        <div data-rules></div></div>
      ${dv.type === "agent" ? `<div class="section"><div class="section-title">Dienste</div><div class="form-grid">
        ${field({ name: "services", label: "Diese Dienste überwachen", type: "textarea", mono: true, rows: 4, value: (ag.services || []).join("\n"), wide: true, hintHTML: true,
          hint: (win ? "Dienstnamen, einer pro Zeile – z. B. Spooler, MSSQLSERVER, W3SVC." : "systemd-Units, eine pro Zeile – z. B. nginx.service, postgresql, docker.") +
            " Ein Name muss vorhanden sein und laufen. Mit <code>*</code> als Muster, z. B. <code>veeam*</code>: jeder passende Dienst (Name oder Anzeigename), der läuft oder automatisch startet." })}
        ${central.length ? `<div class="wide hint">Zentral eingestellt (<a href="/settings#agents" data-go>Einstellungen → Agents</a>), überwacht wo vorhanden: ${central.map((x) => `<code>${esc(x)}</code>`).join(", ")}</div>` : `<div class="wide hint">Dienste für alle ${win ? "Windows" : "Linux"}-Agents stellst du zentral unter <a href="/settings#agents" data-go>Einstellungen → Agents</a> ein.</div>`}
        ${win ? field({ name: "watch_auto_services", label: "Alle automatisch startenden Dienste überwachen", type: "checkbox", value: ag.watch_auto_services, wide: true, hint: "Jeder Dienst mit Starttyp „Automatisch“ muss laufen – Ausnahmen unten eintragen." }) : ""}
        ${field({ name: "ignore_services", label: "Diese Dienste ignorieren", type: "textarea", mono: true, rows: 3, value: (ag.ignore_services || []).join("\n"), wide: true, hintHTML: true, hint: "Namen oder Muster mit <code>*</code>. Werden nie gemeldet – weder über Muster noch über die zentrale Liste oder die automatische Überwachung. Ein hier oben eingetragener Name wird trotzdem überwacht." })}
      </div></div>
      <div class="section"><div class="section-title">Neu registrieren</div>
        <p class="hint" style="margin:-8px 0 0">Ein Agent, der schon registriert ist, weist sich mit seinem Token aus. Ist die Konfiguration auf dem Server weg (Agent deinstalliert, System neu aufgesetzt), erlaube hier eine Neuregistrierung: Eine Stunde lang darf sich der Host einmal ohne Token anmelden, der alte Token gilt danach nicht mehr.</p>
        <div><button class="btn gray" type="button" data-rebind>${icon("refresh")} Neu registrieren erlauben</button>
          <span class="muted small" data-rebind-state>${(ag.rebind_until || 0) * 1000 > Date.now() ? `Erlaubt bis ${esc(fmtTime(ag.rebind_until))}` : ""}</span></div></div>` : ""}
      ${evOS ? `<div class="section" id="eventlog"><div class="section-title">Systemprotokoll (${evOS === "linux" ? "systemd-Journal" : "Ereignisanzeige"})</div>
        <p class="hint" style="margin:-8px 0 0">Regeln für alle ${OS_NAMES[evOS]}-Server stellst du unter <a href="/eventlog" data-go>Systemprotokolle</a> ein. Hier schaltest du einzelne für dieses Gerät ab, ergänzt eigene und siehst die Ausnahmen dieses Geräts.</p>
        <div class="form-grid">
          <div class="field wide"><span class="fl">Zentrale Regeln auf diesem Gerät</span>
            ${evRules.length ? `<div class="pick-list ev-pick">${evRules.map((r) => `<label class="check"><input type="checkbox" data-ev-on="${esc(r.id)}" ${!evOff.has(r.id) ? "checked" : ""} ${r.enabled ? "" : "disabled"}><span><b>${esc(r.name)}</b> <span class="muted small">${r.enabled ? esc(r.trigger) : "zentral ausgeschaltet"}</span></span></label>`).join("")}</div>
              <span class="hint">Abgewählte Regeln gelten auf diesem Gerät nicht.</span>` : `<span class="muted small">Die zentralen Regeln konnten nicht geladen werden.</span>`}</div>
          <div class="field wide"><span class="fl">Eigene Regeln dieses Geräts</span><div data-ev-own></div></div>
          <div class="field wide"><span class="fl">Ausnahmen dieses Geräts</span><div data-ev-ignl></div></div>
        </div></div>` : ""}
      <div class="flex"><button class="btn" type="submit">Speichern</button><span class="muted small">Schwellwerte und Regeln gelten sofort${dv.type === "agent" ? ", Dienste und Systemprotokoll ab dem nächsten Bericht des Agents" : ""}.</span></div>
    </form>`;
  const form = qs("[data-dset]", box);
  const rb = qs("[data-rebind]", form);
  if (rb) rb.onclick = async () => {
    if (!(await confirmDialog({ title: `Neuregistrierung von ${dv.name} erlauben?`, text: "Eine Stunde lang kann sich der Host einmal ohne seinen Token registrieren, z. B. nach einer Neuinstallation des Agents. Wer in dieser Zeit den Registrierungsschlüssel und die Machine-ID des Hosts hat, könnte das Gerät übernehmen.", button: "Erlauben", tone: "", ic: "refresh" }))) return;
    run(rb, async () => {
      const r = await POST(`/api/devices/${enc(dv.id)}/rebind`);
      qs("[data-rebind-state]", form).textContent = `Erlaubt bis ${fmtTime(r.device.agent.rebind_until)}`;
    }, "Neuregistrierung für eine Stunde erlaubt.");
  };
  let prof = profiles.find((p) => p.id === dv.threshold_profile) || null;
  const effective = (m) => (prof && findThr(prof.thresholds, m)) || findThr(global, m) || findThr(defs, m);
  const ed = thresholdEditor(qs("[data-th]", form), dv.thresholds, effective, "Sonst gilt", { device: dv.id, empty: "Keine eigenen Schwellwerte – es gelten das Profil und die Werte für alle Geräte." });
  const profSel = qs("[data-th-prof]", form);
  searchSelect(profSel, { title: "Schwellwert-Profil", placeholder: "Profil suchen …" });
  profSel.addEventListener("change", () => { prof = profiles.find((p) => p.id === profSel.value) || null; ed.set(ed.read()); }); // the fallback shown in the rows changes
  const known = [...new Map([...(st.checks || []), ...(st.hidden || [])].map((c) => [c.key, { key: c.key, name: c.name, group: c.group }])).values()];
  const ru = rulesEditor(qs("[data-rules]", form), dv.rules, known);
  if (evOS) {
    const ownBox = qs("[data-ev-own]", form), ignBox = qs("[data-ev-ignl]", form);
    const drawOwn = () => {
      ownBox.innerHTML = (evOwn.length ? `<div class="ev-own">${evOwn.map((r, i) => `<div class="ev-own-row"><div class="grow"><b>${esc(r.name)}</b>${r.enabled === false ? ` ${pill("Aus")}` : ""}<div class="muted small">${esc(evDescribe(r))} · ${esc(evTrigger(r))}</div></div>
          <button class="ib" type="button" data-own-edit="${i}" title="Bearbeiten" aria-label="${esc(r.name)} bearbeiten">${icon("pencil")}</button><button class="ib" type="button" data-own-del="${i}" title="Entfernen" aria-label="${esc(r.name)} entfernen">${icon("trash")}</button></div>`).join("")}</div>` : `<p class="muted small ev-none">Keine eigenen Regeln.</p>`) +
        `<div class="flex"><button class="btn gray sm" type="button" data-own-add>${icon("plus")} Regel hinzufügen</button><span class="muted small">Wird mit „Speichern“ übernommen.</span></div>`;
      const edit = (i) => eventRuleDialog(i == null ? null : evOwn[i], async (body) => {
        if (i == null) evOwn.push(body); else evOwn[i] = body;
        drawOwn();
      }, { scope: "Nur für dieses Gerät.", os: evOS });
      qs("[data-own-add]", ownBox).onclick = () => edit(null);
      qsa("[data-own-edit]", ownBox).forEach((b) => b.onclick = () => edit(+b.dataset.ownEdit));
      qsa("[data-own-del]", ownBox).forEach((b) => b.onclick = () => { evOwn.splice(+b.dataset.ownDel, 1); drawOwn(); });
    };
    let ignList = ag.event_ignore || [];
    const drawIgn = () => {
      ignBox.innerHTML = (ignList.length ? `<div class="ev-own">${ignList.map((g, i) => `<div class="ev-own-row"><div class="grow">${esc(evIgnoreText(g))}${g.note ? `<div class="muted small">${esc(g.note)}</div>` : ""}</div>
          <button class="ib" type="button" data-ign-del="${i}" title="Löschen" aria-label="Ausnahme löschen">${icon("trash")}</button></div>`).join("")}</div>` : `<p class="muted small ev-none">Keine Ausnahmen.</p>`) +
        `<div class="flex"><button class="btn gray sm" type="button" data-ign-add>${icon("plus")} Ausnahme</button><span class="muted small">Am schnellsten über „Ignorieren“ an einem Ereignis. Gilt sofort.</span></div>`;
      const refresh = async () => { const r = await GET(`/api/devices/${enc(dv.id)}`); ignList = (r.device.agent || {}).event_ignore || []; drawIgn(); };
      qs("[data-ign-add]", ignBox).onclick = () => eventIgnoreDialog({}, { deviceId: dv.id, devices: [{ id: dv.id, name: dv.name }], done: refresh });
      qsa("[data-ign-del]", ignBox).forEach((b) => b.onclick = () => {
        const g = ignList[+b.dataset.ignDel];
        run(b, async () => { await DEL(`/api/eventlog/ignore/${enc(g.id)}?device_id=${enc(dv.id)}`); await refresh(); }, "Ausnahme gelöscht.");
      });
    };
    drawOwn(); drawIgn();
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form);
    btn.disabled = true;
    try {
      showErrors(form, null);
      const cur = (await GET(`/api/devices/${enc(dv.id)}`)).device;
      cur.thresholds = ed.read();
      cur.threshold_profile = profSel.value;
      cur.rules = ru.read();
      if (dv.type === "agent") {
        const v = formValues(form), lines = (s) => String(s || "").split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
        cur.agent = { ...(cur.agent || {}), services: lines(v.services), watch_auto_services: !!v.watch_auto_services, ignore_services: lines(v.ignore_services) };
        if (evOS) {
          // rules switched off centrally keep their device setting; the exceptions are saved at once (not here)
          const off = evRules.filter((r) => r.enabled ? !qs(`[data-ev-on="${CSS.escape(r.id)}"]`, form).checked : evOff.has(r.id)).map((r) => r.id);
          if (evRules.length) cur.agent.event_off = off;
          cur.agent.event_rules = evOwn;
        }
      }
      await PUT(`/api/devices/${enc(dv.id)}`, cur);
      toast("Gespeichert.");
      await reload();
    } catch (err) { showErrors(form, stripErr(err, "agent")); }
    finally { btn.disabled = false; }
  };
}

// ---------- charts (hand-written SVG) ----------
const RANGES = [["1h", "1 Std."], ["6h", "6 Std."], ["24h", "24 Std."], ["7d", "7 Tage"], ["30d", "30 Tage"], ["1y", "1 Jahr"]];
const RANGE_SECS = { "1h": 3600, "6h": 21600, "24h": 86400, "7d": 604800, "30d": 2592000, "1y": 31536000 };
const DEFAULT_SERIES = ["cpu.usage", "mem.usage", "disk.usage", "swap.usage", "net.rx", "net.tx", "if.rx", "if.tx", "storage.usage", "ping.rtt", "ping.loss", "http.time", "tcp.time", "dns.time", "cert.days", "ups.battery", "ups.load", "ups.runtime", "ups.power", "poe.power", "poe.usage", "printer.toner", "temp", "custom"];
const N_COLORS = 6;
const MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

// defaultSelection picks the usual suspects; for many instances (switch ports, guests) only the busiest.
const MAX_CHART_SERIES = 16; // per /metrics request, see maxChartSeries in internal/api/devices.go

// Series carry uid "<device id>:<series id>" (a parent also lists its attached agents' series).
function defaultSelection(series) {
  const pick = series.filter((s) => DEFAULT_SERIES.includes(s.name));
  const out = new Set();
  const byN = groupBy(pick, (s) => s.name);
  const ifScore = {}, ik = (s) => (s.dev || "") + "|" + s.instance;
  for (const s of pick) if (s.name === "if.rx" || s.name === "if.tx" || s.name === "net.rx" || s.name === "net.tx") ifScore[ik(s)] = (ifScore[ik(s)] || 0) + (s.last_value || 0);
  const topIf = new Set(Object.entries(ifScore).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k));
  for (const [n, list] of byN) {
    if (/^(if|net)\.(rx|tx)$/.test(n)) list.filter((s) => topIf.has(ik(s))).forEach((s) => out.add(s.uid));
    else [...list].sort((a, b) => (b.last_value || 0) - (a.last_value || 0)).slice(0, 8).forEach((s) => out.add(s.uid));
  }
  if (!out.size) series.slice(0, 4).forEach((s) => out.add(s.uid));
  return out;
}

function niceTicks(lo, hi, n, unit, minBase = 1) {
  if (!(hi > lo)) hi = lo + 1;
  const bytes = unit === "B" || unit === "B/s";
  let base = minBase;
  if (bytes) while (hi / base >= 1024 && base < 1024 ** 5) base *= 1024;
  if (unit === "s") base = hi >= 2 * 86400 ? 86400 : hi >= 7200 ? 3600 : hi >= 120 ? 60 : 1;
  const l = lo / base, h = hi / base;
  const raw = (h - l) / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const r = raw / mag;
  const step = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
  const start = Math.floor(l / step + 1e-9) * step, end = Math.ceil(h / step - 1e-9) * step;
  const ticks = [];
  for (let v = start; v <= end + step / 2 && ticks.length < 20; v += step) ticks.push(+(v * base).toPrecision(12));
  if (ticks.length < 2) ticks.push(+((start + step) * base).toPrecision(12));
  // Rounding up can push the top tick into the next byte unit (e.g. 1000 KiB → 1500 KiB, labelled in MiB
  // as "1,4648"); pick the ticks again in that unit so all labels are round numbers.
  if (bytes && ticks[ticks.length - 1] / base >= 1024 && base < 1024 ** 5) return niceTicks(lo, hi, n, unit, base * 1024);
  return ticks;
}
// fmtAxis labels a y-axis tick. All ticks of an axis share one byte/time unit (picked from the
// largest tick) and as many decimals as the tick step needs, so labels never repeat or round off.
function fmtAxis(v, unit, step = 0, max = Math.abs(v)) {
  const dec = (x) => { for (let d = 0; d < 4; d++) { const y = x * 10 ** d; if (Math.abs(y - Math.round(y)) < 1e-6 * Math.max(1, y)) return d; } return 4; };
  const num = (x, div) => Number(x / div).toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: dec(step / div) });
  if (unit === "B" || unit === "B/s") {
    const u = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
    let i = 0, b = 1;
    while (max / b >= 1024 && i < u.length - 1) { b *= 1024; i++; }
    return num(v, b) + " " + u[i] + (unit === "B/s" ? "/s" : "");
  }
  if (unit === "s") {
    const div = [86400, 3600, 60, 1].find((x) => step >= x && Math.abs(step / x - Math.round(step / x)) < 1e-6) || 1;
    const l = { 86400: " T.", 3600: " Std.", 60: " Min.", 1: " s" }[div];
    return num(v, div) + l;
  }
  if (unit === "d") return num(v, 1) + " T.";
  if (unit === "min") return num(v, 1) + " Min.";
  if (unit === "rpm") return num(v, 1) + NNBSP + "U/min";
  if (unit === "1/s") return num(v, 1) + "/s";
  return num(v, 1) + (unit ? NNBSP + unit : "");
}
const T_STEPS = [60, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 1209600, 2592000, 7776000];
function timeTicks(from, to, max) {
  const span = to - from;
  const st = T_STEPS.find((s) => span / s <= max) || T_STEPS[T_STEPS.length - 1];
  const out = [];
  if (st >= 2592000) {
    const months = Math.round(st / 2592000), d0 = new Date(from * 1000);
    let d = new Date(d0.getFullYear(), d0.getMonth() + 1, 1);
    while (d.getTime() / 1000 <= to && out.length < 40) { out.push(d.getTime() / 1000); d = new Date(d.getFullYear(), d.getMonth() + months, 1); }
    return { ticks: out, st };
  }
  if (st > 3600) {
    // by the local clock and calendar: a day has 23 or 25 hours when the clock changes
    const d0 = new Date(from * 1000), y = d0.getFullYear(), m = d0.getMonth(), d = d0.getDate();
    const days = Math.max(1, st / 86400), perDay = Math.max(1, 86400 / st), off = (Date.UTC(y, m, d) / 86400000) % days;
    for (let k = 0; out.length < 60; k++) {
      const t = new Date(y, m, d - off + Math.floor(k / perDay) * days, 0, 0, (k % perDay) * st).getTime() / 1000;
      if (t > to) break;
      if (t >= from) out.push(t);
    }
    return { ticks: out, st };
  }
  const tz = new Date(from * 1000).getTimezoneOffset() * 60; // local = utc - tz
  for (let t = Math.ceil((from - tz) / st) * st + tz; t <= to && out.length < 60; t += st) out.push(t);
  return { ticks: out, st };
}
function timeLabel(t, st, span) {
  const d = new Date(t * 1000), p = (x) => String(x).padStart(2, "0");
  if (st >= 2592000) return `${MON[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
  if (st >= 86400) return `${p(d.getDate())}.${p(d.getMonth() + 1)}.`;
  if (d.getHours() === 0 && d.getMinutes() === 0 && span > 6 * 3600) return `${p(d.getDate())}.${p(d.getMonth() + 1)}.`;
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
// nearest returns the point closest to t (points are sorted by time).
function nearest(points, t) {
  let lo = 0, hi = points.length - 1;
  if (hi < 0) return null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (points[m][0] < t) lo = m; else hi = m; }
  return Math.abs(points[lo][0] - t) <= Math.abs(points[hi][0] - t) ? points[lo] : points[hi];
}

// avgOf is the average of a series over the window shown (null = none). Every point stands for the
// same time, so gaps do not count. Ages, running counters, totals and codes have none.
const NO_AVG = /\.(total|budget|pages|status|errors|crc_errors|media_errors|reallocated|uncorrectable)$|^disk\.pending$|[._]age$/;
const avgOK = (name, unit) => unit === "1/s" || (!["d", "h", "s"].includes(unit) && !NO_AVG.test(name));
function avgOf(x, unit) {
  const v = x.trend || !avgOK(x.name, unit) ? [] : (x.points || []).map((p) => p[1]).filter(isNum);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
// avgHTML is the average for the legend.
function avgHTML(x, unit) {
  const v = avgOf(x, unit);
  return v === null ? "" : ` <span class="muted" title="Durchschnitt im gezeigten Zeitraum">Ø ${esc(fmtVal(v, unit))}</span>`;
}
// A chart with more averages than this shows them in the legend only: more lines would hide the values.
const MAX_AVG_LINES = 3;

// chartCls is the colour class of series i of a chart; a series with dash (a total next to the
// used value) is a gray dashed line, a trend (forecast) an amber dashed one; cls sets another class.
const chartCls = (list, i) => (list[i] && list[i].cls ? list[i].cls : list[i] && list[i].trend ? "st" : list[i] && list[i].dash ? "sd" : `s${i % N_COLORS}`);
// drawChart renders one chart (several series of one metric) into box and binds the hover crosshair.
// Series points: [ts, avg, min, max]; null avg or a jump in time is drawn as a gap. A trend series
// (trend: true, dash: true) is one straight line into the future: to is then later than now, and
// nowAt marks the present with a vertical line. win (a chartWindow) makes the chart zoomable:
// dragging over it with the mouse zooms into the marked span, a double click or "−" zooms out,
// "+" zooms in around the selected point. thr {warn, crit, below, h} draws the limits of a threshold
// as lines with the bands beyond them shaded (threshold preview); h overrides the height.
function drawChart(box, list, unit, from, to, step, nowAt, win, thr) {
  const W = Math.max(280, Math.round(box.clientWidth || 600)), H = thr && thr.h ? thr.h : box.closest(".chart-panel.wide") ? 400 : W < 520 ? 190 : 230;
  const PL = 62, PR = 12, PT = 10, PB = 24;
  const iw = W - PL - PR, ih = H - PT - PB;
  const pts = list.map((s) => (s.points || []).filter((p) => p && isNum(p[0])).sort((a, b) => a[0] - b[0]));
  let lo = Infinity, hi = -Infinity;
  pts.forEach((ps) => ps.forEach((p) => {
    if (!isNum(p[1])) return;
    lo = Math.min(lo, p[1], isNum(p[2]) ? p[2] : p[1]);
    hi = Math.max(hi, p[1], isNum(p[3]) ? p[3] : p[1]);
  }));
  const lims = thr ? [thr.warn, thr.crit].filter(isNum) : [];
  lims.forEach((v) => { lo = Math.min(lo, v); hi = Math.max(hi, v); });
  // a limit "unterhalb" is about the low values: values far above it are cut off at the top
  const cap = thr && thr.below && lims.length && Math.max(...lims) > 0 ? Math.max(...lims) * 3 : Infinity;
  const capped = hi > cap;
  if (capped) hi = cap;
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  if (lo >= 0 && unit !== "V" && unit !== "°C") lo = 0;
  if (unit === "%" && hi <= 100 && lo >= 0) hi = 100;
  if (hi <= lo) hi = lo + (Math.abs(lo) || 1);
  const ticks = niceTicks(lo, hi, ih < 170 ? 4 : 5, unit);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  if (!(to > from)) to = from + 1;
  const X = (t) => PL + ((t - from) / (to - from)) * iw;
  const Y = (v) => PT + ih - ((v - y0) / (y1 - y0)) * ih;
  const f1 = (n) => n.toFixed(1);
  const gapAfter = Math.max((step || 60) * 2.5, 1);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" aria-hidden="true">`;
  const tStep = ticks[1] - ticks[0], tMax = Math.max(Math.abs(y0), Math.abs(y1));
  ticks.forEach((v) => { const y = f1(Y(v)); s += `<line class="gl" x1="${PL}" x2="${W - PR}" y1="${y}" y2="${y}"/><text class="ax" x="${PL - 6}" y="${(+y + 3.5).toFixed(1)}" text-anchor="end">${esc(fmtAxis(v, unit, tStep, tMax))}</text>`; });
  const tt = timeTicks(from, to, Math.max(2, Math.floor(iw / 84)));
  tt.ticks.forEach((t) => {
    const x = X(t);
    if (x < PL - 0.5 || x > W - PR + 0.5) return;
    s += `<line class="gl gx" x1="${f1(x)}" x2="${f1(x)}" y1="${PT}" y2="${PT + ih}"/><text class="ax" x="${f1(Math.min(Math.max(x, PL + 14), W - PR - 14))}" y="${H - 6}" text-anchor="middle">${esc(timeLabel(t, tt.st, to - from))}</text>`;
  });
  if (lims.length) {
    const yc = (v) => Math.max(PT, Math.min(PT + ih, Y(v)));
    const zone = (a, b, cls) => { const ya = yc(a), yb = yc(b); if (Math.abs(ya - yb) > 0.5) s += `<rect class="tz ${cls}" x="${PL}" y="${f1(Math.min(ya, yb))}" width="${iw}" height="${f1(Math.abs(ya - yb))}"/>`; };
    const edge = thr.below ? y0 : y1;
    if (isNum(thr.crit)) zone(thr.crit, edge, "crit");
    if (isNum(thr.warn)) zone(thr.warn, isNum(thr.crit) ? thr.crit : edge, "warn");
    for (const [v, cls, l] of [[thr.warn, "warn", "Warnung"], [thr.crit, "crit", "Kritisch"]]) {
      if (!isNum(v)) continue;
      const y = Y(v); // the label sits at the left (the recent values are at the right), inside the band
      s += `<line class="tl ${cls}" x1="${PL}" x2="${W - PR}" y1="${f1(y)}" y2="${f1(y)}"/><text class="tlt ${cls}" x="${PL + 6}" y="${f1(Math.max(PT + 10, Math.min(PT + ih - 3, thr.below ? y + 13 : y - 5)))}">${esc(l)} ${thr.below ? "≤" : "≥"} ${esc(fmtVal(v, unit))}</text>`;
    }
  }
  if (isNum(nowAt) && nowAt > from && nowAt < to) { const x = f1(X(nowAt)); s += `<line class="nowl" x1="${x}" x2="${x}" y1="${PT}" y2="${PT + ih}"/>`; }
  const clip = capped ? "cp-" + rid() : "";
  if (clip) s += `<clipPath id="${clip}"><rect x="${PL}" y="${PT}" width="${iw}" height="${ih}"/></clipPath><g clip-path="url(#${clip})">`;
  pts.forEach((ps, i) => {
    const segs = [];
    let cur = [];
    if (list[i].trend) { if (ps.length > 1) segs.push(ps); ps = []; }
    ps.forEach((p, k) => {
      if (!isNum(p[1])) { if (cur.length) segs.push(cur); cur = []; return; }
      if (cur.length && p[0] - ps[k - 1][0] > gapAfter) { segs.push(cur); cur = []; }
      cur.push(p);
    });
    if (cur.length) segs.push(cur);
    const c = chartCls(list, i), dash = !!list[i].dash;
    segs.forEach((g) => {
      const band = !dash && g.some((p) => isNum(p[2]) && isNum(p[3]) && p[2] !== p[3]);
      if (band && g.length > 1) {
        const up = g.map((p) => `${f1(X(p[0]))},${f1(Y(isNum(p[3]) ? p[3] : p[1]))}`), dn = g.slice().reverse().map((p) => `${f1(X(p[0]))},${f1(Y(isNum(p[2]) ? p[2] : p[1]))}`);
        s += `<polygon class="bd ${c}" points="${up.concat(dn).join(" ")}"/>`;
      }
      if (g.length === 1) s += `<circle class="dt ${c}" cx="${f1(X(g[0][0]))}" cy="${f1(Y(g[0][1]))}" r="2"/>`;
      else s += `<path class="ln ${c}${dash ? " dash" : ""}" d="M${g.map((p) => `${f1(X(p[0]))} ${f1(Y(p[1]))}`).join("L")}"/>`;
    });
  });
  if (clip) s += "</g>";
  // the averages as dotted lines up to now, not in the threshold preview (it has the lines of the limits)
  const avgs = thr ? [] : list.map((x, i) => [avgOf(x, unit), i]).filter(([v]) => v !== null);
  if (avgs.length <= MAX_AVG_LINES) avgs.forEach(([v, i]) => {
    if (!pts[i].some((p) => isNum(p[1]) && Math.abs(Y(p[1]) - Y(v)) > 2)) return; // a steady value: the line would only lie on it
    const y = f1(Y(v)); s += `<line class="avl ${chartCls(list, i)}" x1="${PL}" x2="${f1(X(isNum(nowAt) ? Math.min(to, nowAt) : to))}" y1="${y}" y2="${y}"/>`;
  });
  box.dataset.cut = capped ? y1 : "";
  s += `<rect class="zsel" data-zsel x="0" y="${PT}" width="0" height="${ih}" visibility="hidden"/><line class="xh" data-xh x1="-10" x2="-10" y1="${PT}" y2="${PT + ih}" visibility="hidden"/><g data-dots${clip ? ` clip-path="url(#${clip})"` : ""}></g></svg><div class="chart-tip" hidden></div>`;
  box.innerHTML = s;
  const svg = qs("svg", box), tip = qs(".chart-tip", box), xh = qs("[data-xh]", box), dots = qs("[data-dots]", box), zsel = qs("[data-zsel]", box);
  let cur = null, drag = null;
  const tLast = isNum(nowAt) ? Math.min(to, nowAt) : to; // no zooming into a forecast
  const svgX = (e) => { const r = svg.getBoundingClientRect(); return ((e.clientX - r.left) * W) / r.width; };
  const tOf = (x) => from + ((Math.max(PL, Math.min(W - PR, x)) - PL) / iw) * (to - from);
  const placeTip = (x) => {
    const scale = svg.getBoundingClientRect().width / W || 1, px = x * scale, bw = box.clientWidth, tw = tip.offsetWidth;
    tip.style.left = (px + 14 + tw > bw ? Math.max(0, px - 14 - tw) : px + 14) + "px";
    tip.style.top = Math.round(PT * scale) + "px";
  };
  const hide = () => { tip.hidden = true; xh.setAttribute("visibility", "hidden"); dots.innerHTML = ""; };
  const show = (t) => {
    t = Math.max(from, Math.min(to, t));
    const rows = pts.map((ps, i) => {
      if (list[i].trend) { // the straight line at t, from now on
        const [a, b] = [ps[0], ps[ps.length - 1]];
        return a && b && b[0] > a[0] && t > a[0] + gapAfter && t <= b[0] ? { i, p: [t, a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0])] } : null;
      }
      const p = nearest(ps, t); return p && Math.abs(p[0] - t) <= gapAfter && isNum(p[1]) ? { i, p } : null;
    }).filter(Boolean);
    if (!rows.length) { hide(); return; }
    const at = rows.reduce((a, r) => (Math.abs(r.p[0] - t) < Math.abs(a - t) ? r.p[0] : a), rows[0].p[0]);
    cur = at;
    const x = X(at);
    xh.setAttribute("x1", f1(x)); xh.setAttribute("x2", f1(x)); xh.setAttribute("visibility", "visible");
    dots.innerHTML = rows.map((r) => `<circle class="pt ${chartCls(list, r.i)}" cx="${f1(X(r.p[0]))}" cy="${f1(Y(r.p[1]))}" r="3.5"/>`).join("");
    const shown = rows.slice().sort((a, b) => b.p[1] - a.p[1]);
    tip.innerHTML = `<div class="tt-time">${esc(fmtTime(at, true))}</div>` + shown.slice(0, 12).map((r) => {
      const sr = list[r.i], mm = isNum(r.p[2]) && isNum(r.p[3]) && r.p[2] !== r.p[3];
      return `<div class="tt-row"><i class="sw ${chartCls(list, r.i)}"></i><span class="tt-l">${esc(sr.label || sr.instance || metricLabel(sr.name))}</span><span class="v">${esc(fmtVal(r.p[1], unit))}</span></div>${mm ? `<div class="tt-sub">${esc(fmtVal(r.p[2], unit))} … ${esc(fmtVal(r.p[3], unit))}</div>` : ""}`;
    }).join("") + (shown.length > 12 ? `<div class="tt-sub">und ${shown.length - 12} weitere</div>` : "");
    tip.hidden = false;
    placeTip(x);
  };
  // the marked span while dragging: a shaded band and its times in the tooltip
  const markSpan = (e) => {
    drag.t1 = Math.min(tOf(svgX(e)), tLast);
    const a = Math.min(drag.t0, drag.t1), b = Math.max(drag.t0, drag.t1);
    zsel.setAttribute("x", f1(X(a))); zsel.setAttribute("width", f1(X(b) - X(a))); zsel.setAttribute("visibility", "visible");
    xh.setAttribute("visibility", "hidden"); dots.innerHTML = "";
    tip.innerHTML = `<div class="tt-time">${esc(fmtTime(a, true))} bis ${esc(fmtTime(b, true))}</div><div class="tt-hint">Loslassen zum Vergrößern</div>`;
    tip.hidden = false;
    placeTip(X(drag.t1));
  };
  const endDrag = () => { drag = null; zsel.setAttribute("visibility", "hidden"); hide(); };
  svg.addEventListener("pointermove", (e) => {
    if (drag) { markSpan(e); return; }
    const x = svgX(e);
    if (x < PL || x > W - PR) { hide(); return; }
    show(tOf(x));
  });
  svg.addEventListener("pointerleave", () => { if (!drag) hide(); });
  if (win) {
    svg.classList.add("zoomable");
    svg.addEventListener("pointerdown", (e) => {
      const x = svgX(e);
      if (e.button !== 0 || e.pointerType === "touch" || x < PL || x > W - PR) return; // touch scrolls the page
      e.preventDefault(); // no text selection
      drag = { t0: Math.min(tOf(x), tLast), px: e.clientX };
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener("pointerup", (e) => {
      if (!drag) return;
      const d = drag, moved = Math.abs(e.clientX - d.px) >= 6;
      endDrag();
      if (moved && isNum(d.t1)) win.zoom(Math.min(d.t0, d.t1), Math.max(d.t0, d.t1));
    });
    svg.addEventListener("pointercancel", endDrag);
    svg.addEventListener("dblclick", (e) => { e.preventDefault(); win.out(); });
  }
  box.onkeydown = (e) => {
    const st = step || (to - from) / 100;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); show((cur ?? to) + (e.key === "ArrowRight" ? st : -st)); }
    else if (e.key === "Home") { e.preventDefault(); show(from); }
    else if (e.key === "End") { e.preventDefault(); show(to); }
    else if (e.key === "Escape") { if (drag) endDrag(); else hide(); }
    else if (win && e.key === "+") { e.preventDefault(); const c = Math.min(cur ?? tLast, tLast), q = (to - from) / 4; win.zoom(c - q, c + q); }
    else if (win && e.key === "-") { e.preventDefault(); win.out(); }
  };
  box.onfocus = () => show(cur ?? to);
  box.onblur = hide;
}

// ---------- charts over the full width ----------
// Where two charts fit side by side, each has a button that gives it the full width and more height.
// The choice is remembered per metric (its first name), so the next switch port opens the same way.
const CHART_MIN_W = 540; // the column width of .charts in style.css
const wideCharts = () => { try { const l = JSON.parse(lsGet("pk95mon-wide") || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
const canWiden = (charts, n) => n > 1 && charts.clientWidth >= 2 * CHART_MIN_W + (parseFloat(getComputedStyle(charts).columnGap) || 0);
// chartPanelHTML is one chart panel: title, metric names, the button (can: see canWiden), legend, chart box.
function chartPanelHTML({ title, names, legend, aria, i, can }) {
  const wide = can && wideCharts().includes(names[0]), l = wide ? "Verkleinern" : "Auf volle Breite vergrößern";
  return `<div class="panel chart-panel${wide ? " wide" : ""}"><div class="panel-head"><div class="panel-title">${esc(title)}</div><div class="flex"><span class="muted small mono">${esc(names.join(" · "))}</span>${can ? `<button class="ib sm-ib" type="button" data-wide="${esc(names[0])}" title="${l}" aria-label="${esc(`${title}: ${l}`)}">${icon(wide ? "reduce" : "enlarge")}</button>` : ""}</div></div>${legend}
        <div class="chart-box" tabindex="0" role="img" aria-label="${esc(aria)}" data-chart="${i}"></div></div>`;
}
// bindWide binds the buttons; redraw draws all charts again.
function bindWide(charts, redraw) {
  qsa("[data-wide]", charts).forEach((b) => b.onclick = () => {
    const k = b.dataset.wide, l = wideCharts();
    lsSet("pk95mon-wide", JSON.stringify(l.includes(k) ? l.filter((x) => x !== k) : [...l, k]));
    redraw();
    const n = qs(`[data-wide="${CSS.escape(k)}"]`, charts);
    if (n) { n.focus({ preventScroll: true }); n.closest(".chart-panel").scrollIntoView({ block: "nearest" }); }
  });
}

// ---------- chart time window: a preset range ending now, or a window of the user's own ----------
// MIN_WIN/MAX_WIN bound a window of the user's own (the API takes 1 min … 400 days, see
// metricWindow in internal/api/devices.go).
const MIN_WIN = 600, MAX_WIN = 400 * 86400;
// rangeBarHTML: the preset ranges, "Zeitraum …" and – while zoomed – earlier, later, zoom out, back.
const rangeBarHTML = (range) => `<div class="seg" role="group" aria-label="Zeitraum">${RANGES.map(([k, l]) => `<button type="button" data-range="${k}" aria-pressed="${k === range}">${l}</button>`).join("")}</div>
  <button class="btn gray sm" type="button" data-win-pick aria-pressed="false" title="Von und bis selbst wählen – oder im Diagramm mit der Maus einen Ausschnitt markieren">${icon("calendar")} Zeitraum …</button>
  <span class="zoom-ctl" data-zoom hidden><button class="ib" type="button" data-win-move="-1" title="Früher" aria-label="Früher">${icon("chevron-left")}</button><button class="ib" type="button" data-win-move="1" title="Später" aria-label="Später">${icon("chevron-right")}</button><button class="btn gray sm" type="button" data-win-out title="Doppelter Zeitraum (oder Doppelklick ins Diagramm)">${icon("zoom-out")} Herauszoomen</button><button class="btn gray sm" type="button" data-win-back>${icon("back")} Zurück</button></span>`;

// chartWindow binds the controls of rangeBarHTML in bar and keeps the time window of a chart page:
// a preset range (w.win null, the charts follow now) or a window of the user's own {from, to} –
// marked in a chart, moved, zoomed out or picked as dates. hist is the zoom history of "Zurück".
// changed() reloads the charts; onPreset(range) remembers a picked preset.
function chartWindow(bar, range, changed, onPreset) {
  const w = { range, win: null, hist: [] };
  const sync = () => {
    qsa("[data-range]", bar).forEach((x) => x.setAttribute("aria-pressed", !w.win && x.dataset.range === w.range));
    qs("[data-win-pick]", bar).setAttribute("aria-pressed", !!w.win);
    qs("[data-zoom]", bar).hidden = !w.win;
    if (w.win) qs('[data-win-move="1"]', bar).disabled = w.win.to >= nowSec() - 60;
    qs("[data-win-back]", bar).disabled = !w.hist.length;
  };
  // fit keeps the span between MIN_WIN and MAX_WIN around its middle and not past now
  const fit = (from, to) => {
    const span = Math.round(Math.min(MAX_WIN, Math.max(MIN_WIN, to - from)));
    const end = Math.min(nowSec(), Math.round((from + to) / 2 + span / 2));
    return { from: end - span, to: end };
  };
  const go = (win, push) => {
    if (push) { w.hist.push(w.win ? w.win : { range: w.range }); if (w.hist.length > 30) w.hist.shift(); }
    w.win = win; sync(); changed();
  };
  w.cur = () => w.win || { from: nowSec() - RANGE_SECS[w.range], to: nowSec() };
  w.query = () => (w.win ? `from=${w.win.from}&to=${w.win.to}` : `range=${enc(w.range)}`);
  w.zoom = (from, to) => go(fit(from, to), true);
  w.out = () => { const c = w.cur(), h = (c.to - c.from) / 2; go(fit(c.from - h, c.to + h), true); };
  const move = (dir) => { const c = w.cur(), h = (dir * (c.to - c.from)) / 2; go(fit(c.from + h, c.to + h), false); };
  const back = () => { const p = w.hist.pop(); if (!p) return; if (p.range) { w.range = p.range; go(null, false); } else go(p, false); };
  qsa("[data-range]", bar).forEach((b) => b.onclick = () => { w.range = b.dataset.range; w.hist = []; onPreset(w.range); go(null, false); });
  qsa("[data-win-move]", bar).forEach((b) => b.onclick = () => move(+b.dataset.winMove));
  qs("[data-win-out]", bar).onclick = w.out;
  qs("[data-win-back]", bar).onclick = back;
  qs("[data-win-pick]", bar).onclick = () => {
    const c = w.cur();
    formDialog({
      title: "Zeitraum wählen", ic: "calendar", button: "Anzeigen", cls: "",
      text: "Von wann bis wann die Diagramme reichen. Einen Ausschnitt kannst du auch direkt im Diagramm mit der Maus markieren.",
      fields: [{ name: "from", label: "Von", type: "datetime-local", value: localInput(c.from) }, { name: "to", label: "Bis", type: "datetime-local", value: localInput(c.to) }],
      submit: (v) => {
        const f = Math.floor(new Date(v.from).getTime() / 1000), t = Math.floor(new Date(v.to).getTime() / 1000);
        const bad = (k, m) => Object.assign(new Error(m), { fields: { [k]: m } });
        if (!f) throw bad("from", "Bitte Datum und Uhrzeit angeben.");
        if (!t) throw bad("to", "Bitte Datum und Uhrzeit angeben.");
        if (f >= nowSec()) throw bad("from", "Liegt in der Zukunft.");
        if (t <= f) throw bad("to", "Muss nach dem Beginn liegen.");
        if (t - f > MAX_WIN) throw bad("to", "Höchstens 400 Tage.");
        w.zoom(f, t);
      },
    });
  };
  sync();
  return w;
}

// chartsTab: series picker and charts; att = attached agents [{device, status}] whose series a
// parent offers too (fetched with the agent's own id, labelled "<node> · …" unless the node is
// named like the parent).
async function chartsTab(box, dv, st, alive, att = []) {
  box.innerHTML = loadingPanel();
  const srcs = [{ dev: dv.id, prefix: "", st }, ...att.map((a) => ({ dev: a.device.id, prefix: attLabel(a.device, dv), st: a.status || {} }))];
  const res = await Promise.all(srcs.map((x, i) => GET(`/api/devices/${enc(x.dev)}/series`).catch((e) => { if (i === 0) throw e; return { series: [] }; })));
  if (!alive()) return;
  const series = [], names = {};
  srcs.forEach((src, i) => {
    const nm = Object.fromEntries((src.st.checks || []).map((c) => [c.key, c.name]));
    const list = (res[i].series || []).filter((x) => ownCheck(i === 0 ? dv.type : (att[i - 1].device || {}).type, x.check_key || "")).map((x) => ({ ...x, uid: `${src.dev}:${x.id}`, dev: src.dev, prefix: src.prefix, own: i === 0, gk: `${src.dev}|${x.check_key || ""}` }));
    list.forEach((x) => { names[x.gk] = (src.prefix ? src.prefix + " · " : "") + (nm[x.check_key] || x.check_key || "Weitere"); });
    list.sort((a, b) => String(names[a.gk]).localeCompare(String(names[b.gk]), "de", { numeric: true }) || metricLabel(a.name).localeCompare(metricLabel(b.name), "de") || String(a.instance).localeCompare(String(b.instance), "de", { numeric: true }));
    series.push(...list);
  });
  if (!series.length) {
    box.innerHTML = empty("Noch keine Messwerte", "Sobald das Gerät Werte liefert, stehen sie hier als Diagramm – bis zu einem Jahr zurück.", "", "chart");
    return;
  }
  const byUid = new Map(series.map((x) => [x.uid, x]));
  const skey = (x) => (x.own ? "" : "@" + x.dev + "|") + x.name + "|" + (x.instance || "");
  const selKey = "pk95mon-series:" + dv.id;
  let sel;
  try { const saved = JSON.parse(lsGet(selKey) || "null"); if (Array.isArray(saved)) sel = new Set(series.filter((x) => saved.includes(skey(x))).map((x) => x.uid)); } catch (e) { /* ignore */ }
  if (!sel || !sel.size) sel = defaultSelection(series);
  const range = RANGES.some(([k]) => k === lsGet("pk95mon-range")) ? lsGet("pk95mon-range") : "24h";
  const groups = groupBy(series, (x) => x.gk);
  box.innerHTML = `<div class="chart-bar">${rangeBarHTML(range)}
      <span class="muted small" data-ch-info></span></div>
    <details class="panel sp" data-sp><summary><span class="sp-title">${icon("list")} Werte auswählen</span><span class="muted small" data-sp-count></span>${icon("chevron-down", "sp-chev")}</summary>
      <div class="sp-groups">${groups.map(([k, list]) => `<div class="sp-group"><b>${esc(names[k] || "Weitere")}</b>${list.map((x) => `<label class="check"><input type="checkbox" data-sid="${esc(x.uid)}" ${sel.has(x.uid) ? "checked" : ""}><span>${esc(metricLabel(x.name))}${x.instance ? ` <span class="muted">${esc(x.instance)}</span>` : ""}</span></label>`).join("")}</div>`).join("")}</div>
      <div class="flex mt"><button class="btn gray sm" type="button" data-sp-def>Standardauswahl</button><button class="btn gray sm" type="button" data-sp-none>Keine</button></div></details>
    <div class="charts" data-charts></div>`;
  const charts = qs("[data-charts]", box);
  let cache = null, loadTimer = null, loadSeq = 0;
  const win = chartWindow(qs(".chart-bar", box), range, () => load().catch(toastErr), (k) => lsSet("pk95mon-range", k));
  const count = () => { qs("[data-sp-count]", box).textContent = `${sel.size} von ${series.length}`; };
  const save = () => { lsSet(selKey, JSON.stringify(series.filter((x) => sel.has(x.uid)).map(skey))); };
  const drawCharts = () => {
    if (!cache || !alive()) return;
    const by = groupBy(cache.series || [], (x) => x.name + "|" + (x.unit || metricUnitOf(x.name)));
    const di = (n) => { const i = DEFAULT_SERIES.indexOf(n); return i < 0 ? 99 : i; };
    by.sort(([a], [b]) => di(a.split("|")[0]) - di(b.split("|")[0]) || metricLabel(a.split("|")[0]).localeCompare(metricLabel(b.split("|")[0]), "de"));
    const from = cache.from || win.cur().from, to = cache.to || win.cur().to;
    qs("[data-ch-info]", box).textContent = `${fmtTime(from, true)} bis ${fmtTime(to, true)}${cache.step ? ` · ein Punkt je ${fmtUptime(cache.step)}` : ""}`;
    if (!by.length) { charts.innerHTML = empty("Keine Daten im Zeitraum", "", "", "chart"); return; }
    const lbl = (x) => x.label || x.instance || metricLabel(x.name);
    const can = canWiden(charts, by.length);
    charts.innerHTML = by.map(([k, list], gi) => {
      const [n, unit] = k.split("|");
      list.sort((a, b) => (a.label !== undefined) - (b.label !== undefined) || String(lbl(a)).localeCompare(String(lbl(b)), "de", { numeric: true }));
      const last = (x) => { for (let i = (x.points || []).length - 1; i >= 0; i--) if (isNum(x.points[i][1])) return x.points[i][1]; return null; };
      const legend = list.length > 1 || list[0].instance || list[0].label ? `<div class="legend">${list.map((x, i) => `<span><i class="sw s${i % N_COLORS}"></i>${esc(lbl(x))} <b>${esc(fmtVal(last(x), unit))}</b>${avgHTML(x, unit)}</span>`).join("")}</div>` : `<div class="legend"><span>zuletzt <b>${esc(fmtVal(last(list[0]), unit))}</b>${avgHTML(list[0], unit)}</span></div>`;
      return chartPanelHTML({ title: metricLabel(n), names: [n], legend, i: gi, can,
        aria: `Diagramm ${metricLabel(n)}, ${list.length} ${list.length === 1 ? "Reihe" : "Reihen"} – mit den Pfeiltasten durch die Werte gehen, mit + und − zoomen` });
    }).join("");
    bindWide(charts, drawCharts);
    qsa("[data-chart]", charts).forEach((cb) => { const [k, list] = by[+cb.dataset.chart]; drawChart(cb, list, k.split("|")[1], from, to, cache.step, undefined, win); });
  };
  const load = async () => {
    const chosen = series.filter((x) => sel.has(x.uid));
    if (!chosen.length) { cache = null; charts.innerHTML = empty("Keine Werte ausgewählt", "Oben unter „Werte auswählen“ ankreuzen, was du sehen möchtest.", "", "chart"); return; }
    charts.classList.add("loading");
    const seq = ++loadSeq;
    try {
      // The API answers at most MAX_CHART_SERIES series of one device per request; larger selections are split.
      const reqs = [];
      for (const [dev, list] of groupBy(chosen, (x) => x.dev)) {
        for (let i = 0; i < list.length; i += MAX_CHART_SERIES) reqs.push([dev, list.slice(i, i + MAX_CHART_SERIES)]);
      }
      const parts = await Promise.all(reqs.map(([dev, list]) => GET(`/api/devices/${enc(dev)}/metrics?series=${list.map((x) => enc(x.id)).join(",")}&${win.query()}`)
        .then((r) => ({ ...r, series: (r.series || []).map((m) => { const x = byUid.get(`${dev}:${m.id}`); return x && x.prefix ? { ...m, label: `${x.prefix} · ${m.instance || metricLabel(m.name)}` } : m; }) }))));
      if (!alive() || seq !== loadSeq) return; // a newer load (range or selection change) wins
      const own = parts.find((p, i) => reqs[i][0] === dv.id) || parts[0];
      cache = { ...own, step: Math.max(...parts.map((p) => p.step || 0)) || own.step, series: parts.flatMap((p) => p.series || []) };
      drawCharts();
    } finally { if (seq === loadSeq) charts.classList.remove("loading"); }
  };
  const changed = () => { count(); save(); clearTimeout(loadTimer); loadTimer = setTimeout(() => load().catch(toastErr), 350); };
  qsa("[data-sid]", box).forEach((x) => x.onchange = () => { if (x.checked) sel.add(x.dataset.sid); else sel.delete(x.dataset.sid); changed(); });
  const setAll = (n) => { sel = n; qsa("[data-sid]", box).forEach((x) => { x.checked = sel.has(x.dataset.sid); }); changed(); };
  qs("[data-sp-def]", box).onclick = () => { lsSet(selKey, ""); setAll(defaultSelection(series)); };
  qs("[data-sp-none]", box).onclick = () => setAll(new Set());
  count();
  onResize = () => { if (alive()) drawCharts(); };
  await load();
}

// ---------- check page (/devices/<id>/checks/<key>): one check with its charts ----------
// CHART_PAIRS: metrics drawn together in one chart [names, title, labels, second line dashed].
const CHART_PAIRS = [
  [["net.rx", "net.tx"], "Datenverkehr", ["Empfangen", "Gesendet"]],
  [["if.rx", "if.tx"], "Datenverkehr", ["Empfangen", "Gesendet"]],
  [["guest.netin", "guest.netout"], "Netzwerk", ["Empfangen", "Gesendet"]],
  [["guest.diskread", "guest.diskwrite"], "Datenträger", ["Lesen", "Schreiben"]],
  [["ups.input", "ups.output"], "Spannung", ["Eingang", "Ausgang"]],
  [["mem.used", "mem.total"], "Arbeitsspeicher belegt", ["Belegt", "Gesamt"], true],
  [["disk.used", "disk.total"], "Belegt", ["Belegt", "Gesamt"], true],
  [["storage.used", "storage.total"], "Belegt", ["Belegt", "Gesamt"], true],
  [["poe.power", "poe.budget"], "PoE-Leistung", ["Verbrauch", "Budget"], true],
];
const seriesUnit = (s) => s.unit || metricUnitOf(s.name);
// checkCharts groups the series of one check into charts: the pairs above, else one chart per
// metric name (several instances as several lines); ordered like the check's metrics.
function checkCharts(series, c) {
  const order = ((c && c.metrics) || []).map((m) => m.n);
  const rank = (n) => (n === "uptime" ? 9999 : order.includes(n) ? order.indexOf(n) : 100 + (DEFAULT_SERIES.includes(n) ? DEFAULT_SERIES.indexOf(n) : 900));
  const multi = new Set(series.map((s) => s.instance || "")).size > 1;
  const used = new Set(), out = [];
  for (const [names, title, labels, dash] of CHART_PAIRS) {
    const list = series.filter((s) => names.includes(s.name));
    if (!list.some((s) => s.name === names[0])) continue;
    list.forEach((s) => used.add(s));
    list.sort((a, b) => names.indexOf(a.name) - names.indexOf(b.name) || String(a.instance).localeCompare(String(b.instance), "de", { numeric: true }));
    out.push({ title, names, unit: seriesUnit(list[0]), rank: Math.min(...names.map(rank)),
      list: list.map((s) => ({ ...s, label: labels[names.indexOf(s.name)] + (multi && s.instance ? " " + s.instance : ""), dash: !!dash && names.indexOf(s.name) === 1 })) });
  }
  for (const [n, list] of groupBy(series.filter((s) => !used.has(s)), (s) => s.name)) {
    list.sort((a, b) => String(a.instance).localeCompare(String(b.instance), "de", { numeric: true }));
    out.push({ title: metricLabel(n), names: [n], unit: seriesUnit(list[0]), rank: rank(n), list: list.map((s) => ({ ...s, label: list.length > 1 && s.instance ? s.instance : metricLabel(n) })) });
  }
  return out.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title, "de"));
}
// effThreshold returns the threshold that applies to a metric (see DESIGN.md "Evaluation"): device
// with instance > device > profile with instance > profile > global with instance > global >
// thresholds of the Zentrale > default; with its source. prof: the device's threshold profile (profileOf) or null.
function effThreshold(dev, settings, n, inst, prof) {
  const pick = (list) => (inst ? (list || []).find((t) => t.metric === `${n}:${inst}`) : null) || (list || []).find((t) => t.metric === n);
  for (const [list, src] of [[dev, "Dieses Gerät"], [prof && prof.thresholds, prof ? `Profil „${prof.name}“` : ""], [settings.thresholds, "Alle Geräte"], [settings.central_thresholds, "Zentrale"], [settings.defaults, "Standard"]]) { const t = pick(list); if (t) return { t, src }; }
  return null;
}
// profileOf returns the threshold profile of a device from the settings, or null.
const profileOf = (settings, dev) => ((settings && settings.threshold_profiles) || []).find((p) => dev && p.id === dev.threshold_profile) || null;

// ---------- explanations (check page: "Was bedeutet das?") ----------
// EXPLAIN: per metric what it measures, why a bad value matters and what to do. Texts for the
// end user (German); `code` marks commands to run on the host.
const EXPLAIN = {
  "disk.media_errors": { what: "Wie oft die NVMe-SSD Daten nicht mehr fehlerfrei lesen konnte – auch nicht mit ihrer eingebauten Fehlerkorrektur (ECC). Der Zähler steigt nur und wird nie zurückgesetzt.",
    why: "Die betroffenen Daten können beschädigt sein. Ein einzelner Fehler kann ein Ausreißer sein (z. B. nach einem Stromausfall). Steigt der Zähler weiter, verschleißt der Flash-Speicher oder der Controller hat ein Problem – die SSD kann bald ausfallen.",
    todo: ["Prüfen, ob die Sicherungen aktuell sind und sich zurückspielen lassen.", "Auf dem Server `smartctl -a /dev/<platte>` ausführen und das Fehlerprotokoll („Error Information Log“) ansehen.", "Bei ZFS einen Scrub starten (`zpool scrub <pool>`) – er findet beschädigte Blöcke und repariert sie aus der Spiegelung.", "Steigt der Wert weiter: SSD tauschen. Bleibt er stehen, den Alarm quittieren: Er meldet sich wieder, sobald der Zähler steigt."] },
  "disk.temp": { what: "Die Temperatur der Platte laut SMART.",
    why: "Zu warme Platten altern schneller. SSDs drosseln ab etwa 70 °C ihre Geschwindigkeit (Thermal Throttling), und dauerhafte Hitze lässt die Flash-Zellen ihre Ladung schneller verlieren – Daten können unlesbar werden. Festplatten fühlen sich bis etwa 45 °C wohl; darüber steigt die Ausfallrate deutlich.",
    todo: ["Lüfter und Luftstrom prüfen: Staub, ausgefallener Lüfter, verdeckte Öffnungen.", "Raumtemperatur im Serverraum prüfen.", "NVMe-SSDs ohne Kühlkörper: Kühlkörper nachrüsten.", "Kurze Spitzen bei viel Last (Sicherung, Scrub) sind normal – dauerhaft hohe Werte nicht."] },
  "disk.wearout": { what: "Wie viel der vom Hersteller garantierten Schreibmenge (TBW) die SSD schon verbraucht hat. 100 % heißt: Lebensdauer laut Hersteller erreicht.",
    why: "Flash-Zellen vertragen nur eine begrenzte Zahl von Schreibvorgängen. Je näher an 100 %, desto eher fallen Zellen aus; viele SSDs schalten dann in einen Nur-Lesen-Modus und der Server steht.",
    todo: ["Ersatz-SSD einplanen und rechtzeitig tauschen.", "Prüfen, was so viel schreibt – z. B. Protokolle, Auslagerung, viele Snapshots.", "Für Server Enterprise-SSDs mit hoher Schreibfestigkeit (TBW/DWPD) verwenden, besonders unter ZFS oder Ceph."] },
  "disk.spare": { what: "Der Reservespeicher der NVMe-SSD, mit dem sie defekte Zellen ersetzt (100 % = noch unbenutzt).",
    why: "Sinkt die Reserve, ersetzt die SSD schon viele defekte Zellen. Unter dem Grenzwert des Herstellers (meist 10 %) ist ein Ausfall absehbar.",
    todo: ["Sicherungen prüfen.", "SSD zeitnah tauschen."] },
  "disk.pending": { what: "Sektoren, die beim Lesen nicht gelesen werden konnten und darauf warten, beim nächsten Schreiben ersetzt zu werden.",
    why: "Die Daten in diesen Sektoren sind zurzeit nicht lesbar – ein deutliches Zeichen für eine beschädigte Oberfläche oder einen schwächelnden Lesekopf. Meist folgen weitere Fehler.",
    todo: ["Sicherungen prüfen.", "Bei ZFS oder RAID einen Scrub bzw. eine Prüfung starten, damit die Daten aus der Redundanz neu geschrieben werden.", "Einen langen SMART-Selbsttest starten: `smartctl -t long /dev/<platte>`.", "Platte tauschen – vor allem, wenn der Wert steigt."] },
  "disk.reallocated": { what: "Sektoren, die die Platte als defekt erkannt und durch Reservesektoren ersetzt hat.",
    why: "Einzelne ersetzte Sektoren kommen vor. Steigt der Zähler, verschlechtert sich die Oberfläche, und irgendwann sind die Reservesektoren aufgebraucht.",
    todo: ["Wert beobachten: Bleibt er über Wochen gleich, ist das meist unkritisch – dann den Alarm quittieren. Er meldet sich wieder, sobald der Zähler steigt.", "Steigt er: Sicherungen prüfen und die Platte tauschen."] },
  "disk.uncorrectable": { what: "Lesefehler, die die Platte auch mit ihrer Fehlerkorrektur nicht beheben konnte.",
    why: "Daten wurden nicht korrekt gelesen. Ohne Redundanz (RAID, ZFS-Spiegel) können Dateien oder VM-Festplatten beschädigt sein.",
    todo: ["Sicherungen prüfen.", "Bei ZFS einen Scrub starten (`zpool scrub <pool>`).", "Platte tauschen, wenn der Wert steigt."] },
  "disk.crc_errors": { what: "Übertragungsfehler zwischen Platte und Controller.",
    why: "Das ist fast immer ein Problem mit Kabel, Stecker oder Backplane – nicht mit der Platte selbst. Die Übertragung wird wiederholt, kann aber langsam werden.",
    todo: ["SATA-Kabel tauschen bzw. Stecker prüfen, notfalls einen anderen Port verwenden.", "Der Zähler bleibt danach stehen, er sinkt nicht – wichtig ist, dass er nicht weiter steigt."] },
  "zfs.errors": { what: "Lese-, Schreib- und Prüfsummenfehler der Platten im Pool (aus `zpool status`).",
    why: "ZFS hat beschädigte oder nicht lesbare Daten entdeckt. Mit Redundanz repariert ZFS sie selbst – die Ursache (Platte, Kabel, Controller oder Arbeitsspeicher) bleibt aber bestehen.",
    todo: ["Auf dem Server `zpool status -v <pool>` ansehen: Welche Platte zählt Fehler?", "SMART-Werte dieser Platte und das Kabel prüfen.", "Nach der Behebung `zpool clear <pool>` ausführen und einen Scrub starten."] },
  "ad.repl_age": { what: "Wie viele Stunden die letzte erfolgreiche eingehende Replikation von diesem Partner-Domänencontroller zurückliegt (älteste Partition).", why: "Repliziert ein DC nicht mehr, laufen Kennwörter, Konten und Gruppenrichtlinien auseinander – Anmeldungen schlagen an einem Standort fehl. Nach der Tombstone-Lebensdauer (meist 180 Tage) darf der Partner gar nicht mehr replizieren.", todo: ["Auf dem DC „repadmin /showrepl“ und „repadmin /replsummary“ ausführen.", "Erreichbarkeit, DNS-Auflösung und Firewall (RPC, Port 135 und dynamische Ports) zum Partner prüfen.", "Nach der Ursache „repadmin /syncall /AdeP“ ausführen."] },
  "m365.sync_age": { what: "Wie viele Stunden die letzte Synchronisierung von Entra Connect (oder Cloud Sync) aus dem lokalen Active Directory zurückliegt. Normal läuft sie alle 30 Minuten.", why: "Steht die Synchronisierung, kommen neue Mitarbeiter, Kennwortänderungen, Sperrungen und Gruppenänderungen nicht in Microsoft 365 an – ausgeschiedene Mitarbeiter können sich weiter anmelden.", todo: ["Auf dem Entra-Connect-Server den Dienst „Microsoft Azure AD Sync“ (ADSync) prüfen und starten.", "Im Synchronization Service Manager die letzten Läufe und Fehler ansehen.", "In PowerShell „Start-ADSyncSyncCycle -PolicyType Delta“ ausführen.", "Ist das Konto des Connectors abgelaufen oder gesperrt? Ist der Server aktuell (alte Versionen werden abgeschaltet)?"] },
  "m365.cred_days": { what: "Wie viele Tage das Geheimnis oder Zertifikat der App-Registrierung noch gültig ist (das am längsten gültige zählt).", why: "Läuft es ab, hört die Anwendung schlagartig auf zu funktionieren – Scan-to-Mail, Sicherungen, Schnittstellen oder dieses Monitoring.", todo: ["Im Entra Admin Center unter App-Registrierungen → Zertifikate & Geheimnisse ein neues Geheimnis anlegen.", "Den neuen Wert in der Anwendung eintragen (bei dieser Überwachung: am Gerät unter Bearbeiten).", "Das alte Geheimnis danach löschen. Wird die App nicht mehr gebraucht, die App-Registrierung entfernen."] },
  "conntrack.usage": { what: "Wie voll die Verbindungstabelle (conntrack) der Firewall ist – jede offene Verbindung belegt einen Eintrag.", why: "Ist die Tabelle voll, verwirft die Firewall neue Verbindungen: Webseiten laden nicht, VPN und Telefonie brechen ab.", todo: ["Prüfen, ob ein Gerät ungewöhnlich viele Verbindungen öffnet (Schadsoftware, falsch konfigurierte Anwendung).", "Bei dauerhaft hoher Last die Tabellengröße der Firewall erhöhen oder eine größere Appliance einplanen."] },
  "gw.latency": { what: "Antwortzeit des Überwachungsziels über diese Leitung, wie die OPNsense-Gateway-Überwachung (dpinger) sie misst.", why: "Steigt die Latenz deutlich, ist die Leitung überlastet oder gestört – Telefonie und Videokonferenzen leiden zuerst.", todo: ["Auslastung der Leitung prüfen (Sicherungen, große Uploads).", "Bei dauerhaft hohen Werten den Anbieter kontaktieren."] },
  "gw.loss": { what: "Anteil der verlorenen Pakete zum Überwachungsziel dieser Leitung.", why: "Paketverlust bremst jede Verbindung; ab einem Grenzwert schaltet OPNsense auf die Ausfallleitung um.", todo: ["Modem bzw. Router des Anbieters und die Kabel prüfen.", "Störung beim Anbieter melden, wenn der Verlust bleibt."] },
  "license.days": { what: "In wie vielen Tagen die Lizenz bzw. das Abonnement der Firewall abläuft (z. B. Sophos Network oder Web Protection).", why: "Läuft ein Abonnement ab, fallen seine Schutzfunktionen weg – IPS, Webfilter, Sandbox oder Support –, ohne dass die Firewall laut meldet.", todo: ["Die Verlängerung beim Händler bzw. im Sophos-Partnerportal bestellen.", "Nach der Verlängerung in der Firewall die Lizenzen synchronisieren (Sophos: Verwaltung → Lizenzierung → „Lizenzen synchronisieren“)."] },
  "m365.sub_days": { what: "In wie vielen Tagen das Abonnement endet – angezeigt für Testversionen und Abonnements, die abgelaufen oder gesperrt sind.", why: "Endet es, verlieren die Benutzer die Lizenz: erst Kulanzzeit, dann gesperrt, am Ende werden Daten gelöscht.", todo: ["Im Microsoft 365 Admin Center unter Abrechnung → Ihre Produkte das Abonnement verlängern oder kaufen.", "Bei einer Testversion entscheiden, ob sie in ein bezahltes Abonnement übergehen soll.", "Wird das Produkt nicht mehr gebraucht, die Lizenzen den Benutzern entziehen."] },
  "m365.lic_free": { what: "Wie viele Lizenzen dieses Produkts noch frei sind (gekauft minus zugewiesen).", why: "Ohne freie Lizenz lässt sich kein neuer Mitarbeiter einrichten; zu viele freie Lizenzen kosten Geld.", todo: ["Vor einem Neuzugang rechtzeitig Lizenzen nachkaufen.", "Lizenzen ausgeschiedener Mitarbeiter entziehen.", "Eine Warnschwelle für wenige freie Lizenzen am Gerät unter Schwellwerte (Messwert m365.lic_free, unterhalb) setzen."] },
  "unifi.storage_usage": { what: "Wie voll der Aufnahmespeicher von UniFi Protect ist.", why: "Ein voller Speicher ist bei Protect normal: die ältesten Aufnahmen werden überschrieben. Wächst die Zahl der Kameras, sinkt aber die Zeit, die zurückreicht.", todo: ["In Protect unter Einstellungen → Aufzeichnung die Aufbewahrungsdauer prüfen.", "Für längere Aufbewahrung eine größere oder zusätzliche Festplatte einbauen."] },
  "unifi.latency": { what: "Antwortzeit ins Internet, wie die UniFi-Konsole sie misst.", why: "Hohe Latenz macht Telefonie, Videokonferenzen und Cloud-Anwendungen zäh.", todo: ["Auslastung der Leitung prüfen (große Uploads, Sicherungen in die Cloud).", "Bei dauerhaft hohen Werten den Anbieter kontaktieren."] },
  "mssql.log_backup_age": { what: "Wie viele Stunden die letzte Sicherung des Transaktionslogs zurückliegt – für Datenbanken im Wiederherstellungsmodell „Vollständig“.", why: "Im Modell „Vollständig“ wird das Log erst nach einer Protokollsicherung wiederverwendet. Ohne sie wächst die Logdatei, bis die Platte voll ist – dann steht die Datenbank. Und eine Wiederherstellung auf einen Zeitpunkt ist nur bis zur letzten Protokollsicherung möglich.", todo: ["Im Sicherungsprogramm (Veeam: „Transaktionsprotokolle sichern“) oder per Wartungsplan regelmäßige Protokollsicherungen einrichten.", "Braucht die Datenbank keine Wiederherstellung auf einen Zeitpunkt, das Wiederherstellungsmodell auf „Einfach“ stellen.", "Ist das Log schon riesig, nach der ersten Protokollsicherung die Datei verkleinern (DBCC SHRINKFILE)."] },
  "mssql.express_usage": { what: "Wie viel der 10-GB-Grenze, die SQL Server Express je Datenbank hat, die Datendateien belegen (das Log zählt nicht).", why: "Ist die Grenze erreicht, kann die Datenbank nicht mehr wachsen – die Anwendung meldet Fehler beim Speichern und steht.", todo: ["Beim Hersteller der Anwendung nachfragen, ob alte Daten archiviert oder gelöscht werden können.", "Auf eine SQL-Server-Standard-Lizenz wechseln (z. B. über den Hersteller der Anwendung).", "Leere Bereiche freigeben, falls viel gelöscht wurde (Datenbank verkleinern)."] },
  "mssql.log_usage": { what: "Wie viel Prozent der Logdatei gerade belegt sind (DBCC SQLPERF(LOGSPACE)).", why: "Ein volles Log kann meist wachsen; ist es fest begrenzt oder die Platte voll, stoppt die Datenbank alle Änderungen.", todo: ["Unter „Log wartet auf“ steht, was die Wiederverwendung blockiert (z. B. LOG_BACKUP = Protokollsicherung fehlt, ACTIVE_TRANSACTION = lange Transaktion).", "Protokollsicherungen einrichten oder das Wiederherstellungsmodell „Einfach“ verwenden."] },
  "mssql.data_size": { what: "Wie groß die Datendateien der Datenbank sind.", why: "Der Verlauf zeigt, wie schnell die Datenbank wächst – wichtig für Plattenplatz und Sicherungsdauer.", todo: ["Starkes Wachstum mit dem Hersteller der Anwendung klären (Protokolltabellen, Anhänge)."] },
  "ad.time_offset": { what: "Wie viele Sekunden die Uhr des Domänencontrollers vom PDC-Emulator abweicht.", why: "Kerberos lehnt Anmeldungen ab, wenn Uhren mehr als 5 Minuten auseinanderliegen.", todo: ["Mit „w32tm /query /status“ die Zeitquelle prüfen.", "Mit „w32tm /resync /rediscover“ neu synchronisieren.", "Auf virtuellen DCs die Zeitsynchronisierung des Hypervisors abschalten (Hyper-V: Integrationsdienst „Zeitsynchronisierung“)."] },
  "forecast.days": { what: "In wie vielen Tagen der Speicher voll ist, wenn er so weiterwächst wie in den letzten 14 Tagen (Trend der Belegung; nach einer einmaligen Bereinigung zählt nur die Zeit danach; wird regelmäßig aufgeräumt – z. B. Garbage Collection eines Backup-Datastores –, zählt, ob der Stand vor jedem Aufräumen steigt).", why: "Die Warnung bei 85 % kommt bei schnell wachsenden Datenlaufwerken oft zu spät. Die Prognose meldet sich einen Monat vorher (Warnung unter 30, kritisch unter 7 Tagen).", todo: ["Prüfen, was wächst (Protokolle, Sicherungen, Papierkorb, Schattenkopien, Snapshots).", "Aufräumen oder den Speicher rechtzeitig vergrößern.", "Wächst der Speicher planmäßig, die Grenzen am Gerät (Bearbeiten → Schwellwerte) oder für alle unter „Schwellwerte“ anpassen (Messwert forecast.days)."] },
  "zfs.usage": { what: "Die Belegung des ZFS-Pools.",
    why: "ZFS wird ab etwa 80 % Belegung deutlich langsamer, weil es schwerer freie Blöcke findet. Bei 100 % können VMs hängen bleiben, und selbst das Löschen wird mühsam.",
    todo: ["Alte Snapshots und Sicherungen löschen.", "Nicht mehr genutzte VM-Festplatten entfernen.", "Den Pool erweitern."] },
  "zfs.scrub_age": { what: "Tage seit dem letzten vollständigen Scrub – dabei liest ZFS alle Daten und vergleicht sie mit ihren Prüfsummen.",
    why: "Nur ein Scrub findet stille Datenfehler („Bit Rot“), bevor sie beim Lesen auffallen oder eine zweite Platte ausfällt und die Redundanz fehlt. Proxmox plant normalerweise einen Scrub im Monat.",
    todo: ["Scrub starten: `zpool scrub <pool>`.", "Prüfen, ob der monatliche Scrub geplant ist (`/etc/cron.d/zfsutils-linux`)."] },
  "zfs.frag": { what: "Wie zerstückelt der freie Platz im Pool ist.", why: "Hohe Fragmentierung macht das Schreiben langsamer, ist aber kein Fehler.", todo: ["Freien Platz schaffen – Fragmentierung sinkt, wenn der Pool nicht zu voll ist."] },
  "cpu.iowait": { what: "Der Anteil der Zeit, in der die Prozessoren warten, weil Daten von den Platten noch nicht da sind (in Proxmox „IO-Verzögerung“).",
    why: "Hohe Werte bedeuten: Der Speicher ist der Engpass. VMs reagieren träge, obwohl die CPU frei ist.",
    todo: ["Prüfen, welche VM gerade viel liest oder schreibt (Gast-Datenträger in den Diagrammen).", "Sicherungen und Scrubs zeitlich entzerren.", "Langsame oder fehlerhafte Platten ausschließen (SMART-Werte)."] },
  "cpu.usage": { what: "Wie stark die Prozessoren ausgelastet sind.", why: "Dauerhaft volle CPUs machen Dienste und VMs langsam.", todo: ["Prüfen, welcher Prozess oder welche VM die Last erzeugt.", "Kurze Spitzen sind normal; der Alarm kommt erst, wenn die Last mehrere Werte lang hoch bleibt."] },
  "mem.usage": { what: "Wie viel Arbeitsspeicher belegt ist.", why: "Ist der Speicher voll, lagert das System aus oder beendet Prozesse – alles wird langsam. Unter Proxmox belegt der ZFS-Cache (ARC) viel Speicher, gibt ihn aber bei Bedarf frei.", todo: ["Größte Verbraucher suchen (VMs, Dienste).", "Bei ZFS den ARC begrenzen oder Speicher nachrüsten."] },
  "swap.usage": { what: "Wie viel ausgelagert ist (Swap).", why: "Viel Auslagerung bedeutet zu wenig Arbeitsspeicher und macht das System spürbar langsam.", todo: ["Speicherverbrauch prüfen.", "Speicher nachrüsten oder Last verteilen."] },
  "disk.usage": { what: "Die Belegung des Dateisystems.", why: "Ist es voll, können Programme und Datenbanken nicht mehr schreiben – Dienste fallen aus, Protokolle und Updates scheitern.", todo: ["Große Verzeichnisse suchen (`du -sh /*`), alte Protokolle und Sicherungen löschen.", "Datenträger vergrößern."] },
  "storage.usage": { what: "Die Belegung des Proxmox-Speichers.", why: "Ist er voll, können VMs nicht mehr schreiben und bleiben hängen; Sicherungen schlagen fehl.", todo: ["Alte Sicherungen, ISOs und Snapshots löschen.", "Speicher erweitern."] },
  "cert.days": { what: "Wie viele Tage das Zertifikat noch gültig ist.", why: "Nach Ablauf zeigen Browser eine Warnung oder verweigern die Verbindung; Programme brechen die Verbindung ab.", todo: ["Zertifikat erneuern (bei Let's Encrypt: prüfen, warum die automatische Erneuerung nicht lief).", "Bei Proxmox: Knoten → System → Zertifikate."] },
  "ping.loss": { what: "Wie viele Ping-Pakete unbeantwortet blieben.", why: "Paketverlust deutet auf Netzwerkprobleme hin (Kabel, Switch, WLAN, Überlast) – Verbindungen werden langsam oder brechen ab.", todo: ["Kabel und Switch-Port prüfen.", "Netzwerkauslastung prüfen."] },
  "ping.rtt": { what: "Wie lange ein Ping hin und zurück braucht.", why: "Hohe Laufzeiten machen Anwendungen träge.", todo: ["Netzwerkauslastung und Leitung prüfen."] },
  "http.time": { what: "Wie lange die Webseite für die Antwort braucht.", why: "Langsame Antworten ärgern Nutzer und deuten auf Überlast oder Störungen hin.", todo: ["Server-Auslastung und Protokolle der Webanwendung prüfen."] },
  "ups.battery": { what: "Der Ladestand des USV-Akkus.", why: "Fällt der Strom aus, reicht ein leerer Akku nicht, um die Server sauber herunterzufahren.", todo: ["Prüfen, ob die USV gerade auf Batterie läuft.", "Ältere Akkus (meist 3–5 Jahre) tauschen."] },
  "av.signature_age": { what: "Wie viele Tage die Virensignaturen alt sind – bei Microsoft Defender und Securepoint Antivirus.", why: "Der Virenschutz holt mehrmals am Tag neue Signaturen. Sind sie Tage alt, erkennt er neue Schadsoftware nicht – meist klemmt das Update: Windows Update oder WSUS (Defender), Internet oder Proxy.", todo: ["Defender: auf dem Server „Update-MpSignature“ in einer PowerShell als Administrator ausführen und die Fehlermeldung lesen; beim WSUS die Klassifizierung „Definitionsupdates“ genehmigen.", "Securepoint: in der Oberfläche „Aktualisieren“ starten und „log\\update.log“ im Programmordner lesen.", "Proxy und Firewall für die Update-Server freigeben (Defender: *.update.microsoft.com, Securepoint: mirrorcdn.mailsecurity.at)."] },
  "ups.runtime": { what: "Wie lange die USV die angeschlossenen Geräte noch versorgen kann.", why: "Ist die Restlaufzeit zu kurz, gehen Server bei einem Stromausfall hart aus – Daten können verloren gehen.", todo: ["Last reduzieren oder Akkus tauschen.", "Automatisches Herunterfahren (NUT) prüfen."] },
  "ups.load": { what: "Wie stark die USV belastet ist.", why: "Eine überlastete USV schaltet ab oder hält nur kurz durch.", todo: ["Geräte auf eine weitere USV verteilen."] },
  "printer.toner": { what: "Der Füllstand des Toners.", why: "Ist er leer, druckt der Drucker nicht mehr.", todo: ["Neuen Toner bestellen."] },
  "poe.usage": { what: "Wie viel des PoE-Budgets der Switch verbraucht.", why: "Ist das Budget erschöpft, versorgt der Switch neue Geräte (Kameras, Access Points, Telefone) nicht mehr mit Strom.", todo: ["Prüfen, welche Ports viel ziehen.", "Geräte auf einen weiteren PoE-Switch verteilen."] },
  "updates.security": { what: "Wie viele Sicherheitsupdates ausstehen.", why: "Offene Sicherheitslücken können angegriffen werden.", todo: ["Updates einspielen und, falls nötig, neu starten."] },
  "domain.days": { what: "Wie viele Tage die Domain noch registriert ist (laut Registry, abgefragt per RDAP).", why: "Läuft eine Domain ab, sind Webseite und E-Mail nicht mehr erreichbar – und nach der Schonfrist kann jemand anderes die Domain registrieren.", todo: ["Beim Provider oder Registrar prüfen, ob die automatische Verlängerung aktiv und die Zahlung hinterlegt ist.", "Die Domain rechtzeitig verlängern."] },
  "updates.age": { what: "Vor wie vielen Tagen Windows zuletzt ein Update installiert hat (Defender-Signaturen nicht mitgezählt).", why: "Microsoft veröffentlicht jeden Monat Sicherheitsupdates. Wer länger als einen Monat nicht patcht, hat bekannte Lücken offen – oft hängt Windows Update, ist per Richtlinie abgeschaltet oder der Server wurde nie neu gestartet.", todo: ["In „Einstellungen → Windows Update“ nach Updates suchen und Fehlermeldungen prüfen.", "Prüfen, ob WSUS oder eine Gruppenrichtlinie die Updates blockiert.", "Ein Wartungsfenster für den Patchday anlegen, damit Neustarts keine Alarme auslösen."] },
  "backup.age": { what: "Wie viele Stunden die neueste Sicherung des Gasts alt ist (aus den Sicherungsspeichern von Proxmox).", why: "Ist die letzte Sicherung zu alt, fehlen bei einem Ausfall alle Änderungen seither.", todo: ["Im Protokoll des Sicherungsjobs nachsehen, warum der Gast nicht gesichert wurde.", "Bei wöchentlichen Sicherungen die Grenze am Gerät anpassen (Bearbeiten → Schwellwerte, Messwert backup.age)."] },
  "job.age": { what: "Wie viele Stunden der letzte Lauf des Jobs zurückliegt (Veeam-Job oder Verify-, Sync-, Prune- und Garbage-Collection-Job des Proxmox Backup Servers).", why: "Nur zur Anzeige – ob ein Lauf fehlgeschlagen oder ausgefallen ist, zeigt der Check selbst.", todo: [] },
  "group.age": { what: "Wie viele Stunden die neueste Sicherung einer VM- oder Container-Gruppe auf dem Proxmox Backup Server alt ist.", why: "Nur zur Anzeige – ob ein Gast zu alt gesichert ist, bewertet Proxmox VE je Gast (Messwert backup.age). Sicherungen von Hosts (proxmox-backup-client) bewertet der Backup-Server selbst über backup.age.", todo: [] },
  "updates.failed": { what: "Wie viele Updates in den letzten 30 Tagen beim letzten Versuch nicht installiert werden konnten.", why: "Ein fehlgeschlagenes Update wiederholt Windows oft ohne Erfolg – die Lücke bleibt offen, und spätere kumulative Updates scheitern häufig ebenfalls.", todo: ["Im Updateverlauf den Fehlercode des Updates nachsehen.", "Freien Speicher auf C: prüfen und den Server neu starten.", "Bei wiederholtem Fehler „DISM /Online /Cleanup-Image /RestoreHealth“ und „sfc /scannow“ ausführen."] },
  "updates.pending": { what: "Wie viele Updates ausstehen.", why: "Veraltete Systeme bekommen keine Fehlerbehebungen.", todo: ["Updates im nächsten Wartungsfenster einspielen."] },
  "services.failed": { what: "Wie viele systemd-Units fehlgeschlagen sind.", why: "Ein fehlgeschlagener Dienst erledigt seine Aufgabe nicht mehr.", todo: ["Auf dem Server `systemctl --failed` ausführen und `journalctl -u <unit>` ansehen."] },
  "eventlog.errors": { what: "Fehler und kritische Ereignisse im Windows-Ereignisprotokoll der letzten 24 Stunden.", why: "Viele Fehler deuten auf Treiber-, Hardware- oder Dienstprobleme hin.", todo: ["In der Ereignisanzeige (System und Anwendung) nach den häufigsten Quellen filtern."] },
  "events.count": { what: "Wie viele Ereignisse im Zeitraum der Regel zu ihren Filtern passen – ohne die ignorierten.", why: "Die Regel steht für ein bekanntes Problem (Filter und Alarmgrenze stehen unter „Werte und Details“). Alles andere im Ereignisprotokoll wird nicht gemeldet.", todo: ["Harmlose Meldungen unten mit „Ignorieren“ ausblenden.", "Regeln ändern unter Systemprotokolle."] },
  "power.watts": { what: "Wie viel Strom der Server gerade aufnimmt (laut Management-Controller).", why: "Nur zur Anzeige – hilft beim Planen der USV-Last und zeigt ungewöhnliche Last.", todo: [] },
  "temp": { what: "Eine Temperatur des Geräts.", why: "Zu hohe Temperaturen verkürzen die Lebensdauer und können zur Notabschaltung führen.", todo: ["Lüftung und Raumtemperatur prüfen."] },
  "if.errors": { what: "Fehlerhafte Pakete auf dem Port.", why: "Meist ein Kabel-, Stecker- oder Duplex-Problem; die Verbindung wird langsam oder bricht ab.", todo: ["Kabel tauschen, Port-Geschwindigkeit und Duplex prüfen."] },
  "repl.age": { what: "Wie lange die letzte erfolgreiche Replikation her ist.", why: "Fällt der Quellknoten aus, fehlen auf dem Ziel alle Änderungen seit dieser Zeit.", todo: ["Proxmox: Replikationsprotokoll prüfen (Rechenzentrum → Replikation).", "Hyper-V: im Hyper-V-Manager Rechtsklick auf die VM → Replikation → Replikationsintegrität anzeigen; angehaltene Replikation dort fortsetzen."] },
  "docker.restarts": { what: "Wie oft Docker den Container in der letzten Stunde von selbst neu gestartet hat (Neustart-Richtlinie) – ein „docker restart“ von Hand zählt nicht.", why: "Ein automatischer Neustart heißt: Der Prozess im Container ist abgestürzt oder wurde wegen vollem Arbeitsspeicher beendet. Mehrere in Folge sind eine Neustartschleife – der Dienst ist zwischendurch immer wieder weg.", todo: ["Mit „docker logs --tail 100 <Container>“ die letzten Meldungen vor dem Absturz lesen.", "Mit „docker inspect <Container>“ unter State nachsehen: OOMKilled true heißt Arbeitsspeicher voll – Limit erhöhen oder Speicherverbrauch prüfen.", "Nach einem Image-Update auf die vorige Version zurückgehen, wenn der Fehler seitdem auftritt."] },
  "snapshot.age": { what: "Wie viele Tage der älteste Snapshot der Proxmox-VM bzw. des Containers alt ist.", why: "Snapshots sind keine Sicherung: Solange einer existiert, hält der Speicher jede Änderung seitdem fest. Auf LVM-Thin, ZFS und Ceph wächst die Belegung dadurch stetig, bis der Speicher voll ist – dann bleiben VMs stehen. Liegengebliebene Snapshots stammen oft von einem Test oder Update, das längst erledigt ist.", todo: ["In Proxmox unter VM bzw. CT → Snapshots nachsehen, ob der Snapshot noch gebraucht wird.", "Nicht mehr benötigte Snapshots dort löschen (bei laufender VM möglich).", "Wird ein Snapshot bewusst länger behalten, die Grenzen am Gerät unter Schwellwerte (Messwert snapshot.age) anpassen."] },
  "checkpoint.age": { what: "Wie viele Tage der älteste Prüfpunkt (Snapshot) der Hyper-V-VM alt ist.", why: "Prüfpunkte sind keine Sicherung: Solange einer existiert, schreibt Hyper-V jede Änderung in eine wachsende .avhdx-Differenzdatei. Die VM wird langsamer, der Datenträger läuft voll – und ist er voll, hält Hyper-V die VM an. Liegengebliebene Prüfpunkte stammen oft von einer abgebrochenen Sicherung.", todo: ["Im Hyper-V-Manager unter „Prüfpunkte“ nachsehen, ob der Prüfpunkt noch gebraucht wird.", "Nicht mehr benötigte Prüfpunkte löschen – Hyper-V führt die Differenzdatei dann im Hintergrund zusammen (bei laufender VM möglich).", "Stammt der Prüfpunkt von der Sicherungssoftware, deren letzten Job prüfen."] },
  "guest.cpu": { what: "Die CPU-Auslastung der VM bzw. des Containers.", why: "Dauerhaft volle CPUs machen den Gast langsam.", todo: ["Im Gast prüfen, was die Last erzeugt, oder mehr Kerne zuweisen."] },
  "guest.mem": { what: "Der Speicherverbrauch der VM bzw. des Containers.", why: "Ist der Speicher voll, lagert der Gast aus oder beendet Prozesse.", todo: ["Im Gast prüfen oder mehr Speicher zuweisen."] },
};

// EXPLAIN_CHECKS: explanations of states without a metric (the device reports them itself).
const EXPLAIN_CHECKS = [
  { test: (c) => c.key === REACH_KEY, title: "Nicht erreichbar",
    what: "Das Gerät hat auf die Abfrage nicht geantwortet bzw. der Agent hat sich nicht gemeldet.",
    why: "Solange keine Daten kommen, sind alle anderen Werte veraltet – ein echter Ausfall bleibt sonst unbemerkt.",
    todo: ["Prüfen, ob das Gerät läuft und im Netzwerk erreichbar ist (Ping).", "Bei Agents: läuft der Dienst `pk95agent`?", "Zugangsdaten, Firewall und Port prüfen."] },
  { test: (c) => /^(pve:disk|smart):/.test(c.key) && /nicht mehr lesbar/.test(c.msg || ""), title: "SMART-Werte fehlen",
    what: "Die Platte hat früher SMART-Werte geliefert, jetzt lassen sie sich nicht mehr lesen.", why: "Ein drohender Ausfall bliebe unbemerkt. Auch eine sterbende Platte antwortet oft zuerst nicht mehr auf SMART-Abfragen.",
    todo: ["Auf dem Server `smartctl -a /dev/<platte>` ausführen und die Fehlermeldung ansehen.", "Kabel, USB-Gehäuse und Controller prüfen.", "Sicherungen prüfen."] },
  { test: (c) => /^(pve:disk|smart):/.test(c.key) && /FAILED/.test(c.msg || ""), title: "SMART: Platte meldet Ausfall",
    what: "Die Platte hat ihren eigenen Gesundheitstest nicht bestanden.", why: "Der Hersteller erwartet einen baldigen Ausfall; Daten sind in Gefahr.",
    todo: ["Sofort prüfen, ob die Sicherungen aktuell sind.", "Platte so bald wie möglich tauschen."] },
  { test: (c) => /^(pve:disk|smart):/.test(c.key) && /NVMe-Warnung/.test(c.msg || ""), title: "NVMe meldet eine kritische Warnung",
    what: "Die SSD hat selbst eine kritische Warnung gesetzt (siehe Meldung).", why: "Je nach Warnung ist die Reserve aufgebraucht, die Zuverlässigkeit eingeschränkt oder die SSD nur noch lesbar.",
    todo: ["Sicherungen prüfen.", "SSD tauschen."] },
  { test: (c) => /^(pve:disk|smart):/.test(c.key) && /unter Grenze/.test(c.msg || ""), title: "SMART-Wert unter Herstellergrenze",
    what: "Ein SMART-Wert hat die vom Hersteller festgelegte Grenze erreicht.", why: "Der Hersteller betrachtet die Platte damit als ausfallgefährdet.",
    todo: ["Sicherungen prüfen.", "Platte tauschen."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /DEGRADED|FAULTED|UNAVAIL|OFFLINE|REMOVED/.test(c.msg || ""), title: "ZFS-Pool eingeschränkt",
    what: "Mindestens eine Platte des Pools ist ausgefallen oder fehlt.", why: "Der Pool läuft ohne volle Redundanz weiter – fällt eine weitere Platte aus, gehen Daten verloren.",
    todo: ["`zpool status <pool>` auf dem Server ansehen.", "Defekte Platte tauschen: `zpool replace <pool> <alt> <neu>`."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /Datenfehler/.test(c.msg || ""), title: "ZFS meldet Datenfehler",
    what: "ZFS konnte Daten nicht mehr korrekt lesen und nicht reparieren.", why: "Die betroffenen Dateien oder VM-Festplatten sind beschädigt.",
    todo: ["`zpool status -v <pool>` zeigt die betroffenen Dateien.", "Diese aus der Sicherung wiederherstellen."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /nicht mehr lesbar/.test(c.msg || ""), title: "Pool-Details fehlen",
    what: "Fehlerzähler, Datenfehler und Scrub des Pools lassen sich nicht mehr abfragen.", why: "Fehler einzelner Platten blieben unbemerkt, solange der Pool noch ONLINE meldet.",
    todo: ["`zpool status <pool>` auf dem Server ansehen.", "Prüfen, ob der API-Benutzer noch das Recht `Sys.Audit` auf `/nodes` hat."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /noch nie geprüft/.test(c.msg || ""), title: "Noch kein Scrub",
    what: "ZFS hat diesen Pool noch nie vollständig geprüft.", why: "Nur ein Scrub liest alle Daten und findet beschädigte Blöcke, solange die Redundanz sie noch reparieren kann.",
    todo: ["Auf dem Server `zpool scrub <pool>` starten – am besten außerhalb der Arbeitszeit.", "Proxmox prüft Pools sonst am zweiten Sonntag im Monat von selbst (`/etc/cron.d/zfsutils-linux`)."] },
  { test: (c) => /^pve:zfs:/.test(c.key) && /Resilver/.test(c.msg || ""), title: "Resilver läuft",
    what: "ZFS baut die Redundanz nach einem Plattentausch neu auf.", why: "Bis er fertig ist, fehlt die volle Redundanz.", todo: ["Abwarten und währenddessen keine weitere Platte ziehen."] },
  { test: (c) => /^pve:(vm|ct):/.test(c.key), title: "Gast läuft nicht",
    what: "Die VM bzw. der Container ist gestoppt, obwohl „Beim Booten starten“ gesetzt ist.", why: "Die Dienste dieses Gasts sind nicht verfügbar.",
    todo: ["In Proxmox die Aufgaben-Protokolle des Gasts ansehen.", "Gast starten – oder „Beim Booten starten“ abschalten, wenn er absichtlich aus ist."] },
  { test: (c) => c.key === "pve:backup", title: "Sicherung fehlgeschlagen",
    what: "Mindestens ein Gast wurde bei der letzten Sicherung nicht gesichert.", why: "Fällt der Gast aus, fehlt eine aktuelle Sicherung.",
    todo: ["In Proxmox das Protokoll der Sicherungsaufgabe ansehen (Speicherplatz, Sperren, Snapshot-Fehler).", "Sicherung für den Gast von Hand starten."] },
  { test: (c) => /^pve:repl:/.test(c.key) && /^(überfällig|Lauf hängt|noch nie)/.test(c.msg || ""), title: "Replikation läuft nicht",
    what: "Der Job meldet keinen Fehler, läuft aber nicht nach seinem Zeitplan.", why: "Fällt der Quellknoten aus, fehlen auf dem Ziel alle Änderungen seit der letzten Synchronisierung.",
    todo: ["Auf dem Quellknoten prüfen, ob der Zeitplaner läuft: `systemctl status pvescheduler`.", "In Proxmox: Knoten → Replikation – läuft dort ein anderer Job sehr lange, warten die übrigen.", "„Jetzt planen“ startet den Job von Hand."] },
  { test: (c) => /^hv:repl:/.test(c.key), title: "Replikation gestört",
    what: "Hyper-V überträgt die Änderungen dieser VM nicht oder nicht rechtzeitig auf den anderen Server.", why: "Fällt der Primärserver aus, ist das Replikat veraltet.",
    todo: ["Im Hyper-V-Manager: Rechtsklick auf die VM → Replikation → Replikationsintegrität anzeigen.", "Angehaltene Replikation dort fortsetzen; verlangt Hyper-V eine neue Synchronisierung, sie außerhalb der Arbeitszeit starten.", "Verbindung zum anderen Server, dessen freien Speicherplatz und das Zertifikat bzw. die Anmeldung prüfen."] },
  { test: (c) => /^pve:repl:/.test(c.key), title: "Replikation fehlgeschlagen",
    what: "Die Replikation des Gasts auf den Zielknoten ist fehlgeschlagen.", why: "Fällt der Quellknoten aus, fehlen auf dem Ziel die letzten Änderungen.",
    todo: ["Die Fehlermeldung oben lesen; häufig fehlt der Speicher auf dem Ziel oder ein Snapshot passt nicht.", "In Proxmox: Rechenzentrum → Replikation → Protokoll."] },
  { test: (c) => c.key === "pve:ha", title: "Hochverfügbarkeit gestört",
    what: "Eine HA-Ressource ist im Fehlerzustand oder dem Cluster fehlt das Quorum.", why: "Die betroffenen Gäste werden bei einem Ausfall nicht automatisch neu gestartet.",
    todo: ["In Proxmox: Rechenzentrum → HA ansehen.", "Ressource im Fehlerzustand: Ursache beheben, dann deaktivieren und wieder aktivieren."] },
  { test: (c) => c.key === "pve:ceph", title: "Ceph meldet ein Problem",
    what: "Ceph ist nicht vollständig gesund (siehe Meldung).", why: "Je nach Meldung fehlen Kopien oder Daten sind nicht verfügbar.", todo: ["In Proxmox: Ceph → Status ansehen.", "`ceph health detail` auf einem Knoten ausführen."] },
  { test: (c) => /^pve:node:/.test(c.key), title: "Knoten offline",
    what: "Der Proxmox-Knoten ist im Cluster nicht erreichbar.", why: "Gäste auf dem Knoten laufen nicht (oder sind nicht erreichbar).", todo: ["Strom, Netzwerk und Konsole des Knotens prüfen."] },
  { test: (c) => /^svc:/.test(c.key) || c.key === "services", title: "Dienst läuft nicht",
    what: "Ein überwachter Dienst ist beendet oder nicht vorhanden.", why: "Was der Dienst bereitstellt, ist nicht verfügbar (z. B. Sicherung, Datenbank, Webseite).",
    todo: ["Dienst starten und prüfen, warum er beendet wurde (Windows: Ereignisanzeige, Linux: `journalctl -u <dienst>`).", "Wird er absichtlich nicht gebraucht: unter Einstellungen des Geräts ignorieren."] },
  { test: (c) => /^ev:/.test(c.key), title: "Meldungen im Systemprotokoll",
    dyn: (c) => ({ what: `Die Regel „${c.name}“ hat ${c.facts && c.facts.Alarm ? `ihre Grenze erreicht (${c.facts.Alarm})` : "Ereignisse gefunden"}.`,
      why: "Die Regel steht für ein bekanntes Problem; gewöhnliche Fehler im Protokoll werden nicht gemeldet.",
      todo: [...(c.facts && c.facts["Was tun"] ? [c.facts["Was tun"]] : []), "Die Ereignisse unten lesen. Ist eine Meldung harmlos: „Ignorieren“ – sie zählt dann nicht mehr."] }) },
  { test: (c) => c.key === "systemd", title: "Fehlgeschlagene systemd-Units", what: "Mindestens eine systemd-Unit ist fehlgeschlagen.", why: "Ihre Aufgabe wird nicht erledigt.", todo: ["`systemctl --failed` und `journalctl -u <unit>` ansehen."] },
  { test: (c) => c.key === "discovery", title: "Dienste zu entscheiden",
    what: "Das Gerät meldet neue Dienste, oder bekannte Dienste fehlen.", why: "Neue Dienste werden noch nicht alarmiert; verschwundene können auf einen gelöschten Gast oder einen Ausfall hindeuten.",
    todo: ["Auf der Geräteseite unter „Neu gefunden“ und „Verschwunden“ entscheiden."] },
  { test: (c) => /^snmp:if:/.test(c.key), title: "Port ohne Verbindung",
    what: "Der Switch-Port hat keinen Link, obwohl für ihn „Alarm bei Link-Ausfall“ eingeschaltet ist.", why: "Das angeschlossene Gerät ist nicht erreichbar.", todo: ["Kabel und Gegenstelle prüfen."] },
];

// thrHit judges a value against a threshold like the server: "crit", "warn" or "".
function thrHit(t, v) {
  if (!t || t.disabled || !isNum(v)) return "";
  const hit = (lim) => isNum(lim) && (t.below ? v <= lim : v >= lim);
  return hit(t.crit) ? "crit" : hit(t.warn) ? "warn" : "";
}
// explainCtx: the names the commands of a check refer to ("<platte>", "<pool>", "<dienst>").
function explainCtx(c) {
  const p = String(c.key).split(":"), fa = c.facts || {};
  if (p[0] === "pve" && p[1] === "disk") return { platte: p.slice(3).join(":") }; // the texts say /dev/<platte>
  if (p[0] === "pve" && p[1] === "zfs") return { pool: p.slice(3).join(":") };
  if (p[0] === "svc") return { dienst: fa.Dienstname || p.slice(1).join(":") };
  return {};
}
// codeText renders `…` as <code> in an escaped text and fills in the names of ctx.
const codeText = (s, ctx = {}) => esc(String(s).replace(/<(platte|pool|dienst)>/g, (m, k) => ctx[k] || m)).replace(/`([^`]+)`/g, "<code>$1</code>");
function explainBlock(e, head, ctx) {
  return `<div class="exp-item">${head}
    <dl class="exp-dl"><dt>Was ist das?</dt><dd>${codeText(e.what, ctx)}</dd>${e.why ? `<dt>Warum ist das wichtig?</dt><dd>${codeText(e.why, ctx)}</dd>` : ""}</dl>
    ${(e.todo || []).length ? `<div class="exp-todo-h">Was tun?</div><ul class="exp-todo">${e.todo.map((x) => `<li>${codeText(x, ctx)}</li>`).join("")}</ul>` : ""}</div>`;
}
// explainHTML: why the check is bad (the metrics over their threshold, else the state the
// device reports) and, folded, what its other values mean. thr(name, inst) returns the
// effective threshold of a metric or null.
function explainHTML(c, thr) {
  if (!c) return "";
  const bad = c.state === "warn" || c.state === "crit" || (isQuiet(c) && MUTED_TITLE[c.muted]);
  const seen = new Set(), hits = [], others = [];
  for (const m of c.metrics || []) {
    const e = EXPLAIN[m.n];
    if (!e) continue;
    const t = thr(m.n, m.i || ""), lvl = thrHit(t, m.v);
    if (bad && lvl) hits.push({ m, e, t, lvl });
    else if (!seen.has(m.n)) { seen.add(m.n); others.push({ m, e }); }
  }
  let checkExp = bad && !hits.length ? EXPLAIN_CHECKS.find((x) => x.test(c)) : null;
  if (checkExp && checkExp.dyn) checkExp = { title: checkExp.title, ...checkExp.dyn(c) };
  const ctx = explainCtx(c);
  let out = "";
  if (hits.length || checkExp) {
    const lvl = hits.some((h) => h.lvl === "crit") || c.state === "crit" || c.muted === "crit" ? "crit" : "warn";
    out += `<section class="panel exp exp-${lvl}" aria-label="Was bedeutet das?"><div class="panel-head"><div class="panel-title">${icon("info")} Was bedeutet das?</div></div>` +
      hits.map((h) => explainBlock(h.e, `<div class="exp-h"><b>${esc(instLabel(h.m.n, ""))}: ${esc(fmtVal(h.m.v, mUnit(h.m)))}</b> ${pill(h.lvl === "crit" ? "Kritisch" : "Warnung", h.lvl === "crit" ? "rose" : "amber")} <span class="muted small">${esc(thrText(h.t))}</span></div>`, ctx)).join("") +
      (checkExp ? explainBlock(checkExp, `<div class="exp-h"><b>${esc(checkExp.title)}</b> ${statePill(c.muted || c.state)}</div>`, ctx) : "") + `</section>`;
  }
  if (others.length) {
    out += `<details class="panel flush sp exp-more" data-keep="exp"><summary><span class="sp-title">${icon("info")} Was wird hier gemessen?</span><span class="muted small">${esc(others.map((o) => metricLabel(o.m.n)).join(", "))}</span>${icon("chevron-down", "sp-chev")}</summary>
      <div class="exp-more-body">${others.map((o) => explainBlock(o.e, `<div class="exp-h"><b>${esc(metricLabel(o.m.n))}</b> <span class="muted small">zurzeit ${esc(fmtVal(o.m.v, mUnit(o.m)))}</span></div>`, ctx)).join("")}</div></details>`;
  }
  return out;
}

PAGES["/devices/:id/checks/:key"] = async (el, token) => {
  const m = location.pathname.match(/^\/devices\/([^/]+)\/checks\/([^/]+)$/);
  const dec = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  const id = dec(m[1]), key = dec(m[2]);
  let data;
  try { data = await GET(`/api/devices/${enc(id)}`); }
  catch (e) {
    if (e.status !== 404) throw e;
    el.innerHTML = pageHead("Gerät nicht gefunden", "", "", ["/devices", "Geräte"]) + empty("Dieses Gerät gibt es nicht (mehr)", "", `<a class="btn" href="/devices" data-go>Zu den Geräten</a>`, "server");
    return;
  }
  if (token !== pageToken) return;
  const alive = () => token === pageToken;
  const rk = "pk95mon-check-range:" + (state.user || "");
  const range = RANGES.some(([k]) => k === lsGet(rk)) ? lsGet(rk) : "24h";
  let series = null, cache = null, seq = 0, settings, alertName = "", busy = 0;
  const view = () => projectStatus(data.status || {}, data.device.rules, data.device.type);
  // check: {c, hidden} of the current status; c is null when the device does not report the check
  const check = () => {
    const st = view(), c = (st.checks || []).find((x) => x.key === key);
    if (c) return { c, hidden: false };
    const h = (st.hidden || []).find((x) => x.key === key);
    return h ? { c: null, hidden: true, name: h.name, group: h.group, pending: h.pending } : { c: null, hidden: false };
  };
  el.innerHTML = `<div data-head></div><div data-explain></div><div data-events></div>
    <div class="chart-bar ckd-bar"><h2 class="ckd-h">Verlauf</h2>${rangeBarHTML(range)}
      <span class="muted small" data-ch-info></span><a class="ckd-all small" href="/devices/${enc(data.parent ? data.parent.id : id)}#charts" data-go>Alle Diagramme des Geräts</a></div>
    <div class="charts" data-charts>${loadingPanel()}</div>
    <div class="ckd-cols"><section class="panel" data-facts aria-label="Werte und Details"></section><section class="panel" data-thr aria-label="Schwellwerte"></section></div>
    <div class="chart-bar ckd-bar"><h2 class="ckd-h">Alarmverlauf</h2><span class="muted small">Wann dieser Check auffällig war</span></div>
    <div data-hist>${loadingPanel()}</div>`;
  const head = qs("[data-head]", el), charts = qs("[data-charts]", el), info = qs("[data-ch-info]", el);
  const chartBar = qs(".chart-bar", el);
  const win = chartWindow(chartBar, range, () => loadCharts(), (k) => lsSet(rk, k));
  const factsBox = qs("[data-facts]", el), thrBox = qs("[data-thr]", el), hist = qs("[data-hist]", el), explBox = qs("[data-explain]", el);
  // drawExplain: "Was bedeutet das?" – needs the thresholds (settings) to know which value is bad.
  const drawExplain = () => {
    if (settings === undefined) return;
    const was = qs("details.exp-more", explBox);
    const open = was ? was.open : false;
    const thr = (n, inst) => (settings ? (effThreshold(data.device.thresholds, settings, n, inst, profileOf(settings, data.device)) || {}).t || null : null);
    explBox.innerHTML = explainHTML(check().c, thr);
    const now = qs("details.exp-more", explBox);
    if (now && open) now.open = true;
  };

  const reload = async () => {
    const r = await GET(`/api/devices/${enc(id)}`);
    if (!alive()) return;
    data = r; state.ovAt = 0;
    drawHead(); drawFacts(); drawThr();
  };
  // saveRules changes the device's rules: fresh GET, mutate, PUT (as on the device page)
  const saveRules = (btn, fn, accept) => run(btn, async () => {
    busy++;
    try {
      const cur = (await GET(`/api/devices/${enc(id)}`)).device;
      cur.rules = fn(cur.rules || []);
      const r = await PUT(`/api/devices/${enc(id)}`, cur);
      data.device.rules = r && Array.isArray(r.rules) ? r.rules : cur.rules;
      if (accept) await POST(`/api/devices/${enc(id)}/discovery`, { accept: [key] });
      await reload();
    } finally { busy--; }
  }, "Gespeichert.");
  // saveRemovable changes the device's removable media the same way
  const saveRemovable = (btn, fn) => run(btn, async () => {
    busy++;
    try {
      const cur = (await GET(`/api/devices/${enc(id)}`)).device;
      cur.removable = fn(cur.removable || []);
      const r = await PUT(`/api/devices/${enc(id)}`, cur);
      data.device.removable = r && Array.isArray(r.removable) ? r.removable : cur.removable;
      await reload();
    } finally { busy--; }
  }, "Gespeichert.");

  // saveImpact changes whether checks are business-critical the same way
  const saveImpact = (btn, fn) => run(btn, async () => {
    busy++;
    try {
      const cur = (await GET(`/api/devices/${enc(id)}`)).device;
      cur.impact = fn(cur.impact || []);
      const r = await PUT(`/api/devices/${enc(id)}`, cur);
      data.device.impact = r && Array.isArray(r.impact) ? r.impact : cur.impact;
      await reload();
    } finally { busy--; }
  }, "Gespeichert.");

  // savePending changes how updates to install are reported the same way
  const savePending = (btn, set) => run(btn, async () => {
    busy++;
    try {
      const cur = (await GET(`/api/devices/${enc(id)}`)).device;
      cur.thresholds = set(cur.thresholds || []);
      const r = await PUT(`/api/devices/${enc(id)}`, cur);
      data.device.thresholds = r && Array.isArray(r.thresholds) ? r.thresholds : cur.thresholds;
      await reload();
    } finally { busy--; }
  }, "Gespeichert.");

  const drawHead = () => {
    const dv = data.device, par = data.parent || null, { c, hidden, name: hName, group: hGroup, pending } = check();
    const name = (c && c.name) || hName || alertName || key;
    // checks with their own page (system logs, backups) lead back there
    const own = ownCheck(dv.type, key) ? "" : sectionHref(key);
    const back = own ? [own, SECTION_NAMES[own]]
      : par ? [`/devices/${enc(par.id)}`, par.name] : [`/devices/${enc(dv.id)}`, dv.name];
    const group = (c && c.group) || hGroup || "";
    // a check of an attached device is one of its parent's: the source only says where it comes from
    const sub = [par ? `über ${esc(srcName(dv))} ${can("admin") ? `<a href="${setPath(par.id, dv.id)}" data-go title="Einstellungen">${esc(dv.name)}</a>` : esc(dv.name)}` : "", group ? esc(group) : "", c && c.since ? `Zustand ${sinceCell(c)}` : "", data.status && data.status.last_poll ? `<span title="Letzte Prüfung ${esc(fmtTime(data.status.last_poll, true))}">geprüft ${esc(fmtAgo(data.status.last_poll))}</span>` : "", `<span class="mono">${esc(key)}</span>`].filter(Boolean).join(" · ");
    const mode = ruleMode(dv.rules || [], key);
    const modeL = c && isNew(c) ? "Neu – entscheiden" : RULE_MODE_SHORT[mode];
    const modeB = c && key !== REACH_KEY ? `<button class="btn gray ck-mode${isQuiet(c) ? " quiet" : ""}" type="button" data-ck-mode data-fk="mode" aria-haspopup="menu" aria-expanded="false" aria-label="Überwachung: ${esc(modeL)} – ändern">${icon(c && isNew(c) ? "sparkles" : mode === "quiet" ? "eye" : "bell")} ${esc(modeL)}</button>` : "";
    // disks: fixed or removable (a removable medium may be missing without an alarm)
    const detected = !!(c && c.removable), absM = absentMode(dv.removable || [], key, detected);
    const remB = removableCheck(dv, key, c) ? `<button class="btn gray" type="button" data-ck-removable data-fk="removable" aria-haspopup="menu" aria-expanded="false" aria-label="Datenträger: ${esc(ABSENT_SHORT[absM])} – ändern">${icon(absM ? "usb" : "disk")} ${esc(ABSENT_SHORT[absM])}</button>` : "";
    // business-critical or not: decides how the check counts in reports
    const impM = impactMode(dv.impact || [], key), impDef = !!(data.critical_default || {})[key];
    const crit = !dv.test && (key === REACH_KEY || (impM ? impM === "high" : impDef));
    const impL = crit ? "Betriebskritisch" : dv.test || impM === "low" ? "Testsystem" : "Nicht betriebskritisch";
    const impB = c && key !== REACH_KEY ? `<button class="btn gray" type="button" data-ck-impact data-fk="impact" aria-haspopup="menu" aria-expanded="false" title="${esc(crit ? IMPACT_SUB.high : IMPACT_SUB.low)}" aria-label="Für Berichte: ${esc(impL)}${impM ? "" : " (Vorgabe)"} – ändern">${icon(crit ? "warn" : "info")} ${esc(impL)}</button>` : "";
    // updates to install: information or warning
    const pm = c && updateCheck(key) && settings ? (c.metrics || []).find((x) => x.n === UPD_PENDING) : null;
    const pInst = pm && pm.i ? `:${pm.i}` : "", pSec = !!pm && c.metrics.some((x) => x.n === UPD_SECURITY);
    const pIsOwn = (t) => t.metric === UPD_PENDING + pInst || (pSec && t.metric === UPD_SECURITY + pInst);
    const pThr = (list, n) => { const e = effThreshold(list, settings, n, pm.i || "", profileOf(settings, dv)); return e && e.t; };
    const pEff = (list) => updMode(pThr(list, UPD_PENDING), pSec && pThr(list, UPD_SECURITY));
    const pNow = pm ? pEff(dv.thresholds) : "";
    const updB = (pm ? `<button class="btn gray" type="button" data-ck-pending data-fk="pending" aria-haspopup="menu" aria-expanded="false" aria-label="Offene Updates: ${esc(PENDING_WORD[pNow])} – ändern">${icon(pNow === "info" ? "info" : "warn")} Offene Updates: ${esc(PENDING_WORD[pNow])}</button>` : "") +
      (updateCheck(key) ? `<a class="btn gray" href="/updates" data-go>${icon(SECTION_ICONS["/updates"])} Zu Updates</a>` : "");
    const pillH = c ? ckPill(c) : hidden ? pill("Ausgeblendet") : pill("Nicht vorhanden");
    // the open alert of this check: "Quittieren" stops reminders until it gets worse
    const alert = (data.alerts || []).find((a) => !a.ended && a.check_key === key && a.device_id === id);
    const ackB = alert && !alert.acked_by ? `<button class="btn" type="button" data-ack-alert="${esc(alert.id)}" data-fk="ack" title="Bis es schlimmer wird oder für eine Zeit, mit Notiz">${icon("check")} Quittieren</button>` : "";
    const ackInfo = alert && alert.acked_by ? `<div class="ckd-ack">${icon("check")}<span>Quittiert von <b>${esc(alert.acked_by)}</b> am ${esc(fmtTime(alert.acked_at, true))} – keine Erinnerungen ${alert.ack_until ? `bis <b>${esc(fmtTime(alert.ack_until, true))}</b>, außer es wird schlimmer` : "bis es schlimmer wird"}.${alert.ack_note ? `<br>Notiz: ${esc(alert.ack_note)}` : ""}</span></div>` : "";
    let top = "";
    if (c) {
      const v = cardValue(c), tone = cardTone(c), msg = reasonText(c);
      const val = v.rxtx ? `<span class="svc-rx"><span aria-hidden="true">↓</span> ${esc(fmtVal(v.rxtx[0], "B/s"))}<span class="sr-only"> empfangen</span></span><span class="svc-tx"><span aria-hidden="true">↑</span> ${esc(fmtVal(v.rxtx[1], "B/s"))}<span class="sr-only"> gesendet</span></span>` : esc(v.text);
      top = `<div class="panel ckd-now st-${tone}"><div class="ckd-main"><div class="svc-val${v.rxtx ? " rxtx" : v.word ? " word" : ""}">${val}</div>${v.sub ? `<div class="svc-sec">${esc(v.sub)}</div>` : ""}</div>
        ${(msg && !c.absent) || (isQuiet(c) && MUTED_TITLE[c.muted]) || c.pending ? `<div class="ckd-msg">${reasonHTML(c)}${pendingTag(c)}${c.reason && c.msg && c.reason !== c.msg ? `<div class="t-sub">${esc(c.msg)}</div>` : ""}</div>` : ""}
        ${ackInfo}
        ${isNew(c) ? `<div class="t-sub">Neu gefunden: Werte werden aufgezeichnet, Alarme gibt es erst, wenn der Check übernommen ist.</div>` : isQuiet(c) ? `<div class="t-sub">Nur Anzeige: Werte werden aufgezeichnet, der Check löst keinen Alarm aus.</div>` : ""}
        ${c.absent ? `<div class="t-sub">Wechseldatenträger nicht angesteckt: keine Werte, ${absM === "warn" ? "Warnung, bis er wieder angesteckt ist" : "kein Alarm"}. Sobald er wieder da ist, wird er überwacht wie zuvor.</div>` : ""}</div>`;
    } else if (hidden) {
      top = callout("", "Ausgeblendet", pending ? "Der Check erscheint mit der nächsten Abfrage wieder." : "Dieser Check wird durch eine Regel verworfen – es werden keine neuen Werte gespeichert. Der bisherige Verlauf steht unten.",
        pending ? "" : `<button class="btn gray sm" type="button" data-unhide data-fk="unhide">${icon("eye")} Wieder anzeigen</button>`);
    } else {
      top = callout("yellow", "Diesen Check gibt es zurzeit nicht", "Das Gerät meldet ihn nicht (mehr) – zum Beispiel ein gelöschter Gast oder ein entfernter Dienst. Der bisherige Verlauf und die Alarme stehen unten.");
    }
    const ae = document.activeElement, fk = ae && head.contains(ae) ? ae.getAttribute("data-fk") : null;
    head.innerHTML = pageHead(`${esc(name)} ${pillH}`, sub,
      `${ackB}${updB}${remB}${impB}${modeB}${pollBtn(dv)}`, back) + top;
    if (fk) { const n = qs(`[data-fk="${CSS.escape(fk)}"]`, head); if (n) n.focus({ preventScroll: true }); }
    bindPoll(head);
    const mb = qs("[data-ck-mode]", head);
    if (mb) mb.onclick = () => {
      const rules = data.device.rules || [], r = ruleFor(rules, key), nw = isNew(check().c || {});
      const hint = nw ? "Neu gefunden – noch nicht entschieden." : !r ? "" : r.match === key ? "Eigene Einstellung für diesen Check." : `Zurzeit durch die Regel <code>${esc(r.match)}</code>.`;
      modeMenu(mb, { title: name, current: nw ? "" : ruleMode(rules, key), hint, onPick: (mo) => saveRules(mb, (rs) => setExactRule(rs, key, mo), nw) });
    };
    const ub = qs("[data-unhide]", head);
    if (ub) ub.onclick = () => saveRules(ub, (rs) => setExactRule(rs, key, "alert"));
    const pb = qs("[data-ck-pending]", head);
    if (pb) pb.onclick = () => {
      const rest = (list) => (list || []).filter((t) => !pIsOwn(t));
      modeMenu(pb, { title: "Offene Updates", current: (dv.thresholds || []).some(pIsOwn) ? pNow : "", options: pendingModes(pEff(rest(dv.thresholds)), pSec),
        hint: pNow === "own" ? "Zurzeit gilt ein eigener Schwellwert für „Ausstehende Updates“." : pSec ? "Ein nötiger Neustart, fehlgeschlagene Updates und zu lange keine Installation (Windows) warnen weiterhin."
          : "Dieses Gerät meldet nicht, ob ein Update eine Sicherheitslücke schließt.",
        onPick: (mo) => savePending(pb, (list) => { const s = pSec && pThr(rest(list), UPD_SECURITY); return setUpdMode(list, pInst, mo, !!s && !s.disabled, pSec); }) });
    };
    const rb = qs("[data-ck-removable]", head);
    if (rb) rb.onclick = () => {
      const list = data.device.removable || [], r = ruleFor(list, key);
      const hint = detected ? "Vom Gerät als Wechseldatenträger erkannt." : r && r.match !== key ? `Zurzeit durch das Muster <code>${esc(r.match)}</code>.` : "";
      modeMenu(rb, { title: name, current: absM, hint, options: detected ? ABSENT_MODES.slice(1) : ABSENT_MODES,
        onPick: (mo) => saveRemovable(rb, (l) => setRemovable(l, key, mo, detected)) });
    };
    const ib = qs("[data-ck-impact]", head);
    if (ib) ib.onclick = () => {
      const r = ruleFor(dv.impact || [], key);
      const hint = dv.test ? "Das ganze Gerät ist als Testsystem markiert (unter „Bearbeiten“): für Berichte zählt keiner seiner Checks." : !r ? "Für Berichte: nur kritische Zeit betriebskritischer Checks senkt die Verfügbarkeit." : r.match === key ? "Eigene Einstellung für diesen Check." : `Zurzeit durch das Muster <code>${esc(r.match)}</code>.`;
      modeMenu(ib, { title: name, current: impM, hint, options: impactModes(impDef), onPick: (mo) => saveImpact(ib, (l) => setImpact(l, key, mo)) });
    };
    const ab = qs("[data-ack-alert]", head);
    if (ab) ab.onclick = () => ackDialog([ab.dataset.ackAlert], (check().c || {}).name || key, async () => {
      state.ovAt = 0;
      await reload();
      loadOverview().catch(() => {});
    });
    drawExplain();
  };

  const drawFacts = () => {
    const { c } = check();
    const ms = (c && c.metrics) || [], facts = c && c.facts ? Object.entries(c.facts) : [];
    const rows = [
      ...ms.map((x) => [instLabel(x.n, x.i), fmtVal(x.v, mUnit(x))]),
      ...facts,
      ...(c && c.msg ? [["Meldung", c.msg]] : []),
      ...(c && c.since ? [["Zustand seit", fmtTime(c.since, true)]] : []),
      ["Letzte Prüfung", data.status && data.status.last_poll ? `${fmtTime(data.status.last_poll, true)} (${fmtAgo(data.status.last_poll)})` : "—"],
    ];
    factsBox.innerHTML = `<div class="panel-head"><div class="panel-title">Werte und Details</div></div>
      <table class="kv">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>`;
    drawEvents();
  };

  // drawEvents: the latest events of a Windows event rule, each with "Ignorieren".
  const drawEvents = () => {
    const box = qs("[data-events]", el), { c } = check();
    if (!/^ev:/.test(key) || !c) { box.innerHTML = ""; return; }
    const evs = (c.events || []).map((e) => ({ ...e, device_id: id }));
    const dv = data.device;
    const html = `<section class="panel flush" aria-label="Ereignisse"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Letzte Ereignisse</div>
        <div class="actions"><a class="btn gray sm" href="/eventlog" data-go>${icon("eventlog")} Regeln und Ausnahmen</a></div></div>
      ${evs.length ? eventTable(evs, { device: false, rule: false, ignore: true }) : `<p class="muted small" style="margin:0 16px 16px">Keine Ereignisse im Zeitraum der Regel${(dv.agent || {}).event_ignore && dv.agent.event_ignore.length ? " (ohne die ignorierten)" : ""}.</p>`}
      ${evs.length ? `<p class="muted small" style="margin:8px 16px 16px">Die letzten ${evs.length} passenden Ereignisse (höchstens 10). Ignorierte Meldungen fallen mit der nächsten Meldung des Agents heraus.</p>` : ""}</section>`;
    keepView(box, () => { box.innerHTML = html; });
    qsa("[data-ev-ign]", box).forEach((b) => b.onclick = () => {
      const e = evs[+b.dataset.evIgn];
      eventIgnoreDialog(e, { deviceId: id, devices: [{ id, name: dv.name }], events: evs, done: reload });
    });
  };

  const drawThr = () => {
    const { c } = check();
    const link = `<a class="btn gray sm" href="${setPath(data.parent ? data.parent.id : id, id)}" data-go>${icon("pencil")} Schwellwerte ändern</a>`;
    const headH = `<div class="panel-head"><div class="panel-title">Schwellwerte</div>${link}</div>`;
    if (settings === undefined) { thrBox.innerHTML = headH + `<div class="flex muted small"><span class="spinner"></span> Lade …</div>`; return; }
    if (settings === null) { thrBox.innerHTML = headH + `<p class="muted small">Die Schwellwerte konnten nicht geladen werden.</p>`; return; }
    const seen = new Set(), rows = [];
    for (const x of (c && c.metrics) || []) {
      const k = x.n + "|" + (x.i || "");
      if (seen.has(k)) continue;
      seen.add(k);
      const e = effThreshold(data.device.thresholds, settings, x.n, x.i || "", profileOf(settings, data.device));
      if (e) rows.push([instLabel(x.n, x.i), e.t.disabled ? "aus" : thrText(e.t), e.src]);
    }
    thrBox.innerHTML = headH + (rows.length ? `<div class="table-wrap"><table class="ckd-thr"><thead><tr><th>Messwert</th><th>Grenze</th><th>Gilt aus</th></tr></thead><tbody>
        ${rows.map(([n, t, s]) => `<tr><td>${esc(n)}</td><td>${esc(t)}</td><td class="muted small nowrap" data-l="Gilt aus">${esc(s)}</td></tr>`).join("")}</tbody></table></div>`
      : `<p class="muted small">${c && (c.metrics || []).length ? "Für die Werte dieses Checks gilt keine Grenze – der Zustand kommt vom Gerät selbst." : "Dieser Check hat keine Messwerte; der Zustand kommt vom Gerät selbst (z. B. Dienst läuft / gestoppt)."}</p>`) +
      (c && isQuiet(c) ? `<p class="t-sub" style="margin-top:8px">Nur Anzeige: Grenzen werden ausgewertet, lösen aber keinen Alarm aus.</p>` : "");
    drawExplain();
  };

  // series of this check: by check_key; series stored before the key was known by name+instance
  const pickSeries = (all) => {
    const { c } = check();
    const mk = new Set(((c && c.metrics) || []).map((x) => x.n + "|" + (x.i || "")));
    return all.filter((s) => s.check_key === key || (!s.check_key && mk.has(s.name + "|" + (s.instance || ""))));
  };
  const drawCharts = () => {
    if (!cache || !alive()) return;
    const { c } = check();
    const defs = checkCharts(series, c);
    const { from, to, step } = cache;
    info.textContent = `${fmtTime(from, true)} bis ${fmtTime(to, true)}${step ? ` · ein Punkt je ${fmtUptime(step)}` : ""}`;
    const last = (x) => { for (let i = (x.points || []).length - 1; i >= 0; i--) if (isNum(x.points[i][1])) return x.points[i][1]; return null; };
    defs.forEach((d) => { d.full = d.list.map((s) => ({ ...s, points: (cache.byId.get(s.id) || {}).points || [] })); d.to = to; });
    // fill levels with a forecast: a dashed line from the current level towards 100 %, at most
    // half the range into the future (the history keeps two thirds of the width); not in a
    // window of the past
    if (!win.win) defs.forEach((d) => {
      const multi = new Set(d.full.map((s) => s.instance || "")).size > 1;
      d.full.slice().forEach((s) => {
        const days = c && FILL_METRICS.includes(s.name) ? mval(c, "forecast.days", s.instance || "") : null, v = last(s);
        if (!isNum(days) || !isNum(v) || days <= 0 || v >= 100) return;
        const ext = Math.min(days * 86400, (to - from) / 2), rate = (100 - v) / (days * 86400);
        d.full.push({ label: multi && s.instance ? `Prognose ${s.instance}` : "Prognose", inst: s.instance || "", trend: true, dash: true, points: [[to, v], [to + ext, Math.min(100, v + rate * ext)]] });
        d.to = Math.max(d.to, to + ext);
      });
    });
    const can = canWiden(charts, defs.length);
    charts.innerHTML = defs.map((d, i) => {
      const legend = d.full.length > 1 ? `<div class="legend">${d.full.map((x, j) => `<span><i class="sw ${chartCls(d.full, j)}${x.dash ? " dash" : ""}"></i>${esc(x.label)} <b>${esc(x.trend ? fullIn({ metrics: (c.metrics || []).filter((m) => (m.i || "") === x.inst) }) : fmtVal(last(x), d.unit))}</b>${avgHTML(x, d.unit)}</span>`).join("")}</div>`
        : `<div class="legend"><span>zuletzt <b>${esc(fmtVal(last(d.full[0]), d.unit))}</b>${avgHTML(d.full[0], d.unit)}</span></div>`;
      return chartPanelHTML({ title: d.title, names: d.names, legend, i, can,
        aria: `Diagramm ${d.title}, ${d.full.length} ${d.full.length === 1 ? "Reihe" : "Reihen"} – mit den Pfeiltasten durch die Werte gehen, mit + und − zoomen` });
    }).join("");
    bindWide(charts, drawCharts);
    qsa("[data-chart]", charts).forEach((cb) => { const d = defs[+cb.dataset.chart]; drawChart(cb, d.full, d.unit, from, d.to, step, to, win); });
  };
  const loadCharts = async () => {
    const my = ++seq;
    try {
      const first = series === null;
      series = pickSeries(await deviceSeries(id));
      if (!series.length && first) series = pickSeries(await deviceSeries(id, 0));
      if (!alive() || my !== seq) return;
      // a check without any stored values has no chart: the section "Verlauf" is left out
      // (it appears once values are stored – the page refresh loads the charts again)
      chartBar.hidden = charts.hidden = !series.length;
      if (!series.length) {
        cache = null; info.textContent = ""; charts.innerHTML = "";
        return;
      }
      charts.classList.add("loading");
      const reqs = [];
      for (let i = 0; i < series.length; i += MAX_CHART_SERIES) reqs.push(series.slice(i, i + MAX_CHART_SERIES));
      const parts = await Promise.all(reqs.map((l) => GET(`/api/devices/${enc(id)}/metrics?series=${l.map((x) => enc(x.id)).join(",")}&${win.query()}`)));
      if (!alive() || my !== seq) return;
      const p0 = parts[0] || {};
      cache = { from: p0.from || win.cur().from, to: p0.to || win.cur().to, step: Math.max(0, ...parts.map((p) => p.step || 0)), byId: new Map(parts.flatMap((p) => p.series || []).map((s) => [s.id, s])) };
      drawCharts();
    } catch (e) {
      if (alive() && my === seq && !cache) charts.innerHTML = callout("red", "Die Messwerte konnten nicht geladen werden", esc(e.message));
      else if (alive()) toastErr(e);
    } finally { if (my === seq) charts.classList.remove("loading"); }
  };
  const loadHist = async () => {
    const r = await GET(`/api/alerts?device=${enc(id)}&state=all&limit=500`);
    if (!alive()) return;
    const list = (r.alerts || []).filter((a) => a.check_key === key);
    const nm = list.length ? list[0].check_name : "";
    hist.innerHTML = list.length ? alertsTable(list, { device: false, check: false }) + (r.more ? `<p class="muted small" style="margin:0 12px">Nur die letzten 500 Alarme des Geräts sind berücksichtigt – ältere unter <a href="/alerts?tab=history" data-go>Alarme</a>.</p>` : "")
      : empty("Noch keine Alarme", "Dieser Check war bisher nicht auffällig.", "", "bell");
    bindAck(hist, () => Promise.all([loadHist(), reload()])); // the head shows the acknowledgement, too
    if (nm && !alertName) { alertName = nm; if (!check().c) drawHead(); }
  };

  drawHead(); drawFacts(); drawThr();
  GET("/api/settings").then((r) => { settings = r; }, () => { settings = null; }).then(() => { if (alive()) { drawHead(); drawThr(); } });
  loadHist().catch((e) => { if (alive()) hist.innerHTML = callout("red", "Die Alarme konnten nicht geladen werden", esc(e.message)); });
  onResize = () => { if (alive()) drawCharts(); };
  await loadCharts();
  // show draws fresh data; the charts and the alerts only after a new check (all: whatever the range)
  const show = async (r, all) => {
    const fresh = (r.status || {}).last_poll !== (data.status || {}).last_poll;
    data = r; drawHead(); drawFacts(); drawThr();
    if (!fresh && !all) return;
    if (!win.win && (all || ["1h", "6h", "24h"].includes(win.range))) await loadCharts();
    await loadHist();
  };
  if (alive()) onPolled = (d, r) => {
    if (d !== id) return "";
    if (!modeMenuOpen && !busy) show(r, true).catch(() => {});
    const c = ((r.status || {}).checks || []).find((x) => x.key === key);
    return c ? `${c.name || key} geprüft: ${(STATES[c.state] || STATES.unknown)[0]}.` : "";
  };
  every(15000, token, async () => {
    if (modeMenuOpen || busy) return;
    const r = await GET(`/api/devices/${enc(id)}`);
    if (alive()) await show(r, false);
  });
};

// ---------- alerts ----------
// Alerts page: open (not acknowledged), acknowledged, history; the tab is ?tab=acked|history.
const ATABS = [["open", "Offen", "open"], ["acked", "Quittiert", "acked"], ["all", "Verlauf", "history"]];
PAGES["/alerts"] = async (el, token) => {
  const t0 = new URLSearchParams(location.search).get("tab");
  let tab = (ATABS.find(([, , u]) => u === t0) || ATABS[0])[0];
  let block = null, first = Math.max(1, parseInt(new URLSearchParams(location.search).get("page"), 10) || 1); // the page of the history in the address
  const alive = () => token === pageToken;
  const url = (page) => {
    const u = ATABS.find(([k]) => k === tab)[2];
    history.replaceState({}, "", "/alerts" + (u === "open" ? "" : "?tab=" + u) + (tab === "all" && page > 1 ? "&page=" + page : ""));
  };
  const segs = () => {
    const all = (state.ov && state.ov.alerts) || [], acked = all.filter((x) => x.acked_by).length, n = { open: all.length - acked, acked };
    return ATABS.map(([k, l]) => `<button type="button" data-t="${k}" aria-pressed="${tab === k}">${l}${k in n && state.ov ? ` <span class="seg-n">${n[k]}</span>` : ""}</button>`).join("");
  };
  el.innerHTML = pageHead("Alarme", "Ein Alarm entsteht, wenn ein Check auf Warnung oder Kritisch wechselt, und endet, wenn er wieder OK ist. Quittieren heißt: jemand kümmert sich – der Check zählt als OK und es kommen keine Erinnerungen, bis er schlimmer wird.",
    `<div class="seg" role="group" aria-label="Ansicht" data-segs>${segs()}</div>${jumpField(tab !== "all")}
     <button class="btn gray" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) + `<div data-list>${loadingPanel()}</div>`;
  const box = qs("[data-list]", el);
  const date = bindJump(el, async (day) => { if (block && block.jump) await block.jump(day); });
  const opts = {
    open: { mode: "open", device: true, scroll: true, emptyTitle: "Keine offenen Alarme", emptyText: "Alles im grünen Bereich – oder quittiert." },
    acked: { mode: "acked", device: true, scroll: true, emptyTitle: "Nichts quittiert", emptyText: "Hier stehen die offenen Alarme, um die sich schon jemand kümmert. „Aufheben“ macht sie wieder offen." },
    all: { mode: "all", device: true, scroll: true, moved: (page, jumped) => { url(page); if (!jumped) date.value = ""; }, emptyTitle: "Noch keine Alarme", emptyText: "Hier steht später, wann welcher Check auffällig war." },
  };
  const bind = () => qsa("[data-t]", el).forEach((b) => b.onclick = () => {
    tab = b.dataset.t;
    qsa("[data-t]", el).forEach((x) => x.setAttribute("aria-pressed", x === b));
    first = 1;
    url(1);
    date.value = "";
    date.parentElement.hidden = tab !== "all";
    box.innerHTML = loadingPanel();
    block = null;
    load().catch(toastErr);
  });
  // the tab counts follow the overview (the bell's data)
  const drawSegs = () => { const s0 = qs("[data-segs]", el); if (s0 && !s0.contains(document.activeElement)) { s0.innerHTML = segs(); bind(); } };
  const load = async () => {
    const mine = tab; // a late answer must not replace the list of another tab
    if (!state.ov) await loadOverview().catch(() => {}); // the device types
    const r = await alertsBlock(box, `state=${mine}`, { ...opts[mine], page: first }, () => alive() && tab === mine);
    if (tab === mine) block = r;
    loadOverview().catch(() => {});
  };
  const onOverview = () => { if (alive()) drawSegs(); else document.removeEventListener("pk95-overview", onOverview); };
  document.addEventListener("pk95-overview", onOverview);
  bind();
  qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, () => (block ? block.refresh() : load()));
  await load();
  every(30000, token, async () => { if (block) { await block.tick(); await loadOverview().catch(() => {}); } });
};

// ---------- reports (availability, GET /api/report) ----------
const RPERIODS = [["7d", "7 Tage"], ["30d", "30 Tage"], ["month", "Dieser Monat"], ["lastmonth", "Letzter Monat"], ["custom", "Zeitraum"]];
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// reportRange returns [from, to) in unix seconds; custom "to" is the last day (inclusive).
function reportRange(p, from, to) {
  const now = new Date(), sec = (d) => Math.floor(d.getTime() / 1000);
  switch (p) {
    case "7d": return [sec(now) - 7 * 86400, sec(now)];
    case "month": return [sec(new Date(now.getFullYear(), now.getMonth(), 1)), sec(now)];
    case "lastmonth": return [sec(new Date(now.getFullYear(), now.getMonth() - 1, 1)), sec(new Date(now.getFullYear(), now.getMonth(), 1))];
    case "custom": {
      const a = from ? new Date(from + "T00:00") : new Date(now.getTime() - 30 * 86400e3);
      const b = to ? new Date(to + "T00:00") : dayStart(now);
      b.setDate(b.getDate() + 1);
      return [sec(a), sec(b)];
    }
  }
  return [sec(now) - 30 * 86400, sec(now)];
}
const fmtDay = (ts) => new Date(ts * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
// fmtAvail: "99,95 %" – never rounds a gap up to 100 %.
function fmtAvail(v) {
  if (!isNum(v)) return "—";
  if (v >= 100) return "100" + NNBSP + "%";
  return (Math.floor(v * 100) / 100).toFixed(2).replace(".", ",") + NNBSP + "%";
}
const availCls = (v) => (!isNum(v) || v >= 99.9 ? "" : v >= 99 ? "warn" : "bad");
const durOrDash = (s) => (s > 0 ? esc(fmtUptime(s)) : '<span class="muted">—</span>');
function availBar(v) {
  const w = isNum(v) ? Math.max(0, Math.min(100, v)) : 0;
  return `<div class="usage rp-avail"><span class="track"><span class="fill ${availCls(v)}" style="width:${w.toFixed(2)}%"></span></span><span class="pct">${fmtAvail(v)}</span></div>`;
}

PAGES["/reports"] = async (el, token) => {
  const q = new URLSearchParams(location.search);
  let p = RPERIODS.some(([k]) => k === q.get("p")) ? q.get("p") : "30d";
  let cFrom = q.get("from") || isoDay(new Date(Date.now() - 30 * 86400e3)), cTo = q.get("to") || isoDay(new Date());
  let seq = 0;
  el.innerHTML = pageHead("Berichte", "Verfügbarkeit, Ausfälle und Beeinträchtigungen aller Geräte in einem Zeitraum – zum Drucken oder als PDF speichern.",
    `<button class="btn gray" type="button" data-print>${icon("printer")} Drucken / PDF</button>`) +
    `<div class="rp-bar"><div class="seg" role="group" aria-label="Zeitraum">${RPERIODS.map(([k, l]) => `<button type="button" data-p="${k}" aria-pressed="${k === p}">${l}</button>`).join("")}</div>
      <span class="rp-custom" data-custom ${p === "custom" ? "" : "hidden"}><input type="date" data-from value="${esc(cFrom)}" aria-label="Von"><span class="muted">bis</span><input type="date" data-to value="${esc(cTo)}" aria-label="Bis"></span></div>
    <div data-rep>${loadingPanel()}</div>`;
  const box = qs("[data-rep]", el);
  const syncUrl = () => {
    const u = new URLSearchParams({ p });
    if (p === "custom") { u.set("from", cFrom); u.set("to", cTo); }
    history.replaceState({}, "", "/reports?" + u);
  };
  const draw = (r) => {
    const devs = r.devices || [];
    const period = `${fmtDay(r.from)} – ${fmtDay(r.to - 1)}`;
    const stat = (label, value, sub = "", cls = "") => `<div class="panel rp-stat ${cls}"><div class="rp-stat-l">${esc(label)}</div><div class="rp-stat-v">${value}</div>${sub ? `<div class="t-sub">${sub}</div>` : ""}</div>`;
    const rows = devs.map((d, i) => {
      const has = d.checks.length || d.outages;
      // counted: a business-critical check was critical by itself (a guest: an outage, else an
      // impairment); a warning, a value above a threshold or a check that is not business-critical is a note
      const kind = (c) => c.counted > 0 ? pill(d.guest ? "Ausfall" : "Beeinträchtigung", "red", true)
        : !c.critical ? `<span title="Nicht betriebskritisch – einstellbar auf der Seite des Checks">${pill("Hinweis")}</span>`
        : c.crit > 0 ? `<span title="Kritisch nur durch einen Schwellwert (z. B. CPU, Arbeitsspeicher, Platte)">${pill("Hinweis · Schwellwert")}</span>` : pill("Hinweis");
      const detail = d.checks.length ? `<table class="rp-checks"><thead><tr><th>Check</th><th>Einstufung</th><th class="num">Alarme</th><th class="num">Kritisch</th><th class="num">Warnung</th><th class="num">Längster</th></tr></thead><tbody>
          ${d.checks.map((c) => `<tr><td><a href="${checkPath(d.id, c.key)}" data-go>${esc(c.name)}</a></td><td>${kind(c)}</td><td class="num">${c.alerts}</td><td class="num">${durOrDash(c.crit)}</td><td class="num">${durOrDash(c.warn)}</td><td class="num">${durOrDash(c.longest)}</td></tr>`).join("")}</tbody></table>`
        : `<p class="muted small" style="margin:0">Keine Alarme der Checks – ${d.outages ? "nur Ausfälle der Erreichbarkeit." : "alles in Ordnung."}</p>`;
      // a test system's problems are notes: mark the device (model.Device.Test) or the guest (Impact)
      const testB = `<div class="rp-detail-act"><button class="btn gray sm" type="button" data-rp-test="${i}">${icon(d.test ? "warn" : "info")} ${d.test ? "Doch betriebskritisch" : "Als Testsystem markieren"}</button>
        <span class="muted small">${d.test ? "Zählt zurzeit nur als Hinweis." : d.guest ? `Dann zählt ein Stillstand dieser ${esc(guestLabel(d.guest))} nur als Hinweis.` : "Dann zählen Ausfälle und Fehler des Geräts nur als Hinweis."}</span></div>`;
      return `<tr class="rp-row ${has ? "rp-has" : ""}" data-i="${i}">
          <td data-l="Gerät" class="rp-name"><a class="t-main" href="${d.guest ? checkPath(d.id, d.guest) : `/devices/${enc(d.id)}`}" data-go>${esc(d.name)}</a><div class="t-sub">${esc([d.guest ? `${guestLabel(d.guest)} auf ${d.host}` : TYPE_LABELS[d.type] || d.type, d.guest ? "" : d.group, d.enabled ? "" : "deaktiviert", d.covered < r.to - r.from - 60 ? `erfasst seit ${fmtDay(r.to - d.covered)}` : ""].filter(Boolean).join(" · "))}</div></td>
          <td data-l="Verfügbarkeit" class="bar-cell">${availBar(d.availability)}</td>
          <td data-l="Ausfälle" class="num">${d.outages || '<span class="muted">0</span>'}</td>
          <td data-l="Ausfallzeit" class="num">${durOrDash(d.downtime)}</td>
          <td data-l="Längster Ausfall" class="num">${durOrDash(d.longest)}</td>
          <td data-l="Beeinträchtigt" class="num" title="Zeit, in der ein betriebskritischer Check kritisch war, während das Gerät erreichbar war">${durOrDash(d.impaired)}${d.impairments ? `<div class="t-sub">${d.impairments}×</div>` : ""}</td>
          <td data-l="Hinweise" class="num" title="Warnungen und Alarme von Checks, die nicht betriebskritisch sind – ohne Einfluss auf die Verfügbarkeit">${d.notes || '<span class="muted">0</span>'}</td>
          <td class="act rp-act">${has ? `<button class="ib sm-ib rp-toggle" type="button" data-toggle="${i}" aria-expanded="false" aria-controls="rp-d-${i}" aria-label="Details zu ${esc(d.name)}">${icon("chevron-down")}</button>` : ""}</td></tr>
        ${has ? `<tr class="rp-detail" id="rp-d-${i}" hidden><td colspan="8">${detail}${testB}</td></tr>` : ""}`;
    }).join("");
    const worst = devs.filter((d) => d.availability < 100).length, nGuests = devs.filter((d) => d.guest).length, nDevs = devs.length - nGuests;
    const impaired = r.impaired > 0 ? esc(fmtUptime(r.impaired)) : "0";
    box.innerHTML = `<div class="rp-print-head"><b>PK95 Monitoring${r.instance ? " · " + esc(r.instance) : ""}</b> – Verfügbarkeitsbericht ${esc(period)}</div>
      <p class="rp-period muted small">Zeitraum ${esc(fmtTime(r.from, true))} bis ${esc(fmtTime(r.to, true))} · erstellt ${esc(fmtTime(nowSec(), true))}${r.instance ? ` · ${esc(r.instance)}` : ""}</p>
      <div class="rp-stats">
        ${stat("Verfügbarkeit", fmtAvail(r.availability), `${nDevs} ${nDevs === 1 ? "Gerät" : "Geräte"}${nGuests ? `, ${nGuests} VMs, Container und UniFi-Geräte` : ""}${worst ? `, ${worst} mit Ausfällen oder Beeinträchtigungen` : ", alle ohne Ausfall"}`, "rp-" + (availCls(r.availability) || "ok"))}
        ${stat("Ausfälle", String(r.outages || 0), r.outages ? `Gerät nicht erreichbar, VM gestoppt oder getrennt, zusammen ${esc(fmtUptime(r.downtime))}` : "keine")}
        ${stat("Beeinträchtigungen", String(r.impairments || 0), r.impairments ? `betriebskritische Checks kritisch, zusammen ${impaired}` : "keine")}
        ${stat("Hinweise", String(r.notes || 0), "Warnungen, Schwellwerte und nicht betriebskritische Checks – ohne Einfluss")}
      </div>
      ${devs.length ? `<div class="panel flush"><div class="table-wrap"><table class="resp resp-grid rp-table"><thead><tr><th>Gerät</th><th>Verfügbarkeit</th><th class="num">Ausfälle</th><th class="num">Ausfallzeit</th><th class="num">Längster Ausfall</th><th class="num">Beeinträchtigt</th><th class="num">Hinweise</th><th><span class="sr-only">Details</span></th></tr></thead><tbody>${rows}</tbody></table></div></div>`
        : empty("Keine Geräte im Zeitraum", "Geräte erscheinen ab dem Tag, an dem sie angelegt wurden.", "", "chart")}
      <p class="rp-note muted small">Verfügbarkeit: Anteil der Zeit, in der das Gerät erreichbar war und kein betriebskritischer Check durch einen Fehler kritisch war (Beeinträchtigung). VMs, Container und UniFi-Geräte stehen in eigenen Zeilen: Ist eine betriebskritische VM gestoppt oder ein Access Point getrennt, ist das ihr Ausfall – nicht der des Hosts. Betriebskritisch sind von sich aus Erreichbarkeit, Dienste, Datenbankserver, VMs, Container, Verbindungen, Internet und VPN; Testsysteme und Unwichtiges stellt man auf der Seite des Checks auf „Nicht betriebskritisch“. Warnungen (z. B. Speicher fast voll), Werte über einem Schwellwert (CPU, Arbeitsspeicher, Platte) und Checks, die nicht betriebskritisch sind, stehen als Hinweise im Bericht, senken die Verfügbarkeit aber nicht. Was erst während einer Wartung ausfällt, zählt als verfügbar; ein Ausfall von davor zählt weiter. Nicht enthalten sind deaktivierte Geräte und solche mit „Keine Alarme“${r.left_out ? ` (zurzeit ${plural(r.left_out, "Gerät", "Geräte")})` : ""}. Alarme werden 400 Tage aufbewahrt.</p>`;
    qsa("[data-rp-test]", box).forEach((b) => b.onclick = () => run(b, async () => {
      const d = devs[+b.dataset.rpTest], cur = (await GET(`/api/devices/${enc(d.id)}`)).device;
      if (d.guest) {
        // back to the default (guests are business-critical by kind), unless a pattern says otherwise
        const rest = setImpact(cur.impact || [], d.guest, "");
        cur.impact = !d.test ? setImpact(rest, d.guest, "low") : impactMode(rest, d.guest) === "low" ? setImpact(rest, d.guest, "high") : rest;
      }
      else cur.test = !d.test;
      await PUT(`/api/devices/${enc(d.id)}`, cur);
      await load();
    }, "Gespeichert."));
    qsa("[data-toggle]", box).forEach((b) => b.onclick = () => {
      const row = qs("#rp-d-" + b.dataset.toggle, box), open = row.hidden;
      row.hidden = !open;
      b.setAttribute("aria-expanded", open);
    });
  };
  const load = async () => {
    const my = ++seq;
    const [a, b] = reportRange(p, cFrom, cTo);
    if (b <= a) { box.innerHTML = callout("yellow", "Zeitraum prüfen", "Das Ende muss nach dem Beginn liegen."); return; }
    box.innerHTML = loadingPanel();
    try {
      const r = await GET(`/api/report?from=${a}&to=${b}`);
      if (token === pageToken && my === seq) draw(r);
    } catch (e) { if (token === pageToken && my === seq) box.innerHTML = callout("red", "Bericht nicht möglich", esc(e.message)); }
  };
  qsa("[data-p]", el).forEach((b) => b.onclick = () => {
    p = b.dataset.p;
    qsa("[data-p]", el).forEach((x) => x.setAttribute("aria-pressed", x === b));
    qs("[data-custom]", el).hidden = p !== "custom";
    syncUrl(); load();
  });
  const fromI = qs("[data-from]", el), toI = qs("[data-to]", el);
  fromI.onchange = toI.onchange = () => { cFrom = fromI.value; cTo = toI.value; if (cFrom && cTo) { syncUrl(); load(); } };
  // printing shows the details of every device with problems
  qs("[data-print]", el).onclick = () => window.print();
  await load();
};

// ---------- events ----------
PAGES["/events"] = async (el, token) => {
  const SEVS = [["", "Alle"], ["warning", "Ab Warnung"], ["critical", "Nur Kritisch"]];
  const open = new Set(); // ids of the open events, kept across the refresh
  const p0 = new URLSearchParams(location.search);
  let sev = SEVS.some(([k]) => k === p0.get("severity")) ? p0.get("severity") : "";
  el.innerHTML = pageHead("Ereignisse", "Was der Server beobachtet hat: Alarme, „Wieder OK“, neue Agents, Verbindungsprobleme und Systemmeldungen. Benachrichtigungen dafür stellst du unter Einstellungen ein.",
    `<div class="seg" role="group" aria-label="Schweregrad">${SEVS.map(([k, l]) => `<button type="button" data-sev="${k}" aria-pressed="${k === sev}">${l}</button>`).join("")}</div>${jumpField()}
     <button class="btn gray" type="button" data-refresh>${icon("refresh")} Aktualisieren</button>`) + `<div data-list>${loadingPanel()}</div>`;
  const box = qs("[data-list]", el);
  const toggle = (tr) => {
    const id = Number(tr.dataset.ev), on = !open.has(id), det = tr.nextElementSibling;
    if (on) open.add(id); else open.delete(id);
    tr.classList.toggle("open", on);
    qs("[data-ev-open]", tr).setAttribute("aria-expanded", on);
    if (det && det.classList.contains("ev-more")) det.hidden = !on;
  };
  const pl = pagedList(box, { url: () => `/api/events?severity=${enc(sev)}`, key: "events", noun: "Ereignisse", alive: () => token === pageToken,
    html: (list, foot) => eventsTable(list, open, foot), emptyHTML: () => empty("Keine Ereignisse", "", "", "bell"),
    moved: (page, jumped) => {
      const u = new URLSearchParams();
      if (sev) u.set("severity", sev);
      if (page > 1) u.set("page", page);
      history.replaceState({}, "", "/events" + (u.toString() ? "?" + u : ""));
      if (!jumped) date.value = "";
    },
    bind: () => qsa("tr.ev-line.can", box).forEach((tr) => tr.onclick = (e) => {
      if (!e.target.closest("[data-ev-open]") && (e.target.closest("a, button") || String(getSelection() || ""))) return;
      toggle(tr);
    }) });
  const date = bindJump(el, pl.jump);
  qsa("[data-sev]", el).forEach((b) => b.onclick = () => {
    sev = b.dataset.sev;
    qsa("[data-sev]", el).forEach((x) => x.setAttribute("aria-pressed", x === b));
    box.innerHTML = loadingPanel();
    pl.load(1).catch(toastErr);
  });
  qs("[data-refresh]", el).onclick = (e) => run(e.currentTarget, pl.refresh);
  if (!state.ov) await loadOverview().catch(() => {}); // the device types
  await pl.load(Math.max(1, parseInt(p0.get("page"), 10) || 1));
  every(30000, token, pl.tick);
};

// ---------- Agents ----------
function cmpVer(a, b) {
  const pa = String(a || "").replace(/^v/, "").split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || "").replace(/^v/, "").split(/[.+-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}
const isVer = (v) => /^v?\d+(\.\d+)*/.test(String(v || ""));

function agentList(list, version) {
  if (!list.length) return `<div style="padding:0 16px 16px">${empty("Noch kein Agent angemeldet", "Führe einen der Befehle oben auf einem Server aus – nach etwa einer Minute steht er hier.", "", "desktop")}</div>`;
  return `<div class="table-wrap"><table class="resp"><thead><tr><th>Zustand</th><th>Server</th><th>Gehört zu</th><th>Betriebssystem</th><th>Agent</th><th>Letzter Kontakt</th></tr></thead><tbody>
    ${[...list].sort(byName).map((d) => {
      const st = devState(d);
      const old = isVer(d.agent_version) && isVer(version) && cmpVer(d.agent_version, version) < 0;
      return `<tr class="${st === "disabled" ? "off" : ""}">
        <td data-l="Zustand">${statePill(st)}</td>
        <td data-l="Server"><a class="t-main" href="/devices/${enc(d.id)}" data-go>${esc(d.name)}</a><div class="t-sub mono">${esc(d.host || "")}</div></td>
        <td data-l="Gehört zu" class="small">${d.parent_id ? `<a href="/devices/${enc(d.parent_id)}" data-go>${esc(d.parent_name || "Gerät")}</a>` : '<span class="muted">—</span>'}</td>
        <td data-l="Betriebssystem" class="small">${esc(d.platform || "—")}<div class="t-sub">${esc(OS_LABELS[d.os] || d.os || "")}</div></td>
        <td data-l="Agent">${d.agent_version ? (old ? pill(`${d.agent_version} – veraltet`, "amber") : `<span class="mono small">${esc(d.agent_version)}</span>`) : '<span class="muted">—</span>'}</td>
        <td data-l="Letzter Kontakt" class="small nowrap" title="${esc(fmtTime(d.last_poll, true))}">${esc(fmtAgo(d.last_poll))}</td></tr>`;
    }).join("")}</tbody></table></div>`;
}

PAGES["/agents"] = async (el, token) => {
  const draw = async () => {
    const r = await GET("/api/agents");
    if (token !== pageToken) return;
    const bins = r.binaries || [];
    el.innerHTML = pageHead("Agents", "Der PK95-Agent läuft als Dienst auf Linux- und Windows-Servern und schickt seine Werte per HTTPS an diesen Server – auch hinter einer Firewall, ohne offene Ports auf dem Server.") +
      `<div class="panel"><div class="panel-head"><div class="panel-title">So kommt ein Server dazu</div></div><ol class="steps">
        <li><span><b>Befehl kopieren</b> – unten für Linux (Debian, Ubuntu, Proxmox-Hosts …) oder Windows (Server 2016 und neuer, Windows 10/11).</span></li>
        <li><span><b>Auf dem Server ausführen</b> – als root bzw. in einer PowerShell „Als Administrator“. Das Skript lädt den Agent von hier, prüft die SHA-256-Prüfsumme, meldet ihn mit dem Anmeldeschlüssel an und richtet den Dienst ein.</span></li>
        <li><span><b>Fertig</b> – nach etwa einer Minute steht der Server unten in der Liste. Dienste und Schwellwerte stellst du auf seiner Seite unter „Einstellungen“ ein.</span></li></ol></div>
      <div class="grid">
        <div class="panel"><div class="panel-head"><div class="panel-title">Linux</div>${pill("bash", "")}</div>
          <p class="panel-intro">Als root in der Shell des Servers:</p>${r.linux_cmd ? codeBlock(r.linux_cmd) : callout("yellow", "Nicht verfügbar", "Es fehlt die Agent-Datei für Linux.")}</div>
        <div class="panel"><div class="panel-head"><div class="panel-title">Windows</div>${pill("PowerShell", "")}</div>
          <p class="panel-intro">In einer PowerShell, die „Als Administrator“ läuft:</p>${r.windows_cmd ? codeBlock(r.windows_cmd) : callout("yellow", "Nicht verfügbar", "Es fehlt die Agent-Datei für Windows.")}</div>
      </div>
      <div class="grid">
        <div class="panel"><div class="panel-head"><div class="panel-title">Anmeldung</div><div class="actions"><button class="btn gray sm" type="button" data-rotate>${icon("key")} Neu erzeugen</button></div></div>
          <table class="kv">
            <tr><td>Anmeldeschlüssel</td><td><div class="code">${`<pre>${esc(r.enroll_key || "—")}</pre>`}<button class="ib" type="button" title="Kopieren" aria-label="Anmeldeschlüssel kopieren" data-copy="${esc(r.enroll_key || "")}">${icon("copy")}</button></div><div class="t-sub">Nur für die Installation. Jeder Agent bekommt danach eigene Zugangsdaten.</div></td></tr>
            <tr><td>Server-Adresse</td><td class="mono">${esc(r.server_url || "—")}<div class="t-sub" style="font-family:var(--font)">So erreichen die Agents diesen Server. Ändern unter <a href="/settings" data-go>Einstellungen → Allgemein</a>.</div></td></tr>
            <tr><td>Fingerabdruck</td><td><span class="mono small">${esc(r.fingerprint || "—")}</span><div class="t-sub">Der Agent prüft das Zertifikat dieses Servers anhand des Fingerabdrucks – auch wenn es selbst signiert ist.</div></td></tr>
            <tr><td>Version</td><td>${esc(r.version || "—")}</td></tr>
            <tr><td>Updates</td><td>${r.auto_update ? `${pill("automatisch", "green")} <span class="small muted">Agents aktualisieren sich selbst auf diese Version.</span>${(r.rollout || []).map((x) => `<div class="t-sub">${x.stopped ? `${pill("angehalten", "amber")} ` : ""}${esc(x.text)}</div>`).join("")}` : `${pill("aus")} <span class="small muted">Einschalten unter <a href="/settings#agents" data-go>Einstellungen → Agents</a>.</span>`}</td></tr>
          </table></div>
        <div class="panel flush"><div class="panel-head"><div class="panel-title">Agent-Dateien</div></div>
          ${bins.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>System</th><th>Datei</th><th class="num">Größe</th><th>SHA-256</th><th></th></tr></thead><tbody>
          ${bins.map((b) => `<tr class="${b.available ? "" : "off"}"><td data-l="System"><b>${esc(OS_LABELS[b.os] || b.os)}</b><div class="t-sub">${esc(ARCH_LABELS[b.arch] || b.arch)}</div></td>
            <td data-l="Datei" class="mono small">${esc(b.file)}</td>
            <td data-l="Größe" class="num small">${b.available ? esc(fmtBytes(b.size)) : "—"}</td>
            <td data-l="SHA-256">${b.sha256 ? `<span class="mono small" title="${esc(b.sha256)}">${esc(b.sha256.slice(0, 12))}…</span> <button class="ib gray sm-ib" type="button" title="Prüfsumme kopieren" aria-label="Prüfsumme kopieren" data-copy="${esc(b.sha256)}">${icon("copy")}</button>` : '<span class="muted">—</span>'}</td>
            <td class="act">${b.available ? `<a class="btn gray sm" href="/agent/download/${enc(b.os)}/${enc(b.arch)}" download>${icon("download")} Laden</a>` : pill("fehlt", "rose")}</td></tr>`).join("")}
          </tbody></table></div>` : `<div style="padding:0 16px 16px">${empty("Keine Agent-Dateien", "Im Docker-Image liegen sie unter /opt/pk95monitoring/agents.", "", "download")}</div>`}
          <p class="muted small" style="padding:12px 16px 16px;margin:0">Manuell: <code>PK95_ENROLL_KEY=SCHLÜSSEL pk95agent install --server URL --fingerprint SHA256</code>. Entfernen: <code>pk95agent uninstall</code>.
            Für einen Proxmox-Knoten oder ein anderes Gerät, das der Agent ergänzen soll: auf dessen Seite „Agent hinzufügen“ (oder <code>--device ID --node KNOTEN</code>).</p></div>
      </div>
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Angemeldete Agents <span class="muted small">${(r.agents || []).length}</span></div></div><div data-agents>${agentList(r.agents || [], r.version)}</div></div>`;
    bindCopy(el);
    qs("[data-rotate]", el).onclick = async (e) => {
      const btn = e.currentTarget;
      if (await confirmDialog({ title: "Neuen Anmeldeschlüssel erzeugen?", text: "Der bisherige Schlüssel funktioniert danach nicht mehr für neue Installationen, auch nicht in schon kopierten Befehlen. Angemeldete Agents bleiben verbunden – sie haben eigene Zugangsdaten.", button: "Neu erzeugen", tone: "", ic: "key" }))
        run(btn, async () => { await POST("/api/agents/key"); await draw(); }, "Neuer Anmeldeschlüssel erzeugt.");
    };
  };
  el.innerHTML = pageHead("Agents", "Lade …");
  await draw();
  every(30000, token, async () => {
    const r = await GET("/api/agents");
    if (token !== pageToken) return;
    const box = qs("[data-agents]", el);
    if (box) box.innerHTML = agentList(r.agents || [], r.version);
  });
};

// ---------- settings ----------
// formSubmit binds a section form: values → PUT/POST, errors at the fields (section prefix stripped).
// ---------- update overview ----------
// UPD_SOURCES: whose updates can be monitored (settings.updates): key, label, hint.
const UPD_SOURCES = [["windows", "Windows", "Alle Windows-Rechner mit Agent."],
  ["linux", "Linux", "Alle Linux-Rechner mit Agent, auch Proxmox-Hosts mit Agent."],
  ["proxmox", "Proxmox-Knoten", "Über die Proxmox-API."]];
// set: the settings; next to the sources it chooses whether updates to install are an information or a warning.
function updateSourcesDialog(set, done) {
  const cur = set.updates || {}, below = findThr(belowGlobal(set), UPD_PENDING), thr = findThr(set.thresholds, UPD_PENDING) || below;
  const secBelow = findThr(belowGlobal(set), UPD_SECURITY), mode = updMode(thr, findThr(set.thresholds, UPD_SECURITY) || secBelow);
  return formDialog({
    title: "Updates überwachen", ic: "shield", button: "Speichern", cls: "",
    text: "Kümmert sich ein Patch-Management um die Updates, schalte sie hier aus. Dann gibt es dafür keine Anzeige und keine Alarme mehr – auch nicht für einen ausstehenden Neustart nach Updates.",
    fields: [...UPD_SOURCES.map(([k, l, h]) => ({ name: k, label: l, type: "checkbox", value: cur[k], hint: h, wide: true })),
      { name: "pending", label: "Offene Updates melden als", type: "select", value: mode, wide: true,
        options: [["info", "Nur Info – kein Alarm, auch nicht bei Sicherheitsupdates"], ["sec", "Info – nur Sicherheitsupdates als Warnung"], ["warn", "Warnung – Alarm schon ab einem offenen Update"], ...(mode === "own" ? [["own", `Eigener Schwellwert – ${thrText(thr)}`]] : [])],
        hint: "Gilt für alle Geräte, auch für Firewalls. Für ein einzelnes Gerät stellst du es auf der Seite seines Update-Checks um. Ein nötiger Neustart, fehlgeschlagene Updates und zu lange keine Installation (Windows) warnen weiterhin." }],
    submit: async (v) => {
      const body = { updates: Object.fromEntries(UPD_SOURCES.map(([k]) => [k, !!v[k]])) };
      if (v.pending !== mode) {
        const list = (await GET("/api/settings")).thresholds; // the current ones: they may have changed since the page was opened
        body.thresholds = setUpdMode(list, "", v.pending, !!secBelow && !secBelow.disabled, true);
        if (v.pending !== "warn" && pendingMode(below) === "info") body.thresholds = setPending(body.thresholds, UPD_PENDING, "");
      }
      const r = await PUT("/api/settings", body);
      const back = UPD_SOURCES.some(([k]) => r.updates[k] && !cur[k]);
      toast(back ? "Gespeichert – eingeschaltete Systeme erscheinen mit ihrer nächsten Meldung." : "Gespeichert.");
      done();
    },
  });
}

PAGES["/updates"] = async (el, token) => {
  const UF_KEY = "pk95mon-upd-filter";
  let filter = ["open", "all"].includes(lsGet(UF_KEY)) ? lsGet(UF_KEY) : "todo";
  const want = location.hash.slice(1); // a link names the filter that lists what was clicked
  if (["todo", "open", "all"].includes(want)) filter = want;
  const [data, set] = await Promise.all([GET("/api/updates"), GET("/api/settings")]);
  if (token !== pageToken) return;
  const rows = data.rows || [], watch = set.updates || {};
  const off = UPD_SOURCES.filter(([k]) => !watch[k]).map(([, l]) => l), allOff = off.length === UPD_SOURCES.length;
  const offText = off.length > 1 ? `${off.slice(0, -1).join(", ")} und ${off[off.length - 1]}` : off[0] || "";
  const n = (v) => (v == null ? null : Math.round(v));
  const open = (r) => (n(r.pending) || 0) > 0;
  const todo = (r) => !["ok", "info"].includes(r.state) || r.reboot || (n(r.security) || 0) > 0 || (n(r.failed) || 0) > 0;
  const count = (f) => rows.filter(f).length;
  const sec = count((r) => (n(r.security) || 0) > 0), reboot = count((r) => r.reboot), old = count((r) => (n(r.age) ?? 0) >= 35), failed = count((r) => (n(r.failed) || 0) > 0);
  const stat = (label, v, sub, cls) => `<div class="panel rp-stat ${cls}"><div class="rp-stat-l">${esc(label)}</div><div class="rp-stat-v">${v}</div><div class="t-sub">${sub}</div></div>`;
  const draw = () => {
    const list = filter === "todo" ? rows.filter(todo) : filter === "open" ? rows.filter(open) : rows;
    const body = list.map((r) => {
      const pend = n(r.pending), secN = n(r.security), age = n(r.age), fail = n(r.failed);
      const st = r.acked ? pill("Quittiert", "green", true) : statePill(r.state);
      return `<tr class="dt-row" data-href="${checkPath(r.device_id, r.check_key)}">
        <td data-l="Zustand">${st}</td>
        <td data-l="System" class="g-name"><a class="t-main" href="${checkPath(r.device_id, r.check_key)}" data-go>${esc(r.check_key === "updates" ? r.device : r.device + " · " + r.name.replace(/^Updates /, ""))}</a><div class="t-sub">${esc([r.platform || TYPE_LABELS[r.type] || r.type, r.group].filter(Boolean).join(" · "))}</div></td>
        <td data-l="Ausstehend" class="num">${pend == null ? "—" : pend ? `${pend}${secN ? ` <span class="pill amber">${secN} Sicherheit</span>` : ""}` : '<span class="muted">0</span>'}</td>
        <td data-l="Letzte Installation">${r.last_install ? `${esc(r.last_install.slice(0, 10))}<div class="t-sub ${age >= 35 ? "bad" : ""}">vor ${age} ${age === 1 ? "Tag" : "Tagen"}</div>` : '<span class="muted">—</span>'}</td>
        <td data-l="Fehlgeschlagen" class="num">${fail == null ? "—" : fail ? `<span class="bad">${fail}</span>` : '<span class="muted">0</span>'}</td>
        <td data-l="Neustart">${r.reboot ? pill("erforderlich", "amber") : '<span class="muted">—</span>'}</td>
        <td data-l="Ausstehende Updates" class="small upd-titles">${r.titles ? esc(r.titles) : `<span class="muted">${esc(r.message)}</span>`}</td></tr>`;
    }).join("");
    qs("[data-ulist]", el).innerHTML = list.length
      ? `<div class="panel flush"><div class="table-wrap"><table class="resp resp-grid upd-table"><thead><tr><th>Zustand</th><th>System</th><th class="num">Ausstehend</th><th>Letzte Installation</th><th class="num">Fehlgeschlagen</th><th>Neustart</th><th>Ausstehende Updates</th></tr></thead><tbody>${body}</tbody></table></div></div>
        <p class="muted small" style="margin:0 12px">${list.length} von ${rows.length} Systemen · Windows meldet die letzte Installation (ohne Defender-Signaturen) und fehlgeschlagene Updates; Linux und Proxmox nur die ausstehenden.</p>`
      : `<div class="panel">${empty(rows.length ? "Kein Handlungsbedarf" : allOff ? "Updates werden nicht überwacht" : "Noch keine Daten", !rows.length && allOff ? "Windows, Linux und Proxmox sind ausgeschaltet. Einschalten kannst du sie oben unter „Überwachung einstellen“." : rows.length ? "Alle Systeme sind aktuell: keine Sicherheitsupdates, keine Fehler, kein Neustart offen." : "Agents und Proxmox-Knoten melden ihre Updates, sobald sie verbunden sind (Windows sucht alle 6 Stunden).", "", "shield")}</div>`;
    bindRowLinks(qs("[data-ulist]", el));
    qsa("[data-uf]", el).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.uf === filter)));
  };
  el.innerHTML = pageHead("Updates", "Update-Stand aller Windows- und Linux-Server, Proxmox-Knoten und Firewalls.", `<button class="btn gray" type="button" data-upd-set>${icon("cog")} Überwachung einstellen</button>`) +
    (off.length && rows.length ? `<p class="muted small upd-off">Nicht überwacht: ${esc(offText)}.</p>` : "") +
    (!rows.length && allOff ? `<div data-ulist></div>` : `<div class="rp-stats">
      ${stat("Sicherheitsupdates offen", sec, `von ${rows.length} Systemen`, sec ? "rp-warn" : "rp-ok")}
      ${stat("Neustart erforderlich", reboot, "nach installierten Updates", reboot ? "rp-warn" : "rp-ok")}
      ${stat("Länger als 35 Tage nicht gepatcht", old, "seit der letzten Installation", old ? "rp-bad" : "rp-ok")}
      ${stat("Fehlgeschlagene Updates", failed, "in den letzten 30 Tagen", failed ? "rp-bad" : "rp-ok")}
    </div>
    <div class="rp-bar"><div class="seg" role="group" aria-label="Filter"><button type="button" data-uf="todo">Handlungsbedarf <span class="seg-n">${count(todo)}</span></button><button type="button" data-uf="open">Offene Updates <span class="seg-n">${count(open)}</span></button><button type="button" data-uf="all">Alle <span class="seg-n">${rows.length}</span></button></div></div>
    <div data-ulist></div>`);
  qs("[data-upd-set]", el).onclick = () => updateSourcesDialog(set, () => { if (token === pageToken) render(); });
  qsa("[data-uf]", el).forEach((b) => b.onclick = () => { filter = b.dataset.uf; lsSet(UF_KEY, filter); history.replaceState({}, "", "/updates"); draw(); });
  draw();
};

// ---------- backups ----------
const BAK_KINDS = { guest: "Proxmox – Gast", tasks: "Proxmox – Sicherungsaufgaben", job: "Veeam-Job", group: "PBS – Sicherungsgruppe", pbsjob: "PBS – Job", verify: "PBS – Verifizierung", log: "Systemprotokoll" };
const BAK_SERVER_TYPES = ["veeam", "pbs"];
const BAK_JOB_KINDS = ["job", "pbsjob"]; // shown in the jobs table, not with the backups
const JOB_RUNS = 10;
const RUN_WORDS = { ok: "erfolgreich", warn: "mit Warnungen", crit: "fehlgeschlagen" };
// jobRunBars: the latest runs of a backup job (index ji in the jobs list) as bars like an uptime
// monitor – oldest left, empty slots while a job has fewer runs; time, duration and result as
// tooltip; a click opens the run (runDialog).
function jobRunBars(runs, ji) {
  const list = (runs || []).slice(-JOB_RUNS);
  const tip = (r) => [fmtTime(r.start, true), r.end > r.start ? fmtUptime(r.end - r.start) : "", r.msg].filter(Boolean).join(" · ");
  const counts = Object.keys(RUN_WORDS).map((k) => [list.filter((r) => r.state === k).length, RUN_WORDS[k]]).filter(([n]) => n);
  const label = list.length ? `Letzte ${list.length} ${list.length === 1 ? "Lauf" : "Läufe"}: ${counts.map(([n, w]) => `${n} ${w}`).join(", ")}` : "Noch keine Läufe";
  return `<div class="job-runs" role="group" aria-label="${esc(label)}">${'<span class="jr none"></span>'.repeat(JOB_RUNS - list.length)}${list.map((r, i) => `<button type="button" class="jr ${RUN_WORDS[r.state] ? r.state : "unknown"}" data-run="${ji}:${i}" title="${esc(tip(r))}" aria-label="${esc(`Lauf ${tip(r)} – Details`)}"></button>`).join("")}</div>`;
}

// runDialog shows one run of a backup job: times, result and – Proxmox – every guest with its
// result from the task logs, failed ones first.
const RUN_ITEM_RANK = { crit: 0, warn: 1, unknown: 2, ok: 3 };
function runDialog(j, r) {
  const items = (r.items || []).map((x, i) => ({ ...x, i })).sort((a, b) => (RUN_ITEM_RANK[a.state] ?? 2) - (RUN_ITEM_RANK[b.state] ?? 2) || a.i - b.i);
  const bad = items.filter((x) => x.state !== "ok").length, nodes = new Set(items.map((x) => x.node || "")).size > 1;
  const kv = [["Beginn", fmtTime(r.start, true)], ["Ende", r.end ? fmtTime(r.end, true) : "läuft noch"], ["Dauer", r.end > r.start ? fmtUptime(r.end - r.start) : "—"],
    ["Ergebnis", r.msg || RUN_WORDS[r.state] || "unbekannt"], ...(items.length ? [["Gäste", `${items.length}${bad ? `, davon ${bad} fehlgeschlagen` : ", alle erfolgreich"}`]] : [])];
  const table = items.length ? `<div class="table-wrap run-items"><table class="resp"><thead><tr><th>Zustand</th><th>Gast</th>${nodes ? "<th>Knoten</th>" : ""}<th class="num">Dauer</th></tr></thead><tbody>
      ${items.map((x) => `<tr><td data-l="Zustand">${statePill(x.state)}</td><td data-l="Gast"><b>${esc(x.name)}</b>${x.msg ? `<div class="small bak-msg">${esc(x.msg)}</div>` : ""}</td>${nodes ? `<td data-l="Knoten" class="small">${esc(x.node || "—")}</td>` : ""}<td data-l="Dauer" class="num nowrap small">${x.secs ? esc(fmtUptime(x.secs)) : "—"}</td></tr>`).join("")}
    </tbody></table></div>`
    : j.type === "proxmox" ? `<p class="muted small">Für diesen Lauf liegen die Aufgabenprotokolle noch nicht vor – sie werden nach und nach gelesen.</p>` : "";
  const d = openDialog(`<div class="dlg-head"><span class="dlg-ic ${r.state === "crit" ? "red" : ""}">${icon("archive")}</span>
      <div class="grow"><div class="dlg-title">${esc(j.name)}</div><p class="dlg-text">Lauf vom ${esc(fmtTime(r.start, true))} · ${esc(j.device)}${j.target ? ` → ${esc(j.target)}` : ""}</p></div>${statePill(r.state)}</div>
    <div class="dlg-body"><table class="kv">${kv.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>${table}</div>
    <div class="dlg-foot"><a class="btn gray" href="${checkPath(j.device_id, j.check_key)}" data-go>Zum Check</a><button class="btn" type="button" data-close>Schließen</button></div>`, "wide");
  qs("[data-close]", d).onclick = () => d.close();
  qs("[data-go]", d).addEventListener("click", () => d.close());
  qs("[data-close]", d).focus();
}

PAGES["/backups"] = async (el, token) => {
  const BF_KEY = "pk95mon-bak-filter";
  let filter = lsGet(BF_KEY) === "all" ? "all" : "todo";
  let data = await GET("/api/backups");
  if (token !== pageToken) return;
  every(60000, token, async () => { data = await GET("/api/backups"); if (token === pageToken) draw(); });
  const stat = (label, v, sub, cls) => `<div class="panel rp-stat ${cls}"><div class="rp-stat-l">${esc(label)}</div><div class="rp-stat-v">${v}</div><div class="t-sub">${sub}</div></div>`;
  const reload = async () => { data = await GET("/api/backups"); if (token === pageToken) draw(); };
  const draw = () => {
    const rows = data.rows || [], stores = data.storages || [], servers = data.servers || [], jobs = data.jobs || [];
    const backups = rows.filter((r) => !BAK_JOB_KINDS.includes(r.kind));
    const source = (r) => `<a href="/devices/${enc(r.device_id)}" data-go>${esc(r.device)}</a>`;
    const live = (r) => !r.acked && !r.mode;
    const failed = rows.filter((r) => r.state === "crit" && live(r)).length, warned = rows.filter((r) => r.state === "warn" && live(r)).length;
    const noJob = rows.filter((r) => /^In keinem Sicherungsjob/.test(r.message || "")).length, okN = rows.filter((r) => r.state === "ok").length;
    const todo = (r) => r.state !== "ok";
    const list = filter === "todo" ? backups.filter(todo) : backups;
    const age = (r) => {
      if (r.age == null) return '<span class="muted">—</span>';
      const h = r.age, txt = h < 1 ? `vor ${Math.max(1, Math.round(h * 60))} Min.` : h < 48 ? `vor ${Math.round(h)} Std.` : `vor ${Math.round(h / 24)} Tagen`;
      return `${r.last ? esc(fmtTime(r.last)) : ""}<div class="t-sub ${r.kind === "guest" && h >= 30 ? (h >= 54 ? "bad" : "warn-ink") : ""}">${txt}</div>`;
    };
    const body = list.map((r) => {
      const path = checkPath(r.device_id, r.check_key);
      const kind = BAK_KINDS[r.kind] || r.kind;
      return `<tr class="dt-row" data-href="${path}">
        <td data-l="Zustand">${r.acked ? pill("Quittiert", "green", true) : r.mode === "quiet" ? pill("Nur Anzeige") : statePill(r.state)}</td>
        <td data-l="Sicherung" class="g-name"><a class="t-main" href="${path}" data-go>${esc(r.name)}</a><div class="t-sub">${esc([kind, r.job_type].filter(Boolean).join(" · "))}</div>${r.state !== "ok" ? `<div class="small bak-msg">${esc(r.message)}</div>` : ""}</td>
        <td data-l="Quelle">${source(r)}${r.group ? `<div class="t-sub">${esc(r.group)}</div>` : ""}</td>
        <td data-l="Letzte Sicherung" class="nowrap">${age(r)}</td>
        <td data-l="Ergebnis" class="small">${esc(r.result || "—")}</td>
        <td data-l="Ziel" class="small">${esc(r.target || "—")}</td>
        <td data-l="Größe" class="num nowrap">${r.size ? esc(fmtBytes(r.size)) : '<span class="muted">—</span>'}</td>
        <td data-l="Nächster Lauf" class="small nowrap">${esc(r.next || "—")}</td></tr>`;
    }).join("");
    const jobPill = (j) => (!j.enabled ? pill("Deaktiviert") : j.acked ? pill("Quittiert", "green", true) : j.mode === "quiet" ? pill("Nur Anzeige") : statePill(j.state));
    const jobBody = jobs.map((j, ji) => {
      const path = checkPath(j.device_id, j.check_key);
      const sub = [j.type === "proxmox" ? "Proxmox-Sicherungsjob" : j.type === "veeam" ? j.job_type : "", j.selection && j.selection !== j.name ? j.selection : "", j.schedule ? `Zeitplan ${j.schedule}` : ""].filter(Boolean);
      return `<tr class="dt-row" data-href="${path}">
        <td data-l="Zustand">${jobPill(j)}</td>
        <td data-l="Job" class="g-name"><a class="t-main" href="${path}" data-go>${esc(j.name)}</a>${sub.length ? `<div class="t-sub">${esc(sub.join(" · "))}</div>` : ""}${j.enabled && j.state !== "ok" && j.message ? `<div class="small bak-msg">${esc(j.message)}</div>` : ""}</td>
        <td data-l="Quelle">${source(j)}</td>
        <td data-l="Letzter Lauf" class="nowrap">${j.last ? `${esc(fmtTime(j.last))}<div class="t-sub">${esc(fmtAgo(j.last))}</div>` : '<span class="muted">—</span>'}</td>
        <td data-l="Letzte ${JOB_RUNS} Läufe">${jobRunBars(j.runs, ji)}</td>
        <td data-l="Ziel" class="small">${esc(j.target || "—")}</td>
        <td data-l="Nächster Lauf" class="small nowrap">${esc(j.next_ts ? fmtTime(j.next_ts, true) : j.next || "—")}</td></tr>`;
    }).join("");
    const html = pageHead("Sicherungen", "Sicherungsjobs mit ihren letzten Läufen, die letzte Sicherung jedes Proxmox-Gasts und der Backup-Server und die Sicherungsziele – was fehlschlägt oder zu alt ist, steht oben.",
      `<button class="btn gray" type="button" data-bs-add="pbs">${icon("plus")} Proxmox Backup Server</button><button class="btn" type="button" data-bs-add="veeam">${icon("plus")} Veeam-Server</button>`) +
      `<div class="rp-stats">
        ${stat("Fehlgeschlagen", failed, "kritisch", failed ? "rp-bad" : "rp-ok")}
        ${stat("Warnungen", warned, "zu alt, mit Warnung, Lauf ausgefallen", warned ? "rp-warn" : "rp-ok")}
        ${stat("Ohne Sicherungsjob", noJob, "Proxmox-Gäste", noJob ? "rp-warn" : "rp-ok")}
        ${stat("In Ordnung", okN, `von ${rows.length} Sicherungen${rows.length > backups.length ? " und Jobs" : ""}`, "")}
      </div>` +
      (jobs.length ? `<div class="panel flush bak-jobs-panel"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Jobs</div>
          <div class="job-legend muted small"><span><i class="jr ok"></i>erfolgreich</span><span><i class="jr warn"></i>mit Warnungen</span><span><i class="jr crit"></i>fehlgeschlagen</span></div></div>
        <div class="table-wrap"><table class="resp resp-grid bak-table bak-jobs"><thead><tr><th>Zustand</th><th>Job</th><th>Quelle</th><th>Letzter Lauf</th><th>Letzte ${JOB_RUNS} Läufe</th><th>Ziel</th><th>Nächster Lauf</th></tr></thead><tbody>${jobBody}</tbody></table></div></div>` : "") +
      `<div class="rp-bar"><div class="seg" role="group" aria-label="Filter"><button type="button" data-bf="todo" aria-pressed="${filter === "todo"}">Handlungsbedarf <span class="seg-n">${backups.filter(todo).length}</span></button><button type="button" data-bf="all" aria-pressed="${filter === "all"}">Alle <span class="seg-n">${backups.length}</span></button></div></div>` +
      (list.length ? `<div class="panel flush"><div class="table-wrap"><table class="resp resp-grid bak-table"><thead><tr><th>Zustand</th><th>Sicherung</th><th>Quelle</th><th>Letzte Sicherung</th><th>Ergebnis</th><th>Ziel</th><th class="num">Größe</th><th>Nächster Lauf</th></tr></thead><tbody>${body}</tbody></table></div></div>
        <p class="muted small" style="margin:0 12px">Proxmox: neueste Sicherung je Gast aus den Sicherungsspeichern (Warnung ab 30, kritisch ab 54 Stunden – änderbar unter „Schwellwerte“, Messwert „backup.age“; bei wöchentlichen Sicherungen am Gerät höher setzen). Veeam: letztes Ergebnis je Job, ein ausgefallener geplanter Lauf ist eine Warnung. Proxmox Backup Server: neueste Sicherung je Gruppe, fehlgeschlagene Verifizierung (kritisch), Verify-, Sync-, Prune- und Garbage-Collection-Jobs der letzten 7 Tage; Host-Sicherungen werden wie Gäste nach Alter bewertet.</p>`
        : `<div class="panel">${empty(backups.length ? "Kein Handlungsbedarf" : "Noch keine Sicherungen", backups.length ? "Alle Sicherungen sind in Ordnung." : "Proxmox VE liefert die letzte Sicherung je Gast automatisch (der Token braucht dafür Leserechte auf die Sicherungsspeicher, Rolle PVEAuditor). Veeam-Server und Proxmox Backup Server fügst du oben rechts hinzu.", "", "archive")}</div>`) +
      (stores.length ? `<div class="panel flush mt"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Sicherungsziele</div></div><div class="table-wrap"><table class="resp bak-store"><thead><tr><th>Ziel</th><th>Server</th><th>Belegung</th><th>Frei</th></tr></thead><tbody>
        ${stores.map((s) => `<tr class="dt-row" data-href="${checkPath(s.device_id, s.check_key)}"><td data-l="Ziel"><a class="t-main" href="${checkPath(s.device_id, s.check_key)}" data-go>${esc(s.name)}</a>${s.state !== "ok" ? ` ${statePill(s.state)}` : ""}</td>
          <td data-l="Server">${esc(s.device)}</td>
          <td data-l="Belegung" class="bak-bar">${s.usage != null ? pctBar(s.usage) : s.absent ? '<span class="muted">nicht angesteckt</span>' : '<span class="muted">unbekannt</span>'}</td>
          <td data-l="Frei" class="small nowrap">${s.total != null && s.used != null ? `${esc(fmtBytes(Math.max(0, s.total - s.used)))} von ${esc(fmtBytes(s.total))}` : '<span class="muted">—</span>'}</td></tr>`).join("")}
        </tbody></table></div></div>` : "") +
      `<div class="panel flush mt"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Backup-Server</div><div class="actions"><button class="btn sm gray" type="button" data-bs-add="pbs">${icon("plus")} PBS</button><button class="btn sm gray" type="button" data-bs-add="veeam">${icon("plus")} Veeam</button></div></div>
        ${servers.length ? `<div class="table-wrap"><table class="resp bak-srv"><thead><tr><th>Zustand</th><th>Server</th><th>Version</th><th>Letzte Abfrage</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
          ${servers.map((v) => `<tr><td data-l="Zustand">${statePill(v.state)}</td>
            <td data-l="Server"><a class="t-main" href="/devices/${enc(v.id)}" data-go>${esc(v.name)}</a><div class="t-sub"><span class="mono">${esc(v.host)}</span> · ${esc(TYPE_LABELS[v.type] || v.type)}</div>${v.state !== "ok" && v.message ? `<div class="small bak-msg">${esc(v.message)}</div>` : ""}</td>
            <td data-l="Version" class="small">${esc(v.version || "—")}</td>
            <td data-l="Letzte Abfrage" class="small nowrap">${v.last_poll ? esc(fmtAgo(v.last_poll)) : "—"}</td>
            <td class="actions-cell"><div class="flex nowrap"><button class="ib" type="button" data-vbr-poll="${esc(v.id)}" title="Jetzt abfragen" aria-label="${esc(v.name)} jetzt abfragen">${icon("refresh")}</button><button class="ib" type="button" data-vbr-edit="${esc(v.id)}" title="Bearbeiten" aria-label="${esc(v.name)} bearbeiten">${icon("pencil")}</button><button class="ib" type="button" data-vbr-del="${esc(v.id)}" title="Löschen" aria-label="${esc(v.name)} löschen">${icon("trash")}</button></div></td></tr>`).join("")}
          </tbody></table></div>` : `<div style="padding:0 16px 16px">${empty("Kein Backup-Server", "Proxmox Backup Server über einen API-Token (Port 8007) – Datastores, Sicherungsgruppen, Verifizierung und Jobs. Veeam Backup & Replication ab Version 12 über die REST-API (Port 9419) – Jobs und Repositories.", "", "archive")}</div>`}</div>`;
    keepView(el, () => { el.innerHTML = html; });
    bindRowLinks(el);
    qsa("[data-run]", el).forEach((b) => b.onclick = () => {
      const [ji, ri] = b.dataset.run.split(":").map(Number), j = jobs[ji], r = j && (j.runs || []).slice(-JOB_RUNS)[ri];
      if (r) runDialog(j, r);
    });
    qsa("[data-bf]", el).forEach((b) => b.onclick = () => { filter = b.dataset.bf; lsSet(BF_KEY, filter); draw(); });
    qsa("[data-bs-add]", el).forEach((b) => b.onclick = () => deviceForm(null, b.dataset.bsAdd, reload));
    qsa("[data-vbr-edit]", el).forEach((b) => b.onclick = () => run(b, async () => editDevice(b.dataset.vbrEdit, reload)));
    qsa("[data-vbr-poll]", el).forEach((b) => b.onclick = () => run(b, async () => { await POST(`/api/devices/${enc(b.dataset.vbrPoll)}/poll`); await reload(); }, "Abgefragt."));
    qsa("[data-vbr-del]", el).forEach((b) => b.onclick = () => {
      const v = servers.find((x) => x.id === b.dataset.vbrDel);
      deleteDevice({ id: v.id, name: v.name, type: v.type }, reload);
    });
  };
  draw();
};

// ---------- certificate and domain expiry ----------
PAGES["/expiry"] = async (el, token) => {
  const data = await GET("/api/expiry");
  if (token !== pageToken) return;
  const rows = data.rows || [];
  const days = (r) => (r.days == null ? null : Math.round(r.days));
  const soon = (r, lim) => days(r) != null && days(r) < lim;
  const stat = (label, v, sub, cls) => `<div class="panel rp-stat ${cls}"><div class="rp-stat-l">${esc(label)}</div><div class="rp-stat-v">${v}</div><div class="t-sub">${sub}</div></div>`;
  const expired = rows.filter((r) => soon(r, 0)).length, in30 = rows.filter((r) => soon(r, 30) && !soon(r, 0)).length;
  const certs = rows.filter((r) => r.kind === "cert").length, doms = rows.filter((r) => r.kind === "domain").length, full = rows.filter((r) => r.kind === "storage").length;
  const apps = rows.filter((r) => r.kind === "app").length, lics = rows.filter((r) => r.kind === "license").length;
  const KIND_ICON = { domain: "globe", storage: "database", app: "key", license: "apps" };
  const left = (r) => {
    const d = days(r);
    if (d == null) return '<span class="muted">kein Datum</span>';
    const txt = r.kind === "storage" ? (d < 1 ? "voll in unter einem Tag" : `voll in ${d} ${d === 1 ? "Tag" : "Tagen"}`) :
      r.kind === "license" ? (d < 0 ? "beendet" : `endet in ${d} ${d === 1 ? "Tag" : "Tagen"}`) :
      d < 0 ? `seit ${-d} ${d === -1 ? "Tag" : "Tagen"} abgelaufen` : d === 0 ? "läuft heute ab" : `noch ${d} ${d === 1 ? "Tag" : "Tage"}`;
    return `<span class="${d < 14 ? "bad" : d < 30 ? "warn-ink" : ""}">${txt}</span>`;
  };
  el.innerHTML = pageHead("Ablaufdaten", "Zertifikate, Domains, App-Geheimnisse und Abonnements von Microsoft 365 und Speicher, der bald voll ist – was als Nächstes abläuft, steht oben.") +
    `<div class="rp-stats">
      ${stat("Abgelaufen", expired, "Zertifikate, Domains, Geheimnisse", expired ? "rp-bad" : "rp-ok")}
      ${stat("In den nächsten 30 Tagen", in30, "verlängern oder Platz schaffen", in30 ? "rp-warn" : "rp-ok")}
      ${stat(apps + lics ? "Überwacht" : "Zertifikate und Domains", certs + doms + apps + lics, `${certs} Zertifikate · ${doms} Domains${apps + lics ? ` · ${apps} App-Geheimnisse${lics ? ` · ${lics} Abonnements` : ""}` : ""}`, "")}
      ${stat("Speicher läuft voll", full, "in den nächsten 90 Tagen", full ? "rp-warn" : "rp-ok")}
    </div>` +
    (rows.length ? `<div class="panel flush"><div class="table-wrap"><table class="resp exp-table"><thead><tr><th>Zustand</th><th>Was</th><th>Gerät</th><th>Gültig bis</th><th>Restlaufzeit</th><th>Details</th></tr></thead><tbody>
      ${rows.map((r) => `<tr class="dt-row" data-href="${checkPath(r.device_id, r.check_key)}">
        <td data-l="Zustand">${r.acked ? pill("Quittiert", "green", true) : statePill(r.state)}</td>
        <td data-l="Was"><a class="t-main" href="${checkPath(r.device_id, r.check_key)}" data-go>${icon(KIND_ICON[r.kind] || "lock", "ic-inline")}${esc(r.name)}</a>${r.state !== "ok" ? `<div class="t-sub">${esc(r.message)}</div>` : ""}</td>
        <td data-l="Gerät">${esc(r.device)}${r.group ? `<div class="t-sub">${esc(r.group)}</div>` : ""}</td>
        <td data-l="${r.kind === "storage" ? "Voll am" : "Gültig bis"}" class="nowrap">${r.until ? esc(r.until.slice(0, 10)) : "—"}${r.kind === "storage" ? '<div class="t-sub">Prognose</div>' : ""}</td>
        <td data-l="Restlaufzeit" class="nowrap">${left(r)}</td>
        <td data-l="Details" class="small">${esc(r.detail || "—")}</td></tr>`).join("")}
      </tbody></table></div></div>
      <p class="muted small" style="margin:0 12px">Zertifikate prüfen HTTP(S)- und TLS-Checks, Domains der Check „Domain-Ablauf“ (unter Gerät → Bearbeiten → Netzwerk-Checks). Warnung ab 21 bzw. 30 Tagen, kritisch ab 7 bzw. 14 Tagen. Speicher: Prognose aus dem Trend der letzten 14 Tage (Festplatten, Proxmox-Speicher, ZFS, Repositories), Warnung unter 30, kritisch unter 7 Tagen. Microsoft 365: Geheimnisse und Zertifikate von App-Registrierungen (Warnung unter 30, kritisch unter 7 Tagen) sowie Testversionen und auslaufende Abonnements (14 bzw. 3 Tage). Alle Grenzen änderbar unter „Schwellwerte“.</p>`
      : `<div class="panel">${empty("Nichts läuft ab", "Zertifikate und Domains erscheinen hier, sobald ein Gerät einen Netzwerk-Check „HTTP(S)“, „TLS-Zertifikat“ oder „Domain-Ablauf“ hat. Speicher erscheint, wenn er nach dem Trend der letzten 14 Tage in weniger als 90 Tagen voll ist.", "", "calendar")}</div>`);
  bindRowLinks(el);
};

// ---------- system logs (Windows event log, Linux journal) ----------
const EV_LEVELS = [[1, "Kritisch"], [2, "Fehler"], [3, "Warnung"], [4, "Information"], [0, "Überwachung"]];
const LX_LEVELS = [[0, "Notfall"], [1, "Alarm"], [2, "Kritisch"], [3, "Fehler"], [4, "Warnung"], [5, "Hinweis"], [6, "Info"], [7, "Debug"]];
const OS_NAMES = { windows: "Windows", linux: "Linux" };
const ruleOS = (r) => (r && r.os === "linux" ? "linux" : "windows");
// evLinux: the event comes from the Linux journal.
const evLinux = (e) => e.log === "journal" || e.log === "kernel";
const evLevelName = (l, linux) => ((linux ? LX_LEVELS : EV_LEVELS).find(([v]) => v === l) || [0, linux ? "Info" : "Information"])[1];
const evLevelPill = (l, linux) => pill(evLevelName(l, linux), linux ? (l <= 3 ? "rose" : l === 4 ? "amber" : "") : l === 1 || l === 2 ? "rose" : l === 3 ? "amber" : "");
const evIDs = (s) => [...new Set(String(s || "").split(/[\s,;]+/).filter((x) => /^\d+$/.test(x)).map(Number))];
const evList = (s) => String(s || "").split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
const evFirstLine = (s) => String(s || "").trim().split(/\r?\n/)[0];
const evGlob = (p, s) => new RegExp("^" + String(p).toLowerCase().split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$").test(String(s || "").toLowerCase());
const evAlts = (t) => String(t || "").split("|").map((x) => x.trim()).filter(Boolean);
const evText = (msg, t) => !evAlts(t).length || evAlts(t).some((a) => String(msg || "").toLowerCase().includes(a.toLowerCase()));
const evSource = (p, e) => evGlob(p, e.src) || (!!e.unit && (evGlob(p, e.unit) || evGlob(p, String(e.unit).replace(/\.service$/, ""))));
// evIgnored: does an exception (the dialog's values) drop the event? (as eventrules.Ignored)
function evIgnored(ig, e) {
  if (!ig.source && !(ig.ids || []).length && !ig.text) return false;
  if (ig.source && !evSource(ig.source, e)) return false;
  if ((ig.ids || []).length && !ig.ids.includes(e.id)) return false;
  return evText(e.msg, ig.text);
}
function evIgnoreText(ig) {
  return [ig.source ? `Quelle ${ig.source}` : "", (ig.ids || []).length ? `ID ${ig.ids.join(", ")}` : "", ig.text ? `Text „${evAlts(ig.text).join("“ oder „")}“` : ""].filter(Boolean).join(" · ");
}

function evDescribe(r) {
  const linux = ruleOS(r) === "linux";
  const logs = linux ? ((r.logs || []).includes("kernel") && !(r.logs || []).includes("journal") ? "Kernel-Meldungen" : "Journal") : (r.logs || []).join(", ");
  return [logs, (r.sources || []).length ? `${r.sources.length === 1 ? "Quelle" : "Quellen"} ${r.sources.join(", ")}` : "",
    (r.ids || []).length ? `ID ${r.ids.join(", ")}` : "", (r.levels || []).map((l) => evLevelName(l, linux)).join(", "),
    r.text ? `Text „${evAlts(r.text).join("“ oder „")}“` : ""].filter(Boolean).join(" · ");
}
function evTrigger(r) {
  const h = int(r.hours || 24), w = h === 1 ? "in der letzten Stunde" : h > 24 && h % 24 === 0 ? `in ${h / 24} Tagen` : `in ${h} Std.`;
  const sev = r.severity === "crit" ? "kritisch" : "Warnung";
  return int(r.count || 1) <= 1 ? `jedes Ereignis ${w}: ${sev}` : `ab ${int(r.count)} Ereignissen ${w}: ${sev}`;
}

// eventTable renders events; with ignore every row gets an "Ignorieren" button.
function eventTable(events, { device = true, rule = true, ignore = false } = {}) {
  return `<div class="table-wrap"><table class="resp ${device ? "resp-grid " : ""}ev-table"><thead><tr><th>Zeit</th>${device ? "<th>Gerät</th>" : ""}${rule ? "<th>Regel</th>" : ""}<th>Quelle</th><th>Stufe</th><th>Meldung</th>${ignore ? '<th><span class="sr-only">Aktionen</span></th>' : ""}</tr></thead><tbody>
    ${events.map((e, i) => {
      const first = evFirstLine(e.msg), more = String(e.msg || "").trim() !== first, lx = evLinux(e);
      const sub = lx ? [e.log === "kernel" ? "Kernel" : "", e.unit || ""].filter(Boolean).join(" · ") || "Journal" : `ID ${int(e.id)} · ${e.log}`;
      const fk = esc([e.device_id, e.check_key, e.t, e.id, first].join("|")); // the event, however the list moves
      return `<tr>
      <td data-l="Zeit" class="nowrap">${esc(fmtTime(e.t))}<div class="t-sub">${esc(fmtAgo(e.t))}</div></td>
      ${device ? `<td data-l="Gerät"><a href="/devices/${enc(e.device_id)}" data-go>${esc(e.device)}</a></td>` : ""}
      ${rule ? `<td data-l="Regel"><a href="${checkPath(e.device_id, e.check_key)}" data-go>${esc(e.rule)}</a></td>` : ""}
      <td data-l="Quelle"><span class="ev-src">${esc(e.src)}</span><div class="t-sub">${esc(sub)}</div></td>
      <td data-l="Stufe">${evLevelPill(e.lvl, lx)}</td>
      <td data-l="Meldung" class="ev-msg">${!e.msg ? '<span class="muted">—</span>' : more ? `<details data-keep="${fk}"><summary data-fk="msg:${fk}">${esc(first)}</summary><div class="ev-full">${esc(e.msg)}</div></details>` : esc(first)}</td>
      ${ignore ? `<td class="actions-cell"><button class="btn gray sm nowrap" type="button" data-ev-ign="${i}" data-fk="ign:${fk}" title="Diese und gleichartige Meldungen künftig nicht mehr zählen">${icon("eye-off")} Ignorieren</button></td>` : ""}
    </tr>`;
    }).join("")}</tbody></table></div>`;
}

// eventRuleDialog edits a rule (r = null: new). save(body) stores it and may throw field errors.
// os fixes the system (a device's own rules); without it a new rule asks for it.
function eventRuleDialog(r, save, { scope = "", os = "" } = {}) {
  const isNew = !r;
  const fixed = os || (r ? ruleOS(r) : "");
  r = r || { enabled: true, os: os === "linux" ? "linux" : "", logs: os === "linux" ? ["journal"] : ["System"], sources: [], ids: [], levels: os === "linux" ? [0, 1, 2, 3] : [2], count: 1, hours: 24, severity: "warn" };
  // a new rule whose system is still open gets the defaults of each system: Fehler (Windows), 0–3 (Linux)
  const choose = isNew && !fixed;
  const chips = (list, attr, levels) => `<div class="wd-chips">${list.map(([v, l]) => `<label class="wd-chip"><input type="checkbox" ${attr} value="${v}" ${levels.includes(v) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`;
  const lxLog = (r.logs || []).includes("kernel") && !(r.logs || []).includes("journal") ? "kernel" : "journal";
  return formDialog({
    title: isNew ? "Neue Regel" : `Regel „${r.name}“`, ic: "eventlog",
    text: (scope ? esc(scope) + " " : "") + "Gezählt werden die Meldungen im Zeitraum, die zu <b>allen</b> ausgefüllten Filtern passen. Ausnahmen werden vorher abgezogen.",
    fields: [
      { name: "name", label: "Name", value: r.name, required: true, wide: true, placeholder: "z. B. SQL-Server-Fehler" },
      fixed ? { type: "html", name: "os_fixed", wide: true, html: `<span class="fl">System</span><div>${pill(OS_NAMES[fixed])}</div>` }
        : { name: "os", label: "System", type: "select", value: ruleOS(r), options: [["windows", "Windows – Ereignisanzeige"], ["linux", "Linux – systemd-Journal"]], wide: true },
      { name: "logs", label: "Protokolle", value: ruleOS(r) === "windows" ? (r.logs || []).join(", ") : "System", mono: true, wide: true, hintHTML: true,
        hint: "Mehrere mit Komma. <code>System</code>, <code>Application</code> (Anwendung), <code>Security</code> (Sicherheit) oder der Name eines Anwendungsprotokolls wie <code>Microsoft-Windows-Backup</code>." },
      { name: "lxlog", label: "Meldungen", type: "select", value: lxLog, options: [["journal", "Ganzes Journal"], ["kernel", "Nur Kernel-Meldungen (dmesg)"]], wide: true },
      { name: "sources", label: "Quellen", value: (r.sources || []).join(", "), mono: true, wide: true, hintHTML: true, hint: "Leer = jede Quelle." }, // the hint is set per system in show()
      { name: "ids", label: "Ereignis-IDs", value: (r.ids || []).join(", "), mono: true, placeholder: "z. B. 7, 11, 51", hint: "Leer = jede ID (höchstens 20)." },
      { name: "text", label: "Meldung enthält", value: r.text, placeholder: "optional", hintHTML: true, hint: "Mehrere Möglichkeiten mit <code>|</code> trennen, z. B. <code>Failed password|Invalid user</code>." },
      { type: "html", name: "levels", wide: true, html: `<span class="fl">Stufen</span><div data-lv-win>${chips(EV_LEVELS, "data-lvl-win", choose ? [2] : r.levels || [])}</div><div data-lv-lx>${chips(LX_LEVELS, "data-lvl-lx", choose ? [0, 1, 2, 3] : r.levels || [])}</div>
        <span class="hint" data-lv-hint></span><span class="err" hidden></span>` },
      { name: "count", label: "Alarm ab Anzahl", type: "number", min: 1, max: 500, value: r.count || 1 },
      { name: "hours", label: "Im Zeitraum (Std.)", type: "number", min: 1, max: 720, value: r.hours || 24, hint: "Meldungen fallen danach wieder heraus." },
      { name: "severity", label: "Zustand bei Alarm", type: "select", value: r.severity || "warn", options: [["warn", "Warnung"], ["crit", "Kritisch"]] },
      { name: "enabled", label: "Aktiv", type: "checkbox", value: r.enabled !== false, wide: true },
    ],
    extra: r.hint ? `<div class="hint mt"><b>Was tun bei Alarm:</b> ${esc(r.hint)}</div>` : "",
    onMount: (dl) => {
      const f = qs("form", dl);
      const curOS = () => fixed || formValues(f).os;
      const show = () => {
        const lx = curOS() === "linux";
        qs('[data-field="logs"]', dl).hidden = lx;
        qs('[data-field="ids"]', dl).hidden = lx;
        qs('[data-field="lxlog"]', dl).hidden = !lx;
        qs("[data-lv-win]", dl).hidden = lx;
        qs("[data-lv-lx]", dl).hidden = !lx;
        qs("[data-lv-hint]", dl).textContent = lx ? "Keine gewählt = jede Priorität. Kernel-Meldungen haben oft keine verlässliche Priorität – dafür besser „Meldung enthält“." : "Keine gewählt = jede Stufe. Ereignisse der Sicherheitsüberwachung (z. B. 4625) haben die Stufe „Überwachung“.";
        qs('[data-field="sources"] .hint', dl).innerHTML = lx ? "Kennung (<code>sshd</code>, <code>smartd</code>, <code>kernel</code>) oder systemd-Unit (<code>nginx.service</code>); <code>*</code> als Platzhalter. Leer = jede Quelle."
          : "Wie in der Ereignisanzeige unter „Quelle“, z. B. <code>disk</code>, <code>Service Control Manager</code>; <code>*</code> als Platzhalter. Leer = jede Quelle.";
      };
      const sel = qs('[name="os"]', dl);
      if (sel) sel.addEventListener("input", show);
      show();
    },
    submit: async (v, dl) => {
      const lx = (fixed || v.os) === "linux";
      const body = { ...r, os: lx ? "linux" : "", name: v.name.trim(), enabled: v.enabled, sources: evList(v.sources), text: v.text.trim(),
        logs: lx ? [v.lxlog] : evList(v.logs), ids: lx ? [] : evIDs(v.ids),
        levels: qsa(lx ? "[data-lvl-lx]:checked" : "[data-lvl-win]:checked", dl).map((x) => Number(x.value)), count: v.count || 1, hours: v.hours || 24, severity: v.severity };
      await save(body);
    },
  });
}

// eventIgnoreDialog adds an exception, prefilled from an event. devices: [{id, name}] to pick
// from (empty: only "all"); deviceId preselects one. events: shown events for the preview.
function eventIgnoreDialog(pre, { deviceId = "", devices = [], events = [], done }) {
  const scopes = [["", "Alle Geräte"], ...devices.map((d) => [d.id, `Nur ${d.name}`])];
  const lx = evLinux(pre);
  return formDialog({
    title: "Meldungen ignorieren", ic: "eye-off",
    text: "Passende Meldungen zählen künftig für keine Regel mehr. Alle ausgefüllten Felder müssen passen – je genauer, desto weniger wird versehentlich ausgeblendet. Wirksam ab der nächsten Meldung des Agents (spätestens nach einer Minute).",
    fields: [
      { name: "device_id", label: "Gilt für", type: "select", value: deviceId, options: scopes, wide: true },
      { name: "source", label: "Quelle", value: pre.src || "", mono: true, hintHTML: true, hint: lx ? "Kennung oder systemd-Unit; <code>*</code> als Platzhalter." : "<code>*</code> als Platzhalter." },
      { name: "ids", label: "Ereignis-IDs", value: !lx && pre.id != null ? String(pre.id) : "", mono: true, placeholder: lx ? "nur Windows" : "z. B. 10016" },
      { name: "text", label: "Meldung enthält", value: pre.text || "", wide: true, placeholder: "optional, z. B. der Dienstname", hintHTML: true, hint: "Nur Meldungen, die diesen Text enthalten; mehrere Möglichkeiten mit <code>|</code> trennen." },
      { name: "note", label: "Notiz", value: "", wide: true, placeholder: "z. B. bekannt, harmlos" },
      { type: "html", name: "preview", wide: true, html: '<div class="callout ev-preview" data-ev-prev></div>' },
    ],
    button: "Ignorieren",
    onMount: (dl) => {
      const f = qs("form", dl);
      const upd = () => {
        const v = formValues(f), ig = { source: v.source.trim(), ids: evIDs(v.ids), text: v.text.trim() };
        const n = events.filter((e) => (!v.device_id || e.device_id === v.device_id) && evIgnored(ig, e)).length;
        qs("[data-ev-prev]", dl).innerHTML = `<div class="ct"><div class="cb">${evIgnoreText(ig) ? `Trifft <b>${n}</b> der ${events.length} angezeigten Meldungen.` : "Quelle, ID oder Text angeben."}</div></div>`;
      };
      qsa("input, select", f).forEach((x) => x.addEventListener("input", upd));
      upd();
    },
    submit: async (v) => {
      await POST("/api/eventlog/ignore", { device_id: v.device_id, source: v.source.trim(), ids: evIDs(v.ids), text: v.text.trim(), note: v.note.trim() });
      toast("Gespeichert – gilt ab der nächsten Meldung des Agents.");
      await done();
    },
  });
}

PAGES["/eventlog"] = async (el, token) => {
  let data = await GET("/api/eventlog");
  if (token !== pageToken) return;
  let find = "";
  const OSF_KEY = "pk95mon-ev-os";
  let osf = ["windows", "linux"].includes(lsGet(OSF_KEY)) ? lsGet(OSF_KEY) : "all";
  const reload = async () => { data = await GET("/api/eventlog"); if (token === pageToken) draw(); };
  // refresh while shown (an exception counts with the agents' next report), not while typing
  every(30000, token, () => (document.activeElement && document.activeElement.matches("[data-ev-find]") ? null : reload()));
  const stat = (label, v, sub, cls) => `<div class="panel rp-stat ${cls}"><div class="rp-stat-l">${esc(label)}</div><div class="rp-stat-v">${v}</div><div class="t-sub">${sub}</div></div>`;
  const draw = () => {
    const rows = data.rows || [], rules = data.rules || [], ign = data.ignore || [], events = data.events || [];
    const bad = rows.filter((r) => (r.state === "warn" || r.state === "crit") && !r.mode);
    const open = bad.filter((r) => !r.acked).length;
    const devices = [...new Map(rows.map((r) => [r.device_id, { id: r.device_id, name: r.device }])).values()].sort(byName);
    const words = find.trim().toLowerCase();
    const shown = words ? events.filter((e) => [e.device, e.rule, e.src, String(e.id), e.msg].join(" ").toLowerCase().includes(words)) : events;
    const ruleTag = (r) => r.builtin ? (r.changed ? pill("Standard, geändert", "blue") : pill("Standard")) : pill("Eigene", "green");
    const listed = osf === "all" ? rules : rules.filter((r) => ruleOS(r) === osf);
    const html = pageHead("Systemprotokolle", "Der Agent liest alle 5 Minuten die Ereignisanzeige (Windows) bzw. das systemd-Journal (Linux) und meldet nur, was eine Regel trifft. Harmlose Meldungen blendest du mit „Ignorieren“ aus. Die Seite aktualisiert sich alle 30 Sekunden.") +
      `<div class="rp-stats">
        ${stat("Auffällig", open, `${bad.length - open ? `${bad.length - open} quittiert · ` : ""}Regeln mit Alarm`, open ? "rp-warn" : "rp-ok")}
        ${stat("Gemeldete Ereignisse", events.length, "in den Zeiträumen der Regeln", "")}
        ${stat("Aktive Regeln", rules.filter((r) => r.enabled).length, `von ${rules.length} · ${int(data.windows)} Windows, ${int(data.linux)} Linux`, "")}
        ${stat("Ausnahmen", ign.length, "ignorierte Meldungen", "")}
      </div>` +
      (data.agents ? "" : callout("", "Noch kein Agent", "Sobald ein Windows- oder Linux-Server mit dem Agent verbunden ist, erscheinen hier seine Meldungen.", `<a class="btn gray sm" href="/agents" data-go>Agent installieren</a>`)) +
      (bad.length ? `<div class="panel flush"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Auffällig</div></div><div class="table-wrap"><table class="resp ev-bad"><thead><tr><th>Zustand</th><th>Regel</th><th>Gerät</th><th>Meldung</th></tr></thead><tbody>
          ${bad.map((r) => `<tr class="dt-row" data-href="${checkPath(r.device_id, r.check_key)}"><td data-l="Zustand">${r.acked ? pill("Quittiert", "green", true) : statePill(r.state)}</td>
            <td data-l="Regel"><a class="t-main" href="${checkPath(r.device_id, r.check_key)}" data-go>${esc(r.name)}</a></td>
            <td data-l="Gerät">${esc(r.device)}${r.group ? `<div class="t-sub">${esc(r.group)}</div>` : ""}</td>
            <td data-l="Meldung" class="small ev-msg">${esc(r.message)}</td></tr>`).join("")}
        </tbody></table></div></div>` : "") +
      `<div class="panel flush"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Gemeldete Ereignisse</div><div class="actions"><input type="search" data-ev-find placeholder="Suchen …" aria-label="Ereignisse durchsuchen" value="${esc(find)}"></div></div>
        ${shown.length ? eventTable(shown, { ignore: true }) : `<div style="padding:0 16px 16px">${empty(events.length ? "Nichts gefunden" : "Keine Ereignisse", events.length ? "" : "Keine Regel hat zurzeit Ereignisse gefunden – oder alle gefundenen sind ignoriert.", "", "eventlog")}</div>`}
        <p class="muted small" style="margin:8px 16px 16px">Gezeigt werden die letzten Ereignisse je Regel (höchstens 10), die nicht ignoriert sind.</p></div>
      <div class="panel flush"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Regeln</div><div class="actions"><button class="btn sm" type="button" data-rule-new>${icon("plus")} Eigene Regel</button></div></div>
        <p class="panel-intro" style="padding:0 16px">Gelten für alle Server des jeweiligen Systems. Am einzelnen Gerät (Einstellungen → Systemprotokoll) lassen sich Regeln abschalten und eigene ergänzen. „Alle Fehler“ ist absichtlich aus – kein Protokoll ist je fehlerfrei.</p>
        <div class="rp-bar" style="padding:0 16px"><div class="seg" role="group" aria-label="System"><button type="button" data-osf="all" aria-pressed="${osf === "all"}">Alle</button><button type="button" data-osf="windows" aria-pressed="${osf === "windows"}">Windows</button><button type="button" data-osf="linux" aria-pressed="${osf === "linux"}">Linux</button></div></div>
        <div class="table-wrap"><table class="resp ev-rules"><thead><tr><th>Aktiv</th><th>Regel</th><th>Filter</th><th>Alarm</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
        ${listed.map((r) => `<tr class="${r.enabled ? "" : "ev-off"}">
          <td data-l="Aktiv"><label class="check"><input type="checkbox" ${can("admin") ? "" : "disabled"} data-rule-on="${esc(r.id)}" ${r.enabled ? "checked" : ""} aria-label="${esc(r.name)} aktiv"><span></span></label></td>
          <td data-l="Regel"><b>${esc(r.name)}</b> ${pill(OS_NAMES[ruleOS(r)])} ${ruleTag(r)}${r.off ? `<div class="t-sub">auf ${int(r.off)} ${r.off === 1 ? "Gerät" : "Geräten"} abgeschaltet</div>` : ""}</td>
          <td data-l="Filter" class="small">${esc(r.filter)}</td>
          <td data-l="Alarm" class="small">${esc(r.trigger)}</td>
          <td class="actions-cell"><div class="flex nowrap"><button class="ib" type="button" data-rule-edit="${esc(r.id)}" title="Bearbeiten" aria-label="${esc(r.name)} bearbeiten">${icon("pencil")}</button>
            ${r.builtin ? (r.changed ? `<button class="ib" type="button" data-rule-del="${esc(r.id)}" title="Auf Standard zurücksetzen" aria-label="${esc(r.name)} zurücksetzen">${icon("restore")}</button>` : "")
              : `<button class="ib" type="button" data-rule-del="${esc(r.id)}" title="Löschen" aria-label="${esc(r.name)} löschen">${icon("trash")}</button>`}</div></td></tr>`).join("")}
        </tbody></table></div></div>
      <div class="panel flush"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Ausnahmen</div><div class="actions"><button class="btn sm gray" type="button" data-ign-new>${icon("plus")} Ausnahme</button></div></div>
        ${ign.length ? `<div class="table-wrap"><table class="resp ev-ign"><thead><tr><th>Gilt für</th><th>Ignoriert</th><th>Notiz</th><th>Angelegt</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
          ${ign.map((g, i) => `<tr><td data-l="Gilt für">${g.device_id ? `<a href="/devices/${enc(g.device_id)}" data-go>${esc(g.device)}</a>` : "<b>Alle Geräte</b>"}</td>
            <td data-l="Ignoriert" class="small">${esc(evIgnoreText(g))}</td>
            <td data-l="Notiz" class="small">${esc(g.note || "—")}</td>
            <td data-l="Angelegt" class="nowrap small">${g.created ? esc(fmtTime(g.created, true)) : "—"}</td>
            <td class="actions-cell"><button class="ib" type="button" data-ign-del="${i}" data-fk="ign-del:${esc(g.id)}" title="Löschen" aria-label="Ausnahme löschen">${icon("trash")}</button></td></tr>`).join("")}
          </tbody></table></div>` : `<div style="padding:0 16px 16px">${empty("Keine Ausnahmen", "Mit „Ignorieren“ an einem Ereignis blendest du harmlose Meldungen aus – z. B. die DCOM-Meldung 10016, die fast jeder Server schreibt.", "", "eye-off")}</div>`}</div>`;
    keepView(el, () => { el.innerHTML = html; });
    bindRowLinks(el);
    qsa("[data-osf]", el).forEach((b) => b.onclick = () => { osf = b.dataset.osf; lsSet(OSF_KEY, osf); draw(); });
    const fi = qs("[data-ev-find]", el);
    fi.oninput = () => { find = fi.value; const pos = fi.selectionStart; draw(); const n = qs("[data-ev-find]", el); n.focus(); n.setSelectionRange(pos, pos); };
    qsa("[data-ev-ign]", el).forEach((b) => b.onclick = () => {
      const e = shown[+b.dataset.evIgn];
      eventIgnoreDialog(e, { deviceId: e.device_id, devices, events, done: reload });
    });
    qs("[data-ign-new]", el).onclick = () => eventIgnoreDialog({}, { devices, events, done: reload });
    qsa("[data-ign-del]", el).forEach((b) => b.onclick = async () => {
      const g = ign[+b.dataset.ignDel];
      if (!await confirmDialog({ title: "Ausnahme löschen?", text: `${esc(evIgnoreText(g))} – passende Ereignisse zählen wieder.` })) return;
      await run(b, async () => { await DEL(`/api/eventlog/ignore/${enc(g.id)}${g.device_id ? `?device_id=${enc(g.device_id)}` : ""}`); await reload(); }, "Ausnahme gelöscht.");
    });
    const saveRule = async (body) => { body.id ? await PUT(`/api/eventlog/rules/${enc(body.id)}`, body) : await POST("/api/eventlog/rules", body); toast("Regel gespeichert – gilt ab der nächsten Meldung der Agents."); await reload(); };
    qs("[data-rule-new]", el).onclick = () => eventRuleDialog(null, saveRule);
    qsa("[data-rule-edit]", el).forEach((b) => b.onclick = () => eventRuleDialog(rules.find((r) => r.id === b.dataset.ruleEdit), saveRule));
    qsa("[data-rule-on]", el).forEach((cb) => cb.onchange = () => {
      const r = rules.find((x) => x.id === cb.dataset.ruleOn), on = cb.checked;
      run(null, async () => {
        try { await PUT(`/api/eventlog/rules/${enc(r.id)}`, { ...r, enabled: on }); }
        catch (e) { cb.checked = !on; throw e; }
        await reload();
      }, on ? `„${r.name}“ eingeschaltet.` : `„${r.name}“ ausgeschaltet.`);
    });
    qsa("[data-rule-del]", el).forEach((b) => b.onclick = async () => {
      const r = rules.find((x) => x.id === b.dataset.ruleDel);
      const ok = r.builtin ? await confirmDialog({ title: `„${r.name}“ zurücksetzen?`, text: "Die Regel bekommt wieder ihre Standardeinstellungen.", button: "Zurücksetzen", tone: "", ic: "restore" })
        : await confirmDialog({ title: `„${r.name}“ löschen?`, text: "Der Check verschwindet auf allen Geräten mit der nächsten Meldung." });
      if (!ok) return;
      await run(b, async () => { await DEL(`/api/eventlog/rules/${enc(r.id)}`); await reload(); }, r.builtin ? "Zurückgesetzt." : "Regel gelöscht.");
    });
  };
  draw();
};

// ---------- dashboards of the user's own (/dashboards/<id>) ----------
// A dashboard is a grid of tiles, each showing one metric, a text or the time (Board and Tile in
// internal/core/boards.go). Tiles lie where the user puts them; they never overlap.
// Saving is immediate: every change in edit mode sends the whole dashboard; rev keeps two people
// from overwriting each other.
const TILE_KINDS = [["bar", "Balken"], ["column", "Säulen"], ["pie", "Torte"], ["donut", "Ring"], ["gauge", "Tacho"], ["scale", "Ampelbalken"], ["line", "Verlauf"], ["number", "Zahl"], ["problems", "Probleme"], ["status", "Zustand"], ["outlook", "Hinweise"], ["events", "Ereignisse"], ["map", "Netzwerkkarte"], ["text", "Text"], ["clock", "Uhr"]];
const TILE_KIND_ART = { // small pictures for the choice of the kind, 32 × 24
  bar: '<path d="M4 5h22M4 12h15M4 19h9" stroke-width="4"/>',
  column: '<path d="M7 21V11M16 21V4M25 21v-6" stroke-width="5"/>',
  pie: '<circle cx="16" cy="12" r="9.5" stroke-width="1.5"/><path d="M16 12V2.5A9.5 9.5 0 0125.5 12z" fill="currentColor" stroke-width="1.5"/>',
  donut: '<circle cx="16" cy="12" r="8" stroke-width="4" opacity="0.35"/><path d="M16 4a8 8 0 010 16" stroke-width="4"/>',
  gauge: '<path d="M6.5 19a11 11 0 1119 0" stroke-width="3"/><path d="M16 14.5l5-6" stroke-width="2"/><circle cx="16" cy="14.5" r="1.8" fill="currentColor" stroke="none"/>',
  scale: '<path d="M3 13h13" stroke-width="5"/><path d="M16.8 13h6" stroke-width="5" opacity="0.6"/><path d="M23.6 13h5.4" stroke-width="5" opacity="0.3"/><path d="M12 6v14" stroke="var(--ink)" stroke-width="2.4"/>',
  line: '<path d="M3 18l7-7 6 4 12-11" stroke-width="2.5"/>',
  number: '<text x="16" y="18" text-anchor="middle" font-size="17" font-weight="700" fill="currentColor" stroke="none">42</text>',
  problems: '<path d="M11 5h16M11 12h16M11 19h10" stroke-width="2"/><path d="M5 5h.01M5 12h.01M5 19h.01" stroke-width="4"/>',
  status: '<rect x="3" y="6" width="11" height="12" rx="1.5" stroke-width="1.5"/><path d="M6 12l2 2 3-4" stroke-width="1.8"/><rect x="18" y="6" width="11" height="12" rx="1.5" stroke-width="1.5"/><path d="M21.5 10l4 4M25.5 10l-4 4" stroke-width="1.8"/>',
  outlook: '<rect x="5" y="5" width="22" height="16" rx="1.5" stroke-width="1.5"/><path d="M5 10h22M11 2.5v5M21 2.5v5M16 13v3" stroke-width="1.8"/><path d="M16 18.6h.01" stroke-width="2.2"/>',
  events: '<circle cx="10" cy="12" r="7" stroke-width="1.8"/><path d="M10 8v4l2.5 1.5M21 6h7M22 12h6M21 18h7" stroke-width="1.8"/>',
  map: '<rect x="12" y="2.5" width="8" height="5" rx="1" stroke-width="1.8"/><path d="M16 7.5V12M6 16v-4h20v4M16 12v4" stroke-width="1.8"/><rect x="2.5" y="16" width="7" height="5" rx="1" stroke-width="1.8"/><rect x="12.5" y="16" width="7" height="5" rx="1" stroke-width="1.8"/><rect x="22.5" y="16" width="7" height="5" rx="1" stroke-width="1.8"/>',
  text: '<path d="M5 5h22M5 10h22M5 15h22M5 20h12" stroke-width="2"/>',
  clock: '<circle cx="16" cy="12" r="9.5" stroke-width="2"/><path d="M16 6.5V12l4 2.5" stroke-width="2"/>',
};
const GRID = 24, GRID_ROW = 24; // columns, and height of a row in px (as in style.css)
const GRID_MIN = 720; // px: below, the tiles stand one below the other
const TILE_SIZE = { number: [6, 10], line: [24, 16], text: [12, 6], clock: [6, 6], problems: [24, 18], status: [24, 5], outlook: [24, 5], events: [24, 14], map: [24, 30] }; // of a new tile, else 12 × 16
const tileSize = (kind) => TILE_SIZE[kind] || [12, 16];
// INFO_TILES show parts of the overview instead of a metric (internal/core/infotile.go): title, what is said about them.
const INFO_TILES = {
  problems: ["Offene Probleme", "Was gerade nicht in Ordnung ist: nicht erreichbare Geräte, Fehler und Warnungen, wie auf der Übersicht."],
  status: ["Zustand", "Wie viele Geräte und Dienste in Ordnung sind und wie viele nicht. Quittierte Probleme zählen nicht mit."],
  outlook: ["Hinweise", "Ob die Sicherungen gelaufen sind und was als Nächstes voll wird, abläuft oder Updates braucht."],
  events: ["Letzte 12 Stunden", "Was bei deinen Geräten zuletzt passiert ist. Anmeldungen und geänderte Einstellungen stehen nicht darin."],
  map: ["Netzwerkkarte", "Was hinter was hängt, vom Internet bis zum letzten Gerät. Die Karte wächst mit der Kachel und passt immer ganz hinein. Reihenfolge und Verbindungen änderst du auf der Seite Netzwerkkarte."],
};
const isInfo = (t) => !!INFO_TILES[t.kind], isList = (t) => t.kind === "problems" || t.kind === "events";
const isChart = (t) => !isInfo(t) && t.kind !== "text" && t.kind !== "clock";
const isMap = (t) => t.kind === "map";
const hasScale = (t) => t.kind === "gauge" || t.kind === "scale"; // with ends and limits of its own
const hasHead = (t) => isChart(t) || isList(t) || isMap(t) || !!t.title;
const tileMin = (t) => (isChart(t) ? [4, 7] : isMap(t) ? [6, 8] : isList(t) ? [6, 6] : isInfo(t) ? [4, 4] : [3, 3]);
const TEXT_SIZES = [["s", "Klein"], ["m", "Normal"], ["l", "Groß"], ["xl", "Sehr groß"]];
const TEXT_ALIGNS = [["left", "Links"], ["center", "Mittig"], ["right", "Rechts"]];
// what can be switched on and off in a tile: name, label, whether a new tile has it
const TILE_SHOW = {
  clock: [["seconds", "Sekunden", 1], ["date", "Wochentag und Datum", 1], ["live", "Anzeigen, ob das Dashboard live ist", 1]],
  problems: [["offline", "Nicht erreichbare Geräte", 1], ["crit", "Kritisch", 1], ["warn", "Warnungen und offene Updates (Info)", 1], ["acked", "Auch quittierte, am Ende der Liste"]],
  status: [["online", "Geräte online", 1], ["offline", "Geräte offline", 1], ["ok", "Dienste OK", 1], ["warn", "Warnungen", 1], ["crit", "Kritisch", 1]],
  outlook: [["backups", "Sicherungen", 1], ["storage", "Speicher, der voll wird", 1], ["expiry", "Ablaufdaten (Zertifikate, Domains, Lizenzen)", 1], ["updates", "Updates", 1]],
  events: [["info", "Auch Hinweise und „Wieder OK“, nicht nur Warnungen und Fehler", 1]],
};
const newShow = (kind) => (TILE_SHOW[kind] || []).filter((x) => x[2]).map((x) => x[0]);
const TILE_COLORS = [["state", "Nach Zustand (grün, gelb, rot)"], ["multi", "Verschiedene Farben"], ["c0", "Blau"], ["c1", "Orange"], ["c2", "Türkis"], ["c3", "Gelb"], ["c4", "Pink"], ["c5", "Grün"]];
const TILE_RANGES = [["5m", "5 Min."], ["15m", "15 Min."], ["30m", "30 Min."], ...RANGES];
const TILE_STATS = [["last", "Aktuell (letzte Messung)"], ["avg", "Durchschnitt"], ["max", "Höchster Wert"], ["min", "Niedrigster Wert"]];
const TILE_GROUPS = [["series", "Jeder Wert einzeln (z. B. jede Platte)"], ["device", "Ein Wert je Gerät"], ["all", "Alles in einem Wert"]];
const TILE_AGGS = [["max", "Höchster"], ["min", "Niedrigster"], ["avg", "Durchschnitt"], ["sum", "Summe"]];
const N_TILE_COLORS = 8; // .q0 … .q7 in style.css; further slices of a pie are gray ("Weitere"), elsewhere the name stands at the entry
const isPie = (t) => t.kind === "pie" || t.kind === "donut";
// isShare: a pie of anything but percentages shows the parts of the sum
const isShare = (t, unit) => isPie(t) && unit !== "%";
const tileTitle = (t) => t.title || (isInfo(t) ? INFO_TILES[t.kind][0] : t.kind === "text" ? "Text" : t.kind === "clock" ? "Uhr" : metricLabel(t.metric));

// Layouts are lists of {id, x, y, w, h} in grid units.
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const byPlace = (a, b) => a.y - b.y || a.x - b.x;
const place = ({ id, x, y, w, h }) => ({ id, x, y, w, h });
// settle keeps the tile id where it is and moves others down that it (or one moved before) covers.
function settle(list, id) {
  const out = list.filter((t) => t.id === id).map(place);
  for (const t of list.filter((t) => t.id !== id).map(place).sort(byPlace)) {
    for (let o; (o = out.find((x) => overlap(x, t)));) t.y = o.y + o.h;
    out.push(t);
  }
  return out;
}
// freeSpot finds the first place for w × h, from row y on.
function freeSpot(list, w, h, y = 0) {
  for (;; y++) for (let x = 0; x + w <= GRID; x++) if (!list.some((t) => overlap(t, { x, y, w, h }))) return { x, y, w, h };
}
// closeGaps moves every tile up as far as it goes.
function closeGaps(list) {
  const out = [];
  for (const t of list.map(place).sort(byPlace)) {
    while (t.y > 0 && !out.some((o) => overlap(o, { ...t, y: t.y - 1 }))) t.y--;
    out.push(t);
  }
  return out;
}

// tileLabels names the entries: the device is left out when all are of the same one (it is in the subtitle).
const oneDevice = (items) => (items.length && items.every((x) => x.instance && x.device_id === items[0].device_id) ? items[0].device : "");
const tileLabel = (x, one) => (x.key === "all" ? "Alle zusammen" : !x.instance ? x.device : one ? x.name || x.instance : `${x.device} · ${x.name || x.instance}`);
const tileHref = (x) => (!x.device_id ? "" : `/devices/${enc(x.device_id)}` + (x.check_key ? `/checks/${enc(x.check_key)}` : ""));

// tileClasses gives every entry its colour class. Different colours follow the name of the entry, not
// its rank, so a colour stays with its entry when the values change.
function tileClasses(t, d, items) {
  const share = isShare(t, d.unit), multi = t.color === "multi" || ((t.kind === "line" || share) && items.length > 1);
  if (multi) {
    const keys = items.map((x) => x.key).sort();
    return items.map((x) => { const i = keys.indexOf(x.key); return share && i >= N_TILE_COLORS ? "qx" : "q" + (i % N_TILE_COLORS); });
  }
  if (t.color === "state") return items.map((x) => (t.kind === "line" ? "q0" : { ok: "qok", warn: "qwarn", crit: "qcrit" }[x.state] || "q0"));
  return items.map(() => "q" + String(t.color || "c0").slice(1));
}

function tileSub(t, d) {
  if (t.kind === "problems" && d) {
    const open = (d.problems || []).filter((p) => !p.acked), n = (f) => open.filter(f).length, off = n((p) => p.key === "reach"), crit = n((p) => p.key !== "reach" && p.state === "crit"), info = n((p) => p.state === "info"), warn = open.length - off - crit - info;
    if (d.total > (d.problems || []).length) return `${d.problems.length} von ${d.total}`;
    return [off && `${off} offline`, crit && `${crit} kritisch`, warn && plural(warn, "Warnung", "Warnungen"), info && `${info} Info`].filter(Boolean).join(" · ");
  }
  if (isMap(t) && d && d.total) return `${plural(d.total, "Gerät", "Geräte")} noch ohne Platz`;
  if (!isChart(t)) return "";
  const parts = [];
  if (t.title && t.title !== metricLabel(t.metric)) parts.push(metricLabel(t.metric));
  if (d) { const one = oneDevice(d.items.filter((x) => !x.off)); if (one) parts.push(one); }
  const range = (TILE_RANGES.find(([k]) => k === t.range) || [])[1] || t.range;
  if (t.kind === "line") parts.push(range);
  else if (t.stat !== "last") parts.push(`${(TILE_STATS.find(([k]) => k === t.stat) || [])[1]}, ${range}`);
  return parts.join(" · ");
}

// ringPath is a slice from angle fraction a to b (0–1, clockwise from the top) of a pie (ri = 0) or ring.
function ringPath(a, b, r, ri) {
  if (b - a > 0.9999) b = a + 0.9999;
  const p = (f, q) => `${(50 + q * Math.sin(2 * Math.PI * f)).toFixed(2)} ${(50 - q * Math.cos(2 * Math.PI * f)).toFixed(2)}`;
  const big = b - a > 0.5 ? 1 : 0;
  return ri ? `M${p(a, r)}A${r} ${r} 0 ${big} 1 ${p(b, r)}L${p(b, ri)}A${ri} ${ri} 0 ${big} 0 ${p(a, ri)}Z` : `M50 50L${p(a, r)}A${r} ${r} 0 ${big} 1 ${p(b, r)}Z`;
}

const stateMark = (st) => (st === "warn" || st === "crit" ? `<span class="tone-${st} tv-mark" title="${STATES[st][0]}">${icon("warn")}<span class="sr-only">${STATES[st][0]}</span></span>` : "");

// drawTile draws the data d of tile t into box (which must be in the page: the charts follow its size).
function drawTile(box, t, d) {
  const free = !!box.closest(".board.free"); // there the tile has a fixed height, else the content may be higher
  const tall = Math.max(isChart(t) || isList(t) || isMap(t) ? 110 : 40, t.h * GRID_ROW - (hasHead(t) ? 108 : 58));
  box.style.height = free ? "" : t.kind === "text" ? "auto" : tall + "px";
  const H = free ? box.clientHeight : tall;
  box.onpointermove = box.onpointerleave = null;
  delete box.dataset.pages;
  if (isInfo(t)) { drawInfo(box, t, d, H, free); return; }
  if (t.kind === "text") { drawText(box, t); return; }
  if (t.kind === "clock") { drawClock(box, t, H); return; }
  const items = d ? d.items.filter((x) => !x.off) : [];
  if (!d) { box.innerHTML = `<div class="tile-empty"><span class="spinner"></span></div>`; return; }
  if (!items.length) { box.innerHTML = `<div class="tile-empty">${icon("chart")}<span>Keine Werte für diese Auswahl</span></div>`; return; }
  const one = oneDevice(items), cls = tileClasses(t, d, items), label = (x) => tileLabel(x, one), val = (v) => fmtVal(v, d.unit);
  const link = (x, c, html, extra = "") => { const h = tileHref(x); return h ? `<a class="${c}" href="${esc(h)}" data-go ${extra}>${html}</a>` : `<div class="${c}" ${extra}>${html}</div>`; };
  const W = box.clientWidth || 400;
  if (t.kind === "line") { tileLine(box, d, items, cls, label, H); return; }
  if (t.kind === "bar") {
    const hi0 = Math.max(0, ...items.map((x) => x.value)), lo = Math.min(0, ...items.map((x) => x.value));
    const hi = d.unit === "%" && hi0 <= 100 ? 100 : hi0 > lo ? hi0 : lo + 1;
    const at = (v) => ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * 100;
    const rh = Math.max(27, Math.min(46, Math.floor(H / items.length))); // few bars are thicker
    const narrow = W < 420; // the name above the bar, or it would be cut off
    if (narrow && !free) box.style.height = "auto";
    box.innerHTML = `<div class="tv-bars${narrow ? " narrow" : ""}" style="${narrow ? "" : `grid-auto-rows:${rh}px;`}--bh:${narrow ? 10 : Math.round(rh * 0.45)}px">${items.map((x, i) => link(x, "tv-bar", `<span class="tv-l">${esc(label(x))}</span><span class="tv-track"><span class="tv-fill ${cls[i]}" style="left:${Math.min(at(0), at(x.value)).toFixed(2)}%;width:${Math.abs(at(x.value) - at(0)).toFixed(2)}%"></span></span><span class="tv-v">${stateMark(x.state)}${esc(val(x.value))}</span>`, `data-tip="${i}"`)).join("")}</div>`;
  } else if (t.kind === "column") tileColumns(box, d, items, cls, label, W, H);
  else if (t.kind === "gauge") tileGauges(box, t, d, items, cls, label, link, W, H);
  else if (t.kind === "scale") tileScales(box, t, d, items, cls, label, link, W, H, free);
  else if (t.kind === "number") {
    box.innerHTML = `<div class="tv-nums${items.length === 1 ? " one" : ""}">${items.map((x, i) => link(x, "tv-num", `<b>${t.color === "state" ? "" : `<i class="sw ${cls[i]}"></i>`}${esc(val(x.value))}${stateMark(x.state)}</b><span>${esc(items.length === 1 && x.key === "all" ? (x.count > 1 ? `aus ${x.count} Werten` : "") : label(x))}</span>`, `data-tip="${i}"`)).join("")}</div>`;
  } else if (isShare(t, d.unit)) tileShare(box, t, d, items, cls, label, W, H);
  else {
    // one pie per entry, as large as they fit
    const n = items.length, gap = 10, text = 42;
    let size = 0;
    for (let cols = 1; cols <= n; cols++) {
      const w = (W - 8 - gap * (cols - 1)) / cols, h = (H - 4) / Math.ceil(n / cols) - text - gap;
      if (w >= 84 || cols === 1) size = Math.max(size, Math.min(w, h));
    }
    size = Math.round(Math.max(60, Math.min(size, 190)));
    const ri = t.kind === "donut" ? 33 : 0;
    box.innerHTML = `<div class="tv-pies">${items.map((x, i) => {
      const f = Math.max(0, Math.min(100, x.value)) / 100;
      return link(x, "tv-pie", `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><path class="tv-rest" d="${ringPath(0, 1, 48, ri)}"/>${f > 0 ? `<path class="tv-slice ${cls[i]}" d="${ringPath(0, f, 48, ri)}"/>` : ""}${ri ? `<text x="50" y="56" text-anchor="middle">${esc(val(x.value))}</text>` : ""}</svg><span class="tv-l">${esc(label(x))}</span><span class="tv-v">${stateMark(x.state)}${ri ? "" : esc(val(x.value))}</span>`, `data-tip="${i}" style="width:${Math.max(84, size)}px" aria-label="${esc(`${label(x)}: ${val(x.value)}`)}"`);
    }).join("")}</div>`;
  }
  bindTileTip(box, items, d, label);
}

const INFO_ZOOM = { s: 0.85, m: 1, l: 1.25, xl: 1.6 }; // size of the letters in lists

// drawInfo draws a tile that shows a part of the overview.
function drawInfo(box, t, d, H, free) {
  if (!d) { box.innerHTML = `<div class="tile-empty"><span class="spinner"></span></div>`; return; }
  const W = box.clientWidth || 400, z = INFO_ZOOM[t.size] || 1;
  if (isMap(t)) { drawMapTile(box, t, d.map, W, H, free); return; }
  if (!free && !isList(t)) box.style.height = "auto";
  if (t.kind === "status") {
    const s = d.status || {}, all = [["online", "ok", "check", "Online", "/devices"], ["offline", "crit", "power", "Offline", "/devices"], ["ok", "ok", "check", "OK", "/devices"], ["warn", "warn", "warn", "Warnung", "/alerts"], ["crit", "crit", "x", "Kritisch", "/alerts"]].filter(([k]) => isNum(s[k]));
    // as many beside each other as makes them largest
    let k = 0, cols = 1;
    for (let c = 1; c <= all.length; c++) {
      const r = Math.ceil(all.length / c), x = Math.min((W - 12 * (c - 1)) / c / 195, (H - 12 * (r - 1)) / r / 66);
      if (x > k) { k = x; cols = c; }
    }
    if (!free) { cols = Math.max(1, Math.min(all.length, Math.floor(W / 165))); k = Math.min(1, (W - 12 * (cols - 1)) / cols / 195); }
    box.innerHTML = `<div class="tv-status" style="grid-template-columns:repeat(${cols},minmax(0,1fr));font-size:${(10 * Math.max(0.7, Math.min(3, k))).toFixed(1)}px">${all.map(([key, tone, ic, word, href]) =>
      `<a class="sbadge ${tone} ${(key === "offline" ? s.offline_open : s[key]) ? "" : "zero"}" href="${href}" data-go><span class="sb-ic">${icon(ic)}</span><span class="sb-n">${s[key]}</span><span class="sb-w">${word}</span></a>`).join("")}</div>`;
    return;
  }
  if (t.kind === "outlook") {
    box.innerHTML = outlookRow(d.outlook || {}) || `<div class="tile-empty">${icon("chart")}<span>Keine Werte für diese Auswahl</span></div>`;
    const nav = qs(".outlook", box), n = nav ? nav.children.length : 0;
    if (n && free) {
      // as many beside each other as makes them largest; they grow with the tile
      let k = 0, cols = 1;
      for (let c = 1; c <= n; c++) {
        const r = Math.ceil(n / c), x = Math.min(W / (c * 240 + 12 * (c - 1)), H / (r * 78 + 12 * (r - 1)));
        if (x > k) { k = x; cols = c; }
      }
      nav.style.zoom = Math.max(0.8, Math.min(2.5, k)).toFixed(2);
      nav.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
    }
    return;
  }
  // open alerts can be acknowledged from here, but not on a TV, while editing or in the preview
  const ack = t.kind === "problems" && !screenOn && can("operator") && !!box.closest(".board:not(.edit)");
  const alertOf = new Map(ack ? ((state.ov && state.ov.alerts) || []).map((a) => [`${a.device_id}|${a.check_key}`, a]) : []);
  const ackBtn = (p) => { const a = alertOf.get(`${p.device_id}|${p.key}`), what = `${p.device} · ${p.key === "reach" ? "Erreichbarkeit" : p.name}`; return a && !a.acked_by ? `<button class="ib sm-ib" type="button" title="Quittieren" aria-label="${esc(what)} quittieren" data-ack="${esc(a.id)}" data-ack-label="${esc(what)}">${icon("check")}</button>` : ""; };
  const row = (tone, st, href, dev, name, msg, when, title, btn = "") => `<div class="tv-line ${tone}"><span class="tl-st">${st}</span><b class="tl-dev">${esc(dev)}</b><a class="tl-name" href="${esc(href)}" data-go title="${esc(msg)}">${esc(name)}</a><span class="tl-msg">${esc(msg)}</span><span class="tl-when" title="${esc(title)}">${esc(when)}</span>${ack ? `<span class="tl-act">${btn}</span>` : ""}</div>`;
  const rows = t.kind === "problems"
    ? (d.problems || []).map((p) => { const off = p.key === "reach"; return row(p.acked ? "done" : p.state, p.acked ? pill("Quittiert", "green") : off ? pill("Offline", "rose") : sevPill(p.state), problemHref(p), p.device, off ? "Gerät nicht erreichbar" : p.name, p.message || "", fmtSince(p.since), "Seit " + fmtTime(p.since, true), ackBtn(p)); })
    : (d.events || []).map((ev) => { const x = eventParts(ev); return row("", x.st, "/events", ev.source, x.title, ev.body || "", fmtAgo(ev.ts), fmtTime(ev.ts, true)); });
  if (!rows.length) {
    box.innerHTML = t.kind === "problems" ? `<div class="dash-ok">${icon("check")}<b>Alles in Ordnung</b><span>Es gibt keine offenen Probleme.</span></div>` : `<div class="tile-empty"><span>In den letzten 12 Stunden ist nichts passiert.</span></div>`;
    return;
  }
  const narrow = W / z < 860, mid = W / z >= 480, rh = (narrow ? 58 : 38) * z;
  let list = rows, foot = d.total > rows.length ? `${rows.length} von ${d.total}` : "";
  // nobody scrolls on a TV: the problems that do not fit come page by page, of the events the last ones are enough
  if (screenOn && rows.length * rh > H && t.kind === "events") { list = rows.slice(0, Math.max(1, Math.floor(H / rh))); foot = ""; }
  else if (screenOn && rows.length * rh > H) {
    const per = Math.max(1, Math.floor((H - 26 * z) / rh)), n = Math.ceil(rows.length / per), i = screenPage.no() % n;
    box.dataset.pages = n;
    list = rows.slice(i * per, (i + 1) * per);
    foot = `Seite ${i + 1} von ${n}${foot ? " · " + foot : ""}`;
  }
  box.innerHTML = `<div class="tv-list${narrow ? " narrow" : ""}${narrow && mid ? " mid" : ""}${ack ? " ack" : ""}" style="zoom:${z}">${list.join("")}</div>${foot ? `<div class="tv-foot" style="zoom:${z}">${foot}</div>` : ""}`;
}

const mapTileTree = (t, m) => netMapTree(m, { flow: t.flow || "down", guests: t.guests === "right" || t.guests === "below" ? t.guests : "", open: () => t.guests !== "closed" });
// drawMapTile draws the network map as large as it fits, in a narrow tile as a list. On a TV it
// is always the whole picture.
function drawMapTile(box, t, m, W, H, free) {
  if (!m || !m.nodes.length) { box.innerHTML = `<div class="tile-empty">${icon("link")}<span>Noch kein Gerät hat einen Platz auf der Karte.</span></div>`; return; }
  const root = mapTileTree(t, m);
  if (box.closest("dialog")) { H = Math.round(W * 0.65); box.style.height = H + "px"; } // the preview shows the picture, however small
  else if (W < 420 && !box.closest(".scr-view")) { if (!free) box.style.height = "auto"; box.innerHTML = netMapHTML(root, null, true); return; }
  const { L, scale } = netMapBest(root, W - 4, H - 4);
  box.innerHTML = `<div class="nm-tile"><div style="width:${Math.floor(L.w * scale)}px;height:${Math.floor(L.h * scale)}px"><div style="transform:scale(${scale.toFixed(4)});transform-origin:0 0">${netMapCanvas(L, true)}</div></div></div>`;
}

// drawText shows a text as it was typed; addresses become links.
function drawText(box, t) {
  const html = String(t.text || "").split(/(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)])/).map((s, i) => (i % 2 ? `<a href="${esc(s)}" target="_blank" rel="noopener noreferrer">${esc(s)}</a>` : esc(s))).join("");
  box.innerHTML = `<div class="tv-text s-${esc(t.size || "m")} a-${esc(t.align || "left")}"><div>${html}</div></div>`;
}

// boardLive: when the values on the page were last read, and whether the last attempt failed.
let boardLive = { at: 0, err: false };
const CLOCK_F = { t: new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }), s: new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" }), d: new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), k: new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }) };
function drawClock(box, t, H) {
  const on = (k) => (t.show || []).includes(k), W = box.clientWidth || 200;
  const size = Math.max(20, Math.min(150, (H - (on("date") ? 22 : 0) - (on("live") ? 24 : 0)) / 1.2, W / (on("seconds") ? 4.9 : 3.1)));
  box.innerHTML = `<div class="tv-clock${W < 220 ? " small" : ""}"><b style="font-size:${Math.round(size)}px"></b>${on("date") ? "<span data-c-date></span>" : ""}${on("live") ? `<span class="tc-live" data-c-live><i></i><span></span></span>` : ""}</div>`;
  tickClock(box, t);
}
function tickClock(box, t) {
  const now = new Date(), put = (n, s) => { if (n && n.textContent !== s) n.textContent = s; };
  put(qs(".tv-clock b", box), CLOCK_F[(t.show || []).includes("seconds") ? "s" : "t"].format(now));
  const small = !!qs(".tv-clock.small", box); // no room for the long texts
  put(qs("[data-c-date]", box), CLOCK_F[small ? "k" : "d"].format(now));
  const l = qs("[data-c-live]", box);
  if (!l) return;
  const ok = boardLive.at && !boardLive.err && now - boardLive.at < 150000; // read every 60 s
  l.classList.toggle("off", !ok);
  put(qs("span", l), boardLive.at ? `${ok ? "Live" : "Nicht live"} · ${small ? "" : "Stand "}${CLOCK_F[small ? "t" : "s"].format(boardLive.at)}` : boardLive.err ? "Nicht live" : "Lädt …");
}

// tileColumns draws vertical bars with an axis; the names stand slanted when there is no room.
function tileColumns(box, d, items, cls, label, W, H) {
  const hi0 = Math.max(0, ...items.map((x) => x.value)), lo0 = Math.min(0, ...items.map((x) => x.value));
  const PL = 62, PR = 8, PT = 18, n = items.length, bw = (W - PL - PR) / n;
  const flat = bw >= 70, chars = flat ? Math.floor(bw / 6.4) : 15, PB = flat ? 24 : Math.min(78, 26 + Math.max(...items.map((x) => label(x).length)) * 4);
  const ih = Math.max(60, H - PT - PB);
  const ticks = niceTicks(lo0, d.unit === "%" && hi0 <= 100 ? 100 : hi0, ih < 150 ? 3 : 5, d.unit);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1], Y = (v) => PT + ih - ((v - y0) / (y1 - y0)) * ih, f1 = (v) => v.toFixed(1);
  const cw = Math.min(56, bw * 0.64), cut = (s) => (s.length > chars ? s.slice(0, Math.max(1, chars - 1)) + "…" : s);
  let s = ticks.map((v) => `<line class="gl" x1="${PL}" x2="${W - PR}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/><text class="ax" x="${PL - 6}" y="${f1(Y(v) + 3.5)}" text-anchor="end">${esc(fmtAxis(v, d.unit, ticks[1] - ticks[0], Math.max(Math.abs(y0), Math.abs(y1))))}</text>`).join("");
  items.forEach((x, i) => {
    const cx = PL + bw * (i + 0.5), ya = Math.min(Y(x.value), Y(0)), h = Math.max(1, Math.abs(Y(x.value) - Y(0))), l = label(x), ly = H - PB + 15;
    const g = `<rect class="tv-hit" x="${f1(PL + bw * i)}" y="0" width="${f1(bw)}" height="${H}"/><rect class="tv-slice ${cls[i]}" x="${f1(cx - cw / 2)}" y="${f1(ya)}" width="${f1(cw)}" height="${f1(h)}" rx="2"/>` +
      (bw >= 46 ? `<text class="tv-top" x="${f1(cx)}" y="${f1(ya - 5)}" text-anchor="middle">${esc(fmtVal(x.value, d.unit))}</text>` : "") +
      (flat ? `<text class="ax" x="${f1(cx)}" y="${ly}" text-anchor="middle">${esc(cut(l))}</text>` : `<text class="ax" x="${f1(cx + 4)}" y="${ly}" text-anchor="end" transform="rotate(-42 ${f1(cx + 4)} ${ly})">${esc(cut(l))}</text>`);
    const h1 = tileHref(x), al = `aria-label="${esc(`${l}: ${fmtVal(x.value, d.unit)}${["warn", "crit"].includes(x.state) ? ", " + STATES[x.state][0] : ""}`)}"`;
    s += h1 ? `<a class="tv-col" href="${esc(h1)}" data-go data-tip="${i}" ${al}>${g}</a>` : `<g class="tv-col" data-tip="${i}" role="img" ${al}>${g}</g>`;
  });
  box.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${s}</svg>`;
}

// gaugeScale is the scale of all gauges of a tile: its own ends, or from 0 to a round number that holds
// the values and the limits (100 for percentages and temperatures, when that is enough).
function gaugeScale(t, unit, items) {
  const v = items.map((x) => x.value), lim = items.flatMap((x) => [x.warn, x.crit]).filter(isNum);
  let lo = isNum(t.min) ? t.min : Math.min(0, ...v), hi = isNum(t.max) ? t.max : Math.max(...v, ...lim.map((x) => x * 1.15));
  if (!isNum(t.max)) hi = (unit === "%" || unit === "°C") && Math.max(...v, ...lim) <= 100 && lo < 100 ? 100 : niceTicks(lo, hi, 5, unit).pop();
  if (!isNum(t.min) && lo < 0) lo = niceTicks(lo, hi, 5, unit)[0];
  if (!(hi > lo)) hi = lo + 1;
  return [lo, hi];
}

// tileGauges draws a dial per entry, from left to right: the green, yellow and red range (with the colour
// "Nach Zustand" and limits) or the value as a coloured arc, and the needle.
function tileGauges(box, t, d, items, cls, label, link, W, H) {
  const [lo, hi] = gaugeScale(t, d.unit, items), n = items.length, VW = 200, VH = 136, gap = 10, text = 24;
  let w = 0;
  for (let cols = 1; cols <= n; cols++) {
    const a = (W - 8 - gap * (cols - 1)) / cols, b = ((H - 4) / Math.ceil(n / cols) - text - gap) * (VW / VH);
    if (a >= 120 || cols === 1) w = Math.max(w, Math.min(a, b));
  }
  w = Math.round(Math.max(120, Math.min(w, 360)));
  const frac = (v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  const pt = (f, r) => { const a = ((-110 + 220 * f) * Math.PI) / 180; return `${(100 + r * Math.sin(a)).toFixed(2)} ${(94 - r * Math.cos(a)).toFixed(2)}`; };
  const arc = (a, b, c) => { const big = (b - a) * 220 > 180 ? 1 : 0; return b - a < 0.002 ? "" : `<path class="${c}" d="M${pt(a, 86)}A86 86 0 ${big} 1 ${pt(b, 86)}L${pt(b, 70)}A70 70 0 ${big} 0 ${pt(a, 70)}Z"/>`; };
  const ticks = niceTicks(lo, hi, 5, d.unit).filter((v) => v >= lo && v <= hi), st = ticks.length > 1 ? ticks[1] - ticks[0] : 0, top = Math.max(Math.abs(lo), Math.abs(hi));
  const scale = ticks.map((v) => { const f = frac(v), [x, y] = pt(f, 53).split(" "); return `<path class="tg-tick" d="M${pt(f, 69)}L${pt(f, 64)}"/><text class="tg-num" x="${x}" y="${(+y + 3).toFixed(2)}" text-anchor="middle">${esc(fmtAxis(v, d.unit, st, top).replace(/[\s\u202f]?(°C|%)$/, ""))}</text>`; }).join("");
  box.innerHTML = `<div class="tv-pies">${items.map((x, i) => {
    const zones = t.color === "state" && (isNum(x.warn) || isNum(x.crit)), f = frac(x.value);
    let band;
    if (zones) {
      const yel = isNum(x.warn) ? frac(x.warn) : null, red = isNum(x.crit) ? frac(x.crit) : null;
      band = x.below ? arc(0, red ?? 0, "tv-slice qcrit") + arc(red ?? 0, yel ?? red ?? 0, "tv-slice qwarn") + arc(yel ?? red ?? 0, 1, "tv-slice qok")
        : arc(0, yel ?? red ?? 1, "tv-slice qok") + (yel === null ? "" : arc(yel, Math.max(yel, red ?? 1), "tv-slice qwarn")) + (red === null ? "" : arc(red, 1, "tv-slice qcrit"));
    } else band = arc(0, 1, "tv-rest") + arc(0, f, `tv-slice ${cls[i]}`);
    const v = fmtVal(x.value, d.unit), bad = ["warn", "crit"].includes(x.state) ? ", " + STATES[x.state][0] : "";
    return link(x, "tv-pie tv-gauge", `<svg viewBox="0 0 ${VW} ${VH}" width="${w}" height="${Math.round((w * VH) / VW)}" aria-hidden="true">${band}${scale}<path class="tg-needle" d="M${pt(f, 66)}L${pt(f, -12)}"/><circle class="tg-hub" cx="100" cy="94" r="6"/><text class="tg-val" x="100" y="130" text-anchor="middle">${esc(v)}</text></svg><span class="tv-l">${stateMark(x.state)}${esc(x.key === "all" ? `aus ${plural(x.count, "Wert", "Werten")}` : label(x))}</span>`, `data-tip="${i}" style="width:${w}px" aria-label="${esc(`${label(x)}: ${v}${bad}`)}"`);
  }).join("")}</div>`;
}

// tileScales draws a straight bar per entry with the ranges of tileGauges, the limits below it and a
// mark at the value, which slides there from where it was.
function tileScales(box, t, d, items, cls, label, link, W, H, free) {
  const [lo, hi] = gaugeScale(t, d.unit, items), n = items.length, gap = 28;
  // as many beside each other as makes them largest; k = size of the letters
  let k = 0, cols = 1;
  for (let c = 1; c <= n; c++) {
    const x = Math.min((W - 8 - gap * (c - 1)) / c / 250, H / Math.ceil(n / c) / 74);
    if (x > k + 0.01 && (c === 1 || (W - 8 - gap * (c - 1)) / c >= 200)) { k = x; cols = c; }
  }
  k = Math.max(0.85, Math.min(2.2, k));
  if (!free && Math.ceil(n / cols) * 74 * k > H) box.style.height = "auto";
  const w = (W - 8 - gap * (cols - 1)) / cols, at = (v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 100, pc = (v) => v.toFixed(2) + "%";
  const zone = (a, b, c) => (b - a < 0.1 ? "" : `<i class="${c}" style="left:${pc(a)};width:${pc(b - a)}"></i>`);
  const wide = (text) => text.length * 6.6 * k + 8; // px a number takes
  const was = new Map(qsa("[data-ts]", box).map((x) => [x.dataset.ts, x.style.left]));
  box.innerHTML = `<div class="tv-scales" style="grid-template-columns:repeat(${cols},minmax(0,1fr));font-size:${(13 * k).toFixed(1)}px">${items.map((x, i) => {
    const zones = t.color === "state" && (isNum(x.warn) || isNum(x.crit)), yel = zones && isNum(x.warn) ? at(x.warn) : null, red = zones && isNum(x.crit) ? at(x.crit) : null, f = at(x.value);
    const band = !zones ? zone(0, 100, "rest") + zone(0, f, cls[i])
      : x.below ? zone(0, red ?? 0, "qcrit") + zone(red ?? 0, yel ?? red, "qwarn") + zone(yel ?? red, 100, "qok")
        : zone(0, yel ?? red, "qok") + (yel === null ? "" : zone(yel, Math.max(yel, red ?? 100), "qwarn")) + (red === null ? "" : zone(red, 100, "qcrit"));
    // the numbers: the limits, moved apart when they are close together, and the ends where there is room
    const num = (p, v, name) => { const text = fmtVal(v, d.unit), half = wide(text) / 2; return { text, half, name, x: Math.max(half, Math.min(w - half, (p / 100) * w)) }; };
    const lim = [[yel, x.warn, "Gelb"], [red, x.crit, "Rot"]].filter(([p]) => p !== null).sort((a, b) => a[0] - b[0]).map((a) => num(...a));
    if (lim.length > 1) {
      const [a, b] = lim, miss = a.half + b.half - (b.x - a.x);
      if (miss > 0) {
        b.x = Math.min(w - b.half, Math.max(b.x + miss / 2, 2 * a.half + b.half));
        a.x = b.x - a.half - b.half;
      }
    }
    const ends = [num(0, lo), num(100, hi)].filter((e) => !lim.some((l) => Math.abs(l.x - e.x) < l.half + e.half));
    const nums = [...ends, ...lim].map((l) => `<span${l.name ? ` class="lim" title="${l.name} ${x.below ? "unter" : "ab"} ${esc(l.text)}"` : ""} style="left:${pc((l.x / w) * 100)}">${esc(l.text)}</span>`).join("");
    const bad = ["warn", "crit"].includes(x.state) ? ", " + STATES[x.state][0] : "";
    return link(x, "tv-scale", `<span class="ts-head"><span class="tv-l">${esc(label(x))}</span><span class="tv-v">${stateMark(x.state)}${esc(fmtVal(x.value, d.unit))}</span></span><span class="ts-bar">${band}<b data-ts="${esc(x.key)}" style="left:${pc(f)}"></b></span><span class="ts-nums" aria-hidden="true">${nums}</span>`, `data-tip="${i}" aria-label="${esc(`${label(x)}: ${fmtVal(x.value, d.unit)}${bad}`)}"`);
  }).join("")}</div>`;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  qsa("[data-ts]", box).forEach((x) => { const old = was.get(x.dataset.ts); if (old && old !== x.style.left) x.animate([{ left: old }, { left: x.style.left }], { duration: 700, easing: "ease-out" }); });
}

// tileShare draws the parts of the sum: the largest entries and the rest as "Weitere".
function tileShare(box, t, d, items, cls, label, W, H) {
  const pos = items.map((x, i) => ({ i, v: Math.max(0, x.value), l: label(x), c: cls[i], x })).sort((a, b) => b.v - a.v);
  const colored = pos.filter((p) => p.c !== "qx"), gray = pos.filter((p) => p.c === "qx");
  const rest = gray.reduce((a, p) => a + p.v, 0) + Math.max(0, d.rest || 0), more = gray.length + Math.max(0, d.total - items.length);
  const parts = more ? [...colored, { i: -1, v: rest, l: plural(more, "weiterer", "weitere"), c: "qx" }] : colored;
  const sum = parts.reduce((a, p) => a + p.v, 0), side = W >= 400, size = Math.round(side ? Math.min(H - 6, W * 0.46, 320) : Math.min(H * 0.56, W - 20));
  const ri = t.kind === "donut" ? 31 : 0;
  if (!side && !box.closest(".board.free")) box.style.height = "auto"; // the names stand below the pie, all of them
  let a = 0;
  const slices = parts.map((p) => { const f = sum ? p.v / sum : 0, s = f > 0.0005 ? `<path class="tv-slice ${p.c}" d="${ringPath(a, a + f, 48, ri)}" ${p.i >= 0 ? `data-tip="${p.i}"` : ""}/>` : ""; a += f; return s; }).join("");
  const total = fmtVal(sum, d.unit);
  box.innerHTML = `<div class="tv-share${side ? "" : " stack"}"><svg viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${esc("Summe " + total)}">${sum ? slices : `<path class="tv-rest" d="${ringPath(0, 1, 48, ri)}"/>`}${ri ? `<text x="50" y="49" text-anchor="middle">${esc(total)}</text><text class="sub" x="50" y="59" text-anchor="middle">gesamt</text>` : ""}</svg>
    <div class="tv-leg">${parts.map((p) => { const h = p.x ? tileHref(p.x) : "", c = `<i class="sw ${p.c}"></i><span class="tv-l">${esc(p.l)}</span><span class="tv-v">${esc(fmtVal(p.v, d.unit))}</span><span class="tv-p">${sum ? fmtPct((p.v * 100) / sum) : "—"}</span>`; return h ? `<a href="${esc(h)}" data-go data-tip="${p.i}">${c}</a>` : `<div>${c}</div>`; }).join("")}${ri ? "" : `<div class="tv-sum"><i></i><span class="tv-l">Gesamt</span><span class="tv-v">${esc(total)}</span><span class="tv-p"></span></div>`}</div></div>`;
}

function tileLine(box, d, items, cls, label, H) {
  const list = items.map((x, i) => ({ name: "", points: x.points, cls: cls[i], label: label(x), x }));
  const avg = (s) => { const v = s.points.map((p) => p[1]).filter(isNum); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const leg = `<div class="legend">${list.map((s) => `<span><i class="sw ${s.cls}"></i>${esc(s.label)} <b>${esc(fmtVal(s.x.value, d.unit))}</b> <span class="muted" title="Durchschnitt im gezeigten Zeitraum">Ø ${esc(fmtVal(avg(s), d.unit))}</span></span>`).join("")}</div>`;
  box.innerHTML = leg + `<div class="chart-box" tabindex="0" role="img" aria-label="${esc("Verlauf: " + list.map((s) => `${s.label} ${fmtVal(s.x.value, d.unit)}`).join(", "))}"></div>`;
  const c = qs(".chart-box", box);
  drawChart(c, list, d.unit, d.from, d.to, d.step, undefined, null, { h: Math.max(110, H - qs(".legend", box).offsetHeight - 10) });
}

// bindTileTip shows the details of the entry under the mouse.
function bindTileTip(box, items, d, label) {
  const host = box.parentElement;
  let tip = qs(":scope > .chart-tip", host);
  if (!tip) { tip = document.createElement("div"); tip.className = "chart-tip"; host.appendChild(tip); }
  tip.hidden = true;
  box.onpointermove = (e) => {
    const m = e.pointerType === "touch" ? null : e.target.closest("[data-tip]"), x = m && items[+m.dataset.tip];
    if (!x) { tip.hidden = true; return; }
    tip.innerHTML = `<div class="tt-time">${esc(x.instance ? `${x.device} · ${x.name || x.instance}` : label(x))}</div><div class="tt-row"><span class="tt-l">${x.state === "warn" || x.state === "crit" ? STATES[x.state][0] : "Wert"}</span><span class="v">${esc(fmtVal(x.value, d.unit))}</span></div><div class="tt-sub">${x.count > 1 ? `aus ${x.count} Werten · ` : ""}${esc(fmtTime(x.ts))}</div>${isNum(x.warn) || isNum(x.crit) ? `<div class="tt-sub">${[[x.warn, "Gelb"], [x.crit, "Rot"]].filter(([v]) => isNum(v)).map(([v, l]) => `${l} ${x.below ? "bis" : "ab"} ${esc(fmtVal(v, d.unit))}`).join(" · ")}</div>` : ""}`;
    tip.hidden = false;
    const r = host.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(4, px + 14 + w > r.width ? px - 14 - w : px + 14) + "px";
    tip.style.top = Math.max(4, Math.min(py + 12, r.height - h - 4)) + "px";
  };
  box.onpointerleave = () => { tip.hidden = true; };
}

const tileNote = (d) => (!d ? "" : d.capped ? "Zu viele Werte: nicht alle sind eingerechnet. Wähle weniger Geräte." : "");
function tilePreviewURL(t) { return "/api/dashboards/preview?tile=" + enc(JSON.stringify(t)); }

// SERVER_TILES is the template "Hardware-Server".
const SERVER_TILES = [
  { title: "CPU-Auslastung", kind: "column", metric: "cpu.usage", group: "device", sort: "name" },
  { title: "Arbeitsspeicher", kind: "bar", metric: "mem.usage", group: "device" },
  { title: "Vollste Festplatten", kind: "donut", metric: "disk.usage", limit: 8 },
  { title: "Belegter Speicher je Server", kind: "pie", metric: "disk.used", group: "device", agg: "sum" },
  { title: "Speicherbereiche", kind: "bar", metric: "storage.usage" },
  { title: "Temperaturen", kind: "gauge", metric: "temp", limit: 6, warn: 70, crit: 85 },
  { title: "CPU-Verlauf", kind: "line", metric: "cpu.usage", group: "device", limit: 8 },
];

// PVE_TILES are the templates for Proxmox. They start with the whole cluster, or with each server, then
// show the nodes, storage, guests, disks and backups. own: agents on the nodes would show them twice.
const PVE_TILES = (cluster) => {
  const G = [6, 12], M = [12, 14], S = [6, 8];
  const whole = cluster ? (agg) => ({ group: "all", agg }) : () => ({ group: "device", agg: "max" });
  return [
    { title: cluster ? "CPU im Cluster (Durchschnitt)" : "CPU", kind: "gauge", metric: "cpu.usage", ...whole("avg"), at: G },
    { title: cluster ? "Arbeitsspeicher im Cluster (Durchschnitt)" : "Arbeitsspeicher", kind: "gauge", metric: "mem.usage", ...whole("avg"), at: G },
    { title: "Vollster Speicher", kind: "gauge", metric: "storage.usage", ...whole("max"), at: G },
    { title: cluster ? "Höchste IO-Wartezeit" : "IO-Wartezeit", kind: "gauge", metric: "cpu.iowait", ...whole("max"), min: 0, max: 50, at: G },
    ...(cluster ? [
      { title: "CPU je Knoten", kind: "column", metric: "cpu.usage", sort: "name", at: M },
      { title: "Arbeitsspeicher je Knoten", kind: "bar", metric: "mem.usage", sort: "name", at: M },
    ] : []),
    { title: "CPU-Verlauf", kind: "line", metric: "cpu.usage", limit: 8, at: M },
    { title: "Arbeitsspeicher-Verlauf", kind: "line", metric: "mem.usage", limit: 8, at: M },
    { title: "Speicherbereiche", kind: "bar", metric: "storage.usage", limit: 8, at: M },
    { title: "ZFS-Pools", kind: "donut", metric: "zfs.usage", limit: 8, at: M },
    { title: "CPU der VMs und Container", kind: "bar", metric: "guest.cpu", stat: "avg", range: "15m", limit: 8, at: M },
    { title: "Arbeitsspeicher der VMs und Container", kind: "bar", metric: "guest.mem", limit: 8, at: M },
    { title: "Netzwerk der VMs und Container (Empfang)", kind: "line", metric: "guest.netin", limit: 5, at: M },
    { title: "Schreiblast der VMs und Container", kind: "line", metric: "guest.diskwrite", limit: 5, at: M },
    { title: "Plattentemperaturen", kind: "gauge", metric: "disk.temp", limit: 6, min: 0, max: 100, at: M },
    { title: "Verschleiß der Platten", kind: "bar", metric: "disk.wearout", limit: 8, at: M },
    { title: "Älteste Sicherungen", kind: "bar", metric: "backup.age", limit: 8, at: M },
    ...(cluster ? [{ title: "Letzte Replikation", kind: "bar", metric: "repl.age", limit: 8, at: M }] : []),
    { title: "Älteste Snapshots", kind: "bar", metric: "snapshot.age", limit: 8, at: M },
    { title: "Offene Updates", kind: "number", metric: "updates.pending", ...whole("sum"), at: S },
    { title: "Davon Sicherheitsupdates", kind: "number", metric: "updates.security", ...whole("sum"), at: S },
  ].map((t) => ({ ...t, own: true }));
};

// templateTiles keeps the tiles of a template that have something to show for the devices and places them.
async function templateTiles(list, targets) {
  const all = list.map(({ at, ...t }) => ({ t: { ...t, ...targets }, at: at || tileSize(t.kind) }));
  const has = await Promise.all(all.map(({ t }) => isInfo(t) || GET(tilePreviewURL(t)).then((d) => d.items.length > 0)));
  const taken = [];
  const tiles = (has.some(Boolean) ? all.filter((_, i) => has[i]) : all).map(({ t, at }) => { const p = freeSpot(taken, ...at); taken.push(p); return { ...t, ...p }; });
  // where a tile is missing, the others of its row share the room
  for (const y of new Set(tiles.map((t) => t.y))) {
    const row = tiles.filter((t) => t.y === y).sort(byPlace), w = GRID / row.length, last = row[row.length - 1];
    if (last.x + last.w >= GRID || !Number.isInteger(w) || row.some((t) => t.h !== last.h)) continue;
    const even = row.map((t, i) => ({ x: i * w, y, w, h: t.h }));
    if (!tiles.some((o) => !row.includes(o) && even.some((t) => overlap(o, t)))) row.forEach((t, i) => Object.assign(t, even[i]));
  }
  return tiles;
}

// OVERVIEW_TILES is the template "Übersicht": the built-in overview as tiles.
const OVERVIEW_TILES = ["status", "outlook", "problems", "events"].map((kind) => ({ kind, show: newShow(kind), limit: 100 }));

const BOARD_TEMPLATES = [
  ["overview", "Übersicht", "Wie die Übersichtsseite: Zustand, Hinweise, offene Probleme und die letzten Ereignisse."],
  ["cluster", "Proxmox-Cluster", "Der ganze Cluster und jeder Knoten, Speicher, VMs und Container, Platten, Sicherungen und Replikation."],
  ["pve", "Proxmox-Server", "Ein einzelner Proxmox-Server (Standalone): Auslastung, Speicher, VMs und Container, Platten und Sicherungen."],
  ["server", "Hardware-Server", "CPU, Arbeitsspeicher, Festplatten, Temperaturen und Verlauf."],
  ["empty", "Leer", "Alle Kacheln selbst zusammenstellen."],
];
async function newBoardDialog(devices, groups, done) {
  const pve = devices.filter((d) => d.type === "proxmox" && d.enabled !== false), nodes = {};
  if (pve.length) {
    try {
      const d = await GET(tilePreviewURL({ metric: "cpu.usage", devices: pve.map((x) => x.id), own: true, limit: 50 }));
      d.items.forEach((x) => { nodes[x.device_id] = (nodes[x.device_id] || 0) + 1; });
    } catch (e) { /* only the description of the servers is missing */ }
  }
  const isCluster = (d) => nodes[d.id] > 1, fits = (k) => pve.filter((d) => (k === "cluster" ? isCluster(d) : nodes[d.id] === 1));
  const first = fits("cluster").length ? "cluster" : pve.length ? "pve" : "server", label = (k) => BOARD_TEMPLATES.find((x) => x[0] === k)[1];
  const pveList = pve.map((d) => ({ id: d.id, name: d.name, group: !nodes[d.id] ? "zurzeit keine Werte" : isCluster(d) ? `Cluster · ${nodes[d.id]} Knoten` : "Einzelner Server" }));
  const part = (dl, n) => qs(`[data-field="${n}"]`, dl), chosen = (dl) => qs('[name="template"]:checked', dl).value, isPve = (k) => k === "cluster" || k === "pve";
  const autoName = (dl) => {
    const k = chosen(dl), ids = isPve(k) ? pickedTargets(part(dl, "pve")).devices : [];
    return ids.length === 1 ? pve.find((d) => d.id === ids[0]).name : k === "empty" ? "Mein Dashboard" : label(k);
  };
  let touched = false;
  const sync = (dl) => {
    const k = chosen(dl), fit = fits(k);
    part(dl, "targets").hidden = k !== "server" && k !== "overview";
    if (pve.length) {
      part(dl, "pve").hidden = !isPve(k);
      // the only server it can be is already chosen
      if (isPve(k) && !touched) qsa("[data-t]", part(dl, "pve")).forEach((x) => { x.checked = fit.length === 1 && x.dataset.t === "d:" + fit[0].id; x.dispatchEvent(new Event("change")); });
    }
    qs('[name="name"]', dl).placeholder = autoName(dl);
  };
  formDialog({
    title: "Neues Dashboard", ic: "apps", cls: "wide", button: "Anlegen",
    fields: [
      { name: "template", label: "Vorlage", type: "radio", value: first, options: BOARD_TEMPLATES.filter(([k]) => pve.length || !isPve(k)), hint: "Alles lässt sich danach ändern: Kacheln verschieben, anpassen, entfernen oder ergänzen." },
      ...(pve.length ? [{ type: "html", name: "pve", wide: true, html: targetPicker(pveList, [], new Set(), "Welcher Proxmox?", { hint: "Mehrere sind möglich." }) }] : []),
      { type: "html", name: "targets", wide: true, html: targetPicker(devices, groups, new Set(), "Welche Geräte?", { optional: true, hint: "Ohne Auswahl gilt das Dashboard für alle Geräte." }) },
      { name: "name", label: "Name", wide: true },
    ],
    onMount: (dl) => {
      bindTargetPicker(part(dl, "targets"));
      if (pve.length) {
        bindTargetPicker(part(dl, "pve"));
        part(dl, "pve").addEventListener("change", (e) => { if (e.isTrusted) touched = true; qs('[name="name"]', dl).placeholder = autoName(dl); });
      }
      qsa('[name="template"]', dl).forEach((r) => r.onchange = () => sync(dl));
      sync(dl);
    },
    submit: async (v, dl) => {
      const k = v.template, targets = k === "empty" ? null : pickedTargets(part(dl, isPve(k) ? "pve" : "targets"));
      if (isPve(k) && !targets.devices.length) throw Object.assign(new Error("Server wählen."), { fields: { pve: "Mindestens einen Proxmox-Server oder Cluster auswählen." } });
      const tiles = k === "empty" ? [] : await templateTiles(k === "overview" ? OVERVIEW_TILES : k === "server" ? SERVER_TILES : PVE_TILES(k === "cluster"), targets);
      done(await POST("/api/dashboards", { name: v.name.trim() || autoName(dl), tiles }));
    },
  });
}

// tileDialog creates (t = null) or edits a tile, with a live preview. submit(tile) stores it.
function tileDialog(t, metrics, devices, groups, submit) {
  const isNew = !t;
  const metric0 = (metrics.find((m) => m.name === "cpu.usage") || metrics[0] || { name: "cpu.usage" }).name;
  if (t && !isChart(t)) t = { id: t.id, title: t.title, kind: t.kind, x: t.x, y: t.y, w: t.w, h: t.h, text: t.text, size: t.size || "m", align: t.align || "left", show: t.show || [], ...(isInfo(t) ? { devices: t.devices, folders: t.folders } : {}), ...(isList(t) ? { limit: t.limit } : {}), ...(isMap(t) ? { flow: t.flow, guests: t.guests } : {}) }; // the rest starts with the defaults
  t = { title: "", kind: "bar", metric: metric0, devices: [], folders: [], exclude: [], group: "series", agg: "max", stat: "last", range: "24h", sort: "value", limit: 8, color: "state", w: 12, h: 16, min: null, max: null, warn: null, crit: null, text: "", size: "m", align: "left", flow: "down", guests: "map", ...t };
  const showOf = (kind) => (kind === t.kind && t.show) || newShow(kind);
  let exclude = new Set(t.exclude), data = null, seq = 0, timer = null, offered = hasScale(t);
  const unitOf = (n) => (metrics.find((m) => m.name === n) || { unit: metricUnitOf(n) }).unit;
  const opts = metrics.slice().sort((a, b) => metricLabel(a.name).localeCompare(metricLabel(b.name), "de"));
  if (!opts.some((m) => m.name === t.metric)) opts.unshift({ name: t.metric, series: 0, devices: 0 });
  const read = (dl) => {
    const v = formValues(qs("form", dl)), num = (n) => { const x = qs(`[name="${n}"]`, dl).value; return x === "" ? null : Number(x); };
    return { ...t, min: num("min"), max: num("max"), warn: num("warn"), crit: num("crit"), title: v.title, kind: v.kind, metric: v.metric, group: v.group, agg: v.agg, stat: v.stat, range: v.range, sort: v.sort, limit: v.limit, color: v.color, own: !v.attached, text: v.text, size: v.size, align: v.align, flow: v.flow, guests: v.guests, show: (TILE_SHOW[v.kind] || []).map(([k]) => k).filter((k) => v[`show_${v.kind}_${k}`]), ...pickedTargets(dl), exclude: [...exclude] };
  };
  const drawPreview = (dl) => {
    const c = read(dl), box = qs("[data-pv-body]", dl);
    qs("[data-pv-title]", dl).textContent = tileTitle(c);
    qs("[data-pv-sub]", dl).textContent = tileSub(c, data);
    qs(".tile-head", dl).hidden = !hasHead(c);
    if (data || !(isChart(c) || isInfo(c))) drawTile(box, c, data);
    if (!isChart(c)) { qs("[data-pv-note]", dl).textContent = ""; return; }
    qs("[data-pv-note]", dl).textContent = data ? tileNote(data) || (data.total > c.limit ? `${c.limit} von ${data.total} Einträgen` : "") : "";
  };
  const drawEntries = (dl) => {
    const box = qs("[data-entries]", dl), items = data.items, one = oneDevice(items);
    qs("[data-ent]", dl).hidden = items.length < 2 && !exclude.size;
    box.innerHTML = items.slice().sort((a, b) => tileLabel(a, one).localeCompare(tileLabel(b, one), "de", { numeric: true })).map((x) => `<label class="check"><input type="checkbox" data-ek="${esc(x.key)}" ${x.off ? "" : "checked"}><span>${esc(tileLabel(x, one))} <span class="muted small">${esc(fmtVal(x.value, data.unit))}</span></span></label>`).join("");
    qsa("[data-ek]", box).forEach((b) => b.onchange = () => { if (b.checked) exclude.delete(b.dataset.ek); else exclude.add(b.dataset.ek); load(dl); });
  };
  const load = async (dl) => {
    const my = ++seq, c = read(dl);
    if (!isChart(c) && !isInfo(c)) { data = null; showErrors(dl, null); drawPreview(dl); return; }
    if (data && !!data.info !== isInfo(c)) data = null; // of another kind
    try {
      const d = await GET(tilePreviewURL(c));
      if (my !== seq || !dl.open) return;
      if (isInfo(c)) { data = { ...d, info: true }; showErrors(dl, null); drawPreview(dl); return; }
      const lim = d.items.find((x) => isNum(x.warn) || isNum(x.crit));
      if (hasScale(c) && !offered) {
        offered = true; // temperatures have no threshold of their own by default: suggest limits to start with
        if (!lim && d.unit === "°C") { qs('[name="warn"]', dl).value = 70; qs('[name="crit"]', dl).value = 85; load(dl); return; }
      }
      const own = isNum(c.warn) || isNum(c.crit);
      for (const n of ["warn", "crit"]) qs(`[name="${n}"]`, dl).placeholder = !own && lim && isNum(lim[n]) ? `Schwellwert: ${fmtVal(lim[n], d.unit)}` : "keine";
      data = d; showErrors(dl, null); drawPreview(dl); drawEntries(dl);
    } catch (err) { if (my === seq && dl.open) showErrors(dl, err); }
  };
  // sync shows only the fields that matter for the choice
  const sync = (dl) => {
    const c = read(dl), share = isShare(c, unitOf(c.metric)), show = (n, on) => { qs(`[data-field="${n}"]`, dl).hidden = !on; };
    const chart = isChart(c), info = isInfo(c);
    for (const n of ["metric", "attached", "group", "sort", "exclude"]) show(n, chart);
    for (const n of ["flow", "guests"]) show(n, isMap(c));
    show("targets", chart || (info && !isMap(c))); show("limit", chart || isList(c));
    for (const n of ["text", "align"]) show(n, c.kind === "text");
    show("size", c.kind === "text" || isList(c));
    show("show", !!TILE_SHOW[c.kind]);
    qsa("[data-show]", dl).forEach((x) => { x.hidden = x.dataset.show !== c.kind; });
    qs('[name="title"]', dl).placeholder = chart ? "Leer = Name des Messwerts" : isList(c) || isMap(c) ? `Leer = „${INFO_TILES[c.kind][0]}“` : "Leer = ohne Überschrift";
    show("agg", chart && c.group !== "series");
    show("stat", chart && c.kind !== "line");
    show("range", chart && (c.kind === "line" || c.stat !== "last"));
    show("color", chart && c.kind !== "line" && !share);
    const u = unitOf(c.metric);
    for (const n of ["min", "max", "warn", "crit"]) {
      show(n, hasScale(c));
      qs(`label[for="f-${n}"]`, dl).textContent = { min: "Skala von", max: "Skala bis", warn: "Gelb ab", crit: "Rot ab" }[n] + (u ? ` (${u})` : "");
    }
    const lim = qs('[name="limit"]', dl), top = c.kind === "line" ? 8 : isList(c) ? 100 : 50;
    lim.max = top;
    if (+lim.value > top) lim.value = top;
    qs("[data-kind-hint]", dl).textContent = info ? INFO_TILES[c.kind][1] : c.kind === "text" ? "Freier Text, zum Beispiel eine Überschrift, ein Hinweis oder eine Telefonnummer. Internetadressen werden zu Links." : c.kind === "clock" ? "Die Uhrzeit dieses Geräts. Auf Wunsch steht darunter, ob das Dashboard aktuelle Werte zeigt." : c.kind === "line" ? "Eine Linie je Eintrag, höchstens 8." : c.kind === "scale" ? "Ein Balken je Eintrag mit grünem, gelbem und rotem Bereich, der Strich zeigt den Wert. Die Bereiche folgen den Schwellwerten, oder du legst eigene Grenzen fest. Ist Rot kleiner als Gelb, sind niedrige Werte schlecht (z. B. beim Akku)." : c.kind === "gauge" ? "Ein Tacho je Eintrag. Grün, Gelb und Rot folgen den Schwellwerten des Geräts oder den Grenzen, die du hier einträgst. Ist Rot kleiner als Gelb, sind niedrige Werte schlecht." : !isPie(c) ? "" : share ? "Zeigt, wer welchen Anteil an der Summe hat. Sinnvoll für Mengen wie belegten Speicher oder Datenverkehr." : "Bei Prozentwerten bekommt jeder Eintrag ein eigenes Diagramm: belegt und frei.";
  };
  const sel = (name, label, options, value, hint) => ({ name, label, type: "select", options, value, hint });
  formDialog({
    title: isNew ? "Kachel hinzufügen" : "Kachel bearbeiten", ic: "chart", cls: "xwide tile-dlg", button: isNew ? "Hinzufügen" : "Speichern",
    fields: [
      { type: "html", name: "kind", wide: true, html: `<span class="fl">Darstellung</span><div class="kind-cards" role="radiogroup" aria-label="Darstellung">${TILE_KINDS.map(([k, l]) => `<label class="radio-card"><input class="sr-only" type="radio" name="kind" value="${k}" ${k === t.kind ? "checked" : ""}><svg viewBox="0 0 32 24" aria-hidden="true">${TILE_KIND_ART[k]}</svg><b>${l}</b></label>`).join("")}</div><span class="hint" data-kind-hint></span><span class="err" hidden></span>` },
      { name: "text", label: "Text", type: "textarea", rows: 6, wide: true, value: t.text },
      sel("size", "Schriftgröße", TEXT_SIZES, t.size), sel("align", "Ausrichtung", TEXT_ALIGNS, t.align),
      sel("flow", "Ausrichtung", NM_FLOWS, t.flow), sel("guests", "VMs und Container", NM_AS_MAP, t.guests),
      { type: "html", name: "show", wide: true, html: Object.entries(TILE_SHOW).map(([kind, list]) => `<div data-show="${kind}" hidden><span class="fl">${kind === "clock" || kind === "events" ? "Außerdem zeigen" : "Anzeigen"}</span>${list.map(([k, l]) => `<label class="check"><input type="checkbox" name="show_${kind}_${k}" ${showOf(kind).includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>`).join("") + '<span class="err" hidden></span>' },
      { type: "html", name: "metric", wide: true, html: `<label class="fl" for="f-metric">Messwert</label><select id="f-metric" name="metric">${opts.map((m) => `<option value="${esc(m.name)}" data-sub="${esc(m.devices ? `${plural(m.devices, "Gerät", "Geräte")} · ${plural(m.series, "Wert", "Werte")}` : "zurzeit keine Werte")}" ${m.name === t.metric ? "selected" : ""}>${esc(metricLabel(m.name))}</option>`).join("")}</select><span class="err" hidden></span>` },
      { type: "html", name: "targets", wide: true, html: targetPicker(devices, groups, targetSet(t), "Geräte", { optional: true, hint: "Ohne Auswahl gilt die Kachel für alle Geräte. Ein Ordner gilt auch für Geräte, die später hineinkommen." }) },
      { name: "attached", label: "Angehängte Agents einbeziehen", type: "checkbox", value: !t.own, wide: true, hint: "Zum Beispiel den Agent auf einem Proxmox-Knoten. Aus = nur die Werte des gewählten Geräts selbst." },
      sel("group", "Aufteilung", TILE_GROUPS, t.group), sel("agg", "Werte zusammenfassen", TILE_AGGS, t.agg),
      sel("stat", "Wert", TILE_STATS, t.stat), sel("range", "Zeitraum", TILE_RANGES, t.range),
      sel("sort", "Reihenfolge", [["value", "Höchster Wert zuerst"], ["value_asc", "Niedrigster Wert zuerst"], ["name", "Nach Name"]], t.sort),
      { name: "limit", label: "Höchstens anzeigen", type: "number", min: 1, max: 50, value: t.limit },
      { name: "title", label: "Titel", value: t.title, placeholder: "Leer = Name des Messwerts" },
      sel("color", "Farben", TILE_COLORS, t.color),
      ...["warn", "crit", "min", "max"].map((n) => ({ name: n, label: n, type: "number", step: "any", value: t[n] ?? "", placeholder: n === "min" || n === "max" ? "automatisch" : "keine" })),
      { type: "html", name: "exclude", wide: true, html: `<details class="howto" data-ent hidden><summary>Einzelne Einträge ausblenden</summary><div class="pick-list" data-entries></div></details><span class="err" hidden></span>` },
    ],
    extra: `<div class="tile-pv"><span class="fl">Vorschau</span><section class="tile"><div class="tile-head"><div class="grow"><h2 data-pv-title></h2><div class="muted small" data-pv-sub></div></div></div><div class="tile-body" data-pv-body></div></section><span class="hint" data-pv-note></span></div>`,
    onMount: (dl) => {
      bindTargetPicker(dl);
      searchSelect(qs('[name="metric"]', dl), { title: "Messwert", placeholder: "Messwert suchen …" });
      drawTile(qs("[data-pv-body]", dl), t, null);
      sync(dl); load(dl);
      const changed = (e) => {
        const n = e.target.name;
        if (e.target.dataset.ek !== undefined || e.target.dataset.tfind !== undefined || (!n && e.target.dataset.t === undefined)) return;
        if (["metric", "group"].includes(n) && e.type === "change") exclude = new Set(); // the entries are other ones now
        if (n === "kind" && e.type === "change" && isNew) { const k = qs('[name="kind"]:checked', dl).value, l = qs('[name="limit"]', dl); if (isList({ kind: k })) l.value = 100; else if (+l.value === 100) l.value = 8; }
        sync(dl);
        if (["title", "color", "text", "size", "align", "flow", "guests"].includes(n) || n.startsWith("show_clock_")) { drawPreview(dl); return; }
        clearTimeout(timer);
        timer = setTimeout(() => load(dl), 250);
      };
      const form = qs("form", dl);
      form.addEventListener("change", changed);
      form.addEventListener("input", (e) => { if (["title", "text", "limit", "min", "max", "warn", "crit"].includes(e.target.name)) changed(e); });
      const ro = () => drawPreview(dl), clock = setInterval(() => { const c = read(dl); if (c.kind === "clock") tickClock(qs("[data-pv-body]", dl), c); }, 1000);
      addEventListener("resize", ro);
      dl.addEventListener("close", () => { clearTimeout(timer); clearInterval(clock); removeEventListener("resize", ro); });
    },
    submit: (v, dl) => submit(read(dl)),
  });
}

// tileSection is the frame of a tile, fillTile draws its values (failed: why there are none).
const tileSection = (t, tools = "") => `<section class="panel tile${isInfo(t) && !hasHead(t) ? " bare" : ""}" data-tile="${esc(t.id)}">${hasHead(t) ? `<div class="tile-head${isChart(t) || isList(t) || isMap(t) ? "" : " only"}"><div class="grow"><h2 title="${esc(tileTitle(t))}">${esc(tileTitle(t))}</h2><div class="muted small" data-t-sub></div></div><span class="tone-warn" data-t-note hidden>${icon("warn")}</span></div>` : ""}${tools}<div class="tile-body"></div></section>`;
function fillTile(sec, t, d, failed) {
  const box = qs(".tile-body", sec);
  if (isChart(t) || isInfo(t)) {
    const sub = qs("[data-t-sub]", sec), note = qs("[data-t-note]", sec);
    if (sub) {
      sub.textContent = sub.title = tileSub(t, d);
      note.hidden = !tileNote(d); note.title = tileNote(d);
    }
    if (!d && failed) { box.innerHTML = `<div class="tile-empty">${icon("warn")}<span>${esc(failed)}</span></div>`; return; }
  }
  drawTile(box, t, d);
}

// ---------- dashboards on a TV (/screen#<secret>) ----------
// The page of a screen has no account: the secret behind the # opens only its dashboards
// (internal/api/screens.go). It runs for months without anybody touching it, so it keeps trying
// when the server is away, shows how old its values are and reloads itself after an update.
let screenOn = false;
function screenPage() {
  if (screenOn) return;
  screenOn = true;
  addEventListener("hashchange", () => location.reload());
  const token = location.hash.slice(1).trim(), root = document.documentElement;
  const EVERY = 60000, STALE = 150000; // as on the page of the dashboards
  let cfg = null, at = 0, ok = 0, locked = "", failed = "", turn = 0, values = new Map(), shown = "";
  const PAGE = 10000; // a page of a long list
  let since = Date.now(), page = 0;
  screenPage.no = () => Math.floor((Date.now() - since) / PAGE);
  let pose = "", roll = null, due = Infinity; // what stands on the screen and how, its scrolling, when the next dashboard comes
  document.body.classList.add("screen");
  app.innerHTML = `<header class="scr-bar"><img src="/logo.svg" alt=""><b data-s-inst></b><span data-s-name></span><span class="scr-dots" data-s-dots></span><span class="scr-next" data-s-next></span>
    <span class="scr-state" data-s-state></span><time data-s-time></time></header><main class="scr-view" data-s-view><div class="scr-msg"><span class="spinner"></span></div></main>`;
  const put = (sel, html) => { const n = qs(sel, app); if (n.innerHTML !== html) n.innerHTML = html; };
  const get = async (path) => {
    let res;
    try { res = await fetch(path, { headers: { Authorization: "Bearer " + token }, credentials: "omit", cache: "no-store" }); } catch (e) { throw new Error("Server nicht erreichbar."); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `Fehler ${res.status}`), { status: res.status });
    return data;
  };
  const message = (title, text) => { shown = ""; put("[data-s-view]", `<div class="scr-msg">${icon("desktop")}<b>${esc(title)}</b><p>${esc(text)}</p></div>`); };

  // count shows how long it takes until the next dashboard comes: as a time, and as the bar of this one, which runs empty
  // (it takes a second to get to its length)
  const count = (now) => {
    const on = qs("[data-s-dots] .on b", app), left = Math.max(0, due - now), s = Math.ceil(left / 1000);
    if (!on) { put("[data-s-next]", ""); return; }
    if (due === Infinity) return; // it is just being read
    put("[data-s-next]", `<span>Wechsel in</span> <b>${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}</b>`);
    on.style.transform = `scaleX(${(Math.max(0, left - 1000) / Math.max(1, due - since)).toFixed(3)})`;
  };
  const bar = () => {
    const now = Date.now(), b = cfg && cfg.boards[at], stale = ok && (now - ok > STALE);
    put("[data-s-inst]", esc(cfg ? cfg.instance || "PK95 Monitoring" : "PK95 Monitoring"));
    put("[data-s-name]", b ? esc(b.name) : "");
    put("[data-s-dots]", cfg && cfg.boards.length > 1 ? cfg.boards.map((_, i) => (i === at ? '<i class="on"><b></b></i>' : "<i></i>")).join("") : "");
    count(now);
    const n = (v, one, many, tone) => (v ? pill(`${v} ${v === 1 ? one : many}`, tone, true) : "");
    put("[data-s-state]", locked || !cfg ? "" : stale ? pill(`Nicht live · Stand ${CLOCK_F.t.format(ok)}`, "rose", true)
      : n(cfg.crit, "kritischer Alarm", "kritische Alarme", "rose") + n(cfg.warn, "Warnung", "Warnungen", "amber") || pill("Keine offenen Alarme", "green", true));
    put("[data-s-time]", esc(CLOCK_F.t.format(now)));
    if (b) b.tiles.forEach((t) => { const s = t.kind === "clock" && qs(`[data-tile="${CSS.escape(t.id)}"]`, app); if (s && qs(".tv-clock", s)) tickClock(s, t); });
  };
  // arrange starts what stands on the screen anew when it changed: scrolls by dist px (0 = it
  // fits) and says when the next dashboard comes, never in the middle of a pass.
  const arrange = (now, dist) => {
    if (pose === now) return;
    pose = now; since = Date.now(); page = 0;
    if (roll) { roll.cancel(); roll = null; }
    let stay = (cfg ? cfg.seconds : 30) * 1000;
    if (dist > 0) {
      const HOLD = 6000, BACK = 1500, down = (dist / qs("[data-s-view]", app).clientHeight) * 25000, all = HOLD + down + HOLD + BACK;
      const top = { transform: "translateY(0)" }, end = { transform: `translateY(${-dist}px)` };
      roll = qs(".scr-roll", app).animate([top, { ...top, offset: HOLD / all }, { ...end, offset: (HOLD + down) / all }, { ...end, offset: (all - BACK) / all, easing: "ease-in-out" }, top], { duration: all, iterations: Infinity });
      stay = Math.max(1, Math.ceil(stay / all)) * all - BACK;
    }
    due = Date.now() + stay;
  };
  // draw fits the whole dashboard on the screen: it is laid out in its usual size on a page just
  // wide enough for the shape of the screen, which is then enlarged or reduced. A long one would
  // become too small to read (page wider than 2200 px): it keeps a readable size and scrolls. One
  // with a network map from left to right gets smaller before it scrolls (3000 px), and then the map
  // still fits on the screen as a whole. A map alone fills the screen, however large its tile is; only
  // one from top to bottom scrolls when it would become too small to read.
  const draw = () => {
    bar();
    const none = cfg && cfg.boards[at];
    if (!none || !none.tiles.length) arrange("msg:" + (none ? none.id : ""), 0);
    if (locked) return message(locked, "Ein Administrator bekommt unter Dashboards → Fernseher einen neuen Link.");
    if (!cfg) return failed ? message("Noch keine Verbindung", failed + " Es wird weiter versucht.") : undefined;
    const b = cfg.boards[at], view = qs("[data-s-view]", app);
    if (!b) return message("Kein Dashboard ausgewählt", "Ein Administrator wählt sie unter Dashboards → Fernseher aus.");
    if (!b.tiles.length) return message(b.name, "Dieses Dashboard hat noch keine Kacheln.");
    const key = b.id + ":" + b.rev, maps = b.tiles.filter((t) => isMap(t) && t.flow === "right"), alone = b.tiles.length === 1 && isMap(b.tiles[0]);
    if (shown !== key) {
      view.innerHTML = `<div class="scr-roll"><div class="board free">${b.tiles.map((t) => tileSection(t)).join("")}</div></div>`;
      b.tiles.forEach((t, i) => { qsa(".tile", view)[i].style.gridArea = `${t.y + 1} / ${t.x + 1} / span ${t.h} / span ${t.w}`; });
      if (alone) { qs(".board", view).style.gridTemplateRows = "minmax(0, 1fr)"; qs(".tile", view).style.gridArea = "1 / 1 / 2 / -1"; }
      shown = key;
    }
    const grid = qs(".board", view), high = (alone ? TILE_SIZE.map[1] : Math.max(...b.tiles.map((t) => t.y + t.h))) * GRID_ROW;
    const W = view.clientWidth, H = view.clientHeight, fit = Math.min(H / high, W / 960);
    const scale = alone || W / fit <= (maps.length ? 3000 : 2200) ? fit : Math.min(W / 1700, ...maps.map((t) => H / (t.h * GRID_ROW)));
    grid.style.width = W / scale + "px";
    grid.style.height = alone ? H / scale + "px" : "";
    grid.style.transform = `scale(${scale})`;
    let dist = scale > fit ? Math.round(high * scale - H) : 0;
    const m = alone && !maps.length && ((values.get(b.id) || {})[b.tiles[0].id] || {}).map;
    if (m && m.nodes.length) {
      const box = qs(".tile-body", grid), px = Math.max(W, H) / scale;
      const more = netMapMore(mapTileTree(b.tiles[0], m), box.clientWidth - 4, box.clientHeight - 4, px / 2200, px / 1700);
      grid.style.height = H / scale + more + "px";
      dist = Math.round(more * scale);
    }
    arrange([key, scale, dist, cfg.seconds].join(":"), dist);
    fill();
    const pages = Math.max(0, ...qsa("[data-pages]", view).map((x) => +x.dataset.pages));
    due = Math.max(due, since + pages * PAGE); // long lists are shown to their end
    count(Date.now());
  };
  const fill = (only) => {
    const b = cfg.boards[at], d = values.get(b.id) || {}, secs = qsa("[data-s-view] .tile", app);
    b.tiles.forEach((t, i) => { if (secs[i] && (!only || qs(only, secs[i]))) fillTile(secs[i], t, d[t.id], failed); });
  };
  // show reads the values of a dashboard and then changes to it
  const show = async (i) => {
    const my = ++turn, b = cfg.boards[i];
    if (b) {
      try { values.set(b.id, (await get("/api/screen/boards/" + enc(b.id))).tiles || {}); ok = Date.now(); failed = ""; boardLive = { at: ok, err: false }; }
      catch (e) { if (e.status === 401) throw e; failed = e.message; boardLive.err = true; }
    }
    if (my !== turn) return;
    at = i; draw();
  };
  // trouble: without access the values disappear, otherwise the last ones stay
  const trouble = (e) => {
    if (e.status === 401) { locked = e.message; cfg = null; values = new Map(); turn++; } else failed = e.message;
    draw();
  };
  const load = async () => {
    try {
      const n = await get("/api/screen");
      if (cfg && n.version !== cfg.version) { location.reload(); return; }
      const cur = cfg && cfg.boards[at], i = cur ? n.boards.findIndex((b) => b.id === cur.id) : 0;
      cfg = n; locked = failed = "";
      root.setAttribute("data-theme", cfg.theme);
      document.title = `${cfg.name} – PK95 Monitoring`;
      await show(Math.max(0, i));
    } catch (e) { trouble(e); }
  };
  const loop = async () => { await load(); setTimeout(loop, EVERY); };
  const rotate = async () => {
    due = Infinity;
    try { await show((at + 1) % cfg.boards.length); } catch (e) { trouble(e); }
    if (due === Infinity) due = Date.now() + 2000; // load() came in between
  };
  const tick = () => {
    bar();
    if (page !== screenPage.no()) { page = screenPage.no(); if (cfg && shown) fill("[data-pages]"); }
    if (cfg && cfg.boards.length > 1 && Date.now() >= due) rotate();
    setTimeout(tick, 1000 - (Date.now() % 1000));
  };
  let hide = 0;
  const mouse = () => { document.body.classList.remove("idle"); clearTimeout(hide); hide = setTimeout(() => document.body.classList.add("idle"), 4000); };
  addEventListener("pointermove", mouse);
  let size = 0;
  addEventListener("resize", () => { clearTimeout(size); size = setTimeout(draw, 150); });
  const awake = () => { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request("screen").catch(() => {}); }; // a tablet or TV browser
  document.addEventListener("visibilitychange", awake);
  mouse(); awake(); tick();
  loop();
}

// The list of the screens (administrators).
PAGES["/screens"] = async (el, token) => {
  if (!can("admin")) return noAccess(el, "Fernseher", "admin");
  const [sl, bl] = await Promise.all([GET("/api/screens"), GET("/api/dashboards")]);
  if (token !== pageToken) return;
  const boards = (bl.dashboards || []).map((b) => (b.id === HOME ? { ...b, name: "Übersicht (Startseite)" } : b)), nameOf = (id) => { const b = boards.find((x) => x.id === id); return b ? esc(b.name) : '<span class="muted">gelöscht</span>'; };
  const linkDialog = (r, name) => setTimeout(() => {
    const link = (r.base || location.origin) + r.path;
    // Chromium takes the pin only together with a profile folder of its own
    const pin = r.pin ? ` --user-data-dir=$HOME/.config/pk95-tv --ignore-certificate-errors-spki-list=${r.pin}` : "";
    const d = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("desktop")}</span><div class="grow"><div class="dlg-title">Link für „${esc(name)}“</div>
        <p class="dlg-text">Öffne ihn im Browser des Fernsehers. Er wird nur dieses eine Mal angezeigt, später bekommst du nur einen neuen.</p></div></div>
      <div class="dlg-body">${codeBlock(link)}
        <details class="howto"><summary>Raspberry Pi: beim Einschalten im Vollbild starten</summary>
          <p class="hint">Raspberry Pi OS mit Desktop und automatischer Anmeldung. Im Terminal des Raspberry Pi einfügen und neu starten:</p>
          ${codeBlock(`mkdir -p ~/.config/labwc\necho "chromium '${link}' --kiosk --noerrdialogs --disable-infobars --no-first-run --password-store=basic${pin} &" >> ~/.config/labwc/autostart\nsudo raspi-config nonint do_blanking 1\nsudo reboot`)}
          ${r.pin ? `<p class="hint">Chromium vertraut damit genau dem selbst erzeugten Zertifikat dieses Servers. Bekommt der Server ein neues, erzeuge auch den Befehl neu.</p>` : ""}</details>
        ${callout("yellow", "Wie ein Passwort behandeln", "Wer den Link hat, sieht die gewählten Dashboards mit Gerätenamen und Werten, sonst nichts. Ist er in falsche Hände geraten, erzeuge einen neuen.")}</div>
      <div class="dlg-foot"><a class="btn gray" href="${esc(link)}" target="_blank" rel="noopener">${icon("eye")} Ansehen</a><span class="spacer"></span><button class="btn" type="button" data-close>Fertig</button></div>`, "wide");
    bindCopy(d);
    qs("[data-close]", d).onclick = () => d.close();
    qs("[data-copy]", d).focus();
  }, 0);
  const edit = (s) => formDialog({
    title: s ? `${s.name} bearbeiten` : "Fernseher einrichten", ic: "desktop", cls: "", button: s ? "Speichern" : "Weiter",
    fields: [{ name: "name", label: "Name", required: true, wide: true, value: s ? s.name : "", placeholder: "z. B. Büro" },
      { type: "html", name: "boards", wide: true, html: `<span class="fl">Dashboards</span><div class="pick-list">${boards.map((b) => `<label class="check"><input type="checkbox" data-sb="${esc(b.id)}" ${(s ? s.boards.includes(b.id) : boards.length === 1) ? "checked" : ""}><span>${esc(b.name)}</span></label>`).join("")}</div><span class="hint">Mehrere wechseln sich ab.</span><span class="err" hidden></span>` },
      { name: "seconds", label: "Wechsel nach (Sekunden)", type: "number", min: 10, max: 3600, value: s ? s.seconds : 30 },
      { name: "theme", label: "Erscheinungsbild", type: "select", value: s ? s.theme : "dark", options: [["dark", "Dunkel"], ["light", "Hell"]] }],
    submit: async (v, d) => {
      const body = { name: v.name.trim(), boards: qsa("[data-sb]", d).filter((x) => x.checked).map((x) => x.dataset.sb), seconds: Number(v.seconds) || 0, theme: v.theme };
      const r = s ? await PUT(`/api/screens/${enc(s.id)}`, body) : await POST("/api/screens", body);
      draw(r.screens);
      if (s) toast("Gespeichert – auf dem Fernseher spätestens in einer Minute."); else linkDialog(r, body.name);
    },
  });
  const draw = (list) => {
    if (token !== pageToken) return;
    const add = boards.length ? `<button class="btn" type="button" data-s-add>${icon("plus")} Fernseher einrichten</button>` : "";
    el.innerHTML = pageHead("Fernseher", "Dashboards im Vollbild, ohne Anmeldung: Jeder Fernseher hat seinen eigenen geheimen Link und zeigt nur die gewählten Dashboards.", list.length ? add : "", ["/dashboards", "Dashboards"]) +
      (list.length ? `<div class="panel flush"><div class="table-wrap"><table class="resp"><thead><tr><th>Name</th><th>Dashboards</th><th>Wechsel</th><th>Zuletzt gesehen</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
        ${list.map((s) => {
    const on = s.last_seen && nowSec() - s.last_seen < 180;
    const ib = (act, ic, l, red) => `<button class="ib${red ? " red" : ""}" type="button" data-s-${act}="${esc(s.id)}" title="${l}" aria-label="${esc(`${s.name}: ${l}`)}">${icon(ic)}</button>`;
    return `<tr><td data-l="Name" class="t-main">${esc(s.name)}</td><td data-l="Dashboards">${s.boards.map(nameOf).join(", ")}</td>
          <td data-l="Wechsel" class="nowrap">${s.boards.length > 1 ? `alle ${int(s.seconds)} s` : "—"}</td>
          <td data-l="Zuletzt gesehen" class="nowrap">${on ? pill("läuft", "green", true) : s.last_seen ? esc(fmtAgo(s.last_seen)) : '<span class="muted">noch nie</span>'}</td>
          <td class="actions-cell"><div class="flex nowrap">${ib("edit", "pencil", "Bearbeiten")}${ib("link", "link", "Neuer Link")}${ib("del", "trash", "Löschen", true)}</div></td></tr>`;
  }).join("")}</tbody></table></div></div>`
        : `<div class="panel">${boards.length ? empty("Noch kein Fernseher", "Zeige deine Dashboards dauerhaft im Büro, zum Beispiel mit einem Raspberry Pi am Fernseher.", add, "desktop")
          : empty("Erst ein Dashboard bauen", "Ein Fernseher zeigt deine eigenen Dashboards. Lege zuerst eines an.", `<a class="btn" href="/dashboards" data-go>Zu den Dashboards</a>`, "apps")}</div>`);
    const by = (b, k) => list.find((s) => String(s.id) === b.getAttribute("data-s-" + k));
    const on = (k, fn) => qsa(`[data-s-${k}]`, el).forEach((b) => b.onclick = () => fn(by(b, k), b));
    on("add", () => edit(null));
    on("edit", edit);
    on("link", async (s, b) => {
      if (!await confirmDialog({ title: `Neuer Link für „${s.name}“?`, text: "Der bisherige Link gilt sofort nicht mehr. Auf dem Fernseher musst du den neuen eintragen.", button: "Neuer Link", tone: "", ic: "link" })) return;
      run(b, async () => { const r = await POST(`/api/screens/${enc(s.id)}/link`); draw(r.screens); linkDialog(r, s.name); });
    });
    on("del", async (s, b) => {
      if (await confirmDialog({ title: `„${s.name}“ löschen?`, text: "Der Link gilt sofort nicht mehr, der Fernseher zeigt dann keine Daten mehr. Die Dashboards bleiben." }))
        run(b, async () => draw((await DEL(`/api/screens/${enc(s.id)}`)).screens), "Fernseher gelöscht.");
    });
  };
  draw(sl.screens || []);
};

let boardEdit = ""; // id of the dashboard in edit mode
PAGES["/dashboards"] = (el, token) => boardPage(el, token, false);
// boardPage shows the dashboards, or with home the one that is the overview.
async function boardPage(el, token, home) {
  const intro = "Eigene Übersichten aus Kacheln: Messwerte deiner Geräte als Diagramm, Tacho oder Zahl, offene Probleme, Text und Uhrzeit. Alle Benutzer sehen dieselben Dashboards.";
  const wanted = decodeURIComponent(location.pathname.split("/")[2] || "");
  const [bl, dv] = await Promise.all([GET("/api/dashboards"), GET("/api/devices")]);
  if (token !== pageToken) return;
  const boards = (bl.dashboards || []).filter((x) => (x.id === HOME) === home), devices = (dv.devices || []).slice().sort(byName), groups = devices.map((d) => d.group);
  const open = (b, edit) => { boardEdit = edit ? b.id : ""; go("/dashboards/" + enc(b.id)); };
  const create = () => newBoardDialog(devices, groups, (b) => open(b, !b.tiles.length));
  let b = boards.find((x) => x.id === wanted) || boards.find((x) => x.id === lsGet("pk95mon-board")) || boards[0];
  if (!b && home) return render(); // put back meanwhile
  if (!b) {
    if (wanted) history.replaceState({}, "", "/dashboards");
    el.innerHTML = pageHead("Dashboards", intro) + empty("Noch kein Dashboard", "Baue dir eine Übersicht, zum Beispiel über deine Hardware-Server: CPU, Arbeitsspeicher und Festplatten auf einen Blick.", `<button class="btn" type="button" data-b-new>${icon("plus")} Neues Dashboard</button>`, "apps");
    qs("[data-b-new]", el).onclick = create;
    return;
  }
  if (!home) {
    if (b.id !== wanted) history.replaceState({}, "", "/dashboards/" + enc(b.id));
    lsSet("pk95mon-board", b.id);
  }
  if (boardEdit !== b.id) boardEdit = "";
  const url = `/api/dashboards/${enc(b.id)}`;
  let data = {}, failed = "", metrics = null, dragId = "", chain = Promise.resolve();
  let lay = [], layTimer = 0, watch = null; // lay: the places on the page, ahead of b while they are being saved
  boardLive = { at: 0, err: false };

  const section = (id) => qs(`[data-tile="${CSS.escape(id)}"]`, el);
  const drawOne = (t) => {
    const sec = section(t.id);
    if (!sec) return;
    const at = lay.find((x) => x.id === t.id) || t;
    fillTile(sec, { ...t, h: at.h }, data[t.id], failed);
    bindAck(sec, refresh);
  };
  const drawFrame = () => {
    if (!home || !state.ov || !qs("[data-ov]", el)) return;
    const f = ovFrame(state.ov);
    qs(".page-head .sub", el).innerHTML = f.sub;
    qs("[data-ov]", el).innerHTML = f.notice + f.meta;
  };
  const drawTiles = () => b.tiles.forEach(drawOne);
  const refresh = async () => {
    const rev = b.rev;
    // the alerts behind the problems, to acknowledge them
    const ov = (home || b.tiles.some((t) => t.kind === "problems")) && Date.now() - state.ovAt > 5000 ? loadOverview().catch(() => {}) : null;
    try { const [r] = await Promise.all([GET(url + "/data"), ov]); failed = ""; if (rev === b.rev) data = r.tiles || {}; boardLive = { at: Date.now(), err: false }; }
    catch (e) {
      if (home && e.status === 404 && token === pageToken) return render(); // put back by somebody else
      failed = e.message; boardLive.err = true;
    }
    if (token === pageToken && !dragId) { drawTiles(); drawFrame(); }
  };
  // change stores new tiles (or a new name): one request after the other, each based on the last answer
  const change = (fn) => {
    flushLayout();
    const p = chain.then(async () => {
      const nb = await PUT(url, fn({ ...b, tiles: b.tiles.slice() }));
      if (token !== pageToken) return;
      b = nb;
      draw(); drawTiles(); await refresh();
    });
    chain = p.catch(() => {});
    return p;
  };
  // saveLayout stores the places without drawing the page again
  const saveLayout = () => {
    const want = new Map(lay.map((t) => [t.id, t])), moved = (t) => { const n = want.get(t.id); return n && ["x", "y", "w", "h"].some((k) => n[k] !== t[k]); };
    chain = chain.then(async () => {
      if (!b.tiles.some(moved)) return;
      const nb = await PUT(url, { ...b, tiles: b.tiles.map((t) => ({ ...t, ...want.get(t.id) })) });
      if (token === pageToken) b = nb;
    }).catch((e) => { toastErr(e); if (token === pageToken) { draw(); drawTiles(); } });
  };
  function flushLayout() { if (layTimer) { clearTimeout(layTimer); layTimer = 0; saveLayout(); } }
  const quick = (fn, focus) => change(fn).then(() => { const f = focus && qs(focus, el); if (f) f.focus(); }, (e) => { toastErr(e); if (token === pageToken) { draw(); drawTiles(); } });
  const editTile = async (t) => {
    let list = devices;
    try {
      if (!metrics) metrics = (await GET("/api/dashboards/metrics")).metrics || [];
      // the list of devices has no attached ones: offer those the tile already has, or saving would drop them
      const extra = t ? t.devices.filter((id) => !devices.some((d) => d.id === id)) : [];
      const got = await Promise.all(extra.map((id) => GET("/api/devices/" + enc(id)).then((r) => r.device || r, (e) => { if (e.status === 404) return null; throw e; })));
      list = [...devices, ...got.filter((d) => d && d.id)].sort(byName);
    } catch (e) { toastErr(e); return; }
    if (token !== pageToken) return;
    tileDialog(t, metrics, list, groups, async (nt) => {
      const at = (tiles) => (t ? tiles.findIndex((x) => x.id === t.id) : tiles.length);
      let idx = 0;
      const known = new Set(b.tiles.map((x) => x.id));
      try {
        await change((nb) => {
          idx = at(nb.tiles);
          const old = nb.tiles[idx];
          if (!old) { idx = nb.tiles.length; nb.tiles.push({ ...nt, id: "", ...freeSpot(nb.tiles, ...tileSize(nt.kind)) }); return nb; }
          const [mw, mh] = tileMin(nt), w = Math.max(old.w, mw), h = Math.max(old.h, mh);
          nb.tiles[idx] = { ...nt, x: Math.min(old.x, GRID - w), y: old.y, w, h };
          return { ...nb, tiles: withLayout(nb.tiles, settle(nb.tiles, old.id)) };
        });
      }
      catch (err) { throw stripErr(err, `tiles.${idx}`); }
      const added = !t && b.tiles.find((x) => !known.has(x.id));
      if (added && section(added.id)) section(added.id).scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };

  const withLayout = (tiles, list) => tiles.map((t) => ({ ...t, ...list.find((x) => x.id === t.id) }));
  const tools = (t) => {
    const ib = (act, ic, l, dis, red) => `<button class="ib sm-ib${red ? " red" : ""}" type="button" data-act="${act}" title="${l}" aria-label="${esc(`${tileTitle(t)}: ${l}`)}" ${dis ? "disabled" : ""}>${icon(ic)}</button>`;
    return `<div class="tile-tools">${ib("move", "move", "Verschieben: ziehen oder Pfeiltasten, mit Umschalt die Größe")}${ib("copy", "copy", "Duplizieren")}${ib("edit", "pencil", "Bearbeiten")}${ib("del", "trash", "Entfernen", false, true)}</div><span class="tile-size" data-size title="Größe ändern"></span>`;
  };
  const draw = () => {
    const edit = boardEdit === b.id;
    const list = boards.map((x) => (x.id === b.id ? b : x));
    el.innerHTML = pageHead(home ? "Übersicht" : "Dashboards", home ? "&nbsp;" : intro, home && !edit ? ovActions(true) : edit
      ? `<button class="btn gray" type="button" data-b-tile>${icon("plus")} Kachel hinzufügen</button><button class="btn" type="button" data-b-edit>${icon("check")} Fertig</button>`
      : `<a class="btn gray need-admin" href="/screens" data-go>${icon("desktop")} Fernseher</a><button class="btn gray" type="button" data-b-edit>${icon("pencil")} Bearbeiten</button><button class="btn" type="button" data-b-new>${icon("plus")} Neues Dashboard</button>`) +
      (home ? "<div data-ov></div>" : `<nav class="tabs" aria-label="Dashboards" role="tablist">${list.map((x) => `<button type="button" role="tab" data-b="${esc(x.id)}" aria-selected="${x.id === b.id}" tabindex="${x.id === b.id ? 0 : -1}">${esc(x.name)}</button>`).join("")}</nav>`) +
      (edit ? `<div class="board-bar"><span class="muted small" data-b-hint></span><span class="spacer"></span><button class="btn gray sm" type="button" data-b-gaps>${icon("reduce")} Lücken schließen</button>${home ? `<button class="btn gray sm" type="button" data-b-del>${icon("refresh")} Standard wiederherstellen</button></div>` : `<button class="btn gray sm" type="button" data-b-name>${icon("pencil")} Umbenennen</button><button class="btn gray sm" type="button" data-b-copy>${icon("copy")} Duplizieren</button><button class="btn gray sm" type="button" data-b-del>${icon("trash")} Löschen</button></div>`}` : "") +
      (b.tiles.length ? `<div class="board-wrap"><div class="board${edit ? " edit" : ""}">${b.tiles.slice().sort(byPlace).map((t) => tileSection(t, edit ? tools(t) : "")).join("")}</div></div>`
        : empty(home ? "Die Übersicht ist leer" : "Dieses Dashboard ist leer", "Füge die erste Kachel hinzu: ein Diagramm, einen Text oder die Uhrzeit.", `<button class="btn" type="button" data-b-tile>${icon("plus")} Kachel hinzufügen</button>`, "chart"));
    lay = b.tiles.map(place);
    applyLayout();
    if (watch) watch.disconnect();
    const wrap = qs(".board-wrap", el);
    if (wrap) {
      let w = wrap.clientWidth;
      watch = new ResizeObserver(() => { if (token !== pageToken) { watch.disconnect(); return; } if (Math.abs(wrap.clientWidth - w) < 2) return; w = wrap.clientWidth; applyLayout(); drawTiles(); });
      watch.observe(wrap);
    }
    const on = (s, fn) => qsa(s, el).forEach((x) => x.onclick = () => fn(x));
    on("[data-b-gaps]", () => { lay = closeGaps(lay); applyLayout(); saveLayout(); });
    on("[data-b]", (x) => { if (x.dataset.b !== b.id) go("/dashboards/" + enc(x.dataset.b)); });
    drawFrame();
    on("[data-refresh]", (x) => run(x, () => { state.ovAt = 0; return refresh(); }));
    on("[data-add]", () => addDevice());
    if (!home) qs(".tabs", el).onkeydown = (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key], tabs = qsa("[data-b]", el), i = tabs.indexOf(document.activeElement);
      if (d && i >= 0) { e.preventDefault(); tabs[(i + d + tabs.length) % tabs.length].focus(); }
    };
    on("[data-b-new]", create);
    on("[data-b-edit]", async () => { flushLayout(); await chain; if (token !== pageToken) return; boardEdit = edit ? "" : b.id; draw(); drawTiles(); qs("[data-b-edit]", el).focus(); });
    on("[data-b-tile]", () => { boardEdit = b.id; editTile(null); });
    on("[data-b-name]", () => formDialog({ title: "Dashboard umbenennen", cls: "", fields: [{ name: "name", label: "Name", value: b.name, required: true, wide: true }], submit: (v) => change((nb) => ({ ...nb, name: v.name })) }));
    on("[data-b-copy]", (x) => run(x, async () => open(await POST("/api/dashboards", { name: `${b.name} (Kopie)`.slice(0, 80), tiles: b.tiles }), true), "Dashboard dupliziert."));
    on("[data-b-del]", async (x) => {
      if (home) {
        if (await confirmDialog({ title: "Standard wiederherstellen?", text: "Die Übersicht sieht dann für alle Benutzer wieder aus wie am Anfang. Deine Anordnung geht verloren.", button: "Wiederherstellen", ic: "refresh" }))
          run(x, async () => { await DEL(url); await render(); }, "Die Übersicht ist wieder im Standard.");
        return;
      }
      if (!await confirmDialog({ title: "Dashboard löschen?", text: `„${esc(b.name)}“ wird für alle Benutzer gelöscht. Messwerte und Geräte bleiben erhalten.` })) return;
      run(x, async () => { await DEL(url); go("/dashboards"); }, "Dashboard gelöscht.");
    });
    if (edit) bindEdit();
  };
  // applyLayout puts the tiles where lay says; on a narrow page they follow each other
  const isFree = () => { const g = qs(".board", el); return !!g && g.classList.contains("free"); };
  const applyLayout = () => {
    const g = qs(".board", el);
    if (!g) return;
    g.classList.toggle("free", g.clientWidth >= GRID_MIN);
    lay.forEach((t) => { const s = section(t.id); if (s) { s.style.gridArea = `${t.y + 1} / ${t.x + 1} / span ${t.h} / span ${t.w}`; s.style.order = t.y * GRID + t.x; } });
    const hint = qs("[data-b-hint]", el);
    if (hint) hint.textContent = isFree() ? `Kacheln mit der Maus verschieben, an der Ecke unten rechts größer oder kleiner ziehen. Änderungen werden sofort${home ? " für alle Benutzer" : ""} gespeichert.` : "Zum Verschieben und Ändern der Größe ist das Fenster zu schmal. Andere Änderungen werden sofort gespeichert.";
    const gaps = qs("[data-b-gaps]", el);
    if (gaps) gaps.hidden = !isFree();
  };
  // moveTile gives a tile a new place or size, starting from the layout list
  const moveTile = (list, n) => {
    const t = b.tiles.find((x) => x.id === n.id), o = list.find((x) => x.id === n.id), [mw, mh] = tileMin(t), lim = (v, a, z) => Math.max(a, Math.min(z, v));
    const x = lim(n.x, 0, GRID - o.w), w = lim(n.w, Math.min(mw, o.w), GRID - x), h = lim(n.h, Math.min(mh, o.h), 60), at = { id: n.id, x, y: Math.max(0, n.y), w, h };
    const old = lay.find((x) => x.id === n.id);
    if (["x", "y", "w", "h"].every((k) => old[k] === at[k])) return;
    lay = settle(list.map((x) => (x.id === n.id ? at : x)), n.id);
    applyLayout();
    if (old.w !== w || old.h !== h) drawOne(t);
  };
  const bindEdit = () => {
    const grid = qs(".board", el);
    if (!grid) return;
    grid.onclick = async (e) => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const id = btn.closest("[data-tile]").dataset.tile, act = btn.dataset.act, t = b.tiles.find((x) => x.id === id);
      if (act === "move") return;
      if (act === "edit") { editTile(t); return; }
      if (act === "del" && !await confirmDialog({ title: "Kachel entfernen?", text: `„${esc(tileTitle(t))}“ wird aus diesem Dashboard entfernt.`, button: "Entfernen" })) return;
      quick((nb) => {
        const i = nb.tiles.findIndex((x) => x.id === id), o = nb.tiles[i];
        if (i < 0) return nb;
        if (act === "del") nb.tiles.splice(i, 1);
        else if (act === "copy") nb.tiles.push({ ...o, id: "", ...freeSpot(nb.tiles, o.w, o.h, o.y) });
        return nb;
      }, act === "del" ? "" : `[data-tile="${CSS.escape(id)}"] [data-act="${act}"]`);
    };
    grid.onkeydown = (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d || !isFree() || !e.target.closest('[data-act="move"]')) return;
      e.preventDefault();
      const t = lay.find((x) => x.id === e.target.closest("[data-tile]").dataset.tile);
      moveTile(lay, e.shiftKey ? { ...t, w: t.w + d[0], h: t.h + d[1] } : { ...t, x: t.x + d[0], y: t.y + d[1] });
      clearTimeout(layTimer);
      layTimer = setTimeout(flushLayout, 600);
    };
    // A tile follows the pointer in steps of the grid; the others make room and go back when it
    // moves on, as every step starts from the layout before. With a finger only the handles move it.
    grid.onpointerdown = (e) => {
      const sec = e.target.closest("[data-tile]"), size = e.target.closest("[data-size]"), handle = e.target.closest('[data-act="move"]');
      if (!sec || !isFree() || e.button || dragId || (!size && !handle && (e.pointerType === "touch" || e.target.closest("button")))) return;
      e.preventDefault();
      if (handle) handle.focus();
      flushLayout();
      const id = sec.dataset.tile, before = lay, o = lay.find((x) => x.id === id), sx = e.clientX, sy = e.clientY + scrollY, pid = e.pointerId;
      let px = e.clientX, py = e.clientY, timer = 0;
      const step = () => {
        const dx = px - sx, dy = py + scrollY - sy;
        if (!dragId) {
          if (Math.hypot(dx, dy) < 5) return;
          dragId = id;
          sec.classList.add("drag"); grid.classList.add(size ? "sizing" : "moving");
          timer = setInterval(() => { const v = py > innerHeight - 50 ? 14 : py < 110 ? -14 : 0; if (v) { scrollBy(0, v); step(); } }, 16);
        }
        const c = Math.round(dx / (grid.clientWidth / GRID)), r = Math.round(dy / GRID_ROW);
        moveTile(before, size ? { ...o, w: o.w + c, h: o.h + r } : { ...o, x: o.x + c, y: o.y + r });
      };
      const move = (ev) => { if (ev.pointerId === pid) { px = ev.clientX; py = ev.clientY; step(); } };
      const end = (keep) => {
        for (const [n, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", esc1]]) removeEventListener(n, f, true);
        clearInterval(timer);
        if (!dragId) return;
        dragId = "";
        sec.classList.remove("drag"); grid.classList.remove("moving", "sizing");
        if (token !== pageToken) return;
        if (keep) saveLayout(); else { lay = before; applyLayout(); drawOne(b.tiles.find((t) => t.id === id)); }
      };
      const up = (ev) => { if (ev.pointerId === pid) { move(ev); end(true); } }, cancel = () => end(false), esc1 = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); end(false); } };
      for (const [n, f] of [["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", esc1]]) addEventListener(n, f, true);
    };
  };
  draw(); drawTiles();
  const tick = () => {
    if (token !== pageToken) return;
    b.tiles.forEach((t) => { const s = t.kind === "clock" && section(t.id); if (s) tickClock(s, t); });
    setTimeout(tick, 1000 - (Date.now() % 1000));
  };
  tick();
  await refresh();
  if (token !== pageToken) return;
  onResize = () => { applyLayout(); drawTiles(); };
  every(home ? 30000 : 60000, token, refresh);
}

// ---------- maintenance windows ----------
const WDAYS = [[1, "Mo", "Montag"], [2, "Di", "Dienstag"], [3, "Mi", "Mittwoch"], [4, "Do", "Donnerstag"], [5, "Fr", "Freitag"], [6, "Sa", "Samstag"], [0, "So", "Sonntag"]];

// allFolders lists every folder path of the groups, parents included ("Server", "Server/Nord").
function allFolders(groups) {
  const out = new Set();
  for (const g of groups || []) {
    const parts = String(g || "").split("/").filter(Boolean);
    parts.forEach((_, i) => out.add(parts.slice(0, i + 1).join("/")));
  }
  return [...out].sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
}

function windowState(w) {
  if (!w.enabled) return pill("Aus");
  if (w.active_until > nowSec()) return pill(`Läuft bis ${fmtTime(w.active_until)}`, "blue", true, true);
  return w.next ? pill("Geplant", "green", true) : pill("Abgelaufen");
}

function windowTargets(w, names) {
  const parts = [];
  for (const f of w.folders || []) parts.push(`<span class="nowrap">${icon("folder", "ic-inline")}${esc(f)}</span>`);
  for (const id of w.devices || []) parts.push(esc(names[id] || id));
  return parts.join(", ");
}

// targetPicker is the folder/device list of a dialog (field "targets"); sel holds "f:<folder>"
// and "d:<id>". bindTargetPicker wires search and counter, pickedTargets reads the choice.
function targetPicker(devices, groups, sel, label = "Gilt für", { optional = false, hint = "Ein Ordner gilt auch für Geräte, die später hineinkommen. Angehängte Agents sind immer dabei." } = {}) {
  const items = [...allFolders(groups).map((f) => ["f:" + f, f, "Ordner", true]), ...devices.map((d) => ["d:" + d.id, d.name, d.group || "", false])];
  return `<span class="fl">${esc(label)}${optional ? "" : `<span class="req" aria-hidden="true">*</span>`} <span class="muted small" data-tcount></span></span>
    <input type="search" data-tfind placeholder="Ordner oder Gerät suchen …" aria-label="Ordner oder Gerät suchen">
    <div class="pick-list mw-pick">${items.length ? items.map(([k, l, sub, isF]) => `<label class="check" data-tl="${esc((l + " " + sub).toLowerCase())}"><input type="checkbox" data-t="${esc(k)}" ${sel.has(k) ? "checked" : ""}><span>${isF ? icon("folder", "ic-inline") : ""}<b>${esc(l)}</b>${sub && !isF ? ` <span class="muted small">${esc(sub)}</span>` : ""}${isF ? ` <span class="muted small">mit Unterordnern</span>` : ""}</span></label>`).join("") : `<span class="muted">Noch keine Geräte.</span>`}</div>
    <span class="hint">${esc(hint)}</span><span class="err" hidden></span>`;
}
function bindTargetPicker(dl) {
  const count = () => {
    const n = qsa("[data-t]:checked", dl).length;
    qs("[data-tcount]", dl).textContent = n ? `(${n} gewählt)` : "";
  };
  qsa("[data-t]", dl).forEach((x) => x.addEventListener("change", count));
  count();
  qs("[data-tfind]", dl).addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    qsa("[data-tl]", dl).forEach((l) => { l.hidden = q && !l.dataset.tl.includes(q); });
  });
}
function pickedTargets(dl) {
  const picked = qsa("[data-t]:checked", dl).map((x) => x.dataset.t);
  return { folders: picked.filter((k) => k.startsWith("f:")).map((k) => k.slice(2)), devices: picked.filter((k) => k.startsWith("d:")).map((k) => k.slice(2)) };
}
const targetSet = (x) => new Set([...(x.folders || []).map((f) => "f:" + f), ...(x.devices || []).map((id) => "d:" + id)]);

// weekdayChips is the choice of weekdays (data-wd) for a field of type "html".
const weekdayChips = (days) => `<span class="fl">Wochentage</span><div class="wd-chips">${WDAYS.map(([d, sh, l]) =>
  `<label class="wd-chip" title="${l}"><input type="checkbox" data-wd value="${d}" ${(days || []).includes(d) ? "checked" : ""}><span>${sh}</span></label>`).join("")}</div><span class="err" hidden></span>`;
const pickedWeekdays = (root) => qsa("[data-wd]:checked", root).map((x) => Number(x.value));

// windowDialog creates (w = null) or edits a maintenance window.
function windowDialog(w, devices, groups, done) {
  w = w || { enabled: true, repeat: "monthly", week: 2, weekdays: [2], offset: 0, day: 1, start: "22:00", minutes: 240, devices: [], folders: [], note: "" };
  const mmode = w.repeat === "monthly" && !w.week ? "day" : "week";
  const wd1 = (w.weekdays || [])[0] ?? 2;
  const targets = targetPicker(devices, groups, targetSet(w));
  const d = formDialog({
    title: w.id ? "Wartungsfenster bearbeiten" : "Neues Wartungsfenster", ic: "wrench", button: "Speichern",
    text: "Während des Fensters gibt es für die Geräte keine neuen Alarme und keine Benachrichtigungen; was erst dann ausfällt, zählt im Bericht als verfügbar. Schon offene Alarme laufen weiter. Die Werte werden weiter aufgezeichnet.",
    fields: [
      { name: "name", label: "Name", value: w.name, required: true, placeholder: "z. B. Windows-Updates Server", wide: true },
      { name: "repeat", label: "Wiederholung", type: "select", value: w.repeat, options: [["once", "Einmalig"], ["daily", "Täglich"], ["weekly", "Wöchentlich"], ["monthly", "Monatlich"]] },
      { name: "date", label: "Datum", type: "date", value: w.date || isoDay(new Date()) },
      { name: "mmode", label: "Monatlich am", type: "select", value: mmode, options: [["week", "Wochentag (z. B. 2. Dienstag)"], ["day", "Tag des Monats"]] },
      { name: "day", label: "Tag", type: "number", min: 1, max: 31, value: w.day || 1, hint: "Bei kürzeren Monaten der letzte Tag." },
      { name: "week", label: "Woche", type: "select", value: w.week || 2, options: [[1, "1."], [2, "2."], [3, "3."], [4, "4."], [5, "letzter"]] },
      { name: "wday", label: "Wochentag", type: "select", value: wd1, options: WDAYS.map(([v, , l]) => [v, l]) },
      { name: "offset", label: "Versatz (Tage)", type: "number", min: -7, max: 14, value: w.offset || 0, hint: "z. B. 2 = Donnerstag nach dem Microsoft-Patchday (2. Dienstag)." },
      { type: "html", name: "weekdays", wide: true, html: weekdayChips(w.weekdays) },
      { name: "start", label: "Beginn", type: "time", value: w.start || "22:00" },
      { name: "hours", label: "Dauer (Std.)", type: "number", min: 0.25, max: 168, step: 0.25, value: (w.minutes || 240) / 60 },
      { type: "html", name: "targets", wide: true, html: targets },
      { name: "note", label: "Notiz", value: w.note, placeholder: "z. B. Patchday, Neustarts erlaubt", wide: true },
      { name: "enabled", label: "Aktiv", type: "checkbox", value: w.enabled, wide: true, hint: "Ausgeschaltete Fenster bleiben gespeichert, starten aber keine Wartung." },
      { name: "public", label: "Auf der Statusseite ankündigen", type: "checkbox", value: w.public, wide: true, hint: "Name, Notiz und Zeit stehen dort ab 14 Tage vorher – mit den betroffenen Diensten." },
    ],
    onMount: (dl) => {
      const f = qs("form", dl);
      const show = () => {
        const v = formValues(f);
        const vis = { date: v.repeat === "once", mmode: v.repeat === "monthly", day: v.repeat === "monthly" && v.mmode === "day",
          week: v.repeat === "monthly" && v.mmode === "week", wday: v.repeat === "monthly" && v.mmode === "week",
          offset: v.repeat === "monthly" && v.mmode === "week", weekdays: v.repeat === "weekly" };
        for (const [k, on] of Object.entries(vis)) qs(`[data-field="${k}"]`, dl).hidden = !on;
      };
      qsa('[name="repeat"], [name="mmode"]', dl).forEach((x) => x.addEventListener("change", show));
      show();
      bindTargetPicker(dl);
    },
    submit: async (v, dl) => {
      const body = {
        name: v.name, enabled: v.enabled, public: v.public, repeat: v.repeat, start: v.start, minutes: Math.round((v.hours || 0) * 60), note: v.note,
        ...pickedTargets(dl), weekdays: [],
      };
      if (v.repeat === "once") body.date = v.date;
      if (v.repeat === "weekly") body.weekdays = pickedWeekdays(dl);
      if (v.repeat === "monthly") {
        if (v.mmode === "day") body.day = v.day;
        else Object.assign(body, { week: Number(v.week), weekdays: [Number(v.wday)], offset: v.offset });
      }
      try {
        const r = w.id ? await PUT(`/api/maintenance/${enc(w.id)}`, body) : await POST("/api/maintenance", body);
        toast(r.active_until ? `Gespeichert – läuft jetzt bis ${fmtTime(r.active_until)}.` : r.next ? `Gespeichert – nächstes Mal ${fmtTime(r.next, true)}.` : "Gespeichert.");
      } catch (err) {
        if (err.fields) {
          if (err.fields.minutes) err.fields.hours = err.fields.minutes;
          for (const k of ["week", "offset"]) if (err.fields[k] && v.mmode !== "week") delete err.fields[k];
          if (err.fields.weekdays && v.repeat === "monthly") err.fields.wday = err.fields.weekdays;
        }
        throw err;
      }
      await done();
    },
  });
  return d;
}

PAGES["/maintenance"] = async (el, token) => {
  const load = () => Promise.all([GET("/api/maintenance"), GET("/api/devices")]);
  let [mw, dv] = await load();
  if (token !== pageToken) return;
  const draw = () => {
    const devices = (dv.devices || []).slice().sort(byName);
    const names = Object.fromEntries(devices.map((d) => [d.id, d.name]));
    const list = mw.windows || [];
    el.innerHTML = pageHead("Wartungsfenster", "Geplante Wartung für Geräte und Ordner – einmalig oder wiederkehrend, z. B. für Updates und Neustarts.",
      `<button class="btn need-op" type="button" data-new>${icon("plus")} Wartungsfenster</button>`) +
      (list.length ? `<div class="panel flush"><div class="table-wrap"><table class="resp mw-table"><thead><tr><th>Name</th><th>Zeitplan</th><th>Gilt für</th><th>Status</th><th>Nächstes Mal</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
        ${list.map((w) => `<tr>
          <td data-l="Name"><b>${esc(w.name)}</b>${w.public ? ` ${pill("Statusseite", "blue")}` : ""}${w.note ? `<div class="muted small">${esc(w.note)}</div>` : ""}</td>
          <td data-l="Zeitplan">${esc(w.schedule)}</td>
          <td data-l="Gilt für">${windowTargets(w, names) || "—"}<div class="muted small">${w.matches} ${w.matches === 1 ? "Gerät" : "Geräte"}</div></td>
          <td data-l="Status">${windowState(w)}</td>
          <td data-l="Nächstes Mal" class="nowrap">${w.enabled && w.next ? esc(fmtTime(w.next, true)) : "—"}</td>
          <td class="actions-cell"><div class="flex nowrap need-op"><button class="ib" type="button" data-edit="${esc(w.id)}" title="Bearbeiten" aria-label="${esc(w.name)} bearbeiten">${icon("pencil")}</button><button class="ib" type="button" data-del="${esc(w.id)}" title="Löschen" aria-label="${esc(w.name)} löschen">${icon("trash")}</button></div></td>
        </tr>`).join("")}
        </tbody></table></div></div>`
        : `<div class="panel">${empty("Noch keine Wartungsfenster", "Lege z. B. ein Fenster für den Microsoft-Patchday an: monatlich am 2. Dienstag, 2 Tage Versatz, 22:00 Uhr, 4 Stunden – für den Ordner deiner Windows-Server.", `<button class="btn need-op" type="button" data-new2>${icon("plus")} Wartungsfenster anlegen</button>`, "wrench")}</div>`);
    const reload = async () => { [mw, dv] = await load(); if (token === pageToken) draw(); };
    qsa("[data-new], [data-new2]", el).forEach((b) => b.onclick = () => windowDialog(null, devices, dv.groups, reload));
    qsa("[data-edit]", el).forEach((b) => b.onclick = () => windowDialog(list.find((w) => w.id === b.dataset.edit), devices, dv.groups, reload));
    qsa("[data-del]", el).forEach((b) => b.onclick = async () => {
      const w = list.find((x) => x.id === b.dataset.del);
      if (!await confirmDialog({ title: `„${w.name}“ löschen?`, text: w.active_until > nowSec() ? "Das Fenster läuft gerade – die Wartung der Geräte endet damit sofort." : "" })) return;
      await run(b, async () => { await DEL(`/api/maintenance/${enc(w.id)}`); await reload(); }, "Wartungsfenster gelöscht.");
    });
  };
  draw();
};

// ---------- network scan ----------
const PORT_NAMES = { 22: "SSH", 53: "DNS", 80: "HTTP", 443: "HTTPS", 445: "SMB", 631: "IPP", 1433: "SQL Server", 3389: "RDP", 3493: "NUT",
  5001: "Synology", 5985: "WinRM", 8006: "Proxmox", 8007: "PBS", 8443: "UniFi", 9100: "JetDirect", 9419: "Veeam" };
const SCAN_TYPES = { opnsense: "OPNsense", unifi: "UniFi-Konsole", proxmox: "Proxmox VE", pbs: "Proxmox Backup Server", veeam: "Veeam", redfish: "Server-Hardware", nut: "USV (NUT)", snmp: "SNMP-Gerät", net: "Netzwerk-Checks" };

// scanPrefill is what the device dialog gets for a found host.
function scanPrefill(h) {
  const short = (h.name || "").split(".")[0];
  const pre = { name: short || h.label.replace(/^Weboberfläche „(.*)“$/, "$1"), host: h.ip };
  if (h.suggest === "snmp") pre.snmp = { version: "2c", port: 161, profile: h.profile || "auto", interfaces: [], oids: [] };
  if (h.suggest === "net") {
    pre.checks = [{ type: "ping", name: "Ping", target: "" }];
    if (h.port) {
      const scheme = h.port === 80 ? "http" : "https", port = h.port === 80 || h.port === 443 ? "" : `:${h.port}`;
      pre.checks.push({ type: "http", name: "Weboberfläche", target: `${scheme}://${h.ip}${port}/`, ignore_tls: scheme === "https" });
    }
  }
  return pre;
}

PAGES["/discover"] = async (el, token) => {
  let st = await GET("/api/scan");
  if (token !== pageToken) return;
  let filter = "new", timer = null;
  const poll = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (token !== pageToken) return;
      if (refreshPaused()) return poll();
      try { st = await GET("/api/scan"); } catch (e) { /* keep the last state */ }
      if (token === pageToken) draw();
    }, 1500);
  };
  // The form is drawn once: a running scan and the filters below redraw only what depends on them,
  // so what is typed stays.
  const defaults = () => st.defaults || [];
  el.innerHTML = pageHead("Netzwerk-Scan", "Sucht in den Netzen des Kunden nach Geräten, die noch nicht überwacht werden, und schlägt vor, wie sie überwacht werden können.") +
    `<div class="grid set-grid"><div class="panel"><div class="panel-head"><div class="panel-title">Netze durchsuchen</div></div>
        <form class="form" data-scan novalidate><div class="form-error" hidden></div><div class="form-grid">
          ${field({ name: "ranges", label: "Netze", type: "textarea", rows: 4, value: (st.ranges && st.ranges.length ? st.ranges : defaults()).join("\n"), mono: true, wide: true, placeholder: "192.168.1.0/24",
            hint: "Je Zeile ein Netz (192.168.1.0/24), ein Bereich (192.168.1.10-192.168.1.50) oder eine Adresse. Höchstens /22 je Netz, 4096 Adressen insgesamt." })}
          ${field({ name: "community", label: "SNMP-Community", value: st.community || "public", mono: true, hint: "Zum Erkennen von Druckern, Switches, USVs und NAS. Leer = ohne SNMP." })}
        </div>
        ${defaults().length ? `<p class="muted small">Netze der überwachten Geräte: ${defaults().map((d) => `<code>${esc(d)}</code>`).join(", ")} <button class="btn-link" type="button" data-defaults>übernehmen</button></p>` : `<p class="muted small">Noch keine Geräte mit Adresse – Netz von Hand eintragen.</p>`}
        <div data-progress></div>
        <div class="flex"><button class="btn" type="submit"></button></div></form></div>
        <div class="panel"><div class="panel-head"><div class="panel-title">So wird gesucht</div></div>
          <ul class="hint scan-how"><li>Ping an jede Adresse, dazu bekannte Ports: ${Object.entries(PORT_NAMES).map(([, n]) => esc(n)).join(", ")}.</li>
            <li>SNMP v2c mit der Community oben (Beschreibung und Hersteller).</li>
            <li>Titel und Zertifikat von Weboberflächen, Redfish bei Management-Controllern.</li>
            <li>Es wird nichts verändert und nirgends angemeldet. Ein /24-Netz dauert etwa eine Minute.</li>
            <li>Läuft dieser Server im Docker-Container, sieht er das Kundennetz nur, wenn er es auch für die Überwachung erreicht.</li></ul></div></div>
      <div data-result></div>`;
  const form = qs("[data-scan]", el), ranges = qs('[name="ranges"]', form), db = qs("[data-defaults]", form);
  const syncDefaults = () => { if (db) db.hidden = ranges.value.trim() === defaults().join("\n"); };
  ranges.oninput = syncDefaults;
  if (db) db.onclick = () => { ranges.value = defaults().join("\n"); syncDefaults(); ranges.focus(); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form), v = formValues(form);
    btn.disabled = true;
    try {
      showErrors(form, null);
      st = await POST("/api/scan", { ranges: String(v.ranges || "").split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean), community: v.community.trim() });
      toast("Scan gestartet.");
    } catch (err) { showErrors(form, err); }
    if (token === pageToken) draw();
  };
  const result = qs("[data-result]", el);
  const draw = () => {
    const hosts = st.hosts || [];
    const groups = { new: hosts.filter((h) => !h.device_id && !h.ignored && h.suggest), known: hosts.filter((h) => h.device_id), ignored: hosts.filter((h) => !h.device_id && (h.ignored || !h.suggest)) };
    const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
    const list = groups[filter];
    const portChips = (h) => (h.ports || []).map((p) => `<span class="mchip">${esc(PORT_NAMES[p] || p)}</span>`).join(" ") + (h.snmp ? ` <span class="mchip">SNMP</span>` : "") + (h.ping && !(h.ports || []).length ? ` <span class="mchip">Ping</span>` : "");
    const action = (h, i) => {
      if (h.device_id) return `Überwacht als <a href="/devices/${enc(h.device_id)}" data-go>${esc(h.device_name)}</a>`;
      let btn = "";
      if (h.suggest === "agent") btn = `<a class="btn sm" href="/agents" data-go>${icon("download")} Agent installieren</a>`;
      else if (h.suggest) btn = `<button class="btn sm" type="button" data-add="${i}" data-fk="add:${esc(h.ip)}">${icon("plus")} Als ${esc(SCAN_TYPES[h.suggest] || h.suggest)}</button>`;
      return `<div class="small">${esc(h.suggest_text)}</div>${btn ? `<div class="mt-xs">${btn}</div>` : ""}`;
    };
    const btn = qs('button[type="submit"]', form);
    btn.disabled = !!st.running;
    btn.innerHTML = `${icon("search")} ${st.running ? "Scan läuft …" : "Scan starten"}`;
    syncDefaults();
    const prog = qs("[data-progress]", form);
    prog.hidden = !st.running;
    prog.innerHTML = st.running ? `<div class="scan-run"><div class="pbar"><span style="width:${pct}%"></span></div><span class="small">${int(st.done)} von ${int(st.total)} Adressen geprüft …</span></div>` : "";
    const html = st.finished || hosts.length ? `<div class="panel flush"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Ergebnis</div>
          <div class="actions"><span class="muted small">${st.finished ? `${esc(fmtTime(st.finished, true))} · ${esc((st.ranges || []).join(", "))}` : ""}</span></div></div>
        <div class="rp-bar" style="padding:0 16px"><div class="seg" role="group" aria-label="Filter">
          <button type="button" data-f="new" aria-pressed="${filter === "new"}">Vorschläge (${groups.new.length})</button>
          <button type="button" data-f="known" aria-pressed="${filter === "known"}">Bereits überwacht (${groups.known.length})</button>
          <button type="button" data-f="ignored" aria-pressed="${filter === "ignored"}">Ignoriert (${groups.ignored.length})</button></div></div>
        ${list.length ? `<div class="table-wrap"><table class="resp scan-table"><thead><tr><th>Adresse</th><th>Erkannt als</th><th>Dienste</th><th>Vorschlag</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
          ${list.map((h) => { const i = hosts.indexOf(h); return `<tr>
            <td data-l="Adresse"><b class="mono">${esc(h.ip)}</b>${h.name ? `<div class="t-sub">${esc(h.name)}</div>` : ""}</td>
            <td data-l="Erkannt als"><b>${esc(h.label)}</b>${h.detail && h.detail !== h.label ? `<div class="t-sub">${esc(h.detail)}</div>` : ""}${h.cert ? `<div class="t-sub">${icon("lock", "ic-inline")}${esc(h.cert)}</div>` : ""}</td>
            <td data-l="Dienste" class="scan-ports">${portChips(h)}</td>
            <td data-l="Vorschlag">${action(h, i)}</td>
            <td class="actions-cell">${h.device_id ? "" : `<button class="ib" type="button" data-ign="${i}" data-fk="ign:${esc(h.ip)}" title="${h.ignored ? "Wieder vorschlagen" : "Ignorieren"}" aria-label="${esc(h.ip)} ${h.ignored ? "wieder vorschlagen" : "ignorieren"}">${icon(h.ignored ? "restore" : "eye-off")}</button>`}</td></tr>`; }).join("")}
          </tbody></table></div>`
          : `<div style="padding:0 16px 16px">${empty(filter === "new" ? "Keine neuen Vorschläge" : filter === "known" ? "Nichts davon überwacht" : "Nichts ignoriert", filter === "new" ? "Alles, was der Scan gefunden hat, wird schon überwacht oder ist ignoriert." : "", "", "search")}</div>`}
      </div>` : "";
    keepView(result, () => { result.innerHTML = html; });
    qsa("[data-f]", result).forEach((b) => b.onclick = () => { filter = b.dataset.f; draw(); });
    qsa("[data-add]", result).forEach((b) => b.onclick = () => {
      const h = hosts[+b.dataset.add];
      deviceForm(null, h.suggest, async () => { st = await GET("/api/scan"); if (token === pageToken) draw(); }, scanPrefill(h));
    });
    qsa("[data-ign]", result).forEach((b) => b.onclick = () => {
      const h = hosts[+b.dataset.ign];
      run(b, async () => { st = await POST("/api/scan/ignore", { ip: h.ip, ignored: !h.ignored }); draw(); }, h.ignored ? "Wird wieder vorgeschlagen." : "Ignoriert.");
    });
    if (st.running) poll();
  };
  draw();
};

// ---------- status page ----------
const SP_MODES = [
  ["outage", "Nur Ausfälle", "Gestört, wenn ein Gerät nicht erreichbar ist oder sein Agent schweigt (Netzwerk-Checks: wenn einer kritisch ist). Fehlen nur einige Geräte: „Teilweise gestört“."],
  ["all", "Alle Probleme", "Jeder kritische Alarm gilt als Störung, jede Warnung als Einschränkung – z. B. auch ein gestoppter Dienst oder eine gestörte Replikation."],
];

// scRefText describes a check selection that the picker cannot show as a box (all devices or
// a pattern, e.g. from a template).
function scRefText(r, names) {
  const what = r.group && r.key ? `Gruppe „${r.group}“, ${r.key}` : r.group ? `Gruppe „${r.group}“` : r.key;
  return `${what} – ${r.device ? names[r.device] || r.device : "auf allen Geräten"}`;
}
const SC_DOT = { ok: "green", warn: "amber", crit: "rose" };
const scRefLabel = (cp, names) => {
  const refs = cp.checks || [];
  if (!refs.length) return "";
  const groups = [...new Set(refs.filter((r) => r.group).map((r) => r.group))];
  const keys = refs.filter((r) => !r.group).length;
  return [groups.length ? `Gruppe ${groups.map((g) => `„${g}“`).join(", ")}` : "", keys ? `${keys} ${keys === 1 ? "Check" : "Checks"}` : ""].filter(Boolean).join(" · ");
};

// statusComponentDialog creates (cp = null) or edits a service of the status page: its
// devices and folders and, optionally, only some of their checks.
function statusComponentDialog(cp, devices, groups, save) {
  cp = cp || { mode: "outage", devices: [], folders: [], checks: [] };
  const names = Object.fromEntries(devices.map((d) => [d.id, d.name]));
  const refs = cp.checks || [];
  // selections the boxes show: a group or an exact key of one device
  const boxable = (r) => r.device && ((r.group && !r.key) || (r.key && !r.group && !r.key.includes("*")));
  let extra = refs.filter((r) => !boxable(r));
  const sel = new Set(refs.filter(boxable).map((r) => (r.group ? `g|${r.device}|${r.group}` : `k|${r.device}|${r.key}`)));
  const pickHTML = `<span class="fl">Was zählt?</span>
    <div class="seg" role="group" aria-label="Was zählt"><button type="button" data-scm="all" aria-pressed="${!refs.length}">Ganze Geräte</button><button type="button" data-scm="pick" aria-pressed="${!!refs.length}">Nur ausgewählte Checks</button></div>
    <span class="hint" data-scm-hint></span>
    <div data-sc-extra></div><div class="pick-list sc-pick" data-sc-checks hidden></div><span class="err" hidden></span>`;
  return formDialog({
    title: cp.name ? `Dienst „${cp.name}“` : "Neuer Dienst", ic: "globe",
    text: "Ein Dienst fasst zusammen, was deine Kunden als eine Sache kennen – z. B. „E-Mail“ oder „Windows-Anmeldung“. Auf der Statusseite stehen nur Name und Beschreibung, nie Geräte oder Checks.",
    fields: [
      { name: "name", label: "Name", value: cp.name, required: true, placeholder: "z. B. Dateiablage", wide: true },
      { name: "note", label: "Beschreibung (optional)", value: cp.note, placeholder: "z. B. Laufwerke S: und P:", wide: true },
      { name: "mode", label: "Als gestört zeigen bei", type: "radio", value: cp.mode, options: SP_MODES },
      { type: "html", name: "targets", wide: true, html: targetPicker(devices, groups, targetSet(cp), "Geräte dahinter") },
      { type: "html", name: "checks", wide: true, html: pickHTML },
    ],
    onMount: (dl) => {
      bindTargetPicker(dl);
      let mode = refs.length ? "pick" : "all", seq = 0, timer = null, loaded = false;
      const box = qs("[data-sc-checks]", dl), hint = qs("[data-scm-hint]", dl);
      const remember = () => qsa("[data-scc]:checked, [data-scg]:checked", box).forEach((x) => sel.add(x.dataset.scc || x.dataset.scg));
      const drawExtra = () => {
        qs("[data-sc-extra]", dl).innerHTML = mode === "pick" && extra.length ? `<div class="sc-extra">${extra.map((r, i) => `<span class="mchip">${esc(scRefText(r, names))} <button class="ib xs" type="button" data-sc-x="${i}" title="Entfernen" aria-label="Auswahl entfernen">${icon("x")}</button></span>`).join("")}</div>` : "";
        qsa("[data-sc-x]", dl).forEach((b) => b.onclick = () => { extra = extra.filter((_, k) => k !== +b.dataset.scX); drawExtra(); });
      };
      const sync = () => qsa("[data-scg]", box).forEach((g) => qsa(`[data-scc][data-in="${CSS.escape(g.dataset.scg)}"]`, box).forEach((c) => { c.disabled = g.checked; if (g.checked) c.checked = true; }));
      const load = async () => {
        const my = ++seq;
        remember();
        loaded = false;
        const t = pickedTargets(dl);
        if (!t.devices.length && !t.folders.length) { box.innerHTML = `<span class="muted small">Erst oben Geräte oder Ordner wählen.</span>`; return; }
        box.innerHTML = `<span class="spinner"></span>`;
        let r;
        try { r = await GET(`/api/statuspages/checks?devices=${enc(t.devices.join(","))}&folders=${enc(t.folders.join(","))}`); }
        catch (e) {
          if (my !== seq) return;
          box.innerHTML = callout("red", "Die Checks konnten nicht geladen werden", `${esc(e.message)}<br>Die bisherige Auswahl bleibt erhalten.`, `<button class="btn gray sm" type="button" data-sc-retry>${icon("refresh")} Erneut versuchen</button>`);
          qs("[data-sc-retry]", box).onclick = load;
          return;
        }
        if (my !== seq) return;
        // Selections from templates (a group on every device, a pattern like net:*) become ticks
        // on the devices listed; only what matches nothing stays a chip.
        extra = extra.filter((x) => {
          let hit = false;
          for (const d of r.devices || []) {
            if (x.device && x.device !== d.id) continue;
            if (x.group && !x.key) {
              if (d.checks.some((c) => c.group === x.group)) { sel.add(`g|${d.id}|${x.group}`); hit = true; }
              continue;
            }
            for (const c of d.checks) {
              if ((!x.key || evGlob(x.key, c.key)) && (!x.group || c.group === x.group)) { sel.add(`k|${d.id}|${c.key}`); hit = true; }
            }
          }
          return !hit;
        });
        drawExtra();
        box.innerHTML = (r.devices || []).map((d) => {
          const byGroup = {};
          for (const c of d.checks) (byGroup[c.group || "Sonstiges"] ||= []).push(c);
          return `<div class="sc-dev"><div class="sc-dev-name">${esc(d.name)}</div>${Object.entries(byGroup).map(([g, cs]) => {
            const gk = `g|${d.id}|${g}`;
            return `<div class="sc-grp"><label class="check"><input type="checkbox" data-scc-g data-scg="${esc(gk)}" ${sel.has(gk) ? "checked" : ""}><span><b>${esc(g)}</b> <span class="muted small">ganze Gruppe, auch neue Checks</span></span></label>
              <div class="sc-chks">${cs.map((c) => { const ck = `k|${d.id}|${c.key}`; return `<label class="check sc-chk"><input type="checkbox" data-scc="${esc(ck)}" data-in="${esc(gk)}" ${sel.has(ck) ? "checked" : ""}><span><span class="dot ${SC_DOT[c.state] || ""}"></span> ${esc(c.name)}</span></label>`; }).join("")}</div></div>`;
          }).join("")}${d.checks.length ? "" : `<span class="muted small">Noch keine Checks – erst nach der ersten Abfrage.</span>`}</div>`;
        }).join("") || `<span class="muted small">Keine aktiven Geräte.</span>`;
        qsa("[data-scg]", box).forEach((g) => g.addEventListener("change", () => { if (!g.checked) sel.delete(g.dataset.scg); else sel.add(g.dataset.scg); sync(); }));
        qsa("[data-scc]", box).forEach((c) => c.addEventListener("change", () => { if (!c.checked) sel.delete(c.dataset.scc); }));
        sync();
        loaded = true;
      };
      const show = () => {
        qsa("[data-scm]", dl).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.scm === mode)));
        box.hidden = mode !== "pick";
        hint.textContent = mode === "pick" ? "Nur diese Checks zählen. Ist ein Gerät nicht erreichbar, zählt es trotzdem als Ausfall. Eine ganze Gruppe nimmt auch später neue Checks mit." : "Jedes Gerät zählt als Ganzes.";
        drawExtra();
        if (mode === "pick") load();
      };
      qsa("[data-scm]", dl).forEach((b) => b.onclick = () => { mode = b.dataset.scm; show(); });
      qsa("[data-t]", dl).forEach((x) => x.addEventListener("change", () => { if (mode === "pick") { clearTimeout(timer); timer = setTimeout(load, 300); } }));
      dl._scPicked = () => {
        if (mode !== "pick") return [];
        const ks = loaded ? [...qsa("[data-scg]:checked", box).map((g) => g.dataset.scg), ...qsa("[data-scc]:checked:not(:disabled)", box).map((c) => c.dataset.scc)] : [...sel];
        const out = [...extra];
        for (const k of ks) {
          const [kind, device, ...rest] = k.split("|");
          out.push(kind === "g" ? { device, group: rest.join("|") } : { device, key: rest.join("|") });
        }
        if (!out.length) throw Object.assign(new Error("Bitte die markierten Felder prüfen."), { fields: { checks: "Mindestens einen Check oder eine Gruppe wählen – oder „Ganze Geräte“." } });
        return out;
      };
      show();
    },
    submit: (v, dl) => save({ ...cp, name: v.name, note: v.note, mode: v.mode, ...pickedTargets(dl), checks: dl._scPicked() }),
  });
}

// statusTemplateDialog adds a ready-made service.
function statusTemplateDialog(pageId, templates, done) {
  const ready = templates.filter((t) => t.ready), notReady = templates.filter((t) => !t.ready);
  return formDialog({
    title: "Dienst aus Vorlage", ic: "sparkles", button: "Hinzufügen",
    text: "Vorlagen suchen sich die passenden Geräte selbst – oder legen die Überwachung an, die es dafür noch nicht gibt.",
    fields: [
      { name: "tpl", type: "radio", value: (ready[0] || {}).id, options: ready.map((t) => [t.id, t.name, `${t.text} ${t.hint}`]) },
      { name: "url", label: "Adresse der Webseite", value: "", mono: true, placeholder: "https://www.example.com", wide: true },
      ...(notReady.length ? [{ type: "html", name: "later", wide: true, html: `<span class="fl">Noch nicht möglich</span><ul class="hint sc-later">${notReady.map((t) => `<li><b>${esc(t.name)}:</b> ${esc(t.hint)}</li>`).join("")}</ul>` }] : []),
    ],
    onMount: (dl) => {
      const show = () => { qs('[data-field="url"]', dl).hidden = (formValues(qs("form", dl)).tpl !== "website"); };
      qsa('[name="tpl"]', dl).forEach((x) => x.addEventListener("change", show));
      show();
    },
    submit: async (v) => {
      const r = await POST(`/api/statuspages/${enc(pageId)}/template`, { id: v.tpl, url: v.tpl === "website" ? v.url : "" });
      toast(r.message || "Dienst angelegt.");
      await done(r);
    },
  });
}

// ST_RANGES: the periods a status page can show.
const ST_RANGES = [["1h", "Letzte Stunde"], ["24h", "Letzte 24 Stunden"], ["30d", "Letzte 30 Tage"]];
const stRange = (k) => (ST_RANGES.find(([x]) => x === k) || ST_RANGES[2])[1];

// statusPageNew creates a status page, empty or with the services and texts of another one.
function statusPageNew(pages, cur, done) {
  const free = ["30d", "24h", "1h"].find((k) => !pages.some((p) => p.range === k)) || "30d";
  return formDialog({
    title: "Neue Statusseite", ic: "globe", button: "Anlegen", cls: "",
    text: "Jede Statusseite hat ihren eigenen Link, ihre eigenen Dienste und ihren eigenen Zeitraum.",
    fields: [
      { name: "range", label: "Zeitraum", type: "select", value: free, options: ST_RANGES, wide: true },
      { name: "name", label: "Name", value: "", placeholder: "Leer = wie der Zeitraum", wide: true, hint: "Nur für dich, steht nicht auf der Seite." },
      ...(pages.length ? [{ name: "from", label: "Dienste und Texte", type: "select", value: cur, options: [...pages.map((p) => [p.id, `Kopie von „${p.name}“`]), ["", "Leere Seite"]], wide: true, hint: "Die Kopie ist danach eigenständig: Änderungen an einer Seite gelten nicht für die andere." }] : []),
    ],
    submit: async (v) => {
      const src = v.from ? (await GET(`/api/statuspages/${enc(v.from)}`)).page : {};
      const r = await POST("/api/statuspages", { title: src.title, intro: src.intro, notice: src.notice, notice_level: src.notice_level, components: src.components || [],
        name: v.name.trim() || stRange(v.range), range: v.range, enabled: false });
      toast("Statusseite angelegt – noch ausgeschaltet.");
      done(r);
    },
  });
}

PAGES["/statuspage"] = async (el, token) => {
  const [list, dv] = await Promise.all([GET("/api/statuspages"), GET("/api/devices")]);
  if (token !== pageToken) return;
  const devices = (dv.devices || []).slice().sort(byName);
  const names = Object.fromEntries(devices.map((d) => [d.id, d.name]));
  let data = null;
  const url = () => `/api/statuspages/${enc(data.page.id)}`;
  // show draws the answer of a page; the address keeps the selected one
  const show = (r) => {
    if (token !== pageToken) return;
    data = r;
    history.replaceState({}, "", "/statuspage?page=" + enc(r.page.id));
    draw();
  };
  const intro = "Öffentliche Seiten für deine Kunden: ob ihre Dienste laufen, wie die letzte Zeit aussah und welche Wartung ansteht – ohne Gerätenamen, Adressen oder Details.";
  const drawEmpty = () => {
    history.replaceState({}, "", "/statuspage");
    el.innerHTML = pageHead("Statusseiten", intro) + empty("Noch keine Statusseite", "Lege eine Seite an und wähle, ob sie die letzte Stunde, die letzten 24 Stunden oder die letzten 30 Tage zeigt.", `<button class="btn" type="button" data-sp-new>${icon("plus")} Statusseite anlegen</button>`, "globe");
    qs("[data-sp-new]", el).onclick = () => statusPageNew([], "", show);
  };
  // put stores the page with changed components (idx: the edited one, for its field errors).
  const put = async (body, idx) => {
    try { data = await PUT(url(), body); }
    catch (err) { throw idx === undefined ? err : stripErr(err, `components.${idx}`); }
    if (token === pageToken) draw();
  };
  const saveComponents = (list, idx) => put({ ...data.page, components: list }, idx);
  const draw = () => {
    const p = data.page, comps = p.components || [], pages = data.pages || [];
    const link = data.url || location.origin + data.path;
    el.innerHTML = pageHead("Statusseiten", intro,
      `${p.enabled ? `<a class="btn gray" href="${esc(link)}" target="_blank" rel="noopener">${icon("external")} Statusseite öffnen</a>` : ""}<button class="btn" type="button" data-sp-new>${icon("plus")} Neue Statusseite</button>`) +
      `<div class="tabs sp-tabs" role="tablist" aria-label="Statusseiten">${pages.map((x) => `<button type="button" role="tab" data-sp="${esc(x.id)}" aria-selected="${x.id === p.id}" tabindex="${x.id === p.id ? 0 : -1}"><span class="dot ${x.enabled ? "green" : ""}"></span>${esc(x.name)}${x.name === stRange(x.range) ? "" : ` <span class="muted small">${esc(stRange(x.range))}</span>`}<span class="sr-only">${x.enabled ? " (öffentlich)" : " (aus)"}</span></button>`).join("")}</div>` +
      `<div class="grid set-grid"><div>
        <div class="panel"><div class="panel-head"><div class="panel-title">Seite</div><div class="actions">${p.enabled ? pill("Öffentlich", "green", true) : pill("Aus")}<button class="ib" type="button" data-sp-del title="Statusseite löschen" aria-label="Statusseite ${esc(p.name)} löschen">${icon("trash")}</button></div></div>
          <form class="form" data-spform novalidate><div class="form-error" hidden></div>
            <div class="form-grid">
              ${field({ name: "enabled", label: "Statusseite einschalten", type: "checkbox", value: p.enabled, wide: true, hint: "Wer den Link kennt, sieht die Seite – ohne Anmeldung. Ausgeschaltet zeigt der Link nichts an." })}
              ${field({ name: "range", label: "Zeitraum", type: "select", value: p.range, options: ST_RANGES, hint: "Für den Verlauf und die Verfügbarkeit der Dienste." })}
              ${field({ name: "name", label: "Name", value: p.name, required: true, hint: "Nur für dich, steht nicht auf der Seite." })}
              ${field({ name: "title", label: "Überschrift", value: p.title, placeholder: state.instance || "Systemstatus", wide: true, hint: "Leer = der Instanzname." })}
              ${field({ name: "intro", label: "Einleitung (optional)", type: "textarea", rows: 2, value: p.intro, placeholder: "z. B. Bei Störungen erreichen Sie uns unter 0123 456789.", wide: true })}
              ${field({ name: "notice", label: "Aktueller Hinweis (optional)", type: "textarea", rows: 3, value: p.notice, placeholder: "z. B. Der Internetanbieter hat eine Störung. Wir sind dran und melden uns.", wide: true, hint: p.notice_at ? `Steht seit ${fmtTime(p.notice_at, true)} oben auf der Seite. Leeren, um ihn zu entfernen.` : "Steht oben auf der Seite, bis du ihn wieder leerst." })}
              ${field({ name: "notice_level", label: "Art des Hinweises", type: "select", value: p.notice_level || "info", options: [["info", "Hinweis"], ["warn", "Einschränkung"], ["crit", "Störung"]] })}
              ${field({ type: "html", name: "components", wide: true, html: `<span class="err" hidden></span>` })}
            </div>
            <div class="flex"><button class="btn" type="submit">Speichern</button></div>
          </form>
          <div class="section mt"><div class="section-title">Link</div>
            ${codeBlock(link)}<div class="flex mt"><button class="btn gray sm" type="button" data-rotate>${icon("refresh")} Neuer Link</button><span class="muted small">Macht den bisherigen Link ungültig.</span></div>
          </div></div>
        <div class="panel"><div class="panel-head"><div class="panel-title">Dienste</div><div class="actions"><button class="btn gray sm" type="button" data-sc-tpl>${icon("sparkles")} Vorlage</button><button class="btn sm" type="button" data-sc-new>${icon("plus")} Dienst</button></div></div>
          ${comps.length ? `<p class="panel-intro">In dieser Reihenfolge auf der Seite. Wartungsfenster erscheinen dort, wenn sie „Auf der Statusseite ankündigen“ haben (<a href="/maintenance" data-go>Wartungsfenster</a>).</p>
            ${comps.map((c, i) => `<div class="spc-row"><div class="grow"><b>${esc(c.name)}</b> ${pill(c.mode === "all" ? "Alle Probleme" : "Nur Ausfälle")}${c.note ? `<div class="muted small">${esc(c.note)}</div>` : ""}<div class="small">${windowTargets(c, names) || "—"}${(c.checks || []).length ? ` · <span class="muted">nur ${esc(scRefLabel(c, names))}</span>` : ""}</div></div>
              <div class="flex nowrap"><button class="ib spc-up" type="button" data-sc-up="${i}" title="Nach oben" aria-label="${esc(c.name)} nach oben" ${i === 0 ? "disabled" : ""}>${icon("chevron-down")}</button><button class="ib" type="button" data-sc-down="${i}" title="Nach unten" aria-label="${esc(c.name)} nach unten" ${i === comps.length - 1 ? "disabled" : ""}>${icon("chevron-down")}</button>
              <button class="ib" type="button" data-sc-edit="${i}" title="Bearbeiten" aria-label="${esc(c.name)} bearbeiten">${icon("pencil")}</button><button class="ib" type="button" data-sc-del="${i}" title="Löschen" aria-label="${esc(c.name)} löschen">${icon("trash")}</button></div></div>`).join("")}`
            : empty("Noch keine Dienste", "Lege an, was deine Kunden kennen – z. B. „E-Mail“, „Dateiablage“ oder „Internet“ – und ordne die Geräte dahinter zu.", `<div class="flex"><button class="btn" type="button" data-sc-tpl2>${icon("sparkles")} Aus Vorlage</button><button class="btn gray" type="button" data-sc-new2>${icon("plus")} Dienst anlegen</button></div>`, "globe")}
        </div></div>
        <div class="panel"><div class="panel-head"><div class="panel-title">Vorschau</div></div>
          <p class="panel-intro">So sieht es gerade aus. Die Zahl der Geräte siehst nur du.</p>
          <div class="stp-preview" data-sp-preview></div></div>
      </div>`;
    bindCopy(el);
    if (window.PK95Status) window.PK95Status.render(qs("[data-sp-preview]", el), data.preview, { preview: true });
    formSubmit(qs("[data-spform]", el), async (v) => {
      await put({ ...p, enabled: v.enabled, name: v.name, range: v.range, title: v.title, intro: v.intro, notice: v.notice, notice_level: v.notice_level, components: comps });
      toast(v.enabled ? "Gespeichert – die Statusseite ist über ihren Link erreichbar." : "Gespeichert.");
    });
    qsa("[data-sp]", el).forEach((b) => {
      b.onclick = () => { if (b.dataset.sp !== p.id) run(b, async () => { show(await GET(`/api/statuspages/${enc(b.dataset.sp)}`)); const n = qs('.sp-tabs [aria-selected="true"]', el); if (n) n.focus(); }); };
      b.onkeydown = (e) => {
        const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], all = qsa("[data-sp]", el);
        if (d) { e.preventDefault(); all[(all.indexOf(b) + d + all.length) % all.length].click(); }
      };
    });
    qs("[data-sp-new]", el).onclick = () => statusPageNew(pages, p.id, show);
    const del = qs("[data-sp-del]", el);
    del.onclick = async () => {
      if (!await confirmDialog({ title: `Statusseite „${p.name}“ löschen?`, text: "Ihr Link funktioniert danach nicht mehr. Die Geräte und ihre Daten bleiben." })) return;
      await run(del, async () => {
        await DEL(url());
        const rest = pages.filter((x) => x.id !== p.id);
        if (rest.length) show(await GET(`/api/statuspages/${enc(rest[0].id)}`)); else if (token === pageToken) drawEmpty();
      }, "Statusseite gelöscht.");
    };
    const rot = qs("[data-rotate]", el);
    rot.onclick = async () => {
      if (!await confirmDialog({ title: "Neuen Link erzeugen?", text: "Der bisherige Link funktioniert danach nicht mehr – wer ihn hat, braucht den neuen.", button: "Neuer Link", tone: "", ic: "refresh" })) return;
      await run(rot, async () => { show(await POST(url() + "/token", {})); }, "Neuer Link erzeugt.");
    };
    const edit = (i) => statusComponentDialog(i === undefined ? null : comps[i], devices, dv.groups, async (c) => {
      const list = comps.slice();
      if (i === undefined) list.push(c); else list[i] = c;
      await saveComponents(list, i === undefined ? list.length - 1 : i);
      toast("Dienst gespeichert.");
    });
    qsa("[data-sc-new], [data-sc-new2]", el).forEach((b) => b.onclick = () => edit());
    qsa("[data-sc-tpl], [data-sc-tpl2]", el).forEach((b) => b.onclick = () => statusTemplateDialog(p.id, data.templates || [], async (r) => show(r)));
    qsa("[data-sc-edit]", el).forEach((b) => b.onclick = () => edit(+b.dataset.scEdit));
    const move = (i, j) => { const list = comps.slice(); [list[i], list[j]] = [list[j], list[i]]; return saveComponents(list); };
    qsa("[data-sc-up]", el).forEach((b) => b.onclick = () => run(b, () => move(+b.dataset.scUp, +b.dataset.scUp - 1)));
    qsa("[data-sc-down]", el).forEach((b) => b.onclick = () => run(b, () => move(+b.dataset.scDown, +b.dataset.scDown + 1)));
    qsa("[data-sc-del]", el).forEach((b) => b.onclick = async () => {
      const i = +b.dataset.scDel;
      if (!await confirmDialog({ title: `„${comps[i].name}“ löschen?`, text: "Der Dienst verschwindet von der Statusseite." })) return;
      await run(b, () => saveComponents(comps.filter((_, k) => k !== i)), "Dienst gelöscht.");
    });
  };
  const want = new URLSearchParams(location.search).get("page"), all = list.pages || [];
  if (!all.length) return drawEmpty();
  show(await GET(`/api/statuspages/${enc((all.find((x) => x.id === want) || all[0]).id)}`));
};

// ---------- notification rules ----------
const NR_KINDS = [["reach", "Erreichbarkeit"], ["checks", "Checks"], ["updates", "Updates"], ["events", "Systemprotokolle"], ["backups", "Sicherungen"]];

// nrTargets renders the folders and devices of a rule ("Alle Geräte" when none).
function nrTargets(r, names) {
  const parts = [...(r.folders || []).map((f) => `<span class="nowrap">${icon("folder", "ic-inline")}${esc(f)}</span>`), ...(r.devices || []).map((id) => esc(names[id] || id))];
  return parts.length ? parts.join(", ") : "<b>Alle Geräte</b>";
}
function nrWays(mail, mailTo, tg, hook, defMail) {
  const w = [];
  if (mail) w.push(`E-Mail an ${esc(mailTo || defMail || "die Empfänger oben")}`);
  if (tg) w.push("Telegram");
  if (hook) w.push("Push");
  return w.join(" · ");
}

// notifyRuleDialog creates (r = null) or edits a notification rule.
function notifyRuleDialog(r, { devices, groups, channels, done }) {
  r = r || { enabled: true, devices: [], folders: [], kinds: [], min_severity: "warn", mail: !!channels.mail, telegram: !!channels.telegram, hook: false,
    repeat_minutes: 0, escalate_minutes: 0, quiet_start: "", quiet_end: "", quiet_days: [], digest: true };
  const folders = allFolders(groups);
  const sel = new Set([...(r.folders || []).map((f) => "f:" + f), ...(r.devices || []).map((id) => "d:" + id)]);
  const items = [...folders.map((f) => ["f:" + f, f, "", true]), ...devices.map((d) => ["d:" + d.id, d.name, d.group || "", false])];
  const kinds = r.kinds && r.kinds.length ? r.kinds : NR_KINDS.map(([k]) => k);
  const quiet = !!r.quiet_start;
  const off = (on) => (on ? "" : ' <span class="muted small">(oben ausgeschaltet)</span>');
  const sec = (name, title, hint = "") => ({ type: "html", name, wide: true, html: `<div class="section-title nr-sec">${esc(title)}</div>${hint ? `<span class="hint">${hint}</span>` : ""}` });
  const html = (name, h) => ({ type: "html", name, wide: true, html: h });
  return formDialog({
    title: r.id ? `Regel „${r.name}“` : "Neue Benachrichtigungsregel", ic: "bell",
    text: "Jede passende Regel schickt ihre Meldung; wer über mehrere Regeln dran ist, bekommt sie nur einmal.",
    fields: [
      { name: "name", label: "Name", value: r.name, required: true, wide: true, placeholder: "z. B. Server an IT, nachts nur kritisch" },
      sec("s1", "Wofür"),
      html("targets", `<span class="fl">Geräte und Ordner <span class="muted small" data-tcount></span></span>
        <input type="search" data-tfind placeholder="Ordner oder Gerät suchen …" aria-label="Ordner oder Gerät suchen">
        <div class="pick-list mw-pick">${items.map(([k, l, sub, isF]) => `<label class="check" data-tl="${esc((l + " " + sub).toLowerCase())}"><input type="checkbox" data-t="${esc(k)}" ${sel.has(k) ? "checked" : ""}><span>${isF ? icon("folder", "ic-inline") : ""}<b>${esc(l)}</b>${sub && !isF ? ` <span class="muted small">${esc(sub)}</span>` : ""}${isF ? ' <span class="muted small">mit Unterordnern</span>' : ""}</span></label>`).join("")}</div>
        <span class="hint">Nichts gewählt = alle Geräte. Ein Ordner gilt auch für Geräte, die später hineinkommen.</span><span class="err" hidden></span>`),
      html("kinds", `<span class="fl">Welche Alarme</span><div class="wd-chips">${NR_KINDS.map(([k, l]) => `<label class="wd-chip"><input type="checkbox" data-kind value="${k}" ${kinds.includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div><span class="err" hidden></span>`),
      { name: "min_severity", label: "Ab", type: "select", value: r.min_severity || "warn", options: [["warn", "Warnung"], ["crit", "Nur kritisch"]] },
      sec("s2", "Wohin"),
      html("channels", `<div class="nr-ways"><label class="check"><input type="checkbox" name="mail" ${r.mail ? "checked" : ""}><span>E-Mail${off(channels.mail)}</span></label>
        <label class="check"><input type="checkbox" name="telegram" ${r.telegram ? "checked" : ""}><span>Telegram${off(channels.telegram)}</span></label>
        <label class="check"><input type="checkbox" name="hook" ${r.hook ? "checked" : ""}><span>Push (ntfy, Gotify, Webhook)${off(channels.hook)}</span></label></div><span class="err" hidden></span>`),
      { name: "mail_to", label: "E-Mail-Empfänger", value: r.mail_to, wide: true, placeholder: channels.mail_to || "it@example.org", hint: "Mehrere mit Komma. Leer = die Empfänger oben." },
      { name: "repeat_minutes", label: "Erinnern alle (Min.)", type: "number", min: 0, max: 10080, value: r.repeat_minutes || 0, hint: "Solange offen und nicht quittiert. 0 = nie." },
      sec("s3", "Eskalation", "Wird ein Alarm nicht rechtzeitig quittiert, geht er einmal zusätzlich an diese Empfänger."),
      { name: "escalate_minutes", label: "Nach (Min.) ohne Quittung", type: "number", min: 0, max: 10080, value: r.escalate_minutes || 0, hint: "0 = keine Eskalation." },
      { name: "escalate_mail_to", label: "An E-Mail", value: r.escalate_mail_to, placeholder: "chef@example.org" },
      html("esc_ways", `<div class="nr-ways"><label class="check"><input type="checkbox" name="escalate_telegram" ${r.escalate_telegram ? "checked" : ""}><span>Auch per Telegram</span></label>
        <label class="check"><input type="checkbox" name="escalate_hook" ${r.escalate_hook ? "checked" : ""}><span>Auch per Push</span></label></div>`),
      sec("s4", "Ruhezeit", "Zum Beispiel nachts: Meldungen dieser Regel werden zurückgehalten und am Ende der Ruhezeit in einer Zusammenfassung geschickt – mit allen Alarmen und ob sie schon wieder behoben sind."),
      { name: "quiet", label: "Ruhezeit", type: "checkbox", value: quiet, wide: true },
      { name: "quiet_start", label: "Von", type: "time", value: r.quiet_start || "22:00" },
      { name: "quiet_end", label: "Bis", type: "time", value: r.quiet_end || "07:00" },
      html("quiet_days", `<span class="fl">Beginnt am</span><div class="wd-chips">${WDAYS.map(([d, sh, l]) => `<label class="wd-chip" title="${l}"><input type="checkbox" data-qd value="${d}" ${!(r.quiet_days || []).length || r.quiet_days.includes(d) ? "checked" : ""}><span>${sh}</span></label>`).join("")}</div>
        <span class="hint">Z. B. nur Fr und Sa abwählen, wenn am Wochenende jemand Bereitschaft hat. Eine Ruhezeit über Mitternacht zählt zum Tag, an dem sie beginnt.</span><span class="err" hidden></span>`),
      { name: "digest", label: "Zusammenfassung am Ende der Ruhezeit", type: "checkbox", value: quiet ? r.digest : true, wide: true, hint: "Ohne Alarme kommt keine Zusammenfassung." },
      { name: "quiet_critical", label: "Kritische Alarme trotzdem sofort", type: "checkbox", value: r.quiet_critical, wide: true, hint: "z. B. ein Server ist nicht erreichbar." },
      { name: "enabled", label: "Aktiv", type: "checkbox", value: r.enabled !== false, wide: true },
    ],
    onMount: (dl) => {
      const f = qs("form", dl);
      const show = () => {
        const v = formValues(f);
        for (const k of ["quiet_start", "quiet_end", "quiet_days", "digest", "quiet_critical"]) qs(`[data-field="${k}"]`, dl).hidden = !v.quiet;
        for (const k of ["escalate_mail_to", "esc_ways"]) qs(`[data-field="${k}"]`, dl).hidden = !(v.escalate_minutes > 0);
        qs('[data-field="mail_to"]', dl).hidden = !v.mail;
      };
      qsa('[name="quiet"], [name="escalate_minutes"], [name="mail"]', dl).forEach((x) => x.addEventListener("input", show));
      show();
      const count = () => { const n = qsa("[data-t]:checked", dl).length; qs("[data-tcount]", dl).textContent = n ? `(${n} gewählt)` : "(alle)"; };
      qsa("[data-t]", dl).forEach((x) => x.addEventListener("change", count));
      count();
      qs("[data-tfind]", dl).addEventListener("input", (e) => {
        const q = e.target.value.trim().toLowerCase();
        qsa("[data-tl]", dl).forEach((l) => { l.hidden = q && !l.dataset.tl.includes(q); });
      });
    },
    submit: async (v, dl) => {
      const picked = qsa("[data-t]:checked", dl).map((x) => x.dataset.t);
      const body = {
        name: v.name, enabled: v.enabled, min_severity: v.min_severity,
        folders: picked.filter((k) => k.startsWith("f:")).map((k) => k.slice(2)), devices: picked.filter((k) => k.startsWith("d:")).map((k) => k.slice(2)),
        kinds: qsa("[data-kind]:checked", dl).map((x) => x.value),
        mail: v.mail, mail_to: v.mail ? v.mail_to : "", telegram: v.telegram, hook: v.hook, repeat_minutes: v.repeat_minutes,
        escalate_minutes: v.escalate_minutes, escalate_mail_to: v.escalate_mail_to, escalate_telegram: v.escalate_telegram, escalate_hook: v.escalate_hook,
        quiet_start: v.quiet ? v.quiet_start : "", quiet_end: v.quiet ? v.quiet_end : "",
        quiet_days: v.quiet ? qsa("[data-qd]:checked", dl).map((x) => Number(x.value)) : [], quiet_critical: v.quiet && v.quiet_critical, digest: v.quiet && v.digest,
      };
      if (!body.kinds.length) throw Object.assign(new Error("Mindestens eine Art von Alarmen wählen."), { fields: { kinds: "Mindestens eine Art wählen." } });
      if (v.quiet && !body.quiet_days.length) throw Object.assign(new Error("Mindestens einen Tag wählen."), { fields: { quiet_days: "Mindestens einen Tag wählen." } });
      r.id ? await PUT(`/api/notify/rules/${enc(r.id)}`, body) : await POST("/api/notify/rules", body);
      toast("Regel gespeichert.");
      await done();
    },
  });
}

// notifyRulesPanel lists the notification rules (settings → notifications).
async function notifyRulesPanel(box) {
  const load = () => Promise.all([GET("/api/notify/rules"), GET("/api/devices")]);
  let [data, dv] = await load();
  const draw = () => {
    const rules = data.rules || [], ch = data.channels || {};
    const devices = (dv.devices || []).filter((d) => !d.parent_id).slice().sort(byName);
    const names = Object.fromEntries((dv.devices || []).map((d) => [d.id, d.name]));
    const kindText = (r) => (r.kinds || []).length ? r.kinds.map((k) => (NR_KINDS.find(([x]) => x === k) || [k, k])[1]).join(", ") : "alle Alarme";
    box.innerHTML = `<div class="panel flush"><div class="panel-head" style="padding:16px 16px 0"><div class="panel-title">Benachrichtigungsregeln</div><div class="actions"><button class="btn sm" type="button" data-nr-new>${icon("plus")} Regel</button></div></div>
      <p class="panel-intro" style="padding:0 16px">${rules.length ? "Die Regeln entscheiden, wer welche Alarme bekommt – mit Erinnerung, Eskalation und Ruhezeit. Alarme, zu denen keine Regel passt, werden nicht verschickt. Die Wege selbst (SMTP, Telegram, Push) stellst du oben ein."
        : "Ohne Regel geht jeder Alarm an alle eingeschalteten Wege oben (ab „Melden ab“). Mit Regeln legst du fest, wer was bekommt – etwa Server an die IT, Updates nur werktags, nachts Ruhe mit einer Zusammenfassung am Morgen und Eskalation, wenn niemand quittiert."}</p>
      ${rules.length ? `<div class="table-wrap"><table class="resp nr-table"><thead><tr><th>Regel</th><th>Gilt für</th><th>Wohin</th><th>Eskalation</th><th>Ruhezeit</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
        ${rules.map((r) => `<tr class="${r.enabled ? "" : "ev-off"}">
          <td data-l="Regel"><b>${esc(r.name)}</b> ${!r.enabled ? pill("Aus") : r.quiet_now ? pill("Ruhezeit läuft", "blue", true) : ""}<div class="t-sub">${esc(kindText(r))}, ab ${r.min_severity === "crit" ? "kritisch" : "Warnung"}</div></td>
          <td data-l="Gilt für" class="small">${nrTargets(r, names)}<div class="muted small">${int(r.matches)} ${r.matches === 1 ? "Gerät" : "Geräte"}</div></td>
          <td data-l="Wohin" class="small">${nrWays(r.mail, r.mail_to, r.telegram, r.hook, ch.mail_to) || "—"}${r.repeat_minutes ? `<div class="muted small">Erinnerung alle ${int(r.repeat_minutes)} Min.</div>` : ""}</td>
          <td data-l="Eskalation" class="small">${r.escalate_minutes ? `nach ${int(r.escalate_minutes)} Min. ohne Quittung an ${[r.escalate_mail_to ? esc(r.escalate_mail_to) : "", r.escalate_telegram ? "Telegram" : "", r.escalate_hook ? "Push" : ""].filter(Boolean).join(" · ")}` : '<span class="muted">—</span>'}</td>
          <td data-l="Ruhezeit" class="small">${r.quiet ? `${esc(r.quiet)}<div class="muted small">${[r.digest ? "Zusammenfassung danach" : "", r.quiet_critical ? "kritisch sofort" : ""].filter(Boolean).join(" · ") || "ohne Zusammenfassung"}</div>` : '<span class="muted">—</span>'}</td>
          <td class="actions-cell"><div class="flex nowrap"><button class="ib" type="button" data-nr-edit="${esc(r.id)}" title="Bearbeiten" aria-label="${esc(r.name)} bearbeiten">${icon("pencil")}</button><button class="ib" type="button" data-nr-del="${esc(r.id)}" title="Löschen" aria-label="${esc(r.name)} löschen">${icon("trash")}</button></div></td></tr>`).join("")}
        </tbody></table></div>` : `<div style="padding:0 16px 16px">${empty("Noch keine Regeln", "Alle Alarme gehen an alle eingeschalteten Wege.", `<button class="btn" type="button" data-nr-new>${icon("plus")} Erste Regel anlegen</button>`, "bell")}</div>`}</div>`;
    const reload = async () => { [data, dv] = await load(); draw(); };
    const opts = { devices, groups: dv.groups, channels: ch, done: reload };
    qsa("[data-nr-new]", box).forEach((b) => b.onclick = () => notifyRuleDialog(null, opts));
    qsa("[data-nr-edit]", box).forEach((b) => b.onclick = () => notifyRuleDialog(rules.find((r) => r.id === b.dataset.nrEdit), opts));
    qsa("[data-nr-del]", box).forEach((b) => b.onclick = async () => {
      const r = rules.find((x) => x.id === b.dataset.nrDel);
      if (!await confirmDialog({ title: `„${r.name}“ löschen?`, text: rules.length === 1 ? "Ohne Regeln gehen alle Alarme wieder an alle eingeschalteten Wege." : "" })) return;
      await run(b, async () => { await DEL(`/api/notify/rules/${enc(r.id)}`); await reload(); }, "Regel gelöscht.");
    });
  };
  draw();
}

function heartbeatState(h) {
  const s = h.status || {};
  if (!h.enabled) return "";
  if (s.error) return callout("yellow", "Das letzte Lebenszeichen kam nicht an", esc(s.error));
  return `<p class="muted small" style="margin:0">${s.last_ok ? `Zuletzt angekommen: ${esc(fmtTime(s.last_ok))}` : "Noch keines gesendet, seit der Server läuft."}</p>`;
}
function formSubmit(form, fn, prefix) {
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = qs('button[type="submit"]', form);
    if (btn) btn.disabled = true;
    try { showErrors(form, null); await fn(formValues(form)); }
    catch (err) { showErrors(form, prefix ? stripErr(err, prefix) : err); }
    finally { if (btn) btn.disabled = false; }
  };
}

// ---------- backups of the server (settings → Sicherung) ----------
const BKINDS = { auto: ["Täglich", ""], manual: ["Von Hand", "blue"], restore: ["Vor Wiederherstellung", "amber"] };

// uploadForm sends a form with a file; the fields go first, the server checks them before it
// reads the file.
async function uploadForm(path, fields, file) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (file) fd.append("file", file);
  let res;
  try { res = await fetch(path, { method: "POST", headers: { "X-PK95": "1" }, credentials: "same-origin", body: fd }); }
  catch (e) { throw Object.assign(new Error("Die Verbindung zum Server ist abgebrochen. Steht ein Reverse Proxy davor, lässt er so große Dateien vielleicht nicht durch."), { network: true }); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 413 && !data.error) throw new Error("Der Reverse Proxy vor dem Server lässt so große Dateien nicht durch.");
  if (!res.ok) throw Object.assign(new Error(data.error || `Fehler ${res.status}`), { fields: data.fields || null, status: res.status });
  return data;
}

// restoring waits for the restart with the restored backup and opens the login page.
function restoring() {
  qsa("dialog[open]").forEach((d) => d.close());
  state.user = null; pageToken++;
  app.innerHTML = sheet("Wiederherstellung", `<p class="muted" style="font-size:14px"><span class="spinner"></span> Der Server startet mit der Sicherung neu. Danach meldest du dich mit dem Konto und Passwort aus der Sicherung an.</p>
    <p class="hint" data-late hidden>Das dauert länger als üblich. Hat sich mit der Sicherung das Zertifikat geändert, muss der Browser ihm erst wieder vertrauen: <a href="/">Seite neu laden</a>.</p>`);
  const ic = qs("[data-theme-icon]"); if (ic) ic.onclick = setTheme;
  const began = Date.now();
  const tick = async () => {
    try { await GET("/api/session"); location.href = "/"; return; } catch (e) { /* restarting */ }
    if (Date.now() - began > 20000) qs("[data-late]").hidden = false;
    setTimeout(tick, 1500);
  };
  setTimeout(tick, 2500);
}

// restoreCall sends a restore and waits for the restart. After 502 and 504 the server goes on:
// only the proxy in front of it gave up waiting.
async function restoreCall(fn) {
  try { await fn(); } catch (e) { if (e.status !== 502 && e.status !== 504) throw e; }
  restoring();
  return false;
}

async function backupPanel(box, alive) {
  let info = await GET("/api/serverbackup"), timer = 0;
  const pw = { name: "password", label: "Dein Passwort", type: "password", autocomplete: "current-password", hint: "Das Passwort, mit dem du dich anmeldest." };
  const cert = { name: "cert", label: "Zertifikat aus der Sicherung übernehmen", type: "checkbox", value: true, wide: true, hint: "Installierte Agents vertrauen diesem Zertifikat. Nur abwählen, wenn du seitdem ein neueres eigenes Zertifikat hinterlegt hast." };
  const warn = "Alle Daten und Einstellungen werden durch den Stand der Sicherung ersetzt, auch Benutzer und Passwörter. Der jetzige Stand wird vorher gesichert. Der Server startet neu, alle Anmeldungen enden.";
  const draw = () => {
    const i = info, files = i.files || [], sum = files.reduce((a, f) => a + f.size, 0);
    box.innerHTML = `<div class="panel"><div class="panel-head"><div class="panel-title">Sicherung</div></div>
      <p class="hint" style="margin:0 0 12px">Eine Sicherung enthält die ganze Datenbank (Geräte, Einstellungen, Verlauf, Benutzer) und das Zertifikat.</p>
      <table class="kv">
        <tr><td>Täglich</td><td>${i.enabled ? `${pill("ein", "green", true)} <span class="muted small">nächstes Mal ${esc(fmtTime(i.next, true))}, die letzten ${esc(i.keep)} bleiben</span>` : pill("aus", "amber")}</td></tr>
        <tr><td>Letzte Sicherung</td><td>${i.last ? esc(fmtTime(i.last, true)) : '<span class="muted">noch keine</span>'}</td></tr>
        <tr><td>Belegter Platz</td><td>${esc(fmtBytes(sum))}</td></tr>
      </table>
      ${i.error ? callout("red", "Die letzte tägliche Sicherung ist fehlgeschlagen", esc(i.error)) : ""}
      <div class="flex mt">
        <button class="btn" type="button" data-bk-now ${i.running ? "disabled" : ""}>${i.running ? '<span class="spinner"></span> Läuft …' : `${icon("archive")} Jetzt sichern`}</button>
        <button class="btn gray" type="button" data-bk-plan>${icon("clock")} Zeitplan ändern</button>
        <button class="btn gray" type="button" data-bk-upload>${icon("refresh")} Aus Datei wiederherstellen</button>
      </div></div>
      <div class="panel mt"><div class="panel-head"><div class="panel-title">Vorhandene Sicherungen</div></div>
      ${files.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Zeitpunkt</th><th>Art</th><th>Größe</th><th></th></tr></thead><tbody>
        ${files.map((f) => { const when = fmtTime(f.created, true); return `<tr><td data-l="Zeitpunkt" class="t-main nowrap">${esc(when)}</td><td data-l="Art">${pill(...(BKINDS[f.kind] || [f.kind]))}</td><td data-l="Größe" class="nowrap">${esc(fmtBytes(f.size))}</td>
          <td class="act"><button class="ib" type="button" title="Herunterladen" aria-label="Sicherung vom ${esc(when)} herunterladen" data-bk-get="${esc(f.name)}">${icon("download")}</button><button class="ib" type="button" title="Wiederherstellen" aria-label="Sicherung vom ${esc(when)} wiederherstellen" data-bk-restore="${esc(f.name)}">${icon("refresh")}</button><button class="ib red" type="button" title="Löschen" aria-label="Sicherung vom ${esc(when)} löschen" data-bk-del="${esc(f.name)}">${icon("trash")}</button></td></tr>`; }).join("")}
        </tbody></table></div>` : '<p class="muted small">Noch keine Sicherung.</p>'}
      ${callout("", "Sicherungen auch woanders aufbewahren", "Diese Dateien liegen im Ordner <code>backups</code> des Datenordners, also auf demselben Server. Fällt er aus, sind auch sie weg. Lade deshalb regelmäßig eine herunter, oder nimm den Ordner in die Sicherung des Docker-Hosts auf.")}
      </div>`;
    clearTimeout(timer);
    if (i.running) timer = setTimeout(async () => { if (alive()) { info = await GET("/api/serverbackup").catch(() => info); if (alive()) draw(); } }, 3000);
    const file = (b, k) => files.find((f) => f.name === b.dataset[k]);
    qs("[data-bk-now]", box).onclick = (e) => run(e.currentTarget, async () => { info = await POST("/api/serverbackup/run"); setTimeout(draw); }, "Gesichert.");
    qs("[data-bk-plan]", box).onclick = () => formDialog({
      title: "Tägliche Sicherung", ic: "clock",
      fields: [
        { name: "enabled", label: "Jeden Tag sichern", type: "checkbox", value: i.enabled, wide: true },
        { name: "time", label: "Uhrzeit", type: "time", value: i.time, hint: "War der Server zu der Zeit aus, holt er die Sicherung nach." },
        { name: "keep", label: "Aufbewahren (Anzahl)", type: "number", min: 1, max: 90, value: i.keep, hint: "Ältere tägliche Sicherungen werden gelöscht. Von Hand erstellte bleiben." },
      ],
      submit: async (v) => { info = await PUT("/api/serverbackup", v); toast("Gespeichert."); draw(); },
    });
    qs("[data-bk-upload]", box).onclick = () => formDialog({
      title: "Aus Datei wiederherstellen", ic: "refresh", tone: "red", button: "Wiederherstellen", text: warn,
      fields: [
        { name: "file", label: "Sicherungsdatei", type: "file", wide: true },
        { name: "file_password", label: "Passwort der Datei", type: "password", autocomplete: "off", hint: "Beim Herunterladen vergeben. Leer lassen, wenn die Datei direkt aus dem Ordner backups stammt." },
        pw, cert,
      ],
      submit: (v, dl) => restoreCall(() => uploadForm("/api/serverbackup/restore", { password: v.password, file_password: v.file_password, cert: v.cert ? "1" : "" }, qs('[name="file"]', dl).files[0])),
    });
    qsa("[data-bk-restore]", box).forEach((b) => b.onclick = () => formDialog({
      title: `Sicherung vom ${fmtTime(file(b, "bkRestore").created, true)} wiederherstellen?`, ic: "refresh", tone: "red", button: "Wiederherstellen", text: warn,
      fields: [pw, cert],
      submit: (v) => restoreCall(() => POST(`/api/serverbackup/files/${enc(b.dataset.bkRestore)}/restore`, v)),
    }));
    qsa("[data-bk-get]", box).forEach((b) => b.onclick = () => formDialog({
      title: "Sicherung herunterladen", ic: "download", button: "Herunterladen",
      text: "Die Sicherung enthält alle Zugangsdaten des Monitorings und wird deshalb verschlüsselt. Ohne das Passwort der Datei lässt sie sich nicht wiederherstellen, also gut aufbewahren.",
      fields: [
        { name: "file_password", label: "Neues Passwort für die Datei", type: "password", autocomplete: "new-password", hint: "Mindestens 10 Zeichen." },
        { name: "repeat", label: "Passwort wiederholen", type: "password", autocomplete: "new-password" },
        pw,
      ],
      submit: async (v) => {
        if (v.file_password !== v.repeat) throw Object.assign(new Error("Die Passwörter stimmen nicht überein."), { fields: { repeat: "Stimmt nicht überein." } });
        await downloadBackup(b.dataset.bkGet, v);
      },
    }));
    qsa("[data-bk-del]", box).forEach((b) => b.onclick = async () => {
      if (await confirmDialog({ title: `Sicherung vom ${fmtTime(file(b, "bkDel").created, true)} löschen?`, text: "Sie lässt sich danach nicht mehr wiederherstellen." }))
        run(b, async () => { info = await DEL(`/api/serverbackup/files/${enc(b.dataset.bkDel)}`); draw(); }, "Sicherung gelöscht.");
    });
  };
  draw();
}

async function downloadBackup(name, v) {
  let res;
  try {
    res = await fetch(`/api/serverbackup/files/${enc(name)}/download`, { method: "POST", headers: { "X-PK95": "1", "Content-Type": "application/json" }, credentials: "same-origin",
      body: JSON.stringify({ password: v.password, file_password: v.file_password }) });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw Object.assign(new Error(d.error || `Fehler ${res.status}`), { fields: d.fields || null, status: res.status }); }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url; a.download = name.replace(/\.tar\.gz$/, "") + ".pk95backup";
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { if (e.status) throw e; throw new Error("Der Download ist abgebrochen."); }
}

// ---------- server update (settings → Aktualisierung) ----------
// updatePanel shows the installed and the newest version; "Installieren" asks the host helper
// (deploy/updater.sh). While an update runs it polls, waits through the restart and reloads the
// page in the new version.
async function updatePanel(box, alive) {
  let info = await GET("/api/update");
  let polling = false, restarting = false;
  // the helper of the newest release (it may fix the one of the running version), else of the
  // running version; info changes with every check, so per draw
  const helperCmd = () => {
    const ver = [info.latest, info.current].find((v) => /^\d+\.\d+\.\d+$/.test(v || ""));
    return `curl -fsSLO https://raw.githubusercontent.com/${info.repo}/${ver ? "v" + ver : "main"}/deploy/updater.sh\nsudo sh updater.sh install pk95monitoring`;
  };
  const draw = () => {
    const i = info, busy = i.phase === "requested" || i.phase === "running";
    let phase = "";
    if (restarting) phase = callout("", "Der Server startet neu …", "Die Seite lädt in der neuen Version, sobald er wieder antwortet.");
    else if (i.phase === "requested") phase = callout("", `Update auf ${esc(i.phase_tag)} angefordert`, "Wartet auf den Update-Helfer des Docker-Hosts – das dauert nur Sekunden. Passiert nichts, läuft der Helfer nicht (systemctl status pk95mon-update-pk95monitoring.path).");
    // the new version already answers while the helper still waits for its health check
    else if (i.phase === "running" && i.phase_tag === "v" + i.current) phase = callout("", `Version ${esc(i.current)} ist gestartet`, "Der Update-Helfer prüft noch, ob sie stabil läuft – das dauert meist unter einer Minute.");
    else if (i.phase === "running") phase = callout("", `Update auf ${esc(i.phase_tag)} läuft`, "Der Helfer lädt bzw. baut die neue Version. Danach startet der Server neu; die Seite lädt dann von selbst.");
    else if (i.phase === "failed") phase = callout("red", `Update auf ${esc(i.phase_tag)} fehlgeschlagen`, `Es läuft weiterhin ${esc(i.current)}.${i.log ? `<pre class="upd-log">${esc(i.log)}</pre>` : ""}`);
    box.innerHTML = `<div class="panel"><div class="panel-head"><div class="panel-title">Aktualisierung</div></div>
      <table class="kv">
        <tr><td>Installiert</td><td><b>PK95 Monitoring ${esc(i.current)}</b></td></tr>
        <tr><td>Neueste Version</td><td>${i.latest ? `${esc(i.latest)} ${i.available ? pill("neu", "green", true) : pill("aktuell")}${i.published ? ` <span class="muted small">vom ${esc(fmtTime(i.published, true))}</span>` : ""}${/^https:\/\//.test(i.url || "") ? ` · <a href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">Versionshinweise</a>` : ""}` : '<span class="muted">noch nicht nachgesehen</span>'}</td></tr>
        <tr><td>Zuletzt nachgesehen</td><td>${i.checked ? esc(fmtTime(i.checked, true)) : "—"}${i.error ? `<div class="bad small">${esc(i.error)}</div>` : ""}</td></tr>
        <tr><td>Update-Helfer</td><td>${i.helper ? `${pill("eingerichtet", "green", true)} <span class="muted small">${i.helper_mode === "update.sh" ? "mit update.sh (baut aus dem Repository)" : "mit docker compose pull"}</span>` : pill("nicht eingerichtet")}</td></tr>
        <tr><td>Automatisch</td><td>${i.auto.enabled ? `${pill("ein", "green", true)} <span class="muted small">nächstes Mal ${esc(fmtTime(i.auto.next, true))}</span>` : pill("aus")}${i.helper || i.auto.enabled ? "" : ' <span class="muted small">braucht den Update-Helfer</span>'}</td></tr>
      </table>
      ${phase}
      ${i.auto.note ? callout("yellow", "Letztes automatisches Update nicht ausgeführt", esc(i.auto.note)) : ""}
      ${i.helper && i.helper_old ? callout("yellow", "Update-Helfer erneuern", `Der eingerichtete Helfer kehrt noch nicht zur bisherigen Version zurück, wenn eine neue nicht startet. Vor allem mit automatischen Updates einmalig auf dem Docker-Host ausführen (<code>pk95monitoring</code> = Name des Containers):${codeBlock(helperCmd())}`) : ""}
      <div class="flex mt">
        ${i.available ? `<button class="btn" type="button" data-upd-install ${i.can_install && !restarting ? "" : "disabled"}>${icon("download")} Version ${esc(i.latest)} installieren</button>` : ""}
        <button class="btn gray" type="button" data-upd-check ${busy || restarting ? "disabled" : ""}>${icon("refresh")} Nach Updates suchen</button>
        <button class="btn gray" type="button" data-upd-auto ${i.helper || i.auto.enabled ? "" : "disabled"}>${icon("clock")} Automatische Updates ${i.auto.enabled ? "ändern" : "einrichten"}</button>
        ${i.available && !i.can_install && i.reason && !busy ? `<span class="muted small">${esc(i.reason)}</span>` : ""}
      </div>
      <div class="mt">${field({ name: "auto_check", label: "Alle 12 Stunden nach neuen Versionen sehen", type: "checkbox", value: i.auto_check, wide: true, hint: "Eine neue Version erscheint als Ereignis. Dabei geht nur die Versionsnummer an GitHub." })}</div>
      ${i.available && i.notes ? `<details class="howto mt"><summary>Was ist neu in ${esc(i.latest)}?</summary><div class="upd-notes">${esc(i.notes)}</div></details>` : ""}
      ${i.helper ? "" : `<div class="section mt"><div class="section-title">Update-Helfer einrichten</div>
        <p class="hint" style="margin:-8px 0 8px">Ein Container kann sich nicht selbst austauschen. Der Update-Helfer ist ein kleines Skript mit einer systemd-Einheit auf dem Docker-Host: „Installieren“ legt eine Anforderung in den Datenordner, der Helfer aktualisiert den Container (mit <code>update.sh</code>, falls im compose-Ordner vorhanden, sonst mit <code>docker compose pull</code>). Der Container braucht dafür keinen Zugriff auf Docker. Einmalig auf dem Docker-Host ausführen – <code>pk95monitoring</code> ist der Name des Containers:</p>
        ${codeBlock(helperCmd())}
        <p class="muted small mt">Ohne Helfer im compose-Ordner von Hand: <code>docker compose pull && docker compose up -d</code>. In der compose-Datei muss das Image <code>:latest</code> heißen, nicht eine feste Version.</p></div>`}
    </div>`;
    bindCopy(box);
    const ib = qs("[data-upd-install]", box);
    if (ib) ib.onclick = async () => {
      if (!await confirmDialog({ title: `Version ${i.latest} installieren?`, text: "Der Server startet dabei neu und ist für etwa eine Minute nicht erreichbar. Agents puffern ihre Werte so lange und liefern sie nach.", button: "Installieren", tone: "", ic: "download" })) return;
      await run(ib, async () => { info = await POST("/api/update/install"); draw(); poll(); }, "Update angefordert.");
    };
    qs("[data-upd-check]", box).onclick = (e) => run(e.currentTarget, async () => { info = await POST("/api/update/check"); draw(); }, "Nachgesehen.");
    qs("[data-upd-auto]", box).onclick = () => formDialog({
      title: "Automatische Updates", ic: "download",
      text: "Zur gewählten Zeit installiert der Server eine neue Version von selbst. Er startet dabei neu und ist für etwa eine Minute nicht erreichbar; Agents liefern ihre Werte nach.",
      fields: [
        { name: "enabled", label: "Neue Versionen automatisch installieren", type: "checkbox", value: i.auto.enabled, wide: true },
        { type: "html", name: "weekdays", wide: true, html: weekdayChips(i.auto.weekdays) },
        { name: "time", label: "Uhrzeit", type: "time", value: i.auto.time, hint: "Am besten nachts. Ist GitHub nicht erreichbar, versucht es der Server bis zu 3 Stunden lang." },
      ],
      submit: async (v, dl) => {
        info = await PUT("/api/update", { auto: { enabled: v.enabled, weekdays: pickedWeekdays(dl), time: v.time } });
        toast(info.auto.enabled ? `Gespeichert – nächstes Mal ${fmtTime(info.auto.next, true)}.` : "Automatische Updates sind aus.");
        draw();
      },
    });
    qs('[name="auto_check"]', box).onchange = (e) => {
      const cb = e.target, on = cb.checked;
      run(null, async () => {
        try { info = await PUT("/api/update", { auto_check: on }); }
        catch (err) { cb.checked = !on; throw err; }
      }, "Gespeichert.");
    };
  };
  // poll follows a running update through the restart into the new version.
  const poll = () => {
    if (polling) return;
    polling = true;
    const before = info.current;
    const tick = async () => {
      if (!alive()) { polling = false; return; }
      try {
        const r = await GET("/api/update");
        if (r.current !== before) { toast(`Aktualisiert auf ${r.current}.`); setTimeout(() => location.reload(), 800); return; }
        info = r; restarting = false;
        if (r.phase !== "requested" && r.phase !== "running") { polling = false; draw(); return; }
      } catch (e) {
        if (e.status === 401) { polling = false; return; }
        restarting = true; // the server is restarting
      }
      draw();
      setTimeout(tick, 3000);
    };
    setTimeout(tick, 3000);
  };
  draw();
  if (info.phase === "requested" || info.phase === "running") poll();
}

// ---------- Schwellwerte: notification timing, thresholds for all devices, profiles, own thresholds of devices ----------
// Order of evaluation (core/eval.go findThreshold): device > its profile > all devices > default.
PAGES["/thresholds"] = async (el, token) => {
  let [set, dl] = await Promise.all([GET("/api/settings"), GET("/api/thresholds/devices")]);
  if (token !== pageToken) return;
  const g = set.general || {}, defs = set.defaults || [], central = set.central_thresholds || [];
  let profiles = set.threshold_profiles || [], devices = dl.devices || [];
  const open = new Set(), editors = new Map(); // open profile cards; their editors by profile ID
  const reloadDevices = async () => { devices = (await GET("/api/thresholds/devices")).devices || []; };
  const members = (p) => devices.filter((d) => d.threshold_profile === p.id);
  const devSub = (d) => [d.parent_id ? "Agent" : "", d.group].filter(Boolean).join(" · ");
  el.innerHTML = pageHead("Schwellwerte", `Ab wann ein Wert auffällig ist und wann benachrichtigt wird. Es gilt der erste Treffer: eigene Schwellwerte des Geräts → sein Profil → alle Geräte → ${central.length ? "Zentrale → " : ""}eingebauter Standard.`) +
    `<div class="panel"><div class="panel-head"><div class="panel-title">Benachrichtigung</div></div>
      <p class="panel-intro">Ein Alarm erscheint immer sofort – auf der Übersicht, unter Alarme und bei den Ereignissen. Hier legst du fest, wann daraus eine Benachrichtigung (E-Mail, Webhook, Telegram) wird.</p>
      <form class="form" data-alerting novalidate><div class="form-error" hidden></div><div class="form-grid">
        ${field({ name: "notify_delay_min", label: "Benachrichtigen erst nach (Min.)", type: "number", min: 0, max: 1440, value: g.notify_delay_min ?? 0, hint: "Benachrichtigt wird nur, wenn der Alarm nach dieser Zeit noch offen ist. Ist das Problem vorher behoben oder der Alarm quittiert, kommt keine Nachricht – auch kein „Wieder OK“. 0 = sofort." })}
        ${field({ name: "renotify_hours", label: "Erneut benachrichtigen nach (Std.)", type: "number", min: 0, value: g.renotify_hours ?? 0, hint: "Solange ein Alarm offen und nicht quittiert ist. 0 = nie. Mit Benachrichtigungsregeln erinnert die jeweilige Regel." })}
      </div><div><button class="btn" type="submit">Speichern</button></div></form></div>
    <div class="panel"><div class="panel-head"><div class="panel-title">Alle Geräte</div><div class="actions"><button class="btn gray sm" type="button" data-th-reset>${icon("restore")} Auf Standard zurücksetzen</button></div></div>
      <p class="panel-intro">Gelten für jedes Gerät, solange weder das Gerät noch sein Profil einen eigenen Wert hat. Ohne Eintrag gelten die eingebauten Standardwerte (unten). „Unterhalb“: schlecht, wenn der Wert kleiner ist. „Anzahl“: so viele Werte in Folge, bevor der Zustand wechselt.</p>
      <div data-th></div>
      ${central.length ? `<details class="howto mt" open><summary>Von der Zentrale (${central.length})</summary>
        <p class="muted small">Gelten, solange hier nichts anderes steht. Geändert werden sie in der Zentrale; abschalten kannst du sie unter <a href="/settings#api" data-go>Einstellungen → Schnittstellen</a>.</p>
        <div class="table-wrap"><table class="resp"><thead><tr><th>Messwert</th><th>Grenzen</th></tr></thead><tbody>
          ${central.map((t) => { const [n, i] = splitMetric(t.metric); return `<tr><td data-l="Messwert">${esc(metricLabel(n))}${i ? " " + esc(i) : ""} <span class="muted mono small">${esc(t.metric)}</span></td><td data-l="Grenzen" class="small">${t.disabled ? "aus" : esc(thrText(t))}</td></tr>`; }).join("")}
        </tbody></table></div></details>` : ""}
      <details class="howto mt"><summary>Eingebaute Standardwerte</summary>
        <div class="table-wrap"><table class="resp"><thead><tr><th>Messwert</th><th>Grenzen</th></tr></thead><tbody>
          ${defs.map((t) => `<tr><td data-l="Messwert">${esc(metricLabel(splitMetric(t.metric)[0]))} <span class="muted mono small">${esc(t.metric)}</span></td><td data-l="Grenzen" class="small">${esc(thrText(t))}</td></tr>`).join("")}
        </tbody></table></div></details></div>
    <div class="panel" data-profiles></div>
    <div class="panel" data-own></div>`;
  formSubmit(qs("[data-alerting]", el), async (v) => {
    await PUT("/api/settings", { general: { notify_delay_min: v.notify_delay_min, renotify_hours: v.renotify_hours } });
    toast("Gespeichert.");
  }, "general");
  const thr = thresholdEditor(qs("[data-th]", el), set.thresholds || [], (m) => findThr(central, m) || findThr(defs, m), central.length ? "Sonst gilt" : "Standard", {
    ...(central.length ? { empty: "Keine eigenen Schwellwerte – es gelten die der Zentrale und die Standardwerte." } : {}),
    save: async (list) => { const r = await PUT("/api/settings", { thresholds: list }); set.thresholds = r.thresholds || []; return set.thresholds; },
  });
  qs("[data-th-reset]", el).onclick = async (e) => {
    const btn = e.currentTarget;
    if (await confirmDialog({ title: "Schwellwerte zurücksetzen?", text: "Alle Schwellwerte für alle Geräte werden entfernt; danach gelten die eingebauten Standardwerte. Profile und eigene Schwellwerte einzelner Geräte bleiben erhalten.", button: "Zurücksetzen", ic: "restore" }))
      run(btn, async () => { await PUT("/api/settings", { thresholds: [] }); set.thresholds = []; thr.set([]); }, "Auf Standard zurückgesetzt.");
  };

  // saveProfiles stores the whole list; field errors of profile i come back without the prefix
  const saveProfiles = async (list, i) => {
    try { const r = await PUT("/api/settings", { threshold_profiles: list }); profiles = r.threshold_profiles || []; return r; }
    catch (err) { throw i === undefined ? err : stripErr(err, `threshold_profiles.${i}`); }
  };
  const nameDialog = (p) => formDialog({
    title: p ? "Profil umbenennen" : "Profil anlegen", ic: p ? "pencil" : "plus", cls: "",
    text: p ? "" : "Ein Profil fasst Schwellwerte für eine Gruppe von Geräten zusammen, z. B. „Server“ oder „Clients“. Danach ordnest du ihm Geräte zu und trägst seine Werte ein.",
    fields: [{ name: "name", label: "Name", required: true, value: p ? p.name : "", placeholder: "z. B. Server" }],
    submit: async (v) => {
      if (p) {
        await saveProfiles(profiles.map((x) => (x.id === p.id ? { ...x, name: v.name } : x)), profiles.indexOf(p));
        toast("Profil umbenannt.");
      } else {
        await saveProfiles([...profiles, { name: v.name, thresholds: [] }], profiles.length);
        open.add(profiles[profiles.length - 1].id);
        toast(`Profil „${profiles[profiles.length - 1].name}“ angelegt.`);
      }
      drawProfiles(); drawOwn();
    },
  });
  const assignDialog = (p) => {
    const mine = new Set(members(p).map((d) => d.id));
    const other = (d) => d.threshold_profile && d.threshold_profile !== p.id ? (profiles.find((x) => x.id === d.threshold_profile) || {}).name : "";
    formDialog({
      title: `Geräte für „${p.name}“`, ic: "list", fields: [],
      text: "Die Schwellwerte des Profils gelten für die gewählten Geräte. Jedes Gerät hat höchstens ein Profil – ein Gerät aus einem anderen Profil wechselt hierher.",
      extra: `<div class="field"><div class="flex"><span class="fl grow">Geräte <span class="muted small" data-tcount></span></span><button class="btn gray sm" type="button" data-tall>Alle angezeigten auswählen</button></div>
        <input type="search" data-tfind placeholder="Gerät oder Ordner suchen …" aria-label="Gerät oder Ordner suchen">
        <div class="pick-list mw-pick">${devices.length ? devices.map((d) => `<label class="check" data-tl="${esc((d.name + " " + d.group).toLowerCase())}"><input type="checkbox" data-t="${esc(d.id)}" ${mine.has(d.id) ? "checked" : ""}><span><b>${esc(d.name)}</b>${devSub(d) ? ` <span class="muted small">${esc(devSub(d))}</span>` : ""}${other(d) ? ` <span class="muted small">· jetzt „${esc(other(d))}“</span>` : ""}</span></label>`).join("") : `<span class="muted">Noch keine Geräte.</span>`}</div></div>`,
      onMount: (d) => {
        const count = () => { const n = qsa("[data-t]:checked", d).length; qs("[data-tcount]", d).textContent = n ? `(${n} gewählt)` : ""; };
        qsa("[data-t]", d).forEach((x) => x.addEventListener("change", count));
        count();
        qs("[data-tfind]", d).addEventListener("input", (e) => { const q = e.target.value.trim().toLowerCase(); qsa("[data-tl]", d).forEach((l) => { l.hidden = q && !l.dataset.tl.includes(q); }); });
        qs("[data-tall]", d).onclick = () => { qsa("[data-tl]:not([hidden]) [data-t]", d).forEach((x) => { x.checked = true; }); count(); };
        qs("[data-tfind]", d).focus();
      },
      submit: async (_, d) => {
        const picked = new Set(qsa("[data-t]:checked", d).map((x) => x.dataset.t));
        const add = [...picked].filter((id) => !mine.has(id)), drop = [...mine].filter((id) => !picked.has(id));
        if (add.length) await POST("/api/thresholds/assign", { ids: add, profile: p.id });
        if (drop.length) await POST("/api/thresholds/assign", { ids: drop, profile: "" });
        await reloadDevices();
        toast(add.length || drop.length ? "Zuordnung gespeichert." : "Nichts geändert.");
        drawProfiles(); drawOwn();
      },
    });
  };
  const profSummary = (p) => {
    const m = members(p).length, n = p.thresholds.length;
    return `${m} ${m === 1 ? "Gerät" : "Geräte"} · ${n ? `${n} ${n === 1 ? "Schwellwert" : "Schwellwerte"}` : "noch keine Schwellwerte"}`;
  };
  const profCard = (p, i) => {
    const m = members(p);
    const shown = m.slice(0, 12);
    return `<details class="prof" data-pid="${esc(p.id)}" ${open.has(p.id) ? "open" : ""}>
      <summary><span class="prof-name">${icon("chevron-right", "prof-chev")}<b>${esc(p.name)}</b></span>
        <span class="muted small">${esc(profSummary(p))}</span></summary>
      <div class="prof-body">
        <div class="prof-bar"><div class="prof-devs">${m.length ? shown.map((d) => `<a class="chip" href="/devices/${enc(d.id)}#settings" data-go>${esc(d.name)}</a>`).join("") + (m.length > shown.length ? `<span class="muted small">und ${m.length - shown.length} weitere</span>` : "") : `<span class="muted small">Noch keine Geräte zugeordnet.</span>`}</div>
          <div class="actions"><button class="btn gray sm" type="button" data-p-assign>${icon("list")} Geräte zuordnen</button><button class="ib" type="button" data-p-rename title="Umbenennen" aria-label="Profil ${esc(p.name)} umbenennen">${icon("pencil")}</button><button class="ib red" type="button" data-p-del title="Löschen" aria-label="Profil ${esc(p.name)} löschen">${icon("trash")}</button></div></div>
        <div data-th></div>
      </div></details>`;
  };
  const drawProfiles = () => {
    const box = qs("[data-profiles]", el);
    editors.clear();
    box.innerHTML = `<div class="panel-head"><div class="panel-title">Profile</div><div class="actions"><button class="btn gray sm" type="button" data-p-add>${icon("plus")} Profil anlegen</button></div></div>
      <p class="panel-intro">Schwellwerte für Gruppen von Geräten, z. B. „Server“ oder „Clients“ – unabhängig von den Ordnern. Ein Profil geht den Werten für alle Geräte vor, die eigenen Werte eines Geräts gehen dem Profil vor. Jedes Gerät hat höchstens ein Profil; zuordnen kannst du hier oder am Gerät unter Einstellungen.</p>
      ${profiles.length ? `<div class="prof-list">${profiles.map(profCard).join("")}</div>` : `<div class="muted small">Noch keine Profile.</div>`}`;
    qs("[data-p-add]", box).onclick = () => nameDialog(null);
    qsa("details.prof", box).forEach((det) => {
      const p = profiles.find((x) => x.id === det.dataset.pid);
      const init = () => {
        if (editors.has(p.id)) return;
        const ed = thresholdEditor(qs("[data-th]", det), p.thresholds, (m) => findThr(set.thresholds, m) || findThr(central, m) || findThr(defs, m), "Sonst gilt", {
          profile: p.id, empty: "Noch keine Schwellwerte – es gelten die Werte für alle Geräte.",
          save: async (list) => {
            const cur = profiles.find((x) => x.id === p.id);
            await saveProfiles(profiles.map((x) => (x.id === p.id ? { ...x, thresholds: list } : x)), profiles.indexOf(cur));
            const now = profiles.find((x) => x.id === p.id);
            qs("summary .muted", det).textContent = profSummary(now);
            return now.thresholds;
          },
        });
        editors.set(p.id, ed);
      };
      if (det.open) init();
      det.addEventListener("toggle", () => { if (det.open) { open.add(p.id); init(); } else open.delete(p.id); });
      qs("[data-p-assign]", det).onclick = () => assignDialog(p);
      qs("[data-p-rename]", det).onclick = () => nameDialog(p);
      qs("[data-p-del]", det).onclick = async (e) => {
        const btn = e.currentTarget, n = members(p).length;
        if (!(await confirmDialog({ title: `Profil „${p.name}“ löschen?`, text: n ? `${n} ${n === 1 ? "Gerät verliert" : "Geräte verlieren"} das Profil und ${n === 1 ? "folgt" : "folgen"} danach den Schwellwerten für alle Geräte (eigene Werte der Geräte bleiben).` : "Dem Profil sind keine Geräte zugeordnet." })) ) return;
        run(btn, async () => {
          await saveProfiles(profiles.filter((x) => x.id !== p.id));
          open.delete(p.id);
          await reloadDevices();
          drawProfiles(); drawOwn();
        }, "Profil gelöscht.");
      };
    });
  };

  // own thresholds of single devices, with "Übernehmen" to all devices or into a profile
  const drawOwn = () => {
    const box = qs("[data-own]", el);
    const rows = devices.flatMap((d) => (d.thresholds || []).map((t) => ({ d, t })));
    const pname = (id) => (profiles.find((x) => x.id === id) || {}).name || "";
    box.innerHTML = `<div class="panel-head"><div class="panel-title">Eigene Werte einzelner Geräte</div></div>
      <p class="panel-intro">Schwellwerte, die am Gerät unter Einstellungen eingetragen sind – sie gehen allem anderen vor. „Übernehmen“ verschiebt einen Wert zu allen Geräten oder in ein Profil; das Gerät folgt danach dem gemeinsamen Wert.</p>
      ${rows.length ? `<div class="table-wrap"><table class="resp own-thr"><thead><tr><th>Gerät</th><th>Profil</th><th>Messwert</th><th>Grenzen</th><th></th></tr></thead><tbody>
        ${rows.map(({ d, t }, k) => { const [n, inst] = splitMetric(t.metric); return `<tr>
          <td data-l="Gerät"><a href="/devices/${enc(d.id)}#settings" data-go><b>${esc(d.name)}</b></a>${devSub(d) ? `<div class="muted small">${esc(devSub(d))}</div>` : ""}</td>
          <td data-l="Profil">${d.threshold_profile ? esc(pname(d.threshold_profile)) : '<span class="muted">—</span>'}</td>
          <td data-l="Messwert">${esc(metricLabel(n))}${inst ? ` <span class="mono small">${esc(inst)}</span>` : ""}<div class="muted mono small">${esc(n)}</div></td>
          <td data-l="Grenzen" class="small">${esc(thrText(t))}</td>
          <td class="nowrap"><button class="btn gray sm" type="button" data-own="${k}" aria-haspopup="menu" aria-expanded="false">${icon("arrow-right")} Übernehmen</button></td></tr>`; }).join("")}
      </tbody></table></div>` : `<div class="muted small">Kein Gerät hat eigene Schwellwerte.</div>`}`;
    qsa("[data-own]", box).forEach((btn) => btn.onclick = () => {
      const { d, t } = rows[+btn.dataset.own];
      const opts = [["*", "Alle Geräte", "globe", "Gilt dann für jedes Gerät ohne eigenen Wert oder Profilwert"], ...profiles.map((p) => [p.id, `Profil „${p.name}“`, "list", `${members(p).length} ${members(p).length === 1 ? "Gerät" : "Geräte"}${d.threshold_profile === p.id ? " · auch dieses" : ""}`])];
      modeMenu(btn, { title: "Übernehmen nach", current: null, options: opts, onPick: (target) => promote(d, t, target === "*" ? "" : target) });
    });
  };
  const promote = async (d, t, profile) => {
    const p = profiles.find((x) => x.id === profile), [n, inst] = splitMetric(t.metric);
    const what = `<b>${esc(metricLabel(n))}${inst ? " " + esc(inst) : ""}</b> (${esc(thrText(t))})`;
    const where = p ? `für die Geräte im Profil „${esc(p.name)}“` : "für alle Geräte";
    const warn = p && d.threshold_profile !== p.id ? ` ${esc(d.name)} ist nicht in diesem Profil und folgt danach seinem eigenen Profil bzw. den Werten für alle Geräte.` : !p && d.threshold_profile ? ` Hat das Profil von ${esc(d.name)} einen Wert dafür, gilt bei ${esc(d.name)} dieser.` : "";
    if (!(await confirmDialog({ title: p ? `In Profil „${p.name}“ übernehmen?` : "Für alle Geräte übernehmen?", text: `${what} gilt danach ${where} – ein bestehender Eintrag für denselben Messwert wird ersetzt. Bei ${esc(d.name)} wird der eigene Wert entfernt.${warn}`, button: "Übernehmen", tone: "", ic: "arrow-right" }))) return;
    try {
      const r = await POST("/api/thresholds/promote", { device: d.id, metric: t.metric, profile });
      set.thresholds = r.thresholds || []; profiles = r.threshold_profiles || [];
      thr.set(set.thresholds);
      await reloadDevices();
      drawProfiles(); drawOwn();
      toast("Übernommen.");
    } catch (e) { toastErr(e); }
  };
  drawProfiles();
  drawOwn();
};

// accountPane is the own account (all roles): passkeys, two-factor sign-in and password.
function accountPane(pks) {
  const pkProblem = passkeyProblem();
  return `
      <div class="panel"><div class="panel-head"><div class="panel-title">Konto</div></div>
        <table class="kv"><tr><td>Angemeldet als</td><td><b>${esc(state.user)}</b></td></tr></table></div>
      <div class="panel flush"><div class="panel-head"><div class="panel-title">Passkeys</div>${pkProblem ? "" : `<div class="actions"><button class="btn" type="button" data-pk-add>${icon("plus")} Passkey hinzufügen</button></div>`}</div>
        <p class="panel-intro">Ohne Benutzername und Passwort anmelden: mit Fingerabdruck, Gesicht, Geräte-PIN oder Sicherheitsschlüssel. Das Passwort funktioniert weiterhin.</p>
        ${pkProblem ? `<div class="pk-note">${callout("yellow", "Hier nicht möglich", esc(pkProblem))}</div>`
      : pks.self_signed ? `<div class="pk-note">${callout("yellow", "Selbst signiertes Zertifikat", "Browser lassen Passkeys nur zu, wenn sie dem Zertifikat der Seite vertrauen. Eine bestätigte Zertifikatswarnung reicht nicht: Es braucht ein gültiges Zertifikat, z. B. über einen Reverse Proxy.")}</div>` : ""}
        <div data-passkeys></div></div>
      <div class="panel" data-totp><div class="panel-head"><div class="panel-title">Zwei-Faktor-Anmeldung</div></div><div class="flex"><span class="spinner"></span> Lade …</div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Passwort ändern</div></div>
        <form class="form" data-pw novalidate><div class="form-error" hidden></div><div class="form-grid">
          ${field({ name: "old", label: "Aktuelles Passwort", type: "password", autocomplete: "current-password" })}
          ${field({ name: "new", label: "Neues Passwort", type: "password", hint: "Mindestens 10 Zeichen. Andere Sitzungen werden abgemeldet, Passkeys bleiben gültig.", autocomplete: "new-password" })}
        </div><div><button class="btn" type="submit">Passwort ändern</button></div></form></div>`;
}
function bindAccount(el, pks) {
  const drawPasskeys = (list) => {
    qs("[data-passkeys]", el).innerHTML = list.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Name</th><th>Gilt für</th><th>Erstellt</th><th>Zuletzt benutzt</th><th></th></tr></thead><tbody>
      ${list.map((p) => `<tr><td data-l="Name" class="t-main">${esc(p.name)}</td><td data-l="Gilt für" class="mono small">${esc(p.rp_id)}</td>
        <td data-l="Erstellt" class="small nowrap">${esc(fmtTime(p.created, true))}</td><td data-l="Zuletzt benutzt" class="small nowrap">${p.last_used ? esc(fmtAgo(p.last_used)) : '<span class="muted">nie</span>'}</td>
        <td class="act"><button class="ib red" type="button" title="Entfernen" aria-label="Passkey ${esc(p.name)} entfernen" data-pk-del="${esc(p.id)}">${icon("trash")}</button></td></tr>`).join("")}
      </tbody></table></div>` : `<div style="padding:0 16px 16px" class="muted small">Noch kein Passkey.</div>`;
    qsa("[data-pk-del]", el).forEach((b) => b.onclick = async () => {
      const p = list.find((x) => String(x.id) === b.dataset.pkDel);
      if (await confirmDialog({ title: `Passkey „${p ? p.name : ""}“ entfernen?`, text: "Anmelden ist damit nicht mehr möglich, und andere Sitzungen, die damit gestartet wurden, enden. Auf dem Gerät oder im Passwortmanager löschst du ihn bei Bedarf selbst.", button: "Entfernen" }))
        run(b, async () => { await DEL(`/api/passkeys/${enc(b.dataset.pkDel)}`); drawPasskeys((await GET("/api/passkeys")).passkeys || []); }, "Passkey entfernt.");
    });
  };
  drawPasskeys(pks.passkeys || []);
  const pkAdd = qs("[data-pk-add]", el);
  if (pkAdd) pkAdd.onclick = () => formDialog({
    title: "Passkey hinzufügen", ic: "key", button: "Weiter", cls: "",
    text: `Danach fragt der Browser, wo der Passkey gespeichert werden soll. Er gilt für <b>${esc(location.hostname)}</b>.`,
    fields: [{ name: "name", label: "Name", required: true, value: deviceName(), placeholder: "z. B. Laptop", hint: "Damit du ihn in der Liste wiedererkennst.", wide: true },
      { name: "password", label: "Aktuelles Passwort", type: "password", required: true, autocomplete: "current-password", wide: true }],
    submit: async (v) => {
      const b = await POST("/api/passkeys/begin", { name: v.name.trim(), password: v.password });
      await POST("/api/passkeys", { id: b.id, credential: await passkeyCreate(b.options) });
      drawPasskeys((await GET("/api/passkeys")).passkeys || []);
      toast("Passkey eingerichtet.");
    },
  });
  const pf = qs("[data-pw]", el);
  formSubmit(pf, async (v) => { await POST("/api/account/password", { old: v.old, new: v.new }); pf.reset(); toast("Passwort geändert. Andere Sitzungen wurden abgemeldet."); });
  bindTOTP(qs("[data-totp]", el));
}

// bindTOTP fills the panel of the two-factor sign-in (TOTP): set up, new recovery codes, off.
async function bindTOTP(box) {
  const pwField = { name: "password", label: "Aktuelles Passwort", type: "password", required: true, autocomplete: "current-password", wide: true };
  const draw = (t) => {
    box.innerHTML = `<div class="panel-head"><div class="panel-title">Zwei-Faktor-Anmeldung</div><div class="actions">${t.enabled
      ? `<button class="btn gray" type="button" data-totp-codes>${icon("refresh")} Neue Wiederherstellungscodes</button><button class="btn gray" type="button" data-totp-off>Abschalten</button>`
      : `<button class="btn" type="button" data-totp-on>${icon("shield")} Einrichten</button>`}</div></div>
      <p class="hint" style="margin:0 0 12px">Nach dem Passwort zusätzlich ein Code aus einer Authenticator-App, z. B. Microsoft Authenticator, Google Authenticator oder einem Passwortmanager. Die Anmeldung mit Passkey braucht keinen Code.</p>
      <table class="kv"><tr><td>Status</td><td>${t.enabled ? pill("eingerichtet", "green") : pill("aus")}</td></tr>
        ${t.enabled ? `<tr><td>Wiederherstellungscodes</td><td>${int(t.recovery_left)} übrig${t.recovery_left <= 3 ? ` – ${pill("bitte neue erzeugen", "amber")}` : ""}</td></tr>` : ""}</table>`;
    const on = (sel, fn) => { const b = qs(sel, box); if (b) b.onclick = fn; };
    on("[data-totp-on]", () => formDialog({
      title: "Zwei-Faktor-Anmeldung einrichten", ic: "shield", button: "Weiter", cls: "", fields: [pwField],
      submit: async (v) => { const b = await POST("/api/account/totp/begin", { password: v.password }); setTimeout(() => confirm(b), 0); },
    }));
    on("[data-totp-codes]", () => formDialog({
      title: "Neue Wiederherstellungscodes", ic: "refresh", button: "Erzeugen", cls: "", fields: [pwField],
      text: "Die bisherigen Codes gelten danach nicht mehr.",
      submit: async (v) => { const r = await POST("/api/account/totp/recovery", { password: v.password }); setTimeout(() => showCodes(r.codes), 0); },
    }));
    on("[data-totp-off]", () => formDialog({
      title: "Zwei-Faktor-Anmeldung abschalten?", ic: "shield", tone: "red", button: "Abschalten", cls: "", fields: [pwField],
      text: "Danach reicht wieder das Passwort. Die Wiederherstellungscodes verfallen.",
      submit: async (v) => { draw(await POST("/api/account/totp/disable", { password: v.password })); toast("Zwei-Faktor-Anmeldung abgeschaltet."); },
    }));
  };
  // confirm shows the QR code; a code from the app turns it on.
  const confirm = (b) => formDialog({
    title: "Mit der App verbinden", ic: "shield", button: "Einschalten", cls: "",
    text: "Scanne den QR-Code mit deiner Authenticator-App und gib dann den Code ein, den sie anzeigt.",
    fields: [{ type: "html", name: "qr", wide: true, html: `<img class="totp-qr" src="${esc(b.qr)}" alt="QR-Code für die Authenticator-App">
        <details class="howto"><summary>Kein QR-Code möglich? Schlüssel von Hand eingeben</summary>
          <div class="code"><pre>${esc(b.secret.match(/.{1,4}/g).join(" "))}</pre><button class="ib" type="button" title="Kopieren" aria-label="Schlüssel kopieren" data-copy="${esc(b.secret)}">${icon("copy")}</button></div>
          <p class="hint">Zeitbasiert (TOTP), 6 Stellen, 30 Sekunden.</p></details>` },
      { name: "code", label: "Code aus der App", required: true, mono: true, autocomplete: "one-time-code", placeholder: "123456", wide: true }],
    onMount: (d) => { bindCopy(d); qs('[name="code"]', d).focus(); },
    submit: async (v) => { const r = await POST("/api/account/totp", { id: b.id, code: v.code }); setTimeout(() => showCodes(r.codes), 0); },
  });
  // showCodes shows the recovery codes – only this once.
  const showCodes = (codes) => {
    const text = codes.join("\n");
    const d = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("key")}</span><div class="grow"><div class="dlg-title">Wiederherstellungscodes</div>
        <p class="dlg-text">Jeder Code ersetzt einmal den Code aus der App, falls das Telefon fehlt. Bewahre sie sicher auf, z. B. im Passwortmanager – sie werden nur dieses eine Mal angezeigt.</p></div></div>
      <div class="dlg-body"><div class="code totp-codes"><pre>${esc(text)}</pre><button class="ib" type="button" title="Kopieren" aria-label="Codes kopieren" data-copy="${esc(text)}">${icon("copy")}</button></div></div>
      <div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" data-close>Fertig</button></div>`);
    bindCopy(d);
    qs("[data-close]", d).onclick = () => d.close();
    d.addEventListener("close", async () => { try { draw(await GET("/api/account/totp")); } catch (e) { toastErr(e); } });
    qs("[data-copy]", d).focus();
  };
  try { draw(await GET("/api/account/totp")); } catch (e) { box.innerHTML = `<div class="panel-head"><div class="panel-title">Zwei-Faktor-Anmeldung</div></div>${callout("rose", "Nicht geladen", esc(e.message))}`; }
}

// usersPanel: accounts and their roles (administrators only).
async function usersPanel(box) {
  if (state.demo) { box.innerHTML = `<div class="panel">${empty("In der Demo nicht zu sehen", "Hier legst du Benutzer an und vergibst Rollen.", "", "users")}</div>`; return; }
  const draw = (users) => {
    box.innerHTML = `<div class="panel flush"><div class="panel-head"><div class="panel-title">Benutzer</div><div class="actions"><button class="btn" type="button" data-u-add>${icon("plus")} Benutzer anlegen</button></div></div>
      <p class="panel-intro">Wer sich hier anmeldet und was er darf. Änderungen stehen unter „Ereignisse“.</p>
      <div class="table-wrap"><table class="resp"><thead><tr><th>Benutzer</th><th>Rolle</th><th>Passkeys</th><th>2FA</th><th>Zuletzt angemeldet</th><th><span class="sr-only">Aktionen</span></th></tr></thead><tbody>
      ${users.map((u) => {
    const ib = (act, ic, l, red) => `<button class="ib${red ? " red" : ""}" type="button" data-u-${act}="${esc(u.id)}" title="${l}" aria-label="${esc(`${u.username}: ${l}`)}">${icon(ic)}</button>`;
    return `<tr><td data-l="Benutzer"><div class="t-main">${esc(u.username)} ${u.me ? pill("du", "blue") : ""}</div><div class="t-sub">angelegt ${esc(fmtTime(u.created, true))}</div></td>
        <td data-l="Rolle">${esc(ROLE_NAMES[u.role] || u.role)}</td>
        <td data-l="Passkeys">${u.passkeys ? int(u.passkeys) : '<span class="muted">keine</span>'}</td>
        <td data-l="2FA">${u.totp ? pill("an", "green") : '<span class="muted">aus</span>'}</td>
        <td data-l="Zuletzt angemeldet" class="small nowrap">${u.last_login ? `<span title="${esc(fmtTime(u.last_login, true))}">${esc(fmtAgo(u.last_login))}</span>` : '<span class="muted">—</span>'}</td>
        <td class="actions-cell">${u.me ? `<span class="muted small">siehe „Konto“</span>` : `<div class="flex nowrap">${ib("role", "pencil", "Rolle ändern")}${ib("pw", "key", "Neues Passwort")}${u.passkeys ? ib("pk", "lock", "Passkeys entfernen") : ""}${u.totp ? ib("totp", "shield", "Zwei-Faktor-Anmeldung zurücksetzen") : ""}${ib("del", "trash", "Löschen", true)}</div>`}</td></tr>`;
  }).join("")}
      </tbody></table></div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Was die Rollen dürfen</div></div>
        <table class="kv">${Object.keys(ROLE_HELP).map((k) => `<tr><td>${esc(ROLE_NAMES[k])}</td><td>${esc(ROLE_HELP[k])}</td></tr>`).join("")}</table></div>`;
    const on = (act, fn) => qsa(`[data-u-${act}]`, box).forEach((b) => b.onclick = () => fn(users.find((u) => String(u.id) === b.getAttribute(`data-u-${act}`)), b));
    const ends = "Das Konto wird überall abgemeldet.";
    qs("[data-u-add]", box).onclick = () => formDialog({
      title: "Benutzer anlegen", ic: "user", button: "Anlegen", cls: "",
      fields: [{ name: "username", label: "Benutzername", required: true, wide: true, autocomplete: "off", placeholder: "z. B. m.muster" },
        { name: "password", label: "Erstes Passwort", type: "password", required: true, wide: true, autocomplete: "new-password", hint: "Mindestens 10 Zeichen. Der Benutzer ändert es unter „Mein Konto“." },
        { name: "role", label: "Rolle", type: "radio", value: "viewer", wide: true, options: roleOptions() }],
      submit: async (v) => { draw((await POST("/api/users", v)).users); toast("Benutzer angelegt."); },
    });
    on("role", (u) => formDialog({
      title: `Rolle von ${u.username}`, ic: "user", cls: "", text: ends,
      fields: [{ name: "role", label: "Rolle", type: "radio", value: u.role, wide: true, options: roleOptions() }],
      submit: async (v) => { draw((await PUT(`/api/users/${enc(u.id)}`, v)).users); toast("Gespeichert."); },
    }));
    on("pw", (u) => formDialog({
      title: `Neues Passwort für ${u.username}`, ic: "key", cls: "", button: "Setzen", text: ends + (u.passkeys ? " Die Passkeys gelten weiter." : ""),
      fields: [{ name: "password", label: "Neues Passwort", type: "password", required: true, wide: true, autocomplete: "new-password", hint: "Mindestens 10 Zeichen." }],
      submit: async (v) => { draw((await POST(`/api/users/${enc(u.id)}/password`, v)).users); toast("Passwort gesetzt."); },
    }));
    on("pk", async (u, b) => {
      if (await confirmDialog({ title: `Passkeys von ${u.username} entfernen?`, text: `Anmelden geht dann nur noch mit dem Passwort. ${ends}`, button: "Entfernen" }))
        run(b, async () => draw((await DEL(`/api/users/${enc(u.id)}/passkeys`)).users), "Passkeys entfernt.");
    });
    on("totp", async (u, b) => {
      if (await confirmDialog({ title: `Zwei-Faktor-Anmeldung von ${u.username} zurücksetzen?`, text: `Zum Beispiel, wenn das Telefon verloren ist: Danach reicht das Passwort, und ${esc(u.username)} kann sie unter „Konto“ neu einrichten. ${ends}`, button: "Zurücksetzen", ic: "shield" }))
        run(b, async () => draw((await DEL(`/api/users/${enc(u.id)}/totp`)).users), "Zwei-Faktor-Anmeldung zurückgesetzt.");
    });
    on("del", async (u, b) => {
      if (await confirmDialog({ title: `${u.username} löschen?`, text: "Das Konto wird überall abgemeldet und entfernt. Was es quittiert hat, bleibt mit dem Namen stehen." }))
        run(b, async () => draw((await DEL(`/api/users/${enc(u.id)}`)).users), "Benutzer gelöscht.");
    });
  };
  draw((await GET("/api/users")).users);
}

// Settings tabs: key (URL hash), label, icon.
const STABS = [["general", "Allgemein", "cog"], ["notify", "Benachrichtigungen", "bell"],
  ["agents", "Agents", "desktop"], ["api", "Schnittstellen", "link"], ["backup", "Sicherung", "archive"], ["update", "Aktualisierung", "download"], ["users", "Benutzer", "users"], ["account", "Konto", "user"]];

PAGES["/settings"] = async (el, token) => {
  if (location.hash === "#thresholds") { history.replaceState({}, "", "/thresholds"); render(); return; } // moved to its own page
  if (!can("admin")) {
    const pks = await GET("/api/passkeys");
    if (token !== pageToken) return;
    el.innerHTML = pageHead("Mein Konto", "Passwort, Passkeys und Zwei-Faktor-Anmeldung deines Kontos.") + `<div class="set-pane">${accountPane(pks)}</div>`;
    bindAccount(el, pks);
    return;
  }
  const [sys, set, tok, pks] = await Promise.all([GET("/api/system"), GET("/api/settings"), state.demo ? {} : GET("/api/tokens").catch(() => ({})), state.demo ? {} : GET("/api/passkeys").catch(() => ({}))]);
  if (token !== pageToken) return;
  const g = set.general || {}, n = set.notify || {}, cen = set.central || {}, hbt = set.heartbeat || {}, agc = set.agent || {}, rpt = set.report || {};
  const sess = set.sessions;
  // the offered times (in units of `unit` minutes), "Nie" and a stored value that is not among them
  const times = (list, cur, unit) => [...[...new Set([...list, cur])].filter(Boolean).sort((a, b) => a - b).map((x) => [x, sessionTime(x * unit)]), [0, "Nie"]];
  const has = (k) => !!(n["has_" + k] || set["has_" + k]);
  const origin = location.origin;
  el.innerHTML = pageHead("Einstellungen", "Für diese Instanz – Geräte stellst du am jeweiligen Gerät ein.") +
    `<div class="tabs set-tabs" role="tablist" aria-label="Bereiche">${STABS.map(([k, l, ic]) => `<button type="button" role="tab" id="stab-${k}" aria-controls="spane-${k}" data-stab="${k}" aria-selected="false" tabindex="-1">${icon(ic)}${l}</button>`).join("")}</div>
    <div class="set-pane" role="tabpanel" id="spane-general" aria-labelledby="stab-general" data-spane="general" hidden><div class="grid set-grid">
      <div class="panel"><div class="panel-head"><div class="panel-title">Allgemein</div></div>
        <form class="form" data-general novalidate><div class="form-error" hidden></div>
          <div class="section"><div class="section-title">Instanz</div><div class="form-grid">
          ${field({ name: "instance", label: "Instanzname / Kunde", value: g.instance, placeholder: "z. B. Muster GmbH", hint: "Steht oben in der Leiste, in Benachrichtigungen und bei der Zentrale." })}
          ${field({ name: "public_url", label: "Öffentliche Adresse für Agents", value: g.public_url, mono: true, placeholder: origin, hint: "So erreichen Agents diesen Server, z. B. https://monitoring.kunde.de:8443. Leer = Adresse aus dem Browser." })}
          </div></div>
          <div class="section"><div class="section-title">Datenhaltung</div><div class="form-grid cols-3">
          ${field({ name: "retention_raw_days", label: "Rohdaten (Tage)", type: "number", min: 1, value: g.retention_raw_days, hint: "Jeder einzelne Messwert." })}
          ${field({ name: "retention_5m_days", label: "5-Minuten-Werte (Tage)", type: "number", min: 1, value: g.retention_5m_days })}
          ${field({ name: "retention_1h_days", label: "Stundenwerte (Tage)", type: "number", min: 1, value: g.retention_1h_days, hint: "Für „1 Jahr“: mindestens 366." })}
          ${field({ name: "retention_event_days", label: "Ereignisse (Tage)", type: "number", min: 7, value: g.retention_event_days, hint: "Ältere werden gelöscht." })}
          ${field({ name: "retention_alert_days", label: "Alarme (Tage)", type: "number", min: 90, value: g.retention_alert_days, hint: "Nur beendete. Berichte reichen höchstens so weit zurück." })}
          </div></div>
          <div><button class="btn" type="submit">Speichern</button></div></form></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">System</div></div>
        <table class="kv">
          <tr><td>Version</td><td>PK95 Monitoring ${esc(sys.version)} ${sys.demo ? pill("Demo", "amber") : ""}</td></tr>
          <tr><td>Instanz</td><td data-sys-instance>${esc(sys.instance || "—")}</td></tr>
          <tr><td>Läuft seit</td><td>${sys.started ? `${esc(fmtTime(sys.started, true))} <span class="muted">(${esc(fmtUptime(nowSec() - sys.started))})</span>` : "—"}</td></tr>
          <tr><td>Geräte</td><td>${esc(fmtNum(sys.devices, 0))}</td></tr>
          <tr><td>Messreihen</td><td>${esc(fmtNum(sys.series, 0))}</td></tr>
          <tr><td>Datenbank</td><td>${esc(fmtBytes(sys.db_size))}</td></tr>
          <tr><td>Datenverzeichnis</td><td class="mono">${esc(sys.data_dir || "—")}</td></tr>
        </table></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Abmeldung</div></div>
        <p class="panel-intro">Wann eine Anmeldung von selbst endet. Zwei Minuten vorher fragt die Oberfläche nach.</p>
        <form class="form" data-sessions novalidate><div class="form-error" hidden></div><div class="form-grid">
          ${field({ name: "idle_minutes", label: "Ohne Benutzung abmelden nach", type: "select", value: sess.idle_minutes, options: times([15, 30, 60, 120, 240, 480], sess.idle_minutes, 1), hint: "Dass sich eine Seite selbst aktualisiert, zählt nicht als Benutzung." })}
          ${field({ name: "max_hours", label: "Höchstens angemeldet", type: "select", value: sess.max_hours, options: times([8, 12, 24, 72, 168], sess.max_hours, 60), hint: "Danach ist eine neue Anmeldung nötig, auch bei Benutzung. Für eine dauerhafte Anzeige beides auf „Nie“ stellen." })}
        </div><div><button class="btn" type="submit">Speichern</button></div></form></div>
    </div></div>
    <div class="set-pane" role="tabpanel" id="spane-notify" aria-labelledby="stab-notify" data-spane="notify" hidden>
      <div class="panel"><div class="panel-head"><div class="panel-title">Benachrichtigungen</div></div>
        <p class="panel-intro">Wohin Alarme geschickt werden. Mehrere Wege gleichzeitig sind möglich; „Testnachricht senden“ prüft die Eingaben, ohne zu speichern.</p>
        <form class="form" data-notify novalidate><div class="form-error" hidden></div>
          <div class="form-grid">
            ${field({ name: "min_severity", label: "Melden ab", type: "select", value: n.min_severity || "warning", options: [["info", "Alles – auch „Wieder OK“ und Systemmeldungen"], ["warning", "Warnungen und kritische Alarme"], ["critical", "Nur kritische Alarme"]], wide: true, hint: "Gilt für Systemmeldungen und – solange es keine Benachrichtigungsregeln gibt – für alle Alarme." })}
          </div>
          <div class="section"><div class="section-title">E-Mail</div><div class="form-grid">
            ${field({ name: "mail_enabled", label: "Per E-Mail", type: "checkbox", value: n.mail_enabled, wide: true })}
            ${field({ name: "smtp_host", label: "SMTP-Server", value: n.smtp_host, mono: true, placeholder: "smtp.example.org" })}
            ${field({ name: "smtp_port", label: "Port", type: "number", value: n.smtp_port || 587 })}
            ${field({ name: "smtp_security", label: "Verschlüsselung", type: "select", value: n.smtp_security || "starttls", options: [["starttls", "STARTTLS (587)"], ["tls", "TLS (465)"], ["none", "keine"]] })}
            ${field({ name: "smtp_user", label: "Benutzer", value: n.smtp_user })}
            ${field({ name: "smtp_password", label: "Passwort", type: "password", placeholder: has("smtp_password") ? "unverändert (gleicher Server und Port)" : "" })}
            ${field({ name: "mail_from", label: "Absender", value: n.mail_from, placeholder: "monitoring@example.org" })}
            ${field({ name: "mail_to", label: "Empfänger", value: n.mail_to, placeholder: "ich@example.org, …", wide: true })}
            ${field({ name: "mail_links", label: "Knopf „Im Monitoring ansehen“ in Mails", type: "checkbox", value: n.mail_links, wide: true, hint: "Nur einschalten, wenn die Empfänger sich hier anmelden können." })}
          </div></div>
          <div class="section"><div class="section-title">Push</div><div class="form-grid">
            ${field({ name: "hook_enabled", label: "Per Push (ntfy, Gotify, Webhook)", type: "checkbox", value: n.hook_enabled, wide: true })}
            ${field({ name: "hook_kind", label: "Art", type: "select", value: n.hook_kind || "ntfy", options: [["ntfy", "ntfy"], ["gotify", "Gotify"], ["json", "Webhook (JSON)"]] })}
            ${field({ name: "hook_url", label: "URL", value: n.hook_url, mono: true, placeholder: "https://ntfy.sh/mein-thema", wide: true })}
            ${field({ name: "hook_token", label: "Token (optional)", type: "password", placeholder: has("hook_token") ? "unverändert (gleiche Adresse)" : "" })}
          </div></div>
          <div class="section"><div class="section-title">Telegram</div><div class="form-grid">
            ${field({ name: "telegram_enabled", label: "Per Telegram", type: "checkbox", value: n.telegram_enabled, wide: true, hint: "Bot bei @BotFather anlegen (/newbot), dem Bot eine Nachricht schreiben oder ihn in die Gruppe aufnehmen – dann „Chat-ID ermitteln“." })}
            ${field({ name: "telegram_token", label: "Bot-Token", type: "password", mono: true, placeholder: has("telegram_token") ? "unverändert" : "123456789:AA…", wide: true })}
            ${field({ name: "telegram_chat", label: "Chat-ID", value: n.telegram_chat, mono: true, placeholder: "z. B. 123456789 oder -100…", button: "Chat-ID ermitteln", wide: true, hint: "Person, Gruppe oder Kanal (@kanalname). Gruppen-IDs beginnen mit einem Minus." })}
            ${field({ type: "html", name: "telegram_found", wide: true, html: `<div data-tg-chats></div>` })}
          </div></div>
          <div class="flex"><button class="btn" type="submit">Speichern</button><button class="btn gray" type="button" data-test>Testnachricht senden</button></div>
        </form></div>
      <div data-nrules>${loadingPanel()}</div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Monatsbericht</div></div>
        <p class="panel-intro">Am Monatsersten um 6 Uhr geht der Verfügbarkeitsbericht des Vormonats per E-Mail raus – mit Übersicht, den Geräten mit Ausfällen oder Alarmen und der vollständigen Liste als CSV-Anhang. Verschickt wird über den SMTP-Server oben, auch wenn E-Mail-Benachrichtigungen aus sind.</p>
        <form class="form" data-reportset novalidate><div class="form-error" hidden></div><div class="form-grid">
          ${field({ name: "enabled", label: "Monatsbericht per E-Mail verschicken", type: "checkbox", value: rpt.enabled, wide: true })}
          ${field({ name: "mail_to", label: "Empfänger", value: rpt.mail_to, wide: true, placeholder: n.mail_to || "chef@example.org, it@example.org", hint: "Mehrere mit Komma trennen. Leer = die Empfänger der Benachrichtigungen." })}
        </div><div class="flex"><button class="btn" type="submit">Speichern</button>
          <a class="btn gray" href="/api/report/mail" target="_blank" rel="noopener">${icon("eye")} Vorschau (Vormonat)</a>
          <button class="btn gray" type="button" data-report-send>${icon("bell")} Jetzt senden (Vormonat)</button></div></form></div>
    </div>
    <div class="set-pane" role="tabpanel" id="spane-agents" aria-labelledby="stab-agents" data-spane="agents" hidden>
      <div class="panel"><div class="panel-head"><div class="panel-title">Agents</div></div>
        <form class="form" data-agentset novalidate><div class="form-error" hidden></div>
          <div class="section"><div class="section-title">Aktualisierung</div>
          ${field({ name: "auto_update", label: "Agents automatisch aktualisieren", type: "checkbox", value: agc.auto_update, hint: "Ältere Agents laden die Version dieses Servers, prüfen sie und starten neu – zuerst zwei je Betriebssystem, die übrigen, wenn sie dort 30 Minuten läuft. Startet sie nicht richtig, kehrt der Agent zur bisherigen Version zurück." })}
          </div>
          <div class="section"><div class="section-title">Windows- und Linux-Updates</div>
          <p class="hint" style="margin:-8px 0 0">Ob ausstehende Updates überwacht werden, stellst du auf der Seite <a href="/updates" data-go>Updates</a> unter „Überwachung einstellen“ ein.</p></div>
          <div class="section"><div class="section-title">Dienste auf allen Agents überwachen</div>
          <p class="hint" style="margin:-8px 0 0">Gilt für jeden Agent des jeweiligen Systems, auf dem es passende Dienste gibt. Überwacht wird jeder passende Dienst, der läuft oder automatisch startet; er muss laufen. Ein Eintrag pro Zeile, <code>*</code> steht für beliebige Zeichen – z. B. <code>veeam*</code> für alles von Veeam. Verglichen wird mit dem Dienstnamen und dem Anzeigenamen. Ausnahmen trägst du am Gerät unter „Diese Dienste ignorieren“ ein.</p>
          <div class="form-grid">
            ${field({ name: "windows_services", label: "Windows", type: "textarea", mono: true, rows: 4, value: (agc.windows_services || []).join("\n"), placeholder: "veeam*\nMSSQL$*\nSpooler" })}
            ${field({ name: "linux_services", label: "Linux", type: "textarea", mono: true, rows: 4, value: (agc.linux_services || []).join("\n"), placeholder: "veeam*\nssh\npostgresql*" })}
          </div></div>
          <div class="flex"><button class="btn" type="submit">Speichern</button><a class="btn gray" href="/agents" data-go>Agents installieren und verwalten</a></div></form></div>

    </div>
    <div class="set-pane" role="tabpanel" id="spane-backup" aria-labelledby="stab-backup" data-spane="backup" hidden><div data-srvbackup>${loadingPanel()}</div></div>
    <div class="set-pane" role="tabpanel" id="spane-update" aria-labelledby="stab-update" data-spane="update" hidden><div data-update>${loadingPanel()}</div></div>
    <div class="set-pane" role="tabpanel" id="spane-api" aria-labelledby="stab-api" data-spane="api" hidden><div class="grid">
      <div class="panel flush"><div class="panel-head"><div class="panel-title">API-Token</div><div class="actions"><button class="btn" type="button" data-tok-add>${icon("plus")} Token erstellen</button></div></div>
        <p class="panel-intro">Für eine Zentrale oder andere Programme: nur lesender Zugriff auf Zusammenfassung, Geräte und Alarme.</p>
        <div data-tokens></div>
        <div style="padding:0 16px 16px"><div class="section-title" style="margin-bottom:6px">Beispiel</div>${codeBlock(`curl -s -H "Authorization: Bearer <TOKEN>" ${origin}/api/v1/summary`)}
          <p class="muted small mt">Weitere Endpunkte: <code>/api/v1/devices</code>, <code>/api/v1/devices/&lt;id&gt;</code>, <code>/api/v1/alerts?state=active</code>. Bei selbst signiertem Zertifikat curl mit <code>-k</code> oder <code>--cacert</code> aufrufen.</p></div></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Zentrale</div></div>
        <p class="panel-intro">Optional: Die Zusammenfassung regelmäßig an eine zentrale Instanz schicken – praktisch, wenn diese den Server nicht direkt erreicht.</p>
        <form class="form" data-central novalidate><div class="form-error" hidden></div><div class="form-grid">
          ${field({ name: "enabled", label: "Zusammenfassung an die Zentrale senden", type: "checkbox", value: cen.enabled, wide: true })}
          ${field({ name: "url", label: "URL der Zentrale", value: cen.url, mono: true, wide: true, placeholder: "https://zentrale.example.org/api/push" })}
          ${field({ name: "token", label: "Token", type: "password", mono: true, placeholder: cen.has_token ? "unverändert (gleiche Adresse)" : "", hint: "Wird als Bearer-Token mitgeschickt." })}
          ${field({ name: "interval", label: "Alle (Minuten)", type: "number", min: 1, value: cen.interval || 5 })}
          ${field({ name: "thresholds", label: "Schwellwerte der Zentrale übernehmen", type: "checkbox", value: cen.thresholds, wide: true, hint: "PK95 Zentrale kann Schwellwerte für alle Kunden vorgeben. Was hier im Monitoring eingestellt ist, geht immer vor." })}
          ${field({ name: "details", label: "Checks und Messwerte übermitteln", type: "checkbox", value: cen.details, wide: true, hint: "Alle Checks mit CPU, Arbeitsspeicher, Festplatten usw. sind dann auch in PK95 Zentrale zu sehen, ohne Zugriff auf dieses Monitoring. Ohne Haken gehen nur Zustand, Auslastung und Alarme der Geräte dorthin." })}
        </div><div><button class="btn" type="submit">Speichern</button></div></form></div>
      <div class="panel"><div class="panel-head"><div class="panel-title">Lebenszeichen</div></div>
        <p class="panel-intro">Optional: Ruft regelmäßig eine Adresse außerhalb auf, z. B. bei PK95 Uptime, Uptime Kuma oder healthchecks.io. Fällt das Monitoring selbst aus, bleiben die Aufrufe aus, und der andere Dienst schlägt Alarm.</p>
        <form class="form" data-heartbeat novalidate><div class="form-error" hidden></div><div class="form-grid">
          ${field({ name: "enabled", label: "Lebenszeichen senden", type: "checkbox", value: hbt.enabled, wide: true })}
          ${field({ name: "url", label: "Adresse", value: hbt.url, mono: true, wide: true, placeholder: "https://uptime.example.org/api/push/TOKEN", hint: "Wird mit GET aufgerufen, solange die Abfragen laufen und die Datenbank beschreibbar ist." })}
          ${field({ name: "interval", label: "Alle (Minuten)", type: "number", min: 1, max: 60, value: hbt.interval || 1, hint: "Beim anderen Dienst mindestens das Doppelte als Wartezeit einstellen." })}
        </div><div data-hb-state>${heartbeatState(hbt)}</div><div><button class="btn" type="submit">Speichern</button></div></form></div>
    </div></div>
    <div class="set-pane" role="tabpanel" id="spane-users" aria-labelledby="stab-users" data-spane="users" hidden>${loadingPanel()}</div>
    <div class="set-pane" role="tabpanel" id="spane-account" aria-labelledby="stab-account" data-spane="account" hidden>${accountPane(pks)}</div>`;
  // tabs: #notify, #thresholds … in the address (shareable, survives a reload)
  const stabs = qsa("[data-stab]", el);
  const showTab = (k, focus) => {
    if (!STABS.some(([x]) => x === k)) k = "general";
    stabs.forEach((b) => {
      const on = b.dataset.stab === k;
      b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    qsa("[data-spane]", el).forEach((p) => { p.hidden = p.dataset.spane !== k; });
    history.replaceState({}, "", location.pathname + (k === "general" ? "" : "#" + k));
  };
  stabs.forEach((b, i) => {
    b.onclick = () => showTab(b.dataset.stab);
    b.onkeydown = (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); showTab(stabs[(i + (e.key === "ArrowRight" ? 1 : stabs.length - 1)) % stabs.length].dataset.stab, true); }
    };
  });
  showTab(location.hash.slice(1));
  bindCopy(el);

  // Allgemein
  formSubmit(qs("[data-general]", el), async (v) => {
    const r = await PUT("/api/settings", { general: { instance: v.instance.trim(), public_url: v.public_url.trim(), retention_raw_days: v.retention_raw_days, retention_5m_days: v.retention_5m_days, retention_1h_days: v.retention_1h_days,
      retention_event_days: v.retention_event_days, retention_alert_days: v.retention_alert_days } });
    const inst = (r.general || {}).instance ?? v.instance.trim();
    setInstance(inst);
    qs("[data-sys-instance]", el).textContent = inst || "—";
    toast("Gespeichert.");
  }, "general");

  // Abmeldung
  formSubmit(qs("[data-sessions]", el), async (v) => {
    await PUT("/api/settings", { sessions: { idle_minutes: Number(v.idle_minutes), max_hours: Number(v.max_hours) } });
    toast("Gespeichert. Gilt sofort für alle Anmeldungen.");
    checkSession();
  }, "sessions");

  // Monatsbericht
  const rf = qs("[data-reportset]", el);
  formSubmit(rf, async (v) => { await PUT("/api/settings", { report: { enabled: v.enabled, mail_to: v.mail_to.trim() } }); toast("Gespeichert."); }, "report");
  qs("[data-report-send]", el).onclick = (e) => run(e.currentTarget, async () => {
    showErrors(rf, null);
    try { await POST("/api/report/send", {}); toast("Monatsbericht verschickt."); }
    catch (err) { showErrors(rf, err); }
  });

  // Sicherung
  backupPanel(qs("[data-srvbackup]", el), () => token === pageToken).catch((e) => { qs("[data-srvbackup]", el).innerHTML = `<div class="panel">${esc(e.message)}</div>`; });

  // Aktualisierung
  updatePanel(qs("[data-update]", el), () => token === pageToken).catch((e) => { qs("[data-update]", el).innerHTML = `<div class="panel">${esc(e.message)}</div>`; });

  // Benachrichtigungsregeln
  notifyRulesPanel(qs("[data-nrules]", el)).catch((e) => { qs("[data-nrules]", el).innerHTML = `<div class="panel">${esc(e.message)}</div>`; });

  // Benachrichtigungen
  const nf = qs("[data-notify]", el);
  const nv = () => { const v = formValues(nf); delete v.tg_pick; v.smtp_port = Number(v.smtp_port) || 587; return { notify: v }; };
  nf.onsubmit = async (e) => { e.preventDefault(); try { showErrors(nf, null); await PUT("/api/settings", nv()); toast("Gespeichert."); } catch (err) { showErrors(nf, stripErr(err, "notify")); } };
  const tgBtn = qs('[data-fbtn="telegram_chat"]', el), tgBox = qs("[data-tg-chats]", el);
  tgBtn.onclick = () => run(tgBtn, async () => {
    showErrors(nf, null);
    tgBox.innerHTML = "";
    let r;
    try { r = await POST("/api/settings/telegram/chats", { token: qs('[name="telegram_token"]', nf).value }); }
    catch (err) { showErrors(nf, err); return; }
    const chats = r.chats || [];
    const set1 = (c) => { qs('[name="telegram_chat"]', nf).value = String(c.id); qs('[name="telegram_enabled"]', nf).checked = true; tgBox.innerHTML = ""; toast(`Chat „${c.title || c.id}“ übernommen – jetzt speichern.`); };
    if (!chats.length) {
      tgBox.innerHTML = callout("yellow", "Noch keine Nachricht an den Bot", "Schreib dem Bot in Telegram etwas (z. B. /start). Für eine Gruppe: Bot hinzufügen und dort eine Nachricht schreiben. Dann noch einmal „Chat-ID ermitteln“.");
      return;
    }
    if (chats.length === 1) { set1(chats[0]); return; }
    const kind = { private: "Person", group: "Gruppe", supergroup: "Gruppe", channel: "Kanal" };
    tgBox.innerHTML = `<div class="fl">Welcher Chat?</div><div class="radio-cards">${chats.map((c, i) => `<label class="radio-card"><input type="radio" name="tg_pick" value="${i}"><span><b>${esc(c.title || String(c.id))}</b><small>${esc(kind[c.type] || c.type)} · <span class="mono">${esc(c.id)}</span></small></span></label>`).join("")}</div>`;
    qsa('[name="tg_pick"]', tgBox).forEach((x) => x.onchange = () => set1(chats[+x.value]));
  });
  qs("[data-test]", el).onclick = (e) => run(e.currentTarget, async () => {
    showErrors(nf, null);
    try { await POST("/api/settings/test", nv()); toast("Testnachricht verschickt."); }
    catch (err) { showErrors(nf, stripErr(err, "notify")); }
  });

  // API-Token
  const drawTokens = (list) => {
    qs("[data-tokens]", el).innerHTML = list.length ? `<div class="table-wrap"><table class="resp"><thead><tr><th>Name</th><th>Token</th><th>Erstellt</th><th>Zuletzt benutzt</th><th></th></tr></thead><tbody>
      ${list.map((t) => `<tr><td data-l="Name" class="t-main">${esc(t.name)}</td><td data-l="Token" class="mono small">${esc(t.prefix || "")}…</td>
        <td data-l="Erstellt" class="small nowrap">${esc(fmtTime(t.created, true))}</td><td data-l="Zuletzt benutzt" class="small nowrap">${t.last_used ? esc(fmtAgo(t.last_used)) : '<span class="muted">nie</span>'}</td>
        <td class="act"><button class="ib red" type="button" title="Löschen" aria-label="Token ${esc(t.name)} löschen" data-tok-del="${esc(t.id)}">${icon("trash")}</button></td></tr>`).join("")}
      </tbody></table></div>` : `<div style="padding:0 16px 16px" class="muted small">Noch kein API-Token.</div>`;
    qsa("[data-tok-del]", el).forEach((b) => b.onclick = async () => {
      const t = list.find((x) => String(x.id) === b.dataset.tokDel);
      if (await confirmDialog({ title: `Token „${t ? t.name : ""}“ löschen?`, text: "Programme, die ihn benutzen, bekommen danach keinen Zugriff mehr.", button: "Löschen" }))
        run(b, async () => { await DEL(`/api/tokens/${enc(b.dataset.tokDel)}`); drawTokens((await GET("/api/tokens")).tokens || []); }, "Token gelöscht.");
    });
  };
  drawTokens(tok.tokens || []);
  qs("[data-tok-add]", el).onclick = () => formDialog({
    title: "API-Token erstellen", ic: "key", button: "Erstellen", cls: "",
    text: "Der Token erlaubt nur lesenden Zugriff auf die externe API (/api/v1/…).",
    fields: [{ name: "name", label: "Name", required: true, placeholder: "z. B. Zentrale", wide: true }],
    submit: async (v) => {
      const r = await POST("/api/tokens", { name: v.name.trim() });
      drawTokens((await GET("/api/tokens")).tokens || []);
      setTimeout(() => {
        const d = openDialog(`<div class="dlg-head"><span class="dlg-ic">${icon("key")}</span><div class="grow"><div class="dlg-title">API-Token „${esc(r.name || v.name)}“</div>
            <p class="dlg-text">Kopiere ihn jetzt – er wird nur dieses eine Mal angezeigt und lässt sich nicht wieder abrufen.</p></div></div>
          <div class="dlg-body">${codeBlock(r.token || "")}${callout("yellow", "Wie ein Passwort behandeln", "Wer den Token hat, sieht alle Geräte, Zustände und Alarme dieser Instanz.")}</div>
          <div class="dlg-foot"><button class="btn" type="button" data-close>Fertig</button></div>`);
        bindCopy(d);
        qs("[data-close]", d).onclick = () => d.close();
        qs("[data-copy]", d).focus();
      }, 0);
    },
  });

  // Zentrale
  formSubmit(qs("[data-central]", el), async (v) => {
    await PUT("/api/settings", { central: { enabled: v.enabled, url: v.url.trim(), token: v.token, interval: v.interval || 5, thresholds: v.thresholds, details: v.details } });
    qs('[name="token"]', el).value = "";
    toast("Gespeichert.");
  }, "central");

  // Lebenszeichen: the server calls within 30 seconds after a change
  const hbForm = qs("[data-heartbeat]", el);
  formSubmit(hbForm, async (v) => {
    const r = await PUT("/api/settings", { heartbeat: { enabled: v.enabled, url: v.url.trim(), interval: v.interval || 1 } });
    qs("[data-hb-state]", hbForm).innerHTML = heartbeatState(r.heartbeat || {});
    toast(v.enabled ? "Gespeichert. Das erste Lebenszeichen geht in spätestens 30 Sekunden hinaus." : "Gespeichert.");
  }, "heartbeat");

  // Agents
  formSubmit(qs("[data-agentset]", el), async (v) => {
    const lines = (x) => String(x || "").split(/\n+/).map((y) => y.trim()).filter(Boolean);
    await PUT("/api/settings", { agent: { auto_update: v.auto_update, windows_services: lines(v.windows_services), linux_services: lines(v.linux_services) } });
    toast("Gespeichert – gilt ab dem nächsten Bericht der Agents.");
  }, "agent");

  // Benutzer, Konto
  usersPanel(qs('[data-spane="users"]', el)).catch((e) => { qs('[data-spane="users"]', el).innerHTML = callout("red", "Die Benutzer konnten nicht geladen werden", esc(e.message)); });
  bindAccount(el, pks);
};

render();
