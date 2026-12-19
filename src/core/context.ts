import type { Domain, LexiconEntry, LexiconSense } from './types';

export interface DomainMeta {
  key: Domain;
  label: string;
  short: string;
  keywords: string[];
}

export const DOMAINS: DomainMeta[] = [
  {
    key: 'ai',
    label: '人工智能',
    short: 'AI',
    keywords: [
      '模型', '大模型', '提示词', '智能体', '训练', '推理', '对齐', '幻觉', '词元', '神经网络',
      '机器学习', '深度学习', '上下文', '微调', '向量', '多模态', '生成式', '聊天机器人', '算力',
      'agent', 'prompt', 'llm', 'llms', 'token', 'tokens', 'transformer', 'hallucination', 'hallucinations',
      'inference', 'alignment', 'embedding', 'embeddings', 'fine-tuning', 'finetuning', 'rag',
      'context window', 'benchmark', 'guardrails', 'sandbox', 'chatgpt', 'openai', 'anthropic', 'deepseek',
      'ai', 'artificial intelligence', 'neural', 'diffusion', 'dataset', 'gpu', 'vibe coding',
    ],
  },
  {
    key: 'tech',
    label: '计算机与技术',
    short: '技术',
    keywords: [
      '接口', '数据库', '服务器', '缓存', '部署', '代码', '算法', '系统', '架构', '组件', '线程',
      '网络', '客户端', '浏览器', '开源', '编程', '程序', '协议', '加密', '容器', '沙盒', '调试',
      'api', 'sdk', 'server', 'database', 'cache', 'deploy', 'code', 'linux', 'windows', 'git',
      'software', 'hardware', 'open source', 'protocol', 'token', 'sandbox', 'benchmark', 'bug',
    ],
  },
  {
    key: 'medicine',
    label: '医学与健康',
    short: '医学',
    keywords: [
      '患者', '临床', '诊断', '症状', '治疗', '剂量', '药物', '医生', '医院', '病历', '手术',
      '免疫', '病毒', '疾病', '血压', '适应症', '禁忌症', '安慰剂', '不良事件', '合并症', '处方',
      'patient', 'patients', 'clinical', 'diagnosis', 'symptom', 'symptoms', 'treatment', 'dose',
      'drug', 'doctor', 'hospital', 'disease', 'therapy', 'medical', 'medicine', 'trial',
      'indication', 'placebo', 'adverse event', 'contraindication', 'comorbidity', 'protocol',
    ],
  },
  {
    key: 'law',
    label: '法律与合同',
    short: '法律',
    keywords: [
      '合同', '条款', '违约', '责任', '诉讼', '法院', '法规', '合规', '权利', '义务', '代理人',
      '委托', '判决', '仲裁', '律师', '对价', '证据', '赔偿', '甲方', '乙方', '协议', '管辖',
      'contract', 'clause', 'liability', 'lawsuit', 'court', 'statute', 'compliance', 'rights',
      'obligation', 'agent', 'consideration', 'discovery', 'arbitration', 'attorney', 'counsel',
      'indemnity', 'breach', 'legal', 'law', 'jurisdiction', 'due diligence',
    ],
  },
  {
    key: 'finance',
    label: '金融与商业',
    short: '金融',
    keywords: [
      '利率', '估值', '股票', '基金', '投资', '财报', '营收', '债券', '通胀', '收益', '市盈率',
      '市值', '资产', '负债', '交易', '杠杆', '对冲', '摊销', '现金流', '并购', '尽职调查', '本金',
      'stock', 'bond', 'inflation', 'investment', 'revenue', 'earnings', 'valuation', 'asset',
      'liability', 'leverage', 'hedge', 'hedging', 'amortization', 'cash flow', 'market', 'equity',
      'portfolio', 'merger', 'acquisition', 'counterparty', 'due diligence', 'benchmark', 'yield',
    ],
  },
  {
    key: 'internet',
    label: '网络热词与社交',
    short: '网络',
    keywords: [
      '网友', '热搜', '短视频', '评论区', '种草', '打卡', '弹幕', '社交', '热词', '流行语', '梗',
      '小红书', '抖音', 'b站', '微博', '朋友圈', '打工人', '年轻人', '短视频平台', ' trending',
      'viral', 'meme', 'slang', 'tiktok', 'reddit', 'twitter', 'instagram', 'internet', 'online',
      'social media', 'followers', 'fyp', 'stan', '评论区', '玩梗', '抽象',
    ],
  },
  {
    key: 'gaming',
    label: '游戏与电竞',
    short: '游戏',
    keywords: [
      '游戏', '玩家', '副本', '段位', '版本', '角色', '排位', '技能', '装备', '电竞', '开黑', '英雄',
      'nerf', 'buff', 'gg', 'elo', 'rank', 'ranked', 'game', 'gaming', 'gamer', 'player', 'quest',
      'raid', 'boss', 'meta', 'patch', 'skin', 'arena', 'speedrun', 'rpg', 'mmo',
    ],
  },
  {
    key: 'academic',
    label: '学术与研究',
    short: '学术',
    keywords: [
      '论文', '实验', '假设', '样本', '研究', '理论', '变量', '统计', '文献', '综述', '实证',
      '显著', '对照组', '模型', '范式', '机制', '命题', '引用', '同行评审',
      'paper', 'hypothesis', 'experiment', 'sample', 'research', 'theory', 'variable', 'statistics',
      'literature', 'empirical', 'methodology', 'paradigm', 'peer review', 'citation', 'study',
    ],
  },
  {
    key: 'everyday',
    label: '日常生活',
    short: '日常',
    keywords: [
      '早上', '朋友', '家人', '吃饭', '出门', '周末', '聊天', '天气', '购物', '生活', '日常',
      '同事', '邻居', '咖啡', '散步', '早餐', '晚餐', '家庭',
      'friend', 'family', 'morning', 'weekend', 'coffee', 'weather', 'dinner', 'breakfast',
      'neighbor', 'daily', 'home', 'shopping', 'chat', 'walk', 'everyday', 'life',
    ],
  },
];

const DOMAIN_MAP = Object.fromEntries(DOMAINS.map((domain) => [domain.key, domain])) as Record<Domain, DomainMeta>;

export function domainLabel(domain: Domain): string {
  return DOMAIN_MAP[domain]?.label ?? '通用';
}

export function domainShort(domain: Domain): string {
  return DOMAIN_MAP[domain]?.short ?? '通用';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ASCII_WORD = /^[a-z0-9][a-z0-9 '-]*$/i;

/** Count occurrences; Latin keywords require token boundaries so "ai" never matches "said". */
export function countKeyword(text: string, keyword: string): number {
  const needle = keyword.trim().toLowerCase();
  if (!needle) return 0;
  const haystack = text.toLowerCase();
  if (!ASCII_WORD.test(needle)) {
    let count = 0;
    let start = 0;
    while (true) {
      const index = haystack.indexOf(needle, start);
      if (index < 0) break;
      count += 1;
      start = index + needle.length;
    }
    return count;
  }
  // Allow a simple plural form for Latin keywords.
  const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(needle)}(?:s|es)?(?![a-z0-9])`, 'gi');
  return (text.match(pattern) ?? []).length;
}

export function domainScores(context: string): Record<Domain, number> {
  const scores = Object.fromEntries(DOMAINS.map((domain) => [domain.key, 0])) as Record<Domain, number>;
  if (!context.trim()) return scores;
  for (const domain of DOMAINS) {
    for (const keyword of domain.keywords) {
      const hits = countKeyword(context, keyword);
      if (hits > 0) {
        // Longer phrases are more specific than single words; cap runaway repetition.
        const specificity = keyword.includes(' ') ? 1.6 : keyword.length >= 4 ? 1.15 : 1;
        scores[domain.key] += Math.min(hits, 3) * specificity;
      }
    }
  }
  return scores;
}

export function detectDomains(context: string): Domain[] {
  const scores = domainScores(context);
  return (Object.entries(scores) as [Domain, number][])
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([domain]) => domain);
}

export interface SenseChoice {
  sense: LexiconSense;
  score: number;
}

/**
 * Pick the sense that best fits the surrounding context.
 * Priority: sense-specific keywords > domain signals > the entry's primary (first) sense.
 */
export function chooseSense(entry: LexiconEntry, context: string): SenseChoice {
  if (!context.trim() || entry.senses.length === 0) {
    return { sense: entry.senses[0], score: 0 };
  }
  const domain = domainScores(context);
  let bestIndex = 0;
  let bestScore = -1;
  entry.senses.forEach((sense, index) => {
    let score = domain[sense.domain] ?? 0;
    for (const keyword of sense.keywords ?? []) {
      score += countKeyword(context, keyword) * 2.2;
    }
    // A small prior for the primary sense, overridden by any real signal.
    if (index === 0) score += 0.12;
    // Slight bonus when the context literally shares a content word with the meaning.
    for (const word of (sense.meaning.match(/[A-Za-z]{4,}/g) ?? []).slice(0, 6)) {
      score += countKeyword(context, word) * 0.25;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  return { sense: entry.senses[bestIndex], score: Math.max(0, bestScore) };
}

/** Extract roughly `radius` characters around a selection without cutting surrogate pairs. */
export function contextWindow(fullText: string, selected: string, radius = 160): string {
  const text = fullText.replace(/\s+/g, ' ').trim();
  const needle = selected.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (!needle) return text.slice(0, radius * 2);
  const index = text.toLowerCase().indexOf(needle.toLowerCase());
  if (index < 0) return text.slice(0, Math.min(text.length, radius * 2));
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + needle.length + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}
