import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters'

import env from '#start/env'

const DEFAULT_CHUNK_LENGTH = 3000
const DEFAULT_CHUNK_OVERLAP = 400
const KNOWLEDGE_CHUNK_SEPARATORS = [
  '\n\n',
  '\n',
  '。',
  '！',
  '？',
  '；',
  '. ',
  '! ',
  '? ',
  '; ',
  '，',
  '、',
  ', ',
  ' ',
  '',
]

const SEARCH_TERM_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'are',
  'was',
  'were',
  'has',
  'have',
  'had',
  'not',
  'but',
  'can',
  'will',
  'all',
  'any',
  'into',
  'over',
  'about',
  'what',
  'when',
  'where',
  'which',
  'how',
  'why',
  'is',
  'in',
  'on',
  'at',
  'to',
  'of',
  'or',
  'as',
  'be',
  'by',
  'it',
  '什么',
  '怎么',
  '为什么',
  '可以',
  '是不是',
  '以及',
  '因为',
  '所以',
  '但是',
  '如果',
  '这个',
  '那个',
  '我们',
  '你们',
  '他们',
  '自己',
  '一下',
  '一些',
  '一个',
  '一种',
])

export function extractKnowledgeSearchTerms(query: string) {
  const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })
  return [
    ...new Set(
      [...segmenter.segment(query.toLowerCase())]
        .filter((segment) => segment.isWordLike)
        .map((segment) => segment.segment.trim())
        .filter((term) => term.length >= 2 && !SEARCH_TERM_STOPWORDS.has(term))
    ),
  ].slice(0, 8)
}

export function knowledgeChunkingOptions() {
  const maxLength = env.get('KNOWLEDGE_CHUNK_MAX_CHARACTERS') ?? DEFAULT_CHUNK_LENGTH
  const overlap = env.get('KNOWLEDGE_CHUNK_OVERLAP_CHARACTERS') ?? DEFAULT_CHUNK_OVERLAP
  if (maxLength < 100 || overlap < 0 || overlap >= maxLength) {
    throw new Error('知识库分块参数无效')
  }
  return { maxLength, overlap }
}

export async function splitKnowledgeContent(
  content: string,
  maxLength = DEFAULT_CHUNK_LENGTH,
  overlap = DEFAULT_CHUNK_OVERLAP
) {
  const normalized = content.replace(/\r\n?/g, '\n').trim()
  if (!normalized) return []
  if (maxLength < 100 || overlap < 0 || overlap >= maxLength) {
    throw new Error('知识库分块参数无效')
  }

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: maxLength,
    chunkOverlap: overlap,
    keepSeparator: true,
    separators: KNOWLEDGE_CHUNK_SEPARATORS,
  })
  return splitter.splitText(normalized)
}
