import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

const pages = [
  {
    path: '/overview',
    name: 'overview',
    component: () => import('../views/market-overview/index.vue'),
    meta: {
      title: '市场概览',
      description: '查看全市场成交情况与涨跌分布，掌握市场整体动态。',
    },
  },
  {
    path: '/auction-analysis',
    name: 'auction-analysis',
    component: () => import('../views/auction-analysis/index.vue'),
    meta: {
      title: '竞价分析',
      description: '跟踪开盘竞价阶段、样本强弱与成交参与度，聚焦重点观察股票。',
    },
  },
  {
    path: '/limit-analysis',
    name: 'limit-analysis',
    component: () => import('../views/limit-analysis/index.vue'),
    meta: {
      title: '涨停分析',
      description: '集中查看涨停相关分析。',
    },
  },
  {
    path: '/stock-changes',
    name: 'stock-changes',
    component: () => import('../views/stock-changes/index.vue'),
    meta: {
      title: '异动监控',
      description: '追踪盘中大单、价格与封板异动，观察买卖方向和个股活跃度。',
    },
  },
] satisfies RouteRecordRaw[]

export const monitorMenuItems = pages.map(({ path, name, meta }) => ({
  path,
  name,
  title: meta.title,
  description: meta.description,
}))

const router = createRouter({
  // 扩展页面没有服务端路由回退，保留真实 HTML 路径以支持刷新及直接访问。
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/overview' },
    ...pages,
    { path: '/:pathMatch(.*)*', redirect: '/overview' },
  ],
})

router.afterEach((to) => {
  document.title = `${String(to.meta.title ?? '监控工作台')} · A 股监控`
})

export default router
