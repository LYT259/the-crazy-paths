import type { Lang } from './i18n';

const ZH = {
  general: '通用', field: '场地', safety: '安全', ai: 'AI 助手', updates: '更新',
  categories: '设置分类', close: '关闭设置',
  generalDescription: '按你的习惯调整语言与外观。',
  fieldDescription: '设置启动时使用的场地与显示单位。',
  safetyDescription: '管理台架测试期间的操作保护。',
  aiDescription: '选择 AI 服务并管理连接凭据。',
  updatesDescription: '选择更新通道并检查应用更新。',
  immediate: '设置自动保存', fieldCurrent: '当前场地',
  lockEnabled: '干测试锁已开启', lockDisabled: '干测试锁已关闭',
  enableLock: '开启干测试锁', disableLock: '解除干测试锁…',
  lockOffHint: '演出及机器人使能操作仍受各自的安全条件约束。',
  checkFailed: '无法检查更新，请确认网络连接后重试。',
};
type PreferenceStrings = { [K in keyof typeof ZH]: string };
const TW: PreferenceStrings = {
  general: '通用', field: '場地', safety: '安全', ai: 'AI 助手', updates: '更新',
  categories: '設定分類', close: '關閉設定',
  generalDescription: '按你的習慣調整語言與外觀。',
  fieldDescription: '設定啟動時使用的場地與顯示單位。',
  safetyDescription: '管理台架測試期間的操作保護。',
  aiDescription: '選擇 AI 服務並管理連線憑據。',
  updatesDescription: '選擇更新通道並檢查應用程式更新。',
  immediate: '設定自動儲存', fieldCurrent: '目前場地',
  lockEnabled: '乾測試鎖已開啟', lockDisabled: '乾測試鎖已關閉',
  enableLock: '開啟乾測試鎖', disableLock: '解除乾測試鎖…',
  lockOffHint: '演出及機器人使能操作仍受各自的安全條件約束。',
  checkFailed: '無法檢查更新，請確認網絡連線後重試。',
};
const EN: PreferenceStrings = {
  general: 'General', field: 'Field', safety: 'Safety', ai: 'AI Assistant', updates: 'Updates',
  categories: 'Settings categories', close: 'Close settings',
  generalDescription: 'Choose the language and appearance that work for you.',
  fieldDescription: 'Choose your startup field and display units.',
  safetyDescription: 'Manage protection during bench testing.',
  aiDescription: 'Choose an AI service and manage its credentials.',
  updatesDescription: 'Choose a release channel and check for updates.',
  immediate: 'Settings save automatically', fieldCurrent: 'Current field',
  lockEnabled: 'Dry-test lock is on', lockDisabled: 'Dry-test lock is off',
  enableLock: 'Turn on dry-test lock', disableLock: 'Release dry-test lock…',
  lockOffHint: 'Show and robot enable controls still require their own safety conditions.',
  checkFailed: 'Unable to check for updates. Check your connection and try again.',
};
export const PREFERENCE_STRINGS: Record<Lang, PreferenceStrings> = { 'zh-CN': ZH, 'zh-TW': TW, 'en-US': EN };
