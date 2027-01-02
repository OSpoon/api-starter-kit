import { randomUUID } from 'node:crypto'

import encryption from '@adonisjs/core/services/encryption'
import db from '@adonisjs/lucid/services/db'

import AiChatMessage from '#models/ai_chat_message'
import { getMineruToken } from '#services/mineru_configuration_service'
import { submitMineruPdf, waitForMineruPdf } from '#services/mineru_pdf_service'

type PdfAttachment = {
  message_id: number
  pdf_data: Buffer | null
  batch_id: string | null
  batch_token: string | null
  markdown: string | null
  failed: boolean
}

const pdfTable = 'ai_chat_pdf_attachments'
const SUBMITTING_PREFIX = '__submitting:'
const SUBMIT_CLAIM_TTL_MS = 90_000

function isActiveSubmitClaim(batchId: string | null): boolean {
  if (!batchId?.startsWith(SUBMITTING_PREFIX)) return false
  const ts = Number(batchId.split(':')[1])
  return Number.isFinite(ts) && Date.now() - ts < SUBMIT_CLAIM_TTL_MS
}

export async function createAiChatPdfMessage(
  conversationId: number,
  content: string,
  name: string,
  pdf: Buffer
) {
  return db.transaction(async (trx) => {
    const message = await AiChatMessage.create(
      { conversationId, role: 'user', content, pdfName: name },
      { client: trx }
    )
    await trx.table(pdfTable).insert({ message_id: message.id, pdf_data: pdf })
    return message
  })
}

export async function listAiChatPdfAttachments(
  conversationId: number,
  userId: number,
  offset = 0,
  pageSize = 50
) {
  const items = await db
    .from('ai_chat_messages as m')
    .innerJoin('ai_chat_conversations as c', 'c.id', 'm.conversation_id')
    .where('c.id', conversationId)
    .where('c.user_id', userId)
    .whereNotNull('m.pdf_name')
    .orderBy('m.id', 'desc')
    .offset(offset)
    .limit(pageSize + 1)
    .select('m.id as attachmentId', 'm.pdf_name as name')
  const hasMore = items.length > pageSize
  return {
    items: items.slice(0, pageSize),
    nextOffset: hasMore ? offset + pageSize : null,
  }
}

export async function hasAiChatPdfAttachments(conversationId: number, userId: number) {
  return Boolean(
    await db
      .from('ai_chat_messages as m')
      .innerJoin('ai_chat_conversations as c', 'c.id', 'm.conversation_id')
      .where('c.id', conversationId)
      .where('c.user_id', userId)
      .whereNotNull('m.pdf_name')
      .first()
  )
}

function ownedPdf(conversationId: number, userId: number, attachmentId: number) {
  return db
    .from(pdfTable)
    .where('message_id', attachmentId)
    .whereExists(
      db
        .from('ai_chat_messages as m')
        .innerJoin('ai_chat_conversations as c', 'c.id', 'm.conversation_id')
        .where('m.id', attachmentId)
        .where('c.id', conversationId)
        .where('c.user_id', userId)
    )
}

export async function readAiChatPdf(
  input: { conversationId: number; userId: number; signal?: AbortSignal },
  attachmentId: number,
  offset: number
) {
  const safeOffset = Number.isFinite(offset) ? Math.max(0, Math.floor(offset)) : 0
  const signal = input.signal ?? new AbortController().signal
  const query = () => ownedPdf(input.conversationId, input.userId, attachmentId)

  const claimResult = await db.transaction(async (trx) => {
    const row: PdfAttachment | undefined = await query().useTransaction(trx).forUpdate().first()
    if (!row) throw new Error('当前会话中没有此 PDF 附件')
    if (row.markdown || row.failed) return { kind: 'existing' as const, row }
    if (row.batch_id) {
      if (isActiveSubmitClaim(row.batch_id)) return { kind: 'submitting' as const }
      if (!row.batch_id.startsWith(SUBMITTING_PREFIX)) return { kind: 'existing' as const, row }
    }
    const token = await getMineruToken()
    if (!token) throw new Error('PDF 解析服务未配置')
    if (!row.pdf_data) throw new Error('PDF 附件无法读取')
    const claimId = `${SUBMITTING_PREFIX}${Date.now()}:${randomUUID()}`
    await query().useTransaction(trx).update({ batch_id: claimId })
    return { kind: 'claimed' as const, claimId, token, pdfData: row.pdf_data }
  })

  if (claimResult.kind === 'submitting') return { state: 'pending' as const }

  let attachment: PdfAttachment
  if (claimResult.kind === 'claimed') {
    let batchId: string
    try {
      batchId = await submitMineruPdf(claimResult.token, attachmentId, claimResult.pdfData, signal)
    } catch (error) {
      await query().where('batch_id', claimResult.claimId).update({ batch_id: null })
      throw error
    }
    const batchToken = encryption.encrypt(claimResult.token)
    const updated = await query()
      .where('batch_id', claimResult.claimId)
      .update({ batch_id: batchId, batch_token: batchToken, pdf_data: null })
      .returning('message_id')
    if (updated.length !== 1) return { state: 'pending' as const }
    attachment = {
      message_id: attachmentId,
      pdf_data: null,
      batch_id: batchId,
      batch_token: batchToken,
      markdown: null,
      failed: false,
    }
  } else {
    attachment = claimResult.row
  }

  signal.throwIfAborted()
  let markdown = attachment.markdown
  if (attachment.failed) return { state: 'failed' as const }
  if (markdown === null && attachment.batch_id) {
    const token = attachment.batch_token
      ? encryption.decrypt<string>(attachment.batch_token)
      : await getMineruToken()
    if (!token) throw new Error('PDF 解析服务未配置')
    const result = await waitForMineruPdf(token, attachmentId, attachment.batch_id, signal)
    if (result.state === 'pending') return result
    if (result.state === 'failed') {
      await query()
        .whereNull('markdown')
        .where('failed', false)
        .update({ failed: true, batch_token: null })
      return result
    }
    markdown = result.markdown
    await query()
      .whereNull('markdown')
      .where('failed', false)
      .update({ markdown, batch_token: null })
  }
  if (!markdown) throw new Error('PDF 解析结果无法读取')
  const end = Math.min(markdown.length, safeOffset + 6000)
  return {
    state: 'ready' as const,
    markdown: markdown.slice(safeOffset, end),
    nextOffset: end < markdown.length ? end : null,
  }
}
