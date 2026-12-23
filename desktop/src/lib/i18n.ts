import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Language = "vi" | "en";

const LANG_STORAGE_KEY = "ictc.archive.lang";

const MESSAGES = {
  vi: {
    appName: "ICTC Archive",
    appTagline: "Miễn phí · Nhanh · Mã nguồn mở",
    // TitleBar
    back: "Quay lại (Alt+Left)",
    forward: "Tiến tới (Alt+Right)",
    upFolder: "Lên thư mục cha (Backspace)",
    filterPlaceholder: "Lọc tệp trong kho lưu trữ...",
    clearFilter: "Xóa bộ lọc",
    themeLight: "Giao diện: Sáng",
    themeDark: "Giao diện: Tối",
    themeGray: "Giao diện: Xám dịu",
    updateAvailable: "Có bản mới v{version}",
    updateBadge: "Cập nhật v{version}",
    settings: "Cài đặt",
    minimize: "Thu nhỏ",
    maximize: "Phóng to",
    close: "Đóng",
    switchLangTooltip: "Chuyển ngôn ngữ (VI / EN)",

    // Toolbar
    noArchiveOpen: "Chưa mở tệp nén nào",
    password: "Mật khẩu",
    openArchive: "Mở tệp nén",
    createArchive: "Tạo tệp nén",
    compressSelected: "Nén ({count})",
    smartExtract: "Giải nén thông minh",
    smartExtractSelected: "Giải nén mục chọn ({count})",
    smartExtractTooltip: "Tự động giải nén tại đây nếu có 1 thư mục gốc, hoặc tạo thư mục con nếu có nhiều tệp rời",
    extractHere: "Giải nén tại đây",
    extractToFolder: "Giải nén vào thư mục",
    extractTo: "Giải nén tới…",
    testArchive: "Kiểm tra",
    preview: "Xem trước",
    previewTooltip: "Bật/tắt xem nhanh (Phím Space)",

    // KPI Stats Strip
    kpiFormat: "Định dạng",
    kpiEntries: "Nội dung",
    kpiFilesFolders: "{files} tệp · {folders} thư mục",
    kpiSize: "Dung lượng",
    kpiSaved: "Tiết kiệm",
    kpiEncrypted: "Mã hóa AES-256",
    kpiUnencrypted: "Không mã hóa",

    // Sidebar
    places: "Truy cập nhanh",
    expandSidebar: "Mở rộng thanh bên",
    collapseSidebar: "Thu gọn thanh bên",
    archiveScope: "Phạm vi tệp nén",
    allEntries: "Tất cả mục",
    foldersOnly: "Chỉ thư mục",
    filesOnly: "Chỉ tệp tin",
    encryptedOnly: "Có mã hóa",
    recentArchives: "Tệp nén gần đây",

    // Create Archive Dialog
    createTitle: "Tạo tệp nén mới",
    createDesc: "Nén tệp và thư mục đa luồng, hỗ trợ mức nén Siêu cao (Ultra), ZIP-Zstd và mã hóa AES-256.",
    sourceItems: "Tệp & thư mục nguồn ({count})",
    addFiles: "Thêm tệp",
    addFolders: "Thêm thư mục",
    noInputsYet: "Chưa chọn tệp hoặc thư mục nào.",
    archiveFormat: "Định dạng nén",
    compressionLevel: "Mức độ nén",
    levelStore: "Lưu trữ (nhanh nhất, không nén)",
    levelFast: "Nhanh (Fast)",
    levelNormal: "Cân bằng (Normal)",
    levelMaximum: "Cao (Maximum)",
    levelUltra: "Siêu cao (Ultra — nén sâu nhất)",
    zipMethod: "Thuật toán nén ZIP",
    zipMethodDeflate: "Deflate (Tương thích 100% Windows Explorer)",
    zipMethodZstd: "Zstandard (Nén sâu hơn & giải nén siêu nhanh)",
    destinationArchive: "Đường dẫn tệp nén đích",
    browse: "Chọn…",
    aesEncryption: "Mã hóa AES-256",
    aesDescAvailable: "Bảo vệ dữ liệu bằng mật khẩu mạnh",
    aesDescUnavailable: "Chỉ hỗ trợ cho định dạng ZIP và 7Z",
    workerThreads: "Số luồng CPU",
    threadsPlaceholder: "0 = Tự động",
    encryptionPassword: "Mật khẩu mã hóa",
    enterStrongPassword: "Nhập mật khẩu bảo vệ",
    errNoInputs: "Hãy thêm ít nhất một tệp hoặc thư mục để nén.",
    errNoOutput: "Hãy chọn đường dẫn lưu tệp nén.",
    errNoPassword: "Hãy nhập mật khẩu AES-256 hoặc tắt chế độ mã hóa.",
    cancel: "Hủy",

    // Extract Dialog
    extractTitle: "Giải nén tệp",
    extractDescSelected: "Đang giải nén {count} mục đã chọn với bảo vệ chống Zip-Slip.",
    extractDescAll: "Giải nén toàn bộ nội dung từ {name}.",
    extractMode: "Chế độ giải nén",
    extractModeSmart: "Giải nén thông minh (khuyên dùng)",
    extractModeCustom: "Giải nén vào thư mục tùy chọn",
    extractModeToFolder: "Giải nén vào thư mục cùng tên tệp nén",
    extractModeHere: "Giải nén trực tiếp tại đây",
    destinationFolder: "Thư mục đích",
    passwordIfEncrypted: "Mật khẩu (nếu có mã hóa)",
    leaveBlankIfNone: "Để trống nếu tệp không có mật khẩu",
    overwriteExisting: "Ghi đè tệp đã tồn tại",
    extractFiles: "Bắt đầu giải nén",

    // Password Dialog
    passwordRequired: "Yêu cầu mật khẩu",
    passwordPromptDesc: "Nhập mật khẩu cho {name} để mở hoặc giải nén dữ liệu.",
    incorrectPassword: "Mật khẩu không đúng. Vui lòng thử lại.",
    unlockArchive: "Mở khóa",

    // Settings Dialog
    settingsTitle: "Cài đặt",
    settingsDesc: "Tùy chỉnh ngôn ngữ, giao diện phẳng, mật độ hiển thị, menu chuột phải và cập nhật tự động.",
    languageLabel: "Ngôn ngữ hiển thị",
    colorTheme: "Chủ đề màu",
    themeLightOpt: "Sáng (ICTC Flat Light)",
    themeDarkOpt: "Tối (Deep Slate Dark)",
    themeGrayOpt: "Xám dịu (Soft Slate)",
    listDensity: "Mật độ danh sách",
    densityCompact: "Gọn (26 px)",
    densityStandard: "Tiêu chuẩn (34 px)",
    densityComfortable: "Thoải mái (40 px)",
    contextMenuLabel: "Menu chuột phải Windows Explorer",
    contextMenuDesc:
      'Thêm "Nén bằng ICTC Archive", "Giải nén thông minh", "Giải nén tại đây" vào menu chuột phải (HKCU, không cần quyền Admin, gỡ sạch hoàn toàn).',
    updatesTitle: "Cập nhật phiên bản",
    checkingUpdates: "Đang kiểm tra bản mới từ GitHub Releases…",
    updateNewAvailable: "Có phiên bản mới: v{latest} (hiện tại: v{current})",
    upToDate: "Bạn đang dùng phiên bản mới nhất (v{current})",
    currentVersion: "Phiên bản hiện tại: v{current}",
    checkNow: "Kiểm tra ngay",
    checking: "Đang kiểm tra…",
    updateNow: "Cập nhật ngay",
    updating: "Đang cập nhật…",
    aboutTitle: "Giới thiệu ICTC Archive",
    aboutDesc: "Phiên bản {version} · Miễn phí 100%, không quảng cáo · Giấy phép MIT (phát triển bởi ICTC)",
    done: "Xong",

    // Operation Center
    opCreating: "Đang nén {name}",
    opTesting: "Đang kiểm tra {name}",
    opExtracting: "Đang giải nén {name}",
    opDone: "Hoàn tất — {name}",
    opCancelled: "Đã hủy — {name}",
    opFailed: "Lỗi — {name}",
    opPaused: "Tạm dừng",
    opVerbPaused: "đang tạm dừng",
    opVerbCompressing: "đang nén",
    opVerbTesting: "đang kiểm tra",
    opVerbExtracting: "đang giải nén",
    opScanning: "Đang quét danh sách tệp…",
    opElapsed: "Thời gian đã chạy",
    opTimeLeft: "Thời gian còn lại",
    opSpeed: "Tốc độ",
    opProcessed: "Đã xử lý",
    opFiles: "tệp",
    opBackground: "Chạy nền",
    opPause: "Tạm dừng",
    opResume: "Tiếp tục",
    opOpenFolder: "Mở thư mục",
    opOpenApp: "Mở ICTC Archive",
  },
  en: {
    appName: "ICTC Archive",
    appTagline: "Free · Fast · Open Source",
    // TitleBar
    back: "Back (Alt+Left)",
    forward: "Forward (Alt+Right)",
    upFolder: "Up one folder (Backspace)",
    filterPlaceholder: "Filter archive entries...",
    clearFilter: "Clear filter",
    themeLight: "Theme: Light",
    themeDark: "Theme: Dark",
    themeGray: "Theme: Soft Slate",
    updateAvailable: "Update available: v{version}",
    updateBadge: "Update v{version}",
    settings: "Settings",
    minimize: "Minimize",
    maximize: "Maximize",
    close: "Close",
    switchLangTooltip: "Switch language (VI / EN)",

    // Toolbar
    noArchiveOpen: "No archive open",
    password: "Password",
    openArchive: "Open archive",
    createArchive: "New archive",
    compressSelected: "Compress ({count})",
    smartExtract: "Smart extract",
    smartExtractSelected: "Extract selected ({count})",
    smartExtractTooltip: "Extracts here if archive has a single root folder, otherwise creates a subfolder",
    extractHere: "Extract here",
    extractToFolder: "Extract to folder",
    extractTo: "Extract to…",
    testArchive: "Test",
    preview: "Preview",
    previewTooltip: "Toggle Quick Look preview (Space)",

    // KPI Stats Strip
    kpiFormat: "Format",
    kpiEntries: "Contents",
    kpiFilesFolders: "{files} files · {folders} folders",
    kpiSize: "Size",
    kpiSaved: "Saved",
    kpiEncrypted: "AES-256 Encrypted",
    kpiUnencrypted: "Standard",

    // Sidebar
    places: "Places",
    expandSidebar: "Expand sidebar",
    collapseSidebar: "Collapse sidebar",
    archiveScope: "Archive scope",
    allEntries: "All entries",
    foldersOnly: "Folders only",
    filesOnly: "Files only",
    encryptedOnly: "Encrypted",
    recentArchives: "Recent archives",

    // Create Archive Dialog
    createTitle: "Create archive",
    createDesc: "Compress files and folders with multi-threaded workers, Ultra compression, ZIP-Zstd, and optional AES-256 encryption.",
    sourceItems: "Source files & folders ({count})",
    addFiles: "Add files",
    addFolders: "Add folders",
    noInputsYet: "No inputs selected yet.",
    archiveFormat: "Archive format",
    compressionLevel: "Compression level",
    levelStore: "Store (fastest, 0%)",
    levelFast: "Fast",
    levelNormal: "Normal",
    levelMaximum: "Maximum",
    levelUltra: "Ultra (highest compression)",
    zipMethod: "ZIP compression method",
    zipMethodDeflate: "Deflate (100% Windows Explorer compatible)",
    zipMethodZstd: "Zstandard (higher ratio & faster extraction)",
    destinationArchive: "Destination archive",
    browse: "Browse…",
    aesEncryption: "AES-256 encryption",
    aesDescAvailable: "Protect entries with a password",
    aesDescUnavailable: "Available for ZIP and 7Z formats",
    workerThreads: "Worker threads",
    threadsPlaceholder: "0 = Auto",
    encryptionPassword: "Encryption password",
    enterStrongPassword: "Enter strong password",
    errNoInputs: "Add at least one file or folder to compress.",
    errNoOutput: "Choose an output archive path.",
    errNoPassword: "Enter an AES-256 encryption password or turn encryption off.",
    cancel: "Cancel",

    // Extract Dialog
    extractTitle: "Extract archive",
    extractDescSelected: "Extracting {count} selected item(s) with Zip-Slip path sanitization.",
    extractDescAll: "Extracting all files from {name}.",
    extractMode: "Extraction mode",
    extractModeSmart: "Smart extract (recommended)",
    extractModeCustom: "Extract to custom path",
    extractModeToFolder: "Extract to archive folder",
    extractModeHere: "Extract here (beside archive)",
    destinationFolder: "Destination folder",
    passwordIfEncrypted: "Password (if encrypted)",
    leaveBlankIfNone: "Leave blank if unencrypted",
    overwriteExisting: "Overwrite existing files",
    extractFiles: "Extract files",

    // Password Dialog
    passwordRequired: "Password required",
    passwordPromptDesc: "Enter the password for {name} to decrypt its contents.",
    incorrectPassword: "Incorrect password. Try again.",
    unlockArchive: "Unlock archive",

    // Settings Dialog
    settingsTitle: "Settings",
    settingsDesc: "Customize language, flat theme, row density, Windows Explorer integration, and auto-updates.",
    languageLabel: "Display language",
    colorTheme: "Color theme",
    themeLightOpt: "Light (ICTC Flat Light)",
    themeDarkOpt: "Dark (Deep Slate Dark)",
    themeGrayOpt: "Soft Slate",
    listDensity: "List density",
    densityCompact: "Compact (26 px)",
    densityStandard: "Standard (34 px)",
    densityComfortable: "Comfortable (40 px)",
    contextMenuLabel: "Windows Explorer context menu",
    contextMenuDesc:
      'Adds "Compress with ICTC Archive", "Smart Extract", and "Extract Here" to right-click menus under current user (HKCU, reversible, no admin required).',
    updatesTitle: "Updates",
    checkingUpdates: "Checking GitHub Releases for updates…",
    updateNewAvailable: "New version available: v{latest} (installed: v{current})",
    upToDate: "You are up to date (v{current})",
    currentVersion: "Current version: v{current}",
    checkNow: "Check now",
    checking: "Checking…",
    updateNow: "Update now",
    updating: "Updating…",
    aboutTitle: "About ICTC Archive",
    aboutDesc: "Version {version} · 100% Free & Open Source (MIT) · Built by ICTC",
    done: "Done",

    // Operation Center
    opCreating: "Creating {name}",
    opTesting: "Testing {name}",
    opExtracting: "Extracting {name}",
    opDone: "Done — {name}",
    opCancelled: "Cancelled — {name}",
    opFailed: "Failed — {name}",
    opPaused: "Paused",
    opVerbPaused: "paused",
    opVerbCompressing: "compressing",
    opVerbTesting: "testing",
    opVerbExtracting: "extracting",
    opScanning: "Scanning entries…",
    opElapsed: "Elapsed time",
    opTimeLeft: "Time left",
    opSpeed: "Speed",
    opProcessed: "Processed",
    opFiles: "files",
    opBackground: "Background",
    opPause: "Pause",
    opResume: "Resume",
    opOpenFolder: "Open folder",
    opOpenApp: "Open ICTC Archive",
  },
} as const;

export type MessageKey = keyof typeof MESSAGES.vi;

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return saved === "en" ? "en" : "vi";
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === "vi" ? "en" : "vi"));
  }, []);

  const t = useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => {
      let text: string = MESSAGES[lang][key] ?? MESSAGES.en[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
        }
      }
      return text;
    },
    [lang],
  );

  return React.createElement(
    I18nContext.Provider,
    { value: { lang, setLang, toggleLang, t } },
    children,
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return ctx;
}
