import { defineManifest } from '@crxjs/vite-plugin'
import pkg from './package.json' with { type: 'json' }

export default defineManifest({
  manifest_version: 3,
  name: pkg.name,
  description: pkg.description,
  version: pkg.version,
  icons: {
    48: 'public/logo.png',
  },
  action: {
    default_icon: {
      48: 'public/logo.png',
    },
    default_popup: 'src/popup/index.html',
  },
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  content_scripts: [{
    js: ['src/content/main.ts'],
    matches: ['https://*/*'],
  }],
  permissions: [
    'storage',
    'tabs',
    'contextMenus',
    'sidePanel',
    'contentSettings',
  ],
  host_permissions: [
    'https://fuyao.aicubes.cn/*',
    'https://push2ex.eastmoney.com/*',
    'https://qt.gtimg.cn/*',
    'https://web.ifzq.gtimg.cn/*',
    'https://*.push2his.eastmoney.com/*',
    'https://money.finance.sina.com.cn/*',
    'https://quotes.sina.cn/*',
    'https://assets.linkdiary.cn/shares/zh_a_list.json',
    'https://assets.linkdiary.cn/shares/trade-data-list.txt',
  ],
  side_panel: {
    default_path: 'src/sidepanel/index.html',
  },
})
