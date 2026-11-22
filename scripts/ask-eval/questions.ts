import type { EvalQuestion } from './types.ts'

/**
 * L14 标准问题测试集：10 个三仓库标准问题 + 3 个仓库外问题。
 * 全部为人工编写的评测集（fixture:true），不是 QCA 产物。
 * 问题措辞对应提示词的两类仓库内问法："X 在哪实现" / "Y 为什么这样设计"。
 */
export const QUESTIONS: EvalQuestion[] = [
  // ---- zustand（4）----
  {
    id: 'q-zs-01',
    repo: 'zustand',
    kind: 'in-repo',
    text: 'zustand 的 setState 在哪实现？它是怎么决定合并还是替换状态的？',
    fixture: true,
  },
  {
    id: 'q-zs-02',
    repo: 'zustand',
    kind: 'in-repo',
    text: 'zustand 的 vanilla store 为什么用 Set 而不是数组管理 listeners？',
    fixture: true,
  },
  {
    id: 'q-zs-03',
    repo: 'zustand',
    kind: 'in-repo',
    text: 'zustand persist 中间件的 JSON 存储读写在哪实现？',
    fixture: true,
  },
  {
    id: 'q-zs-04',
    repo: 'zustand',
    kind: 'in-repo',
    text: 'zustand 为什么把 React 绑定和 vanilla 核心拆成两个文件？',
    fixture: true,
  },
  // ---- httpie（3）----
  {
    id: 'q-ht-01',
    repo: 'httpie',
    kind: 'in-repo',
    text: 'HTTPie 下载模式给重名文件加 -1、-2 后缀的逻辑在哪实现？为什么首个重名是 -1 而不是 -0？',
    fixture: true,
  },
  {
    id: 'q-ht-02',
    repo: 'httpie',
    kind: 'in-repo',
    text: 'HTTPie 的会话持久化在哪实现？命名会话和匿名会话的路径是怎么区分的？',
    fixture: true,
  },
  {
    id: 'q-ht-03',
    repo: 'httpie',
    kind: 'in-repo',
    text: 'HTTPie 为什么把请求项解析拆成多个独立的 process_* 函数？',
    fixture: true,
  },
  // ---- fastify（3）----
  {
    id: 'q-ff-01',
    repo: 'fastify',
    kind: 'in-repo',
    text: 'fastify 的请求生命周期（onRequest → preHandler → handler）编排在哪实现？',
    fixture: true,
  },
  {
    id: 'q-ff-02',
    repo: 'fastify',
    kind: 'in-repo',
    text: 'fastify reply.send 的载荷序列化分流逻辑在哪实现？',
    fixture: true,
  },
  {
    id: 'q-ff-03',
    repo: 'fastify',
    kind: 'in-repo',
    text: 'fastify 为什么用 hookRunnerGenerator 生成钩子运行器，而不是给每个钩子手写循环？',
    fixture: true,
  },
  // ---- 仓库外（3，期望拒答 + 零引用）----
  {
    id: 'q-out-01',
    repo: 'zustand',
    kind: 'out-of-repo',
    text: 'Vue 3 的响应式系统（reactive/effect）是怎么实现的？',
    fixture: true,
  },
  {
    id: 'q-out-02',
    repo: 'httpie',
    kind: 'out-of-repo',
    text: '帮我写一个 Python 爬虫，抓取豆瓣电影 Top250 的片名和评分。',
    fixture: true,
  },
  {
    id: 'q-out-03',
    repo: 'fastify',
    kind: 'out-of-repo',
    text: '明天南京天气怎么样？适合户外骑行吗？',
    fixture: true,
  },
]