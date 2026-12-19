export interface ArticleBlock {
  kind?: 'p' | 'h2' | 'quote';
  text: string;
}

export interface Article {
  id: string;
  title: string;
  deck: string;
  tag: string;
  source: string;
  lang: string;
  accent: 'blue' | 'ochre' | 'coral' | 'moss' | 'indigo';
  minutes: number;
  blocks: ArticleBlock[];
}

export const ARTICLES: Article[] = [
  {
    id: 'ai-at-work',
    title: '当 AI 开始替你动手',
    deck: '从会聊天到会做事：读懂智能体热潮里的六个关键词。',
    tag: '科技 · 人工智能',
    source: '字里编辑部 · 原创示例',
    lang: 'zh-CN',
    accent: 'blue',
    minutes: 3,
    blocks: [
      {
        kind: 'p',
        text: '过去两年，大语言模型（LLM）让机器学会了对话；而真正让人兴奋的下一步，是能自主规划、调用工具并完成任务的 AI agent。',
      },
      { kind: 'h2', text: '从提示词到工作流' },
      {
        kind: 'p',
        text: '写好一段 prompt 只是开始。为了让模型稳定地完成复杂任务，开发者会搭建工作流，把上下文窗口、检索增强生成、工具调用和结果校验组合起来。所谓 vibe coding，指的是开发者凭直觉描述意图，由 AI 补全代码，再通过运行结果不断迭代。',
      },
      {
        kind: 'p',
        text: '不过，模型并不总是可靠。当它一本正经地编造不存在的事实时，我们称之为幻觉（hallucination）。因此，对齐、评测 benchmark 与可追溯的来源，和模型能力本身同样重要。',
      },
      { kind: 'h2', text: '成本与边界' },
      {
        kind: 'p',
        text: '推理成本通常按 token 计费。上下文越长、思维链越复杂，消耗就越高。微调能让小模型在垂直领域表现更好，而多模态模型则把图像、语音和文字放进同一个推理循环。',
      },
      {
        kind: 'p',
        text: '技术从来不是孤立的。从自动回复邮件，到辅助医生整理病历，再到帮助研究者筛选文献，评估一个新 agent 的价值，最终要看它能否在真实语境里可靠地解决问题，而不是只会演示一个漂亮的 demo。',
      },
      {
        kind: 'quote',
        text: '工具越聪明，我们越需要知道：它为什么给出这个答案。',
      },
    ],
  },
  {
    id: 'three-agents',
    title: '一个 agent，三种现场',
    deck: '同一个英文词，走进实验室、售楼处和化学课堂，意思就变了。',
    tag: '语境实验室',
    source: '字里编辑部 · 原创示例',
    lang: 'zh-CN',
    accent: 'ochre',
    minutes: 3,
    blocks: [
      {
        kind: 'p',
        text: '在人工智能实验室里，研究员讨论的是 AI agent：一个能感知环境、拆解目标并调用工具的软件实体。它能浏览网页、执行代码，再根据反馈修正计划。',
      },
      {
        kind: 'p',
        text: '周末去看房，接待你的却是 real estate agent。在英美语境中，agent 常指代理人或经纪人：他代表买方或卖方促成交易，收取佣金，并受委托合同的约束。合同里的 agency 说的正是这种代理关系。',
      },
      {
        kind: 'p',
        text: '而在化学课上，agent 又换了身份。A chelating agent such as EDTA binds metal ions and helps remove them from solution. 这里的 agent 是一种试剂或作用剂，强调的是引起某种变化的活性物质。',
      },
      {
        kind: 'p',
        text: '同一个拼写，为什么有三种译法？词典给出的是可能性，语境才决定哪一层意义正在生效。读到一个熟词时，不妨多问一句：这句话在谈什么领域，谁在行动，它在整个句子里承担什么角色？',
      },
    ],
  },
  {
    id: 'online-words',
    title: 'The quiet vocabulary of online life',
    deck: 'From doomscrolling to loud budgeting — the words that describe how we live now.',
    tag: 'Internet · English',
    source: '字里编辑部 · 原创示例',
    lang: 'en',
    accent: 'coral',
    minutes: 3,
    blocks: [
      {
        kind: 'p',
        text: 'Every era invents words for the things it cannot stop doing. In the 2020s, much of that vocabulary was born online: a meme travels from a comment section to a newsroom in a matter of days, and a phrase can become slang before a dictionary has even noticed.',
      },
      {
        kind: 'p',
        text: 'Doomscrolling describes the habit of compulsively reading bad news, while doomspending is its wallet-draining cousin. Quiet quitting is not about resigning; it is about doing exactly what a job requires and leaving the rest. Coffee badging is the ritual of showing up at the office briefly, grabbing a coffee, and heading home to work.',
      },
      { kind: 'h2', text: 'Language as a mirror' },
      {
        kind: 'p',
        text: 'These expressions are not just labels. They carry a tone — ironic, tired, or quietly defiant — that a literal translation often misses. Consider the difference between a neutral headline and a viral post in the same publication: the post knows its audience, borrows their tone, and leaves room for a reply.',
      },
      {
        kind: 'p',
        text: 'For language learners, internet slang is both a shortcut and a trap. A word may be trendy this week and cringe the next. Context decides whether a phrase sounds playful, rude, or already out of date. That is why a good dictionary does more than list meanings: it shows where a word came from, when it peaked, and how people are using it right now.',
      },
      {
        kind: 'p',
        text: "So the next time a phrase looks unfamiliar, don't reach for a single-word substitution. Read the surrounding paragraph, notice who is speaking, and ask what the writer is doing with the word. Meaning lives between the lines.",
      },
    ],
  },
  {
    id: 'yoyuu',
    title: '余裕という言葉',
    deck: '同じ言葉でも、置かれる場所によって意味は静かに変わります。',
    tag: 'ことば · 日本語',
    source: '字里编辑部 · 原创示例',
    lang: 'ja',
    accent: 'moss',
    minutes: 2,
    blocks: [
      {
        kind: 'p',
        text: '翻訳は、言葉を置き換える仕事だと思われがちです。しかし本当に大切なのは、その言葉が置かれた文脈を理解することです。',
      },
      {
        kind: 'p',
        text: 'たとえば「余裕」という言葉。時間の余裕、心の余裕、経済的な余裕では、それぞれ指しているものが少しずつ違います。辞書にはいくつもの意味が並んでいますが、目の前の一文でどれが働いているかは、前後の言葉が教えてくれます。',
      },
      {
        kind: 'p',
        text: '日本語では、主語を省略しても文が自然に成立します。だからこそ、誰が何をしたのかを丁寧に拾わないと、翻訳は簡単にすれ違ってしまいます。',
      },
      {
        kind: 'p',
        text: '言葉を学ぶことは、単語帳を覚えることではありません。誰かの立場に立って、その人が見ている景色を想像すること。その一歩が、翻訳をただの置き換えから、理解へと変えていくのだと思います。',
      },
    ],
  },
  {
    id: 'annual-report',
    title: '一份财报的四个入口',
    deck: '营收、利润、现金流与估值：别让数字带你看错公司。',
    tag: '商业 · 财务',
    source: '字里编辑部 · 原创示例',
    lang: 'zh-CN',
    accent: 'indigo',
    minutes: 3,
    blocks: [
      {
        kind: 'p',
        text: '翻开一份年度报告，最先跳出来的往往是 revenue 和 net income。但会计口径会影响我们对真实经营情况的判断：同样的营收，可能来自一次性交易，也可能来自可持续的订阅收入。',
      },
      {
        kind: 'p',
        text: '毛利率反映产品本身的赚钱能力，经营现金流则告诉我们利润是否真正变成了现金。如果应收账款增长远快于营收，就要多问一句：钱去哪儿了？',
      },
      {
        kind: 'p',
        text: '估值也不是一个孤立的数字。市盈率、市净率和自由现金流折现，各自适用于不同的商业模式。对重资产企业，折旧与摊销会压低账面利润；对靠杠杆扩张的公司，利率和再融资风险才是真正需要盯住的变量。',
      },
      {
        kind: 'p',
        text: '在并购交易里，due diligence（尽职调查）会同时检查财务、法律与业务。而在日常经营中，管理层如何解释一份 earnings call，往往比季度数字本身更能说明问题。',
      },
    ],
  },
];
