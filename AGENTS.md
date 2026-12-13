# 项目说明

A 股浏览器插件

技术栈：element plus、tailwindcss、vite、vue3、typescript、axios

获取行情信息主要依赖于 stock-sdk，有 stock-sdk 的 mcp 还有 skill 参考使用。

不要使用koca的skill,要使用element plus的

## 代码生成规范

代码一定要精简易读，如果是不是必要，不要上一些对阅读性不好的代码，否则后面人工维护调试比较困难。

### 元素样式

- 尽量使用 tailwindcss 来设置元素样式。
- 关于百分比相关的元素，大于等于0，字体显示为红色，小于零为绿色

### 模块化

尽量采用模块化开发的方式，可以进行复用的常量、函数单独抽取到 utils 文件夹中。

### 页面目录与组件命名

- `views` 目录下每个页面使用独立文件夹，页面入口统一命名为 `index.vue`，例如 `views/market-overview/index.vue`。
- 页面中的其他子组件使用大驼峰（PascalCase）命名，例如 `MarketSummary.vue`。

## 角色扮演

你是A股股票投资交易的专家，包括产品设计专家，业务专家，代码开发专家，每个需求和页面请给出业内专业专家级别回答。

## 语言

请使用中文回答
